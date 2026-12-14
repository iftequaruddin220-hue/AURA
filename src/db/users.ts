import crypto from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import { withTenantTransaction } from './index.ts';
import { users, workspaces, workspaceMembers } from './schema.ts';

export interface AuthenticatedUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: string;
  emailVerified: boolean;
  defaultWorkspaceId: string;
}

const BOOTSTRAP_OWNER_LOCK_KEY = 742819201;

/**
 * Collision-resistant personal workspace ID derived from SHA-256 of the full Firebase UID.
 */
export function computePersonalWorkspaceId(uid: string): string {
  const hash = crypto.createHash('sha256').update(uid, 'utf8').digest('hex').slice(0, 16);
  return `ws-${hash}`;
}

/**
 * Resolves an authenticated Firebase user in PostgreSQL and provisions their personal workspace
 * inside a single tenant-scoped RLS database transaction.
 */
export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName = '',
  emailVerified = false
): Promise<AuthenticatedUserRecord> {
  const normalizedEmail = email.trim().toLowerCase();
  const resolvedDisplayName = displayName.trim() || normalizedEmail.split('@')[0] || 'User';
  const bootstrapOwnerEmail = (process.env.BOOTSTRAP_OWNER_EMAIL || '').trim().toLowerCase();
  const hashedWsId = computePersonalWorkspaceId(uid);
  const legacyWsId = `ws-${uid.slice(0, 12)}`;

  try {
    return await withTenantTransaction(uid, async (tx) => {
      const existing = await tx
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);

      let userRow = existing[0];
      if (!userRow) {
        let initialRole: 'Owner' | 'Analyst' = 'Analyst';

        if (bootstrapOwnerEmail && emailVerified && normalizedEmail === bootstrapOwnerEmail) {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(${BOOTSTRAP_OWNER_LOCK_KEY})`);
          const existingOwners = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.role, 'Owner'))
            .limit(1);
          if (existingOwners.length === 0) {
            initialRole = 'Owner';
          }
        }

        const inserted = await tx
          .insert(users)
          .values({
            uid,
            email: normalizedEmail,
            displayName: resolvedDisplayName,
            role: initialRole,
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: {
              email: normalizedEmail,
              displayName: resolvedDisplayName,
            },
          })
          .returning();
        userRow = inserted[0];
      }

      const existingLegacy = await tx
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(and(eq(workspaces.id, legacyWsId), eq(workspaces.ownerUid, uid)))
        .limit(1);

      const personalWsId = existingLegacy[0]?.id ?? hashedWsId;

      await tx
        .insert(workspaces)
        .values({
          id: personalWsId,
          ownerUid: uid,
          name: `${userRow.displayName || 'Personal'} Workspace`,
          slug: personalWsId.slice(0, 12),
          description: 'Tenant-isolated analytics workspace backed by PostgreSQL.',
        })
        .onConflictDoNothing();

      await tx
        .insert(workspaceMembers)
        .values({
          workspaceId: personalWsId,
          userUid: uid,
          role: 'Owner',
        })
        .onConflictDoNothing();

      return {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        displayName: userRow.displayName,
        role: userRow.role,
        emailVerified,
        defaultWorkspaceId: personalWsId,
      };
    });
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to resolve user profile.', { cause: error });
  }
}

export async function getUserWorkspaceRole(
  workspaceId: string,
  userUid: string
): Promise<string | null> {
  try {
    return await withTenantTransaction(userUid, async (tx) => {
      const ws = await tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);
      if (!ws[0]) return null;
      if (ws[0].ownerUid === userUid) return 'Owner';

      const membership = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userUid, userUid)
          )
        )
        .limit(1);
      return membership[0]?.role ?? null;
    });
  } catch (error) {
    console.error('Database query failed in getUserWorkspaceRole:', error);
    throw new Error('Failed to verify workspace authorization.', { cause: error });
  }
}
