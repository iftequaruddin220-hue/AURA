import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { invitations, workspaceMembers } from '../../src/db/schema.ts';
import type { UserRole } from '../../src/types.ts';

export function generateSecureInvitationToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashInvitationToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashInvitationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function createWorkspaceInvitation(params: {
  workspaceId: string;
  email: string;
  role: UserRole;
  invitedByUid: string;
  ttlDays?: number;
}) {
  const { rawToken, tokenHash } = generateSecureInvitationToken();
  const id = `inv-${crypto.randomBytes(8).toString('hex')}`;
  const ttlMs = Math.max(1, Math.min(30, params.ttlDays ?? 7)) * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);

  try {
    const [created] = await db
      .insert(invitations)
      .values({
        id,
        workspaceId: params.workspaceId,
        email: params.email.trim().toLowerCase(),
        role: params.role,
        invitedByUid: params.invitedByUid,
        tokenHash,
        status: 'PENDING',
        expiresAt,
      })
      .returning();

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
}): Promise<{ workspaceId: string; role: string }> {
  const tokenHash = hashInvitationToken(params.rawToken.trim());

  try {
    const [inv] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.tokenHash, tokenHash))
      .limit(1);

    if (!inv) {
      throw new Error('INVITATION_INVALID');
    }
    if (inv.status !== 'PENDING' || inv.usedAt) {
      throw new Error('INVITATION_USED');
    }
    if (inv.expiresAt.getTime() < Date.now()) {
      await db
        .update(invitations)
        .set({ status: 'EXPIRED' })
        .where(eq(invitations.id, inv.id));
      throw new Error('INVITATION_EXPIRED');
    }
    if (inv.email.toLowerCase() !== params.userEmail.trim().toLowerCase()) {
      throw new Error('INVITATION_EMAIL_MISMATCH');
    }

    // Mark single-use invitation as accepted atomically
    const updated = await db
      .update(invitations)
      .set({ status: 'ACCEPTED', usedAt: new Date() })
      .where(and(eq(invitations.id, inv.id), eq(invitations.status, 'PENDING')))
      .returning();

    if (!updated[0]) {
      throw new Error('INVITATION_USED');
    }

    // Add membership
    const existingMember = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, inv.workspaceId),
          eq(workspaceMembers.userUid, params.userUid)
        )
      )
      .limit(1);

    if (!existingMember[0]) {
      await db.insert(workspaceMembers).values({
        workspaceId: inv.workspaceId,
        userUid: params.userUid,
        role: inv.role,
      });
    } else {
      await db
        .update(workspaceMembers)
        .set({ role: inv.role })
        .where(eq(workspaceMembers.id, existingMember[0].id));
    }

    return { workspaceId: inv.workspaceId, role: inv.role };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('INVITATION_')) {
      throw error;
    }
    console.error('Database error redeeming invitation:', error);
    throw new Error('Failed to redeem workspace invitation.', { cause: error });
  }
}
