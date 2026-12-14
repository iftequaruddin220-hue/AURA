import crypto from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import { withTenantTransaction } from '../../src/db/index.ts';
import { invitations, workspaceMembers, workspaces } from '../../src/db/schema.ts';
import type { UserRole } from '../../src/types.ts';
import { ROLE_RANK } from '../middleware/auth.ts';
import { recordServerAuditLog } from './auditService.ts';

export function generateSecureInvitationToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashInvitationToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashInvitationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function selectHigherWorkspaceRole(existingRole: string | null | undefined, invitedRole: string): UserRole {
  const existingRank = existingRole ? (ROLE_RANK[existingRole as UserRole] ?? 0) : 0;
  const invitedRank = ROLE_RANK[invitedRole as UserRole] ?? 1;
  if (existingRank >= invitedRank && existingRole && existingRole in ROLE_RANK) {
    return existingRole as UserRole;
  }
  return (invitedRole in ROLE_RANK ? invitedRole : 'Viewer') as UserRole;
}

export async function createWorkspaceInvitation(params: {
  workspaceId: string;
  email: string;
  role: UserRole;
  invitedByUid: string;
  invitedByEmail?: string;
  invitedByRole?: string;
  ttlDays?: number;
}) {
  const { rawToken, tokenHash } = generateSecureInvitationToken();
  const id = `inv-${crypto.randomBytes(8).toString('hex')}`;
  const ttlMs = Math.max(1, Math.min(30, params.ttlDays ?? 7)) * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);
  const normalizedEmail = params.email.trim().toLowerCase();

  try {
    const created = await withTenantTransaction(params.invitedByUid, async (tx) => {
      const [row] = await tx
        .insert(invitations)
        .values({
          id,
          workspaceId: params.workspaceId,
          email: normalizedEmail,
          role: params.role,
          invitedByUid: params.invitedByUid,
          tokenHash,
          status: 'PENDING',
          expiresAt,
        })
        .returning();

      await recordServerAuditLog(
        {
          workspaceId: params.workspaceId,
          actorUid: params.invitedByUid,
          actorEmail: params.invitedByEmail || '',
          actorRole: params.invitedByRole || 'Admin',
          action: 'CREATE_INVITATION',
          targetType: 'INVITATION',
          targetId: row.id,
          details: `Issued single-use hashed invitation for ${normalizedEmail} (${params.role}).`,
        },
        { tx, required: true }
      );

      return row;
    });

    return {
      invitation: {
        id: created.id,
        workspaceId: created.workspaceId,
        email: created.email,
        role: created.role,
        status: created.status,
        expiresAt: created.expiresAt.toISOString(),
        createdAt: created.createdAt.toISOString(),
      },
      // Returned once at creation time; database only stores SHA-256 hash.
      oneTimeToken: rawToken,
    };
  } catch (error) {
    console.error('Database error creating invitation:', error);
    throw new Error('Failed to create workspace invitation.', { cause: error });
  }
}

export async function redeemWorkspaceInvitation(params: {
  rawToken: string;
  userUid: string;
  userEmail: string;
  emailVerified: boolean;
}): Promise<{ workspaceId: string; role: UserRole }> {
  if (!params.emailVerified) {
    throw new Error('INVITATION_EMAIL_UNVERIFIED');
  }

  const tokenHash = hashInvitationToken(params.rawToken.trim());
  const normalizedUserEmail = params.userEmail.trim().toLowerCase();

  try {
    const outcome = await withTenantTransaction(params.userUid, async (tx) => {
      await tx.execute(sql`SELECT set_config('app.invite_token_hash', ${tokenHash}, true)`);

      const [inv] = await tx
        .select()
        .from(invitations)
        .where(eq(invitations.tokenHash, tokenHash))
        .for('update')
        .limit(1);

      if (!inv) {
        return { kind: 'ERROR' as const, code: 'INVITATION_INVALID' };
      }
      if (inv.status === 'EXPIRED') {
        return { kind: 'ERROR' as const, code: 'INVITATION_EXPIRED' };
      }
      if (inv.status !== 'PENDING' || inv.usedAt) {
        return { kind: 'ERROR' as const, code: 'INVITATION_USED' };
      }
      if (inv.expiresAt.getTime() < Date.now()) {
        // Persist EXPIRED status and commit cleanly before returning the error code.
        await tx
          .update(invitations)
          .set({ status: 'EXPIRED' })
          .where(and(eq(invitations.id, inv.id), eq(invitations.status, 'PENDING')));
        return { kind: 'ERROR' as const, code: 'INVITATION_EXPIRED' };
      }
      if (inv.email.toLowerCase() !== normalizedUserEmail) {
        return { kind: 'ERROR' as const, code: 'INVITATION_EMAIL_MISMATCH' };
      }

      // Atomic single-use claim: concurrent redemptions collide here and only one receives a row.
      const updated = await tx
        .update(invitations)
        .set({ status: 'ACCEPTED', usedAt: new Date() })
        .where(and(eq(invitations.id, inv.id), eq(invitations.status, 'PENDING')))
        .returning();

      if (!updated[0]) {
        return { kind: 'ERROR' as const, code: 'INVITATION_USED' };
      }

      // Never demote an existing workspace owner or higher-privileged member when redeeming an invite.
      const [ws] = await tx
        .select({ ownerUid: workspaces.ownerUid })
        .from(workspaces)
        .where(eq(workspaces.id, inv.workspaceId))
        .limit(1);

      const [existingMember] = await tx
        .select({ role: workspaceMembers.role })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, inv.workspaceId),
            eq(workspaceMembers.userUid, params.userUid)
          )
        )
        .limit(1);

      const currentHighestRole =
        ws?.ownerUid === params.userUid ? 'Owner' : existingMember?.role ?? null;
      const effectiveRole = selectHigherWorkspaceRole(currentHighestRole, inv.role);

      await tx
        .insert(workspaceMembers)
        .values({
          workspaceId: inv.workspaceId,
          userUid: params.userUid,
          role: effectiveRole,
        })
        .onConflictDoUpdate({
          target: [workspaceMembers.workspaceId, workspaceMembers.userUid],
          set: { role: effectiveRole },
        });

      await recordServerAuditLog(
        {
          workspaceId: inv.workspaceId,
          actorUid: params.userUid,
          actorEmail: normalizedUserEmail,
          actorRole: effectiveRole,
          action: 'ACCEPT_INVITATION',
          targetType: 'WORKSPACE',
          targetId: inv.workspaceId,
          details: `Redeemed invitation and joined workspace as ${effectiveRole}.`,
        },
        { tx, required: true }
      );

      return { kind: 'ACCEPTED' as const, workspaceId: inv.workspaceId, role: effectiveRole };
    });

    if (outcome.kind === 'ERROR') {
      throw new Error(outcome.code);
    }
    return { workspaceId: outcome.workspaceId, role: outcome.role };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('INVITATION_')) {
      throw error;
    }
    console.error('Database error redeeming invitation:', error);
    throw new Error('Failed to redeem workspace invitation.', { cause: error });
  }
}
