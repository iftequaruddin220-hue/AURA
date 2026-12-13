import React, { useState, useEffect, useCallback } from 'react';
import {
  Building,
  Users,
  Shield,
  Layers,
  Activity,
  Cpu,
  FileCheck,
  CheckCircle2,
  Play,
  X,
  Search,
  Lock,
  Plus,
  Copy,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { UserRole } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { getJson, postJson } from '../lib/apiClient';

interface AdministrationTabProps {
  currentRole: UserRole;
  onRoleChange?: (role: UserRole) => void;
}

interface ServerJob {
  id: string;
  workspaceId: string;
  jobType: string;
  status: string;
  progressPct: number;
  resultJson?: { summary?: string; datasetsAudited?: number; totalRowsInspected?: number } | null;
  createdAt: string;
  completedAt?: string | null;
}

interface ServerInvitation {
  id: string;
  workspaceId: string;
  email: string;
  role: UserRole;
  status: string;
  expiresAt: string;
  usedAt?: string | null;
  createdAt: string;
}

interface ServerAuditLog {
  id: string;
  workspaceId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  status: string;
  createdAt: string;
}

interface ReadinessSnapshot {
  status: string;
  coreReady?: boolean;
  productionReady: boolean;
  blockerCodes?: string[];
  aiCapability?: 'AVAILABLE' | 'NOT_CONFIGURED';
  aiProviderConfigured: boolean;
  storageMode: string;
  authMode: string;
  jobMode: string;
  timestamp: string;
}

export const AdministrationTab: React.FC<AdministrationTabProps> = ({ currentRole }) => {
  const {
    isAuthenticated,
    profile,
    workspaces,
    activeWorkspaceId,
    setActiveWorkspaceId,
    getIdToken,
    signInWithGoogle,
    refreshProfile,
  } = useAuth();

  const [activeSection, setActiveSection] = useState<
    'workspaces' | 'rbac' | 'jobs' | 'audit' | 'readiness'
  >('workspaces');

  const [invitations, setInvitations] = useState<ServerInvitation[]>([]);
  const [jobs, setJobs] = useState<ServerJob[]>([]);
  const [auditLogs, setAuditLogs] = useState<ServerAuditLog[]>([]);
  const [readiness, setReadiness] = useState<ReadinessSnapshot | null>(null);

  const [showNewWorkspaceModal, setShowNewWorkspaceModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsDesc, setNewWsDesc] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'Viewer' | 'Analyst' | 'Editor' | 'Admin'>('Analyst');
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [redeemTokenInput, setRedeemTokenInput] = useState('');
  const [copiedToken, setCopiedToken] = useState(false);
  const [auditFilter, setAuditFilter] = useState('');
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const effectiveRole: UserRole = profile?.role || currentRole;

  const loadWorkspaceAdminData = useCallback(async () => {
    try {
      const readyResp = await fetch('/api/ready', { headers: { Accept: 'application/json' } });
      const readyBody = await readyResp.json().catch(() => null);
      if (readyBody) setReadiness(readyBody);
    } catch {
      // ignore readiness fetch errors
    }

    if (!isAuthenticated) {
      setInvitations([]);
      setJobs([]);
      setAuditLogs([]);
      return;
    }

    const token = await getIdToken();
    if (!token) return;

    const wsQuery = activeWorkspaceId ? `?workspaceId=${encodeURIComponent(activeWorkspaceId)}` : '';
    const [invRes, jobRes, logRes] = await Promise.allSettled([
      getJson<{ invitations: ServerInvitation[] }>(`/api/v1/invitations${wsQuery}`, { token }),
      getJson<{ jobs: ServerJob[] }>('/api/v1/jobs', { token }),
      getJson<{ auditLogs: ServerAuditLog[] }>(`/api/v1/audit-logs${wsQuery}`, { token }),
    ]);
    setInvitations(invRes.status === 'fulfilled' ? invRes.value.invitations || [] : []);
    setJobs(jobRes.status === 'fulfilled' ? jobRes.value.jobs || [] : []);
    setAuditLogs(logRes.status === 'fulfilled' ? logRes.value.auditLogs || [] : []);
  }, [isAuthenticated, getIdToken, activeWorkspaceId]);

  useEffect(() => {
    void loadWorkspaceAdminData();
  }, [loadWorkspaceAdminData]);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim() || !isAuthenticated) return;
    const token = await getIdToken();
    if (!token) return;

    setBusy(true);
    setStatusMessage(null);
    try {
      await postJson(
        '/api/v1/workspaces',
        { name: newWsName.trim(), description: newWsDesc.trim() },
        { token }
      );
      await refreshProfile();
      await loadWorkspaceAdminData();
      setShowNewWorkspaceModal(false);
      setNewWsName('');
      setNewWsDesc('');
      setStatusMessage({ type: 'success', text: 'Created tenant workspace in PostgreSQL.' });
    } catch (error) {
      setStatusMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to create workspace.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !isAuthenticated) return;
    const token = await getIdToken();
    if (!token) return;

    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await postJson<{ invitation: ServerInvitation; oneTimeToken: string }>(
        '/api/v1/invitations',
        {
          workspaceId: activeWorkspaceId || undefined,
          email: inviteEmail.trim(),
          role: inviteRole,
        },
        { token }
      );
      setIssuedToken(res.oneTimeToken);
      setShowInviteModal(false);
      setInviteEmail('');
      await loadWorkspaceAdminData();
      setStatusMessage({
        type: 'success',
        text: `Issued single-use hashed invitation for ${res.invitation.email}. Copy the token below — it is only shown once.`,
      });
    } catch (error) {
      setStatusMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to create invitation.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRedeemInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemTokenInput.trim() || !isAuthenticated) return;
    const token = await getIdToken();
    if (!token) return;

    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await postJson<{ workspaceId: string; role: string }>(
        '/api/v1/invitations/accept',
        { token: redeemTokenInput.trim() },
        { token }
      );
      setRedeemTokenInput('');
      await refreshProfile();
      await loadWorkspaceAdminData();
      setStatusMessage({
        type: 'success',
        text: `Joined workspace ${res.workspaceId} with server-enforced role ${res.role}.`,
      });
    } catch (error) {
      setStatusMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Could not redeem invitation token.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRunJob = async (jobType: 'DATASET_AUDIT' | 'BASELINE_SNAPSHOT' | 'SCHEMA_VALIDATION') => {
    if (!isAuthenticated) return;
    const token = await getIdToken();
    if (!token) return;

    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await postJson<{ job: ServerJob }>(
        '/api/v1/jobs',
        { workspaceId: activeWorkspaceId || undefined, jobType },
        { token }
      );
      await loadWorkspaceAdminData();
      setStatusMessage({
        type: 'success',
        text: res.job.resultJson?.summary || `Completed job ${res.job.id}.`,
      });
    } catch (error) {
      setStatusMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to execute job.',
      });
    } finally {
      setBusy(false);
    }
  };

  const filteredLogs = auditLogs.filter((l) => {
    if (!auditFilter) return true;
    const q = auditFilter.toLowerCase();
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorEmail.toLowerCase().includes(q) ||
      l.targetType.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Workspace Administration &amp; Access Control ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Workspaces, RBAC, Jobs &amp; Audit Trail
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Server-enforced workspace partitioning, hashed single-use invitations, PostgreSQL-backed analytical jobs, and server-recorded audit history.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            {isAuthenticated && profile ? (
              <>
                <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
                  Signed In: {profile.email}
                </span>
                <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
                  Verified Role: {effectiveRole}
                </span>
              </>
            ) : (
              <button onClick={signInWithGoogle} className="btn-black flex items-center space-x-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>Sign In with Google</span>
              </button>
            )}
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2 mt-6">
          {[
            { id: 'workspaces', label: `Workspaces (${workspaces.length})`, icon: Layers },
            { id: 'rbac', label: `RBAC & Invitations (${invitations.length})`, icon: Users },
            { id: 'jobs', label: `Analytical Jobs (${jobs.length})`, icon: Cpu },
            { id: 'audit', label: `Server Audit Trail (${auditLogs.length})`, icon: FileCheck },
            { id: 'readiness', label: 'Runtime Readiness', icon: Activity },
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

      {!isAuthenticated && (
        <div className="border border-amber-300 bg-amber-50 p-4 text-xs font-mono-space text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <strong>Browser-local session active.</strong> Sign in with Google to enable tenant-isolated PostgreSQL storage, workspace invitations, server-enforced RBAC, and persistent audit logs.
          </div>
          <button onClick={signInWithGoogle} className="btn-black shrink-0 text-xs">
            Sign In with Google
          </button>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className={`p-4 border text-xs font-mono-space flex items-center justify-between ${
            statusMessage.type === 'success'
              ? 'bg-[#248a3d]/10 border-[#248a3d] text-[#1a1a1a]'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button onClick={() => setStatusMessage(null)} className="underline font-bold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {issuedToken && (
        <div className="p-4 bg-[#f8f7f4] border-2 border-[#1a1a1a] space-y-2 text-xs font-mono-space">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#248a3d]">Single-Use Invitation Token (Shown Once)</span>
            <button
              onClick={() => {
                navigator.clipboard.writeText(issuedToken);
                setCopiedToken(true);
                setTimeout(() => setCopiedToken(false), 2000);
              }}
              className="btn-outline !py-1 text-xs flex items-center space-x-1"
            >
              {copiedToken ? <Check className="w-3 h-3 text-[#248a3d]" /> : <Copy className="w-3 h-3" />}
              <span>{copiedToken ? 'Copied' : 'Copy Token'}</span>
            </button>
          </div>
          <div className="p-2 bg-white border border-[#e2e1de] break-all select-all">{issuedToken}</div>
          <p className="text-[11px] text-[#1a1a1a]/60">
            Only the SHA-256 hash of this token is stored in PostgreSQL. Share it directly with the invited recipient; it expires in 7 days and can only be redeemed once by the matching email account.
          </p>
        </div>
      )}

      {/* SECTION 1: WORKSPACES */}
      {activeSection === 'workspaces' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
                Tenant Workspaces
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
                Every dataset, job, connector, and baseline is scoped to a workspace and verified on the server against your authenticated membership.
              </p>
            </div>
            {isAuthenticated && (
              <button
                onClick={() => setShowNewWorkspaceModal(true)}
                className="btn-black flex items-center space-x-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Workspace</span>
              </button>
            )}
          </div>

          {workspaces.length === 0 ? (
            <div className="bg-white border border-[#e2e1de] p-8 text-center text-xs font-mono-space text-[#1a1a1a]/60">
              {isAuthenticated
                ? 'No workspaces found yet. Create a workspace above to begin.'
                : 'Sign in with Google to view or create your tenant-isolated workspaces.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {workspaces.map((ws) => {
                const isCurrent = ws.id === activeWorkspaceId;
                return (
                  <div
                    key={ws.id}
                    className={`bg-white border p-6 space-y-4 ${
                      isCurrent ? 'border-2 border-[#1a1a1a] shadow-sm' : 'border-[#e2e1de]'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-2">
                          <Building className="w-4 h-4 text-[#1a1a1a]" />
                          <h4 className="font-serif-cormorant text-xl font-bold text-[#1a1a1a]">{ws.name}</h4>
                          {isCurrent && (
                            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#1a1a1a]/70 mt-1">{ws.description || 'Isolated analytical workspace'}</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#e2e1de] text-[11px] font-mono-space">
                      <span className="text-[#1a1a1a]/50">ID: {ws.id}</span>
                      {!isCurrent && (
                        <button
                          onClick={() => setActiveWorkspaceId(ws.id)}
                          className="btn-outline !py-1 text-xs"
                        >
                          Switch Active Workspace
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: RBAC & INVITATIONS */}
      {activeSection === 'rbac' && (
        <div className="space-y-6">
          {/* Entitlement Matrix */}
          <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
            <div className="pb-3 border-b border-[#e2e1de]">
              <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a] flex items-center space-x-2">
                <Shield className="w-4 h-4 text-[#248a3d]" />
                <span>Server-Enforced RBAC Entitlement Matrix</span>
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
                Roles are verified by the backend against your Firebase token and PostgreSQL workspace membership on every API call.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono-space border-collapse">
                <thead>
                  <tr className="border-b border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a]">
                    <th className="p-3 font-bold uppercase">Capability</th>
                    <th className="p-3 font-bold uppercase text-center">Viewer</th>
                    <th className="p-3 font-bold uppercase text-center">Analyst</th>
                    <th className="p-3 font-bold uppercase text-center">Editor</th>
                    <th className="p-3 font-bold uppercase text-center">Admin</th>
                    <th className="p-3 font-bold uppercase text-center">Owner</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2e1de]">
                  <tr>
                    <td className="p-3 font-bold">Read Workspace Datasets, Baselines &amp; Audit Logs</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-bold">Save Datasets, Capture Baselines, Run Jobs &amp; Probe Connectors</td>
                    <td className="p-3 text-center text-[#1a1a1a]/30">&mdash;</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-bold">Edit Semantic Models &amp; Shared Definitions</td>
                    <td className="p-3 text-center text-[#1a1a1a]/30">&mdash;</td>
                    <td className="p-3 text-center text-[#1a1a1a]/30">&mdash;</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-bold">Delete Datasets, Configure Connectors &amp; Issue Invitations</td>
                    <td className="p-3 text-center text-[#1a1a1a]/30">&mdash;</td>
                    <td className="p-3 text-center text-[#1a1a1a]/30">&mdash;</td>
                    <td className="p-3 text-center text-[#1a1a1a]/30">&mdash;</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Invitations Management */}
          <div className="bg-white border border-[#e2e1de] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e2e1de]">
              <div>
                <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
                  Single-Use Hashed Workspace Invitations
                </h3>
                <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
                  Generated with 256-bit cryptographic entropy; only SHA-256 digests are persisted.
                </p>
              </div>
              {isAuthenticated && (
                <button
                  onClick={() => setShowInviteModal(true)}
                  className="btn-black flex items-center space-x-1.5 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Issue Invitation</span>
                </button>
              )}
            </div>

            {isAuthenticated && (
              <form onSubmit={handleRedeemInvitation} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={redeemTokenInput}
                  onChange={(e) => setRedeemTokenInput(e.target.value)}
                  placeholder="Paste an invitation token to join another workspace..."
                  className="flex-1 px-3 py-2 bg-[#f8f7f4] border border-[#1a1a1a] text-xs font-mono-space"
                />
                <button type="submit" disabled={busy || !redeemTokenInput.trim()} className="btn-outline text-xs">
                  Redeem Token
                </button>
              </form>
            )}

            {invitations.length === 0 ? (
              <div className="p-6 text-center bg-[#fcfbf9] border border-dashed border-[#e2e1de] text-xs font-mono-space text-[#1a1a1a]/60">
                No workspace invitations issued yet.
              </div>
            ) : (
              <div className="divide-y divide-[#e2e1de] text-xs font-mono-space">
                {invitations.map((inv) => (
                  <div key={inv.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <strong className="text-[#1a1a1a]">{inv.email}</strong> &bull; Role: {inv.role}
                    </div>
                    <div className="flex items-center space-x-3">
                      <span className="text-[11px] text-[#1a1a1a]/60">
                        Expires {new Date(inv.expiresAt).toLocaleDateString()}
                      </span>
                      <span
                        className={`tag text-[10px] ${
                          inv.status === 'ACCEPTED'
                            ? 'border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10'
                            : 'border-amber-500 text-amber-800 bg-amber-50'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: ANALYTICAL JOBS */}
      {activeSection === 'jobs' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
                Database-Backed Analytical Jobs
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
                Runs synchronous inspection jobs against persisted workspace datasets and records job state in PostgreSQL.
              </p>
            </div>
            {isAuthenticated && (
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => handleRunJob('DATASET_AUDIT')}
                  disabled={busy}
                  className="btn-black !py-1.5 text-xs flex items-center space-x-1"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Run Workspace Dataset Audit</span>
                </button>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#e2e1de] overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-space">
              <thead className="bg-[#f8f7f4] border-b border-[#e2e1de] uppercase text-[11px] text-[#1a1a1a]/70">
                <tr>
                  <th className="p-3">Job ID</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Result Summary</th>
                  <th className="p-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e1de]">
                {jobs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-[#1a1a1a]/50">
                      {isAuthenticated
                        ? 'No analytical jobs recorded in this workspace yet.'
                        : 'Sign in with Google to view or run PostgreSQL-backed jobs.'}
                    </td>
                  </tr>
                ) : (
                  jobs.map((j) => (
                    <tr key={j.id} className="hover:bg-[#f8f7f4]">
                      <td className="p-3 font-bold text-[#1a1a1a]">{j.id}</td>
                      <td className="p-3">{j.jobType}</td>
                      <td className="p-3">
                        <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">{j.status}</span>
                      </td>
                      <td className="p-3 text-[#1a1a1a]/80">{j.resultJson?.summary || 'Completed'}</td>
                      <td className="p-3 text-[#1a1a1a]/60 whitespace-nowrap">
                        {new Date(j.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 4: SERVER AUDIT TRAIL */}
      {activeSection === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
                Server Audit Trail
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
                PostgreSQL-persisted ledger of workspace mutations, dataset writes, connector probes, and blocked cross-tenant attempts.
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#1a1a1a]/40" />
              <input
                type="text"
                placeholder="Filter audit trail..."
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
                      {isAuthenticated ? 'No matching audit records found.' : 'Sign in to view workspace audit logs.'}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#f8f7f4]">
                      <td className="p-3 text-[#1a1a1a]/60 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="p-3 font-bold text-[#1a1a1a]">
                        {log.actorEmail} ({log.actorRole})
                      </td>
                      <td className="p-3 font-bold text-[#248a3d]">{log.action}</td>
                      <td className="p-3 text-[#1a1a1a]/70">
                        {log.targetType}:{log.targetId}
                      </td>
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

      {/* SECTION 5: RUNTIME READINESS (Honest /api/ready Reflection) */}
      {activeSection === 'readiness' && (
        <div className="space-y-6">
          <div>
            <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a]">
              Server Readiness &amp; Configuration
            </h3>
            <p className="text-xs text-[#1a1a1a]/60 font-mono-space">
              Live status reported directly by <code>/api/ready</code> without hardcoded overrides.
            </p>
          </div>

          {readiness ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-mono-space">
                <div className="bg-white border border-[#e2e1de] p-5 space-y-2">
                  <div className="text-[#1a1a1a]/60 uppercase text-[10px]">Authentication</div>
                  <div className="font-bold text-[#1a1a1a]">{readiness.authMode}</div>
                </div>
                <div className="bg-white border border-[#e2e1de] p-5 space-y-2">
                  <div className="text-[#1a1a1a]/60 uppercase text-[10px]">Persistence Authority</div>
                  <div className="font-bold text-[#1a1a1a]">{readiness.storageMode}</div>
                </div>
                <div className="bg-white border border-[#e2e1de] p-5 space-y-2">
                  <div className="text-[#1a1a1a]/60 uppercase text-[10px]">Job Runtime</div>
                  <div className="font-bold text-[#1a1a1a]">{readiness.jobMode}</div>
                </div>
                <div className="bg-white border border-[#e2e1de] p-5 space-y-2">
                  <div className="text-[#1a1a1a]/60 uppercase text-[10px]">AI Synthesis</div>
                  <div className="font-bold text-[#1a1a1a]">
                    {readiness.aiProviderConfigured
                      ? 'Configured (Server-Side)'
                      : 'Not Configured (Deterministic Only)'}
                  </div>
                </div>
              </div>

              {(readiness.blockerCodes?.length ?? 0) > 0 ? (
                <div className="p-4 bg-amber-50 border border-amber-300 text-xs font-mono-space text-amber-950 space-y-2">
                  <div className="font-bold flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700" />
                    <span>Remaining Readiness Blockers ({readiness.blockerCodes?.length ?? 0})</span>
                  </div>
                  {(readiness.blockerCodes ?? []).map((code, idx) => (
                    <div key={idx}>&bull; {code}</div>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-[#248a3d]/10 border border-[#248a3d] text-xs font-mono-space text-[#1a1a1a] flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-[#248a3d]" />
                  <span>All configured runtime readiness checks passed.</span>
                </div>
              )}
            </>
          ) : (
            <div className="bg-white border border-[#e2e1de] p-6 text-xs font-mono-space text-[#1a1a1a]/60">
              Loading server readiness snapshot...
            </div>
          )}
        </div>
      )}

      {/* MODAL: CREATE WORKSPACE */}
      {showNewWorkspaceModal && (
        <div className="fixed inset-0 z-50 bg-[#1a1a1a]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-md w-full p-6 shadow-xl relative">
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
                  placeholder="e.g. Finance & Revenue Analytics"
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
                  placeholder="Scope of datasets and team access"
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
                <button type="submit" disabled={busy} className="btn-black !py-1.5 text-xs">
                  {busy ? 'Creating...' : 'Create Workspace'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: INVITE USER */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-[#1a1a1a]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-md w-full p-6 shadow-xl relative">
            <button
              onClick={() => setShowInviteModal(false)}
              className="absolute top-4 right-4 text-[#1a1a1a]/60 hover:text-[#1a1a1a] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="meta text-[#248a3d] font-bold mb-1">[ Cryptographic Single-Use Invitation ]</div>
            <h3 className="font-serif-cormorant text-2xl font-bold text-[#1a1a1a] mb-4">
              Invite Team Member
            </h3>
            <form onSubmit={handleCreateInvitation} className="space-y-4">
              <div>
                <label className="block text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                  Recipient Email
                </label>
                <input
                  type="email"
                  required
                  placeholder="colleague@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#1a1a1a] text-xs font-mono-space"
                />
              </div>
              <div>
                <label className="block text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                  Workspace Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white border border-[#1a1a1a] text-xs font-mono-space"
                >
                  <option value="Viewer">Viewer (Read-Only)</option>
                  <option value="Analyst">Analyst (Datasets, Baselines &amp; Jobs)</option>
                  <option value="Editor">Editor (Models &amp; Metrics)</option>
                  <option value="Admin">Admin (Connectors, Invitations &amp; Deletion)</option>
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
                <button type="submit" disabled={busy} className="btn-black !py-1.5 text-xs">
                  {busy ? 'Issuing...' : 'Generate Hashed Token'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
