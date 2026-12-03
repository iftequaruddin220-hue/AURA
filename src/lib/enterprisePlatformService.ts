import {
  EnterpriseOrganization,
  EnterpriseWorkspaceEntity,
  EnterpriseUser,
  EnterpriseMembershipInvitation,
  RefreshJobRecord,
  BackgroundJob,
  EnterpriseNotification,
  EnterpriseComment,
  SavedInsightBookmark,
  EnterpriseReport,
  EnterpriseWebhook,
  EnterpriseAuditLog,
  EnterpriseSystemHealth,
  UserRole,
} from '../types';
import { persistItem, retrieveItem } from './storageEngine';

// ============================================================================
// Local-only defaults. These records are intentionally not presented as a real
// organization, identity provider, durable queue, database, or webhook setup.

export const DEFAULT_ENTERPRISE_ORG: EnterpriseOrganization = {
  id: 'local-org',
  name: 'AURA Local Workspace',
  slug: 'aura-local',
  tier: 'FREE',
  createdAt: new Date().toISOString(),
  allowedDomains: [],
  securityPolicy: {
    enforceMfa: false,
    sessionTimeoutMinutes: 120,
    exportRestricted: false,
    ipAllowlist: [],
    piiFieldMasking: false,
  },
};

export const DEFAULT_ENTERPRISE_WORKSPACES: EnterpriseWorkspaceEntity[] = [
  {
    id: 'ws-local-workspace',
    orgId: 'local-org',
    name: 'Local Workspace',
    slug: 'local-workspace',
    description: 'Datasets and settings stored in this browser.',
    createdAt: new Date().toISOString(),
    createdBy: 'usr-local-user',
    datasetCount: 0,
    dashboardCount: 0,
    reportCount: 0,
    memberCount: 1,
  },
];

export const DEFAULT_ENTERPRISE_USERS: EnterpriseUser[] = [
  {
    id: 'usr-local-user',
    orgId: 'local-org',
    name: 'Local User',
    email: 'local-user@browser.invalid',
    role: 'Owner',
    department: 'Local',
    status: 'ACTIVE',
    lastActive: 'Current session',
    mfaEnabled: false,
    workspaces: [{ workspaceId: 'ws-local-workspace', role: 'Owner' }],
  },
];

export const DEFAULT_INVITATIONS: EnterpriseMembershipInvitation[] = [];
export const DEFAULT_NOTIFICATIONS: EnterpriseNotification[] = [];
export const DEFAULT_SAVED_BOOKMARKS: SavedInsightBookmark[] = [];
export const DEFAULT_WEBHOOKS: EnterpriseWebhook[] = [];

export const DEFAULT_SYSTEM_HEALTH: EnterpriseSystemHealth = {
  database: { status: 'DOWN', latencyMs: 0, poolUsed: 0, poolTotal: 0 },
  queue: { status: 'DOWN', activeWorkers: 0, queuedJobs: 0 },
  objectStorage: { status: 'DOWN', readWriteLatencyMs: 0 },
  aiEngine: { status: 'DEGRADED', provider: 'AI provider status not loaded', quotaRemainingPct: 0 },
  connectors: { status: 'DEGRADED', activeConnections: 0, failedRecent: 0 },
  timestamp: new Date().toISOString(),
};

// ENTERPRISE PLATFORM STATE REPOSITORY & SERVICE
// ============================================================================

export class EnterprisePlatformService {
  private static instance: EnterprisePlatformService;

  private org: EnterpriseOrganization = DEFAULT_ENTERPRISE_ORG;
  private workspaces: EnterpriseWorkspaceEntity[] = [...DEFAULT_ENTERPRISE_WORKSPACES];
  private currentWorkspaceId: string = 'ws-local-workspace';
  private users: EnterpriseUser[] = [...DEFAULT_ENTERPRISE_USERS];
  private currentUserId: string = 'usr-local-user';
  private invitations: EnterpriseMembershipInvitation[] = [...DEFAULT_INVITATIONS];
  private notifications: EnterpriseNotification[] = [...DEFAULT_NOTIFICATIONS];
  private bookmarks: SavedInsightBookmark[] = [...DEFAULT_SAVED_BOOKMARKS];
  private webhooks: EnterpriseWebhook[] = [...DEFAULT_WEBHOOKS];
  private comments: EnterpriseComment[] = [];
  private backgroundJobs: BackgroundJob[] = [];
  private refreshJobs: RefreshJobRecord[] = [];
  private enterpriseAuditLogs: EnterpriseAuditLog[] = [];

  private initialized: boolean = false;
  private readonly initialization: Promise<void>;

  private constructor() {
    this.initialization = this.initFromStorage();
  }

  public whenReady(): Promise<void> {
    return this.initialization;
  }

  public static getInstance(): EnterprisePlatformService {
    if (!EnterprisePlatformService.instance) {
      EnterprisePlatformService.instance = new EnterprisePlatformService();
    }
    return EnterprisePlatformService.instance;
  }

  private async initFromStorage(): Promise<void> {
    if (this.initialized) return;
    try {
      const savedOrg = await retrieveItem<EnterpriseOrganization>('local_v2_org');
      if (savedOrg) this.org = savedOrg;

      const savedWs = await retrieveItem<EnterpriseWorkspaceEntity[]>('local_v2_workspaces');
      if (savedWs && savedWs.length > 0) this.workspaces = savedWs;

      const savedUsers = await retrieveItem<EnterpriseUser[]>('local_v2_users');
      if (savedUsers && savedUsers.length > 0) this.users = savedUsers;

      const savedActiveWs = await retrieveItem<string>('local_v2_active_ws');
      if (savedActiveWs) this.currentWorkspaceId = savedActiveWs;

      const savedNotifs = await retrieveItem<EnterpriseNotification[]>('local_v2_notifications');
      if (savedNotifs) this.notifications = savedNotifs;

      const savedBookmarks = await retrieveItem<SavedInsightBookmark[]>('local_v2_bookmarks');
      if (savedBookmarks) this.bookmarks = savedBookmarks;

      const savedWebhooks = await retrieveItem<EnterpriseWebhook[]>('local_v2_webhooks');
      if (savedWebhooks) this.webhooks = savedWebhooks;

      const savedJobs = await retrieveItem<BackgroundJob[]>('local_v2_bg_jobs');
      if (savedJobs) this.backgroundJobs = savedJobs;

      this.initialized = true;
    } catch {
      this.initialized = true;
    }
  }

  // --- Multi-Tenant Context Accessors ---

  public getOrganization(): EnterpriseOrganization {
    return this.org;
  }

  public getWorkspaces(): EnterpriseWorkspaceEntity[] {
    return [...this.workspaces];
  }

  public getCurrentWorkspace(): EnterpriseWorkspaceEntity {
    return (
      this.workspaces.find((w) => w.id === this.currentWorkspaceId) ||
      this.workspaces[0]
    );
  }

  public setCurrentWorkspaceId(wsId: string): void {
    if (this.workspaces.some((w) => w.id === wsId)) {
      this.currentWorkspaceId = wsId;
      persistItem('local_v2_active_ws', wsId);
      this.recordAuditLog('SWITCH_WORKSPACE', 'WORKSPACE', wsId, `Switched context to ${wsId}`);
    }
  }

  public getCurrentUser(): EnterpriseUser {
    return (
      this.users.find((u) => u.id === this.currentUserId) || this.users[0]
    );
  }

  public setCurrentUserId(userId: string): void {
    if (this.users.some((u) => u.id === userId)) {
      this.currentUserId = userId;
      this.recordAuditLog('SWITCH_USER', 'USER', userId, `Simulated active user switch to ${userId}`);
    }
  }

  public getUsers(): EnterpriseUser[] {
    return [...this.users];
  }

  public getInvitations(): EnterpriseMembershipInvitation[] {
    return [...this.invitations];
  }

  public getNotifications(): EnterpriseNotification[] {
    return [...this.notifications];
  }

  public getBookmarks(): SavedInsightBookmark[] {
    return [...this.bookmarks];
  }

  public getWebhooks(): EnterpriseWebhook[] {
    return [...this.webhooks];
  }

  public getBackgroundJobs(): BackgroundJob[] {
    return [...this.backgroundJobs];
  }

  public getRefreshJobs(): RefreshJobRecord[] {
    return [...this.refreshJobs];
  }

  public getAuditLogs(): EnterpriseAuditLog[] {
    return [...this.enterpriseAuditLogs];
  }

  // --- Local preview mutations; these are not server-enforced tenant operations. ---

  public createWorkspace(name: string, description: string): EnterpriseWorkspaceEntity {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const newWs: EnterpriseWorkspaceEntity = {
      id: `ws-${Date.now().toString(36)}`,
      orgId: this.org.id,
      name,
      slug,
      description,
      createdAt: new Date().toISOString(),
      createdBy: this.currentUserId,
      datasetCount: 0,
      dashboardCount: 0,
      reportCount: 0,
      memberCount: 1,
    };
    this.workspaces.push(newWs);
    persistItem('local_v2_workspaces', this.workspaces);
    this.recordAuditLog('CREATE_WORKSPACE', 'WORKSPACE', newWs.id, `Created workspace ${name}`);
    return newWs;
  }

  public inviteUser(email: string, role: UserRole, workspaceId: string): EnterpriseMembershipInvitation {
    const invitation: EnterpriseMembershipInvitation = {
      id: `inv-${Date.now().toString(36)}`,
      orgId: this.org.id,
      workspaceId,
      email,
      role,
      invitedBy: this.getCurrentUser().name,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 14 * 86400000).toISOString(),
      token: `tok_sec_${Math.random().toString(36).substring(2)}`,
      status: 'PENDING',
    };
    this.invitations.unshift(invitation);
    this.recordAuditLog('INVITE_USER', 'MEMBERSHIP', invitation.id, `Invited ${email} with role ${role}`);
    return invitation;
  }

  public addBookmark(
    title: string,
    type: SavedInsightBookmark['type'],
    preview: string,
    targetTab: SavedInsightBookmark['targetTab'],
    payload: Record<string, any>
  ): SavedInsightBookmark {
    const bm: SavedInsightBookmark = {
      id: `bm-${Date.now().toString(36)}`,
      orgId: this.org.id,
      workspaceId: this.currentWorkspaceId,
      userId: this.currentUserId,
      title,
      type,
      preview,
      createdAt: new Date().toISOString(),
      targetTab,
      payload,
    };
    this.bookmarks.unshift(bm);
    persistItem('local_v2_bookmarks', this.bookmarks);
    this.recordAuditLog('CREATE_BOOKMARK', 'BOOKMARK', bm.id, `Bookmarked ${type}: ${title}`);
    return bm;
  }

  public removeBookmark(id: string): void {
    this.bookmarks = this.bookmarks.filter((b) => b.id !== id);
    persistItem('local_v2_bookmarks', this.bookmarks);
  }

  public markNotificationRead(id: string): void {
    this.notifications = this.notifications.map((n) =>
      n.id === id ? { ...n, read: true } : n
    );
    persistItem('local_v2_notifications', this.notifications);
  }

  public markAllNotificationsRead(): void {
    this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
    persistItem('local_v2_notifications', this.notifications);
  }

  public addNotification(
    category: EnterpriseNotification['category'],
    severity: EnterpriseNotification['severity'],
    title: string,
    message: string,
    linkTab?: EnterpriseNotification['linkTab']
  ): EnterpriseNotification {
    const notif: EnterpriseNotification = {
      id: `notif-${Date.now().toString(36)}`,
      orgId: this.org.id,
      workspaceId: this.currentWorkspaceId,
      category,
      severity,
      title,
      message,
      timestamp: 'Just now',
      read: false,
      linkTab,
    };
    this.notifications.unshift(notif);
    persistItem('local_v2_notifications', this.notifications);
    return notif;
  }

  public spawnBackgroundJob(
    jobType: BackgroundJob['jobType'],
    payload: Record<string, any>
  ): BackgroundJob {
    const job: BackgroundJob = {
      id: `job-${Date.now().toString(36)}`,
      orgId: this.org.id,
      workspaceId: this.currentWorkspaceId,
      jobType,
      status: 'queued',
      progressPct: 0,
      payload,
      createdAt: new Date().toISOString(),
      retryCount: 0,
      maxRetries: 3,
      cancellable: true,
    };
    this.backgroundJobs.unshift(job);
    persistItem('local_v2_bg_jobs', this.backgroundJobs);
    return job;
  }

  public cancelBackgroundJob(jobId: string): void {
    const job = this.backgroundJobs.find((j) => j.id === jobId);
    if (job && (job.status === 'running' || job.status === 'queued')) {
      job.status = 'cancelled';
      job.error = 'Cancelled by user request.';
      job.completedAt = new Date().toISOString();
      persistItem('local_v2_bg_jobs', this.backgroundJobs);
      this.recordAuditLog('CANCEL_JOB', 'JOB', jobId, `Cancelled background task ${jobId}`);
    }
  }

  public recordAuditLog(
    action: string,
    targetType: string,
    targetId: string,
    details: string,
    status: EnterpriseAuditLog['status'] = 'SUCCESS'
  ): void {
    const user = this.getCurrentUser();
    const entry: EnterpriseAuditLog = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      orgId: this.org.id,
      workspaceId: this.currentWorkspaceId,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action,
      targetType,
      targetId,
      details,
      ipAddress: 'Unavailable (browser-local)',
      category: 'GOVERNANCE',
      status,
      timestamp: new Date().toISOString(),
    };
    this.enterpriseAuditLogs.unshift(entry);
    if (this.enterpriseAuditLogs.length > 200) {
      this.enterpriseAuditLogs = this.enterpriseAuditLogs.slice(0, 200);
    }
  }

  // --- Backend Authorization Engine (Tenant & RBAC checks) ---

  public checkPermission(action: string, requiredRole: UserRole): boolean {
    const roleHierarchy: Record<UserRole, number> = {
      Owner: 5,
      Admin: 4,
      Editor: 3,
      Analyst: 2,
      Viewer: 1,
    };
    const user = this.getCurrentUser();
    const userLevel = roleHierarchy[user.role] || 1;
    const reqLevel = roleHierarchy[requiredRole] || 1;

    const allowed = userLevel >= reqLevel;
    if (!allowed) {
      this.recordAuditLog(
        'AUTHORIZATION_DENIED',
        'ACTION',
        action,
        `User ${user.email} (${user.role}) denied access to ${action} requiring ${requiredRole}`,
        'BLOCKED'
      );
    }
    return allowed;
  }
}

export const enterprisePlatform = EnterprisePlatformService.getInstance();
