import crypto from 'crypto';
import { db } from '../../src/db/index.ts';
import { auditLogs } from '../../src/db/schema.ts';

export interface AuditEventInput {
  workspaceId?: string | null;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  status?: 'SUCCESS' | 'BLOCKED' | 'FAILED';
}

export async function recordServerAuditLog(event: AuditEventInput): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      id: `aud-${crypto.randomBytes(8).toString('hex')}`,
      workspaceId: event.workspaceId ?? null,
      actorUid: event.actorUid,
      actorEmail: event.actorEmail,
      actorRole: event.actorRole,
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId,
      details: event.details.slice(0, 1000),
      status: event.status ?? 'SUCCESS',
    });
  } catch (error) {
    console.error('Failed to persist server audit log:', error);
  }
}
