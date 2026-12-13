import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { getOrCreateUser, getUserWorkspaceRole, AuthenticatedUserRecord } from '../../src/db/users.ts';
import { isDatabaseConfigured } from '../../src/db/index.ts';
import type { UserRole } from '../../src/types.ts';

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUserRecord;
  workspaceRole?: UserRole;
  workspaceId?: string;
}

export const ROLE_RANK: Record<UserRole, number> = {
  Viewer: 1,
  Analyst: 2,
  Editor: 3,
  Admin: 4,
  Owner: 5,
};

export function hasMinimumRole(actualRole: string, requiredRole: UserRole): boolean {
  const actual = ROLE_RANK[actualRole as UserRole] ?? 0;
  const required = ROLE_RANK[requiredRole] ?? 5;
  return actual >= required;
}

export function extractRequestedWorkspaceId(req: AuthRequest): string {
  const headerVal = req.headers['x-workspace-id'];
  const workspaceHeader =
    typeof headerVal === 'string'
      ? headerVal.trim()
      : Array.isArray(headerVal) && typeof headerVal[0] === 'string'
        ? headerVal[0].trim()
        : '';

  const paramWs = typeof req.params?.workspaceId === 'string' ? req.params.workspaceId.trim() : '';
  const queryWs = typeof req.query?.workspaceId === 'string' ? req.query.workspaceId.trim() : '';
  const bodyWs =
    req.body && typeof req.body === 'object' && typeof (req.body as Record<string, unknown>).workspaceId === 'string'
      ? ((req.body as Record<string, unknown>).workspaceId as string).trim()
      : '';

  return paramWs || queryWs || bodyWs || workspaceHeader || req.authUser?.defaultWorkspaceId || '';
}

/**
 * Verifies Firebase ID token from Authorization: Bearer header and resolves
 * the user's persisted PostgreSQL identity. Never trusts caller-supplied headers
 * like x-aura-session-id or x-user-id.
 */
export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Provide a valid Bearer ID token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Empty Bearer token.' });
    return;
  }

  if (!isDatabaseConfigured()) {
    res.status(503).json({ error: 'Database service is not configured.' });
    return;
  }

  if (!adminAuth) {
    res.status(503).json({
      code: 'AUTH_UNCONFIGURED',
      error: 'Authentication verification is not configured on this server. Set FIREBASE_PROJECT_ID.',
    });
    return;
  }

  let decoded: { uid: string; email?: string; name?: unknown; email_verified?: boolean };
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Token verification failed:', error instanceof Error ? error.message : 'Invalid token');
    res.status(401).json({
      code: 'INVALID_TOKEN',
      error: 'Invalid or expired authentication token.',
    });
    return;
  }

  try {
    const email = decoded.email || `${decoded.uid}@authenticated.local`;
    const displayName = typeof decoded.name === 'string' ? decoded.name : '';
    const emailVerified = decoded.email_verified === true;
    const userRecord = await getOrCreateUser(decoded.uid, email, displayName, emailVerified);
    req.authUser = userRecord;
    next();
  } catch (error) {
    console.error(
      'Authenticated user provisioning failed:',
      error instanceof Error ? error.message : 'Database error'
    );
    res.status(503).json({
      code: 'AUTH_STORAGE_UNAVAILABLE',
      error: 'Account provisioning is temporarily unavailable. Please retry shortly.',
    });
  }
}

/**
 * Enforces workspace membership and minimum role on workspace-scoped routes.
 * Supports route param, query param, request body workspaceId, and X-Workspace-Id header.
 * Rejects cross-tenant access with HTTP 403.
 */
export function requireWorkspaceRole(requiredRole: UserRole) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const rawWorkspaceId = extractRequestedWorkspaceId(req);
    if (!rawWorkspaceId) {
      res.status(400).json({ error: 'Workspace context is required.' });
      return;
    }

    try {
      const role = await getUserWorkspaceRole(rawWorkspaceId, req.authUser.uid);
      if (!role) {
        res.status(403).json({ error: 'Forbidden: you do not have access to this workspace.' });
        return;
      }
      if (!hasMinimumRole(role, requiredRole)) {
        res.status(403).json({
          error: `Forbidden: requires ${requiredRole} role or higher (current role: ${role}).`,
        });
        return;
      }
      req.workspaceId = rawWorkspaceId;
      req.workspaceRole = role as UserRole;
      next();
    } catch (error) {
      console.error('Workspace authorization check failed:', error);
      res.status(500).json({ error: 'Authorization check failed.' });
    }
  };
}
