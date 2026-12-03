import { and, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users, workspaces, workspaceMembers } from './schema.ts';

const INITIAL_OWNER_EMAIL = 'iftequaruddin220@gmail.com';

export interface AuthenticatedUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: string;
  defaultWorkspaceId: string;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName = ''
): Promise<AuthenticatedUserRecord> {
  const normalizedEmail = email.trim().toLowerCase();
  const initialRole = normalizedEmail === INITIAL_OWNER_EMAIL ? 'Owner' : 'Analyst';

  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    let userRow = existing[0];
    if (!userRow) {
      const inserted = await db
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          displayName: displayName || normalizedEmail.split('@')[0] || 'User',
          role: initialRole,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: normalizedEmail,
            displayName: displayName || normalizedEmail.split('@')[0] || 'User',
          },
        })
        .returning();
      userRow = inserted[0];
    }

    // Ensure user has a personal tenant workspace
    const personalWsId = `ws-${uid.slice(0, 12)}`;
    const existingWs = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, personalWsId))
      .limit(1);

    if (!existingWs[0]) {
      await db
        .insert(workspaces)
        .values({
          id: personalWsId,
          ownerUid: uid,
          name: `${userRow.displayName || 'Personal'} Workspace`,
          slug: `ws-${uid.slice(0, 8).toLowerCase()}`,
          description: 'Tenant-isolated analytics workspace backed by PostgreSQL.',
        })
        .onConflictDoNothing();

      await db
        .insert(workspaceMembers)
        .values({
          workspaceId: personalWsId,
          userUid: uid,
          role: 'Owner',
        })
        .onConflictDoNothing();
    }

    return {
      id: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      displayName: userRow.displayName,
      role: userRow.role,
      defaultWorkspaceId: personalWsId,
    };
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
    const ws = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!ws[0]) return null;
    if (ws[0].ownerUid === userUid) return 'Owner';

    const membership = await db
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
  } catch (error) {
    console.error('Database query failed in getUserWorkspaceRole:', error);
    throw new Error('Failed to verify workspace authorization.', { cause: error });
  }
}
