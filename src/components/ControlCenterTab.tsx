import React, { useState } from 'react';
import {
  Shield,
  Building,
  Plus,
  X,
  Check,
} from 'lucide-react';
import { UserRole } from '../types';
import {
  WorkspaceMember,
  WorkspaceItem,
  AuditLogEntry,
  getDefaultMembers,
  getDefaultWorkspaces,
  getDefaultAuditLogs,
  ROLE_PERMISSIONS,
} from '../lib/rbacEngine';

interface ControlCenterTabProps {
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
}

export const ControlCenterTab: React.FC<ControlCenterTabProps> = ({
  currentRole,
  onRoleChange,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'workspaces' | 'rbac' | 'audit'>('rbac');
  const [members, setMembers] = useState<WorkspaceMember[]>(getDefaultMembers());
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>(getDefaultWorkspaces());
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(getDefaultAuditLogs());
  const [showAddMember, setShowAddMember] = useState(false);

  const [newMember, setNewMember] = useState<{
    name: string;
    email: string;
    role: UserRole;
  }>({
    name: '',
    email: '',
    role: 'Analyst',
  });

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMember.name || !newMember.email) return;

    const created: WorkspaceMember = {
      id: `usr-${Date.now().toString(36)}`,
      name: newMember.name,
      email: newMember.email,
      role: newMember.role,
      joinedAt: new Date().toISOString().split('T')[0],
    };

    setMembers([...members, created]);
    setAuditLogs([
      {
        id: `aud-${Date.now()}`,
        userName: 'Local User (preview)',
        action: 'INVITED_MEMBER',
        targetObject: newMember.email,
        timestamp: new Date().toISOString(),
        details: `Preview-only role assignment (${newMember.role}); no server access was granted.`,
      },
      ...auditLogs,
    ]);
    setShowAddMember(false);
  };

  const handleUpdateMemberRole = (id: string, role: UserRole) => {
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, role } : m)));
    setAuditLogs([
      {
        id: `aud-${Date.now()}`,
        userName: 'Local User (preview)',
        action: 'ROLE_MODIFIED',
        targetObject: `User: ${id} -> ${role}`,
        timestamp: new Date().toISOString(),
      },
      ...auditLogs,
    ]);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Phase 13 / Governance &amp; Security ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Local Workspace &amp; Role Preview
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              The role selector changes the interface preview only. No server-side users, tenant isolation, permissions, or immutable audit logging are configured.
            </p>
          </div>

          {/* Perspective Switcher */}
          <div className="flex items-center space-x-2 bg-[#f8f7f4] border border-[#1a1a1a] p-2 text-xs font-mono-space">
            <Shield className="w-4 h-4 text-[#1a1a1a]" />
            <span className="font-bold text-[#1a1a1a]">Preview Role:</span>
            <select
              value={currentRole}
              onChange={(e) => onRoleChange(e.target.value as UserRole)}
              className="bg-white border border-[#1a1a1a] font-bold px-2 py-1 text-[#248a3d]"
            >
              <option value="Viewer">Viewer</option>
              <option value="Analyst">Analyst</option>
              <option value="Editor">Editor</option>
              <option value="Admin">Admin</option>
              <option value="Owner">Owner</option>
            </select>
          </div>
        </div>

        {/* Sub Tabs */}
        <div className="flex items-center space-x-6 mt-4 border-b border-[#e2e1de] text-xs font-mono-space">
          <button
            onClick={() => setActiveSubTab('rbac')}
            className={`pb-3 font-bold border-b-2 cursor-pointer transition-colors flex items-center space-x-1.5 ${
              activeSubTab === 'rbac'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <span>Team &amp; Role Assignments</span>
            <span className="px-1.5 py-0.2 bg-[#f4f2ee] text-[10px] border border-[#e2e1de]">
              {members.length}
            </span>
          </button>
          <button
            onClick={() => setActiveSubTab('workspaces')}
            className={`pb-3 font-bold border-b-2 cursor-pointer transition-colors flex items-center space-x-1.5 ${
              activeSubTab === 'workspaces'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <span>Workspace Tenants</span>
            <span className="px-1.5 py-0.2 bg-[#f4f2ee] text-[10px] border border-[#e2e1de]">
              {workspaces.length}
            </span>
          </button>
          <button
            onClick={() => setActiveSubTab('audit')}
            className={`pb-3 font-bold border-b-2 cursor-pointer transition-colors flex items-center space-x-1.5 ${
              activeSubTab === 'audit'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <span>Local Activity Log</span>
            <span className="px-1.5 py-0.2 bg-[#f4f2ee] text-[10px] border border-[#e2e1de]">
              {auditLogs.length}
            </span>
          </button>
        </div>
      </div>

      <div role="note" className="border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 font-mono-space">
        Changes on this screen are local previews. They do not invite accounts, enforce roles, or create server audit records.
      </div>

      {/* VIEW 1: Team & Role Permissions Matrix */}
      {activeSubTab === 'rbac' && (
        <div className="space-y-6">
          {/* Permissions Matrix */}
          <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <div>
                <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
                  Enterprise RBAC Entitlement Matrix
                </h3>
                <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
                  Principle of least privilege enforced across visualization, modeling, and administrative operations.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono-space border-collapse">
                <thead>
                  <tr className="border-b border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a]">
                    <th className="p-3 font-bold uppercase tracking-wider">Functional Capability</th>
                    <th className="p-3 font-bold uppercase tracking-wider text-center">Viewer</th>
                    <th className="p-3 font-bold uppercase tracking-wider text-center">Analyst</th>
                    <th className="p-3 font-bold uppercase tracking-wider text-center">Editor</th>
                    <th className="p-3 font-bold uppercase tracking-wider text-center">Admin</th>
                    <th className="p-3 font-bold uppercase tracking-wider text-center">Owner</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2e1de]">
                  <tr>
                    <td className="p-3 font-bold">View Governed Dashboards &amp; Export Charts</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-bold">Ad-Hoc Querying, Root-Cause &amp; What-If Simulation</td>
                    <td className="p-3 text-center text-[#1a1a1a]/30">&mdash;</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-bold">Build Semantic Models &amp; Publish New Metrics</td>
                    <td className="p-3 text-center text-[#1a1a1a]/30">&mdash;</td>
                    <td className="p-3 text-center text-[#1a1a1a]/30">&mdash;</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                    <td className="p-3 text-center text-[#248a3d] font-bold">✓</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-bold">Configure Connectors, Scheduled Refresh &amp; Manage RBAC</td>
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

          {/* Member List */}
          <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <div>
                <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
                  Workspace Members &amp; Access Grants
                </h3>
                <span className="text-xs text-[#1a1a1a]/60 font-mono-space">
                  {members.length} active enterprise directory accounts
                </span>
              </div>
              <button
                onClick={() => setShowAddMember(true)}
                className="btn-outline text-xs flex items-center space-x-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Invite Member</span>
              </button>
            </div>

            <div className="divide-y divide-[#e2e1de]">
              {members.map((member) => (
                <div key={member.id} className="py-3 flex items-center justify-between font-mono-space text-xs">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-full bg-[#1a1a1a] text-white flex items-center justify-center font-bold text-xs">
                      {member.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-bold text-[#1a1a1a]">{member.name}</div>
                      <span className="text-[11px] text-[#1a1a1a]/60">{member.email}</span>
                    </div>
                  </div>

                  <div className="flex items-center space-x-4">
                    <span className="text-[11px] text-[#1a1a1a]/40">Joined {member.joinedAt}</span>
                    <select
                      value={member.role}
                      onChange={(e) => handleUpdateMemberRole(member.id, e.target.value as UserRole)}
                      className="border border-[#1a1a1a] bg-white p-1 font-bold text-xs"
                    >
                      <option value="Viewer">Viewer</option>
                      <option value="Analyst">Analyst</option>
                      <option value="Editor">Editor</option>
                      <option value="Admin">Admin</option>
                      <option value="Owner">Owner</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: Workspaces */}
      {activeSubTab === 'workspaces' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {workspaces.map((ws) => (
            <div key={ws.id} className="bg-white border border-[#1a1a1a] p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
                <div className="flex items-center space-x-2">
                  <Building className="w-4 h-4 text-[#1a1a1a]" />
                  <span className="font-mono-space text-sm font-bold text-[#1a1a1a]">{ws.name}</span>
                </div>
                <span className="tag text-[10px] bg-[#248a3d]/10 text-[#248a3d] border-[#248a3d]">
                  Active Tenant
                </span>
              </div>

              <p className="text-xs font-mono-space text-[#1a1a1a]/70 min-h-[36px]">
                {ws.organization}
              </p>

              <div className="pt-3 border-t border-[#e2e1de] space-y-1 text-xs font-mono-space">
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Active Role:</span>
                  <span className="font-bold text-[#1a1a1a]">{ws.activeRole}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Datasets:</span>
                  <span className="text-[#1a1a1a]">{ws.datasetCount} Bound</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Dashboards:</span>
                  <span className="text-[#1a1a1a]">{ws.dashboardCount} Published</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Active Alerts:</span>
                  <span className="text-[#1a1a1a]">{ws.alertCount} Monitored</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 3: Audit Logs */}
      {activeSubTab === 'audit' && (
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
            <div>
              <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
                Security &amp; Operational Audit Trail
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
                Append-only ledger of administrative events, role changes, and data export operations.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-space border-collapse">
              <thead>
                <tr className="border-b border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a]">
                  <th className="p-3 font-bold uppercase tracking-wider">Timestamp</th>
                  <th className="p-3 font-bold uppercase tracking-wider">Operator</th>
                  <th className="p-3 font-bold uppercase tracking-wider">Event Action</th>
                  <th className="p-3 font-bold uppercase tracking-wider">Target Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e1de]">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#fcfbf9]">
                    <td className="p-3 text-[#1a1a1a]/60">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="p-3 font-bold text-[#1a1a1a]">{log.userName}</td>
                    <td className="p-3">
                      <span className="tag text-[10px] bg-[#f8f7f4] border-[#1a1a1a]">
                        {log.action}
                      </span>
                    </td>
                    <td className="p-3 font-mono-space text-[#1a1a1a]">{log.targetObject}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Invite Member */}
      {showAddMember && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <h3 className="font-mono-space font-bold text-sm text-[#1a1a1a]">
                Invite Workspace Member
              </h3>
              <button
                onClick={() => setShowAddMember(false)}
                className="text-[#1a1a1a]/60 hover:text-[#1a1a1a]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddMember} className="space-y-4 text-xs font-mono-space">
              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Full Name</label>
                <input
                  type="text"
                  required
                  value={newMember.name}
                  onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                  placeholder="e.g. Elena Rostova"
                />
              </div>

              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Email Address</label>
                <input
                  type="email"
                  required
                  value={newMember.email}
                  onChange={(e) => setNewMember({ ...newMember, email: e.target.value })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                  placeholder="elena@enterprise.corp"
                />
              </div>

              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Role Assignment</label>
                <select
                  value={newMember.role}
                  onChange={(e) => setNewMember({ ...newMember, role: e.target.value as UserRole })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                >
                  <option value="Viewer">Viewer (Read-only)</option>
                  <option value="Analyst">Analyst (Ad-hoc query &amp; RCA)</option>
                  <option value="Editor">Editor (Model &amp; Metric Builder)</option>
                  <option value="Admin">Admin (Workspace &amp; Connectors)</option>
                  <option value="Owner">Owner (Full Governance)</option>
                </select>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-[#e2e1de]">
                <button
                  type="button"
                  onClick={() => setShowAddMember(false)}
                  className="btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-black"
                >
                  Send Invitation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
