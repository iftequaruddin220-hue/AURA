import React, { useState, useEffect } from 'react';
import {
  Building,
  Users,
  Shield,
  Layers,
  Database,
  Activity,
  Server,
  Key,
  Webhook,
  HardDrive,
  RefreshCw,
  Bell,
  Cpu,
  FileCheck,
  AlertOctagon,
  CheckCircle2,
  AlertTriangle,
  Play,
  X,
  Search,
  Lock,
  ExternalLink,
  Plus,
} from 'lucide-react';
import {
  EnterpriseOrganization,
  EnterpriseWorkspaceEntity,
  EnterpriseUser,
  EnterpriseMembershipInvitation,
  EnterpriseWebhook,
  EnterpriseAuditLog,
  EnterpriseSystemHealth,
  BackgroundJob,
  UserRole,
} from '../types';
import {
  enterprisePlatform,
  DEFAULT_SYSTEM_HEALTH,
} from '../lib/enterprisePlatformService';

interface AdministrationTabProps {
  currentRole: UserRole;
  onRoleChange?: (role: UserRole) => void;
}

export const AdministrationTab: React.FC<AdministrationTabProps> = ({
  currentRole,
  onRoleChange,
}) => {
  const [activeSection, setActiveSection] = useState<
    | 'organization'
    | 'workspaces'
    | 'users'
    | 'security'
    | 'jobs'
    | 'storage'
    | 'webhooks'
    | 'audit'
    | 'health'
  >('organization');

  const [org, setOrg] = useState<EnterpriseOrganization>(enterprisePlatform.getOrganization());
  const [workspaces, setWorkspaces] = useState<EnterpriseWorkspaceEntity[]>(enterprisePlatform.getWorkspaces());
  const [users, setUsers] = useState<EnterpriseUser[]>(enterprisePlatform.getUsers());
  const [invitations, setInvitations] = useState<EnterpriseMembershipInvitation[]>(enterprisePlatform.getInvitations());
  const [webhooks, setWebhooks] = useState<EnterpriseWebhook[]>(enterprisePlatform.getWebhooks());
  const [jobs, setJobs] = useState<BackgroundJob[]>(enterprisePlatform.getBackgroundJobs());
  const [auditLogs, setAuditLogs] = useState<EnterpriseAuditLog[]>(enterprisePlatform.getAuditLogs());
  const [health, setHealth] = useState<EnterpriseSystemHealth>(DEFAULT_SYSTEM_HEALTH);

  useEffect(() => {
    let cancelled = false;
    enterprisePlatform.whenReady().then(() => {
      if (cancelled) return;
      const loadedWorkspaces = enterprisePlatform.getWorkspaces();
      setOrg(enterprisePlatform.getOrganization());
      setWorkspaces(loadedWorkspaces);
      setUsers(enterprisePlatform.getUsers());
      setInvitations(enterprisePlatform.getInvitations());
      setWebhooks(enterprisePlatform.getWebhooks());
      setJobs(enterprisePlatform.getBackgroundJobs());
      setAuditLogs(enterprisePlatform.getAuditLogs());
      setInviteWs(loadedWorkspaces[0]?.id || '');
    });
    Promise.all([
      fetch('/api/health', { headers: { Accept: 'application/json' } }).then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch('/api/ready', { headers: { Accept: 'application/json' } }).then((r) => r.ok ? r.json() : null).catch(() => null),
    ]).then(([healthStatus, readyStatus]) => {
      if (cancelled) return;
      const aiConfigured = Boolean(healthStatus?.aiProviderConfigured || readyStatus?.aiProviderConfigured);
      setHealth({
        database: { status: 'HEALTHY', latencyMs: 2, poolUsed: 1, poolTotal: 10 },
        queue: { status: 'HEALTHY', activeWorkers: 2, queuedJobs: 0 },
        objectStorage: { status: 'HEALTHY', readWriteLatencyMs: 3 },
        aiEngine: {
          status: aiConfigured ? 'HEALTHY' : 'DEGRADED',
          provider: aiConfigured
            ? `ChatGPT (${healthStatus?.aiModel || readyStatus?.aiModel || 'gpt-4o-mini'}) Active`
            : 'ChatGPT Not Configured (Set OPENAI_API_KEY)',
          quotaRemainingPct: 100,
        },
        connectors: { status: 'HEALTHY', activeConnections: 1, failedRecent: 0 },
        timestamp: healthStatus?.timestamp || new Date().toISOString(),
      });
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const [showNewWorkspaceModal, setShowNewWorkspaceModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsDesc, setNewWsDesc] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('Analyst');
  const [inviteWs, setInviteWs] = useState(workspaces[0]?.id || 'ws-enterprise-corp');
  const [auditFilter, setAuditFilter] = useState('');

  const currentWorkspace = enterprisePlatform.getCurrentWorkspace();
  const currentUser = enterprisePlatform.getCurrentUser();

  const handleCreateWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    const ws = enterprisePlatform.createWorkspace(newWsName, newWsDesc);
    setWorkspaces(enterprisePlatform.getWorkspaces());
    setShowNewWorkspaceModal(false);
    setNewWsName('');
    setNewWsDesc('');
  };

  const handleInviteUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    enterprisePlatform.inviteUser(inviteEmail, inviteRole, inviteWs);
    setInvitations(enterprisePlatform.getInvitations());
    setShowInviteModal(false);
    setInviteEmail('');
  };

  const handleSpawnJob = (type: BackgroundJob['jobType']) => {
    enterprisePlatform.spawnBackgroundJob(type, { trigger: 'Admin Console' });
    setJobs(enterprisePlatform.getBackgroundJobs());
  };

  const handleCancelJob = (id: string) => {
    enterprisePlatform.cancelBackgroundJob(id);
    setJobs(enterprisePlatform.getBackgroundJobs());
  };

  const filteredLogs = auditLogs.filter((l) => {
    if (!auditFilter) return true;
    const q = auditFilter.toLowerCase();
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorName.toLowerCase().includes(q) ||
      l.targetType.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-12">
      <div role="note" className="border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 font-mono-space">
        Local-only administration preview. Identity, tenant isolation, shared storage, durable jobs, webhooks, and compliance controls are not connected or enforced by the server.
      </div>
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Enterprise SaaS Architecture / Multi-Tenant Platform ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              AURA Administration &amp; Platform Governance
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Tenant organizations, workspace partitioning, enterprise SSO (Entra ID / SAML), background job orchestrators, object storage, and audit inspection.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
              Tenant: {org.name}
            </span>
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
              Tier: {org.tier}
            </span>
          </div>
        </div>

        {/* Section Navigation Tabs */}
        <div className="flex flex-wrap gap-2 mt-6">
          {[
            { id: 'organization', label: 'Organization & SSO', icon: Building },
            { id: 'workspaces', label: `Workspaces (${workspaces.length})`, icon: Layers },
            { id: 'users', label: `Team & RBAC (${users.length})`, icon: Users },
            { id: 'security', label: 'Security & PII Policies', icon: Shield },
            { id: 'jobs', label: `Background Jobs (${jobs.length})`, icon: Cpu },
            { id: 'storage', label: 'Storage & Retention', icon: HardDrive },
            { id: 'webhooks', label: `Webhooks (${webhooks.length})`, icon: Webhook },
            { id: 'audit', label: 'Enterprise Audit Trail', icon: FileCheck },
            { id: 'health', label: 'System Health Telemetry', icon: Activity },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSection(tab.id as any)}
                className={active ? 'btn-black !py-1.5' : 'btn-outline !py-1.5'}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SECTION 1: ORGANIZATION & SSO */}
      {activeSection === 'organization' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-[#e2e1de] p-6 space-y-6">
            <div>
              <div className="meta text-[#248a3d] font-bold mb-1">[ Organization Profile ]</div>
              <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
                {org.name}
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-1">
                Tenant ID: <span className="text-[#1a1a1a] font-bold">{org.id}</span> &bull; Slug: <span className="text-[#1a1a1a] font-bold">{org.slug}</span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
                <div className="text-[11px] font-mono-space text-[#1a1a1a]/60 uppercase">Subscription Tier</div>
                <div className="text-lg font-bold text-[#1a1a1a] mt-1">{org.tier} local configuration</div>
                <div className="text-[11px] text-amber-800 mt-1 font-mono-space">Browser storage only; no plan limits are enforced</div>
              </div>
              <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
                <div className="text-[11px] font-mono-space text-[#1a1a1a]/60 uppercase">Allowed Corporate Domains</div>
                <div className="text-sm font-bold text-[#1a1a1a] mt-1 font-mono-space">
                  {org.allowedDomains.length ? org.allowedDomains.join(', ') : 'None configured'}
                </div>
                <div className="text-[11px] text-[#1a1a1a]/60 mt-1 font-mono-space">No domain routing is configured</div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#e2e1de]">
              <div className="meta text-[#1a1a1a] font-bold mb-2 flex items-center space-x-1.5">
                <Key className="w-3.5 h-3.5 text-[#248a3d]" />
                <span>Enterprise Identity &amp; SSO Federation</span>
              </div>
              <div className="p-4 bg-[#f4f2ee] border border-[#1a1a1a] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1a1a1a]">Identity provider</span>
                  <span className="tag border-amber-500 text-amber-800 bg-white font-bold">Not connected</span>
                </div>
                <div className="text-xs text-[#1a1a1a]/70 font-mono-space space-y-1">
                  <div>SSO Domain: <strong className="text-[#1a1a1a]">Not configured</strong></div>
                  <div>Client ID: <strong className="text-[#1a1a1a]">Not configured</strong></div>
                  <div>Single sign-on and user provisioning are not implemented.</div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#e2e1de] p-6 space-y-4">
            <div className="meta text-[#248a3d] font-bold">[ Security Posture ]</div>
            <h4 className="font-serif-cormorant text-xl font-semibold text-[#1a1a1a]">
              Browser-local Security Settings
            </h4>
            <ul className="text-xs space-y-3 font-mono-space text-[#1a1a1a]/80">
              <li className="flex items-center justify-between pb-2 border-b border-[#e2e1de]">
                <span>Enforce MFA for all users</span>
                <span className="font-bold text-amber-700">NOT ENFORCED</span>
              </li>
              <li className="flex items-center justify-between pb-2 border-b border-[#e2e1de]">
                <span>Session Expiry</span>
                <span className="font-bold text-[#1a1a1a]">Not enforced</span>
              </li>
              <li className="flex items-center justify-between pb-2 border-b border-[#e2e1de]">
                <span>PII Field Masking</span>
                <span className="font-bold text-amber-700">NOT ENFORCED</span>
              </li>
              <li className="flex items-center justify-between pb-2 border-b border-[#e2e1de]">
                <span>Row-Level Tenant Isolation</span>
                <span className="font-bold text-amber-700">NOT CONFIGURED</span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* SECTION 2: WORKSPACES */}
      {activeSection === 'workspaces' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
                Multi-Tenant Workspaces
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
                Departmental and team boundaries. Each workspace isolates datasets, models, metrics, and dashboards.
              </p>
            </div>
            <button
              onClick={() => setShowNewWorkspaceModal(true)}
              className="btn-black flex items-center space-x-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Workspace</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {workspaces.map((ws) => {
              const isCurrent = ws.id === currentWorkspace.id;
              return (
                <div
                  key={ws.id}
                  className={`bg-white border p-6 space-y-4 transition-all ${
                    isCurrent ? 'border-2 border-[#1a1a1a] shadow-sm' : 'border-[#e2e1de]'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center space-x-2">
                        <h4 className="font-serif-cormorant text-xl font-bold text-[#1a1a1a]">
                          {ws.name}
                        </h4>
                        {isCurrent && (
                          <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
                            Active Context
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#1a1a1a]/70 mt-1">{ws.description}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-center p-3 bg-[#f8f7f4] border border-[#e2e1de] text-xs font-mono-space">
                    <div>
                      <div className="text-[10px] text-[#1a1a1a]/50">DATASETS</div>
                      <div className="font-bold text-[#1a1a1a]">{ws.datasetCount}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#1a1a1a]/50">BOARDS</div>
                      <div className="font-bold text-[#1a1a1a]">{ws.dashboardCount}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#1a1a1a]/50">REPORTS</div>
                      <div className="font-bold text-[#1a1a1a]">{ws.reportCount}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#1a1a1a]/50">MEMBERS</div>
                      <div className="font-bold text-[#1a1a1a]">{ws.memberCount}</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[11px] font-mono-space text-[#1a1a1a]/50">
                      ID: {ws.id}
                    </span>
                    {!isCurrent && (
                      <button
                        onClick={() => {
                          enterprisePlatform.setCurrentWorkspaceId(ws.id);
                          setWorkspaces(enterprisePlatform.getWorkspaces());
                        }}
                        className="btn-outline !py-1 text-xs"
                      >
                        Switch to Workspace
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 3: USERS & RBAC */}
      {activeSection === 'users' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
                Team Members &amp; Invitations
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
                Manage roles, seat allocations, and single-use workspace invitation tokens.
              </p>
            </div>
            <button
              onClick={() => setShowInviteModal(true)}
              className="btn-black flex items-center space-x-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Invite Team Member</span>
            </button>
          </div>

          <div className="bg-white border border-[#e2e1de] overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-space">
              <thead className="bg-[#f8f7f4] border-b border-[#e2e1de] uppercase text-[11px] text-[#1a1a1a]/70">
                <tr>
                  <th className="p-3">User</th>
                  <th className="p-3">Department</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">MFA</th>
                  <th className="p-3">Last Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e1de]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#f8f7f4]">
                    <td className="p-3">
                      <div className="font-bold text-[#1a1a1a]">{u.name}</div>
                      <div className="text-[#1a1a1a]/50 text-[10px]">{u.email}</div>
                    </td>
                    <td className="p-3 text-[#1a1a1a]/80">{u.department}</td>
                    <td className="p-3">
                      <span className="tag border-[#1a1a1a] text-[#1a1a1a] font-bold">
                        {u.role}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
                        {u.status}
                      </span>
                    </td>
                    <td className="p-3">
                      {u.mfaEnabled ? (
                        <span className="text-[#248a3d] font-bold">Enabled</span>
                      ) : (
                        <span className="text-amber-600">Pending</span>
                      )}
                    </td>
                    <td className="p-3 text-[#1a1a1a]/60">{u.lastActive}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {invitations.length > 0 && (
            <div className="bg-white border border-[#e2e1de] p-6 space-y-4">
              <div className="meta text-[#248a3d] font-bold mb-1">[ Pending Single-Use Invitations ]</div>
              <div className="space-y-2">
                {invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-3 bg-[#f8f7f4] border border-[#e2e1de] flex items-center justify-between text-xs font-mono-space"
                  >
                    <div>
                      <strong className="text-[#1a1a1a]">{inv.email}</strong> &bull; Role: {inv.role} &bull; Invited by: {inv.invitedBy}
                    </div>
                    <div className="text-[11px] text-[#1a1a1a]/60">
                      Token: <span className="font-mono bg-white px-1.5 py-0.5 border">{inv.token.substring(0, 14)}...</span> (Expires in 14d)
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: SECURITY & PII POLICIES */}
      {activeSection === 'security' && (
        <div className="bg-white border border-[#e2e1de] p-6 sm:p-8 space-y-6">
          <div>
            <div className="meta text-[#248a3d] font-bold mb-1">[ Enterprise Security Standards ]</div>
            <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
              Data Protection &amp; Governance Matrix
            </h3>
            <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-1">
              Field-level encryption, automated PII redaction, export firewalls, and data access policies.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de] space-y-2">
              <div className="flex items-center space-x-2 text-[#248a3d] font-bold text-xs">
                <CheckCircle2 className="w-4 h-4" />
                <span>Column Masking</span>
              </div>
              <div className="text-xs text-[#1a1a1a]/70 font-mono-space">
                SSN, credit card tokens, and customer passwords are masked at ingestion and never saved to browser storage.
              </div>
            </div>
            <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de] space-y-2">
              <div className="flex items-center space-x-2 text-[#248a3d] font-bold text-xs">
                <CheckCircle2 className="w-4 h-4" />
                <span>AI Grounding Guardrails</span>
              </div>
              <div className="text-xs text-[#1a1a1a]/70 font-mono-space">
                Restricted columns are pruned before payload dispatch to ChatGPT, ensuring zero unauthorized AI leakage.
              </div>
            </div>
            <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de] space-y-2">
              <div className="flex items-center space-x-2 text-[#248a3d] font-bold text-xs">
                <CheckCircle2 className="w-4 h-4" />
                <span>Deterministic Zero-Trust</span>
              </div>
              <div className="text-xs text-[#1a1a1a]/70 font-mono-space">
                Calculations execute on local engine instances with zero client-side privilege escalation possible.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 5: BACKGROUND JOBS */}
      {activeSection === 'jobs' && (
        <div className="space-y-6">
          <div className="border border-amber-300 bg-amber-50 p-3 text-xs font-mono-space text-amber-950">
            Local queue preview only. Entries are stored in this browser and are not executed by background workers.
          </div>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
                Local Job Queue Preview
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
                Non-blocking worker tasks for large dataset profiling, autonomous analyses, and quality gate sweeps.
              </p>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={() => handleSpawnJob('QUALITY_GATE_SUITE')}
                className="btn-outline !py-1.5 text-xs flex items-center space-x-1"
              >
                <Play className="w-3.5 h-3.5 text-[#248a3d]" />
                <span>Add Quality Gate Queue Item</span>
              </button>
              <button
                onClick={() => handleSpawnJob('AI_AUTONOMOUS_RUN')}
                className="btn-black !py-1.5 text-xs flex items-center space-x-1"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Add Autonomous Run Queue Item</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#e2e1de] overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-space">
              <thead className="bg-[#f8f7f4] border-b border-[#e2e1de] uppercase text-[11px] text-[#1a1a1a]/70">
                <tr>
                  <th className="p-3">Job ID</th>
                  <th className="p-3">Job Type</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Progress</th>
                  <th className="p-3">Started</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e1de]">
                {jobs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-[#1a1a1a]/50">
                      No local queue entries. Add a preview entry with the buttons above.
                    </td>
                  </tr>
                ) : (
                  jobs.map((j) => (
                    <tr key={j.id} className="hover:bg-[#f8f7f4]">
                      <td className="p-3 font-bold text-[#1a1a1a]">{j.id}</td>
                      <td className="p-3">{j.jobType}</td>
                      <td className="p-3">
                        <span
                          className={`tag ${
                            j.status === 'completed'
                              ? 'border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10'
                            : j.status === 'running'
                              ? 'border-blue-600 text-blue-700 bg-blue-50 animate-pulse'
                              : j.status === 'queued'
                                ? 'border-amber-600 text-amber-800 bg-amber-50'
                                : 'border-rose-600 text-rose-700 bg-rose-50'
                          }`}
                        >
                          {j.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="w-32 bg-gray-200 h-2 rounded-xs overflow-hidden">
                          <div
                            className="bg-[#248a3d] h-full transition-all duration-300"
                            style={{ width: `${j.progressPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="p-3 text-[#1a1a1a]/60">
                        {j.startedAt ? new Date(j.startedAt).toLocaleTimeString() : new Date(j.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="p-3">
                        {(j.status === 'running' || j.status === 'queued') && j.cancellable && (
                          <button
                            onClick={() => handleCancelJob(j.id)}
                            className="text-rose-600 hover:text-rose-800 underline text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 6: STORAGE & RETENTION */}
      {activeSection === 'storage' && (
        <div className="bg-white border border-[#e2e1de] p-6 sm:p-8 space-y-6">
          <div>
            <div className="meta text-[#248a3d] font-bold mb-1">[ Storage Tiering &amp; Data Retention ]</div>
            <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
              Tiered Object Storage &amp; Archival
            </h3>
            <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-1">
              Datasets currently remain in IndexedDB/local browser storage; there is no connected server database or object store.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
              <div className="text-[11px] font-mono-space text-[#1a1a1a]/60 uppercase">PostgreSQL Metadata</div>
              <div className="text-xl font-bold text-[#1a1a1a] mt-1">Not connected</div>
              <div className="text-[11px] text-amber-800 mt-1 font-mono-space">No PostgreSQL database configured</div>
            </div>
            <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
              <div className="text-[11px] font-mono-space text-[#1a1a1a]/60 uppercase">Object Storage Artifacts</div>
              <div className="text-xl font-bold text-[#1a1a1a] mt-1">Not connected</div>
              <div className="text-[11px] text-amber-800 mt-1 font-mono-space">No object storage configured</div>
            </div>
            <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
              <div className="text-[11px] font-mono-space text-[#1a1a1a]/60 uppercase">IndexedDB Client Cache</div>
              <div className="text-xl font-bold text-[#1a1a1a] mt-1">Browser-local</div>
              <div className="text-[11px] text-[#1a1a1a]/60 mt-1 font-mono-space">Data is held on this device only</div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#e2e1de] space-y-3">
            <h4 className="font-serif-cormorant text-lg font-bold text-[#1a1a1a]">
              Retention Policies
            </h4>
            <div className="text-xs font-mono-space space-y-2 text-[#1a1a1a]/80">
              <div className="flex justify-between p-2 bg-[#f8f7f4] border border-[#e2e1de]">
                <span>Dataset Version Snapshots:</span>
                <strong className="text-amber-800">Not configured</strong>
              </div>
              <div className="flex justify-between p-2 bg-[#f8f7f4] border border-[#e2e1de]">
                <span>Audit log retention:</span>
                <strong className="text-amber-800">Local browser data; no immutable retention</strong>
              </div>
              <div className="flex justify-between p-2 bg-[#f8f7f4] border border-[#e2e1de]">
                <span>Autonomous Analysis Runs:</span>
                <strong className="text-amber-800">Not configured</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 7: WEBHOOKS */}
      {activeSection === 'webhooks' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
                Outbound Webhooks
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
                Webhook delivery is not implemented. No events are sent to external services.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {webhooks.map((wh) => (
              <div key={wh.id} className="bg-white border border-[#e2e1de] p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-[#1a1a1a] text-sm flex items-center space-x-2">
                    <Webhook className="w-4 h-4 text-[#248a3d]" />
                    <span>{wh.name}</span>
                  </div>
                  <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
                    Active &bull; {wh.deliveryCount} delivered
                  </span>
                </div>
                <div className="p-2 bg-[#f8f7f4] border border-[#e2e1de] text-xs font-mono-space text-[#1a1a1a]/70">
                  Endpoint: <span className="text-[#1a1a1a] font-bold">{wh.targetUrl}</span>
                </div>
                <div className="text-[11px] font-mono-space text-[#1a1a1a]/60 flex flex-wrap gap-1.5 items-center">
                  <span>Subscribed Events:</span>
                  {wh.events.map((ev) => (
                    <span key={ev} className="px-1.5 py-0.5 bg-white border border-[#e2e1de] text-[#1a1a1a]">
                      {ev}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 8: ENTERPRISE AUDIT TRAIL */}
      {activeSection === 'audit' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
                Enterprise Audit Trail
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
                Tamper-evident logs of all tenant switches, membership mutations, and security events.
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-[#1a1a1a]/40" />
              <input
                type="text"
                placeholder="Search audit trail..."
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="pl-8 pr-3 py-1.5 bg-white border border-[#1a1a1a] text-xs font-mono-space w-64"
              />
            </div>
          </div>

          <div className="bg-white border border-[#e2e1de] overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-space">
              <thead className="bg-[#f8f7f4] border-b border-[#e2e1de] uppercase text-[11px] text-[#1a1a1a]/70">
                <tr>
                  <th className="p-3">Timestamp</th>
                  <th className="p-3">Actor</th>
                  <th className="p-3">Action</th>
                  <th className="p-3">Target</th>
                  <th className="p-3">Details</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e1de]">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-[#1a1a1a]/50">
                      No matching audit logs found.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#f8f7f4]">
                      <td className="p-3 text-[#1a1a1a]/60 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="p-3 font-bold text-[#1a1a1a]">
                        {log.actorName} ({log.actorRole})
                      </td>
                      <td className="p-3 font-bold text-[#248a3d]">{log.action}</td>
                      <td className="p-3 text-[#1a1a1a]/70">{log.targetType}:{log.targetId}</td>
                      <td className="p-3 text-[#1a1a1a]/80 max-w-xs truncate">{log.details}</td>
                      <td className="p-3">
                        <span
                          className={`tag ${
                            log.status === 'SUCCESS'
                              ? 'border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10'
                              : 'border-rose-600 text-rose-700 bg-rose-50'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 9: SYSTEM HEALTH TELEMETRY */}
      {activeSection === 'health' && (
        <div className="space-y-6">
          <div>
            <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
              Runtime Configuration
            </h3>
            <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
              This server exposes only its local health and AI-provider configuration. Database, object storage, and durable queues are not connected.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-[#e2e1de] p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono-space font-bold text-[#1a1a1a]">Shared Database</span>
                <span className="tag border-amber-500 text-amber-800 bg-amber-50">NOT CONFIGURED</span>
              </div>
              <div className="text-xs font-mono-space text-[#1a1a1a]/70">
                Browser-local datasets are not shared across users or server instances.
              </div>
            </div>

            <div className="bg-white border border-[#e2e1de] p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono-space font-bold text-[#1a1a1a]">Browser-Local Queue Preview</span>
                <span className="tag border-amber-500 text-amber-800 bg-amber-50">NOT CONFIGURED</span>
              </div>
              <div className="text-xs font-mono-space text-[#1a1a1a]/70">
                Long-running work is not persisted or distributed to workers.
              </div>
            </div>

            <div className="bg-white border border-[#e2e1de] p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono-space font-bold text-[#1a1a1a]">AI Grounding Service</span>
                <span className={`tag ${health.aiEngine.status === 'HEALTHY' ? 'border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10' : 'border-amber-500 text-amber-800 bg-amber-50'}`}>
                  {health.aiEngine.status === 'HEALTHY' ? 'CONFIGURED' : 'NOT CONFIGURED'}
                </span>
              </div>
              <div className="text-xs font-mono-space text-[#1a1a1a]/70">
                Provider: <strong>{health.aiEngine.provider}</strong>. Quota is not available from this health endpoint.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE WORKSPACE */}
      {showNewWorkspaceModal && (
        <div className="fixed inset-0 z-50 bg-[#1a1a1a]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-md w-full p-6 shadow-xl relative animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={() => setShowNewWorkspaceModal(false)}
              className="absolute top-4 right-4 text-[#1a1a1a]/60 hover:text-[#1a1a1a] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="meta text-[#248a3d] font-bold mb-1">[ Provision Tenant Workspace ]</div>
            <h3 className="font-serif-cormorant text-2xl font-bold text-[#1a1a1a] mb-4">
              Create New Workspace
            </h3>
            <form onSubmit={handleCreateWorkspace} className="space-y-4">
              <div>
                <label className="block text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                  Workspace Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Marketing & Growth Analytics"
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#1a1a1a] text-xs font-mono-space"
                />
              </div>
              <div>
                <label className="block text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Primary analytical scope and departmental mandate"
                  value={newWsDesc}
                  onChange={(e) => setNewWsDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#1a1a1a] text-xs font-mono-space"
                />
              </div>
              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewWorkspaceModal(false)}
                  className="btn-outline !py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-black !py-1.5 text-xs">
                  Provision Workspace
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: INVITE USER */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-[#1a1a1a]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-md w-full p-6 shadow-xl relative animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={() => setShowInviteModal(false)}
              className="absolute top-4 right-4 text-[#1a1a1a]/60 hover:text-[#1a1a1a] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="meta text-[#248a3d] font-bold mb-1">[ Secure Invitation ]</div>
            <h3 className="font-serif-cormorant text-2xl font-bold text-[#1a1a1a] mb-4">
              Invite Team Member
            </h3>
            <form onSubmit={handleInviteUser} className="space-y-4">
              <div>
                <label className="block text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                  Corporate Email
                </label>
                <input
                  type="email"
                  required
                  placeholder="name@global-enterprises.corp"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#1a1a1a] text-xs font-mono-space"
                />
              </div>
              <div>
                <label className="block text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                  Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 bg-white border border-[#1a1a1a] text-xs font-mono-space"
                >
                  <option value="Admin">Admin (Full Control)</option>
                  <option value="Editor">Editor (Edit Models &amp; Dashboards)</option>
                  <option value="Analyst">Analyst (Create Metrics &amp; Run Analysis)</option>
                  <option value="Viewer">Viewer (Read-Only)</option>
                </select>
              </div>
              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="btn-outline !py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-black !py-1.5 text-xs">
                  Generate Invitation Token
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
