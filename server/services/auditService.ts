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

export type AuditDbExecutor = Pick<typeof db, 'insert'>;

export const MANDATORY_AUDIT_ACTIONS = new Set<string>([
  'CREATE_WORKSPACE',
  'SAVE_DATASET',
  'FINALIZE_DATASET',
  'DELETE_DATASET',
  'RUN_JOB',
  'CREATE_INVITATION',
  'ACCEPT_INVITATION',
  'CREATE_CONNECTOR',
  'TEST_CONNECTOR',
  'SAVE_DASHBOARD',
  'UPDATE_DASHBOARD',
  'DELETE_DASHBOARD',
  'CREATE_DASHBOARD_VERSION',
  'SAVE_INSIGHT',
  'DELETE_SAVED_INSIGHT',
]);

export async function recordServerAuditLog(
  event: AuditEventInput,
  options?: { tx?: AuditDbExecutor; required?: boolean }
): Promise<void> {
  const executor = options?.tx ?? db;
  const mustPersist = options?.required ?? MANDATORY_AUDIT_ACTIONS.has(event.action);
  try {
    await executor.insert(auditLogs).values({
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
    console.error('Failed to persist server audit log:', error instanceof Error ? error.message : 'Unknown error');
    if (mustPersist) {
      throw new Error('Audit log persistence failed.', { cause: error });
    }
  }
}
