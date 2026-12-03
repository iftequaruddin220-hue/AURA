import { AuraWorkspace, AuraUser, UserRole } from '../types';

export interface WorkspaceMember {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  joinedAt: string;
  avatarUrl?: string;
}

export type WorkspaceItem = AuraWorkspace;

export interface AuditLogEntry {
  id: string;
  userName: string;
  action: string;
  targetObject: string;
  timestamp: string;
  details?: string;
}

export interface RolePermissions {
  canEditModel: boolean;
  canCreateMetrics: boolean;
  canConfigureConnectors: boolean;
  canManageAlerts: boolean;
  canExportData: boolean;
  canDeleteAssets: boolean;
  canTriggerRefresh: boolean;
}

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  Owner: {
    canEditModel: true,
    canCreateMetrics: true,
    canConfigureConnectors: true,
    canManageAlerts: true,
    canExportData: true,
    canDeleteAssets: true,
    canTriggerRefresh: true,
  },
  Admin: {
    canEditModel: true,
    canCreateMetrics: true,
    canConfigureConnectors: true,
    canManageAlerts: true,
    canExportData: true,
    canDeleteAssets: true,
    canTriggerRefresh: true,
  },
  Editor: {
    canEditModel: true,
    canCreateMetrics: true,
    canConfigureConnectors: false,
    canManageAlerts: true,
    canExportData: true,
    canDeleteAssets: false,
    canTriggerRefresh: true,
  },
  Analyst: {
    canEditModel: false,
    canCreateMetrics: true,
    canConfigureConnectors: false,
    canManageAlerts: false,
    canExportData: true,
    canDeleteAssets: false,
    canTriggerRefresh: false,
  },
  Viewer: {
    canEditModel: false,
    canCreateMetrics: false,
    canConfigureConnectors: false,
    canManageAlerts: false,
    canExportData: true,
    canDeleteAssets: false,
    canTriggerRefresh: false,
  },
};

export const DEFAULT_WORKSPACES: AuraWorkspace[] = [
  {
    id: 'ws-local-workspace',
    name: 'Local Workspace',
    organization: 'AURA Local Workspace',
    activeRole: 'Owner',
    datasetCount: 0,
    dashboardCount: 0,
    alertCount: 0,
  },
];

export const CURRENT_USER: AuraUser = {
  id: 'usr-local-user',
  name: 'Local User',
  email: 'local-user@browser.invalid',
  role: 'Owner',
};

export function getDefaultWorkspaces(): WorkspaceItem[] {
  return [...DEFAULT_WORKSPACES];
}

export function getDefaultMembers(): WorkspaceMember[] {
  return [];
}

export function getDefaultAuditLogs(): AuditLogEntry[] {
  return [];
}

export function getPermissionsForRole(role: UserRole): RolePermissions {
  return ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.Viewer;
}
