import React, { useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lock,
  Eye,
  FileCheck,
  Terminal,
  Activity,
  History,
  Download,
} from 'lucide-react';
import { DatasetState } from '../types';

interface GovernanceTabProps {
  dataset: DatasetState;
}

export const GovernanceTab: React.FC<GovernanceTabProps> = ({ dataset }) => {
  const [activeSubTab, setActiveSubTab] = useState<'contracts' | 'pii' | 'tests' | 'rbac' | 'audit'>('contracts');
  const [selectedRole, setSelectedRole] = useState<'Admin' | 'Data Engineer' | 'Analyst' | 'Executive' | 'Viewer'>('Analyst');

  const contracts = dataset.dataContracts || [];
  const pii = dataset.piiFindings || [];
  const testResults = dataset.testSuiteResults || [];
  const auditLogs = dataset.systemAuditLogs || [];

  const permissionsMatrix: Record<string, string[]> = {
    Admin: ['Full Schema DDL', 'Raw Data Export', 'PII Unmasking', 'Policy Administration', 'DAX/SQL Synthesis'],
    'Data Engineer': ['Contract Enforcement', 'Transformation Pipeline', 'Star Schema Modeler', 'Test Runner'],
    Analyst: ['Semantic Metrics', 'Dashboard Filtering', 'Ask AURA Natural Language', 'DAX Export'],
    Executive: ['Executive Briefing', 'Dashboard View', 'Forecast Modeling', 'Presentation Export'],
    Viewer: ['Dashboard Read-Only', 'KPI Inspection'],
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Local Data Quality &amp; Privacy ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Data Contracts, PII Scanning &amp; Analysis Checks
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              These checks run in the browser. They do not provide server-side access control, certified compliance, or guaranteed AI accuracy.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
              Deterministic Checks Available
            </span>
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
              No Compliance Certification
            </span>
          </div>
        </div>

        {/* Sub-Navigation Buttons */}
        <div className="flex flex-wrap gap-2 mt-6">
          <button
            onClick={() => setActiveSubTab('contracts')}
            className={activeSubTab === 'contracts' ? 'btn-black !py-1.5' : 'btn-outline !py-1.5'}
          >
            <FileCheck className="w-3.5 h-3.5" />
            <span>Data Contracts ({contracts.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('pii')}
            className={activeSubTab === 'pii' ? 'btn-black !py-1.5' : 'btn-outline !py-1.5'}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>PII Audit ({pii.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('tests')}
            className={activeSubTab === 'tests' ? 'btn-black !py-1.5' : 'btn-outline !py-1.5'}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Test Suite ({testResults.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('rbac')}
            className={activeSubTab === 'rbac' ? 'btn-black !py-1.5' : 'btn-outline !py-1.5'}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>RBAC Simulation</span>
          </button>

          <button
            onClick={() => setActiveSubTab('audit')}
            className={activeSubTab === 'audit' ? 'btn-black !py-1.5' : 'btn-outline !py-1.5'}
          >
            <History className="w-3.5 h-3.5" />
            <span>System Audit Trail</span>
          </button>
        </div>
      </div>

      {/* Subtab 1: Data Contracts */}
      {activeSubTab === 'contracts' && (
        <div className="bg-white border border-[#1a1a1a]">
          <div className="p-4 bg-[#f8f7f4] border-b border-[#e2e1de] flex items-center justify-between">
            <h3 className="meta font-bold text-[#1a1a1a]">
              Active Data Contracts &bull; Automated Conformance Engine
            </h3>
            <span className="meta text-[#1a1a1a]/50">Engine Version: v2.1-Enterprise</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-space border-collapse">
              <thead>
                <tr className="border-b border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a]">
                  <th className="p-3.5 font-bold uppercase tracking-wider">Rule Name</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Target Column</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Type / Severity</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Conformance Rate</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e1de]">
                {contracts.map((c) => (
                  <tr key={c.id} className="hover:bg-[#f8f7f4]">
                    <td className="p-3.5 font-bold text-[#1a1a1a]">
                      <div>{c.name}</div>
                      <div className="text-[10px] text-[#1a1a1a]/50 font-sans font-normal mt-0.5">
                        {c.description}
                      </div>
                    </td>

                    <td className="p-3.5 font-bold text-[#1a1a1a]">{c.targetColumn}</td>

                    <td className="p-3.5">
                      <span className="tag text-[9px] border-[#1a1a1a]/30 mr-1.5">{c.ruleType}</span>
                      <span
                        className={`tag text-[9px] ${
                          c.severity === 'CRITICAL'
                            ? 'border-rose-600 text-rose-700 bg-rose-50'
                            : 'border-amber-600 text-amber-700 bg-amber-50'
                        }`}
                      >
                        {c.severity}
                      </span>
                    </td>

                    <td className="p-3.5">
                      <div className="font-bold text-[#1a1a1a]">
                        {((c.passedCount / Math.max(1, c.totalEvaluated)) * 100).toFixed(1)}% Passed
                      </div>
                      <div className="text-[10px] text-[#1a1a1a]/40">
                        {c.failedCount} failures / {c.totalEvaluated.toLocaleString()} evaluated
                      </div>
                    </td>

                    <td className="p-3.5">
                      <span
                        className={`tag text-[10px] flex items-center space-x-1 ${
                          c.status === 'PASSED'
                            ? 'border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10'
                            : 'border-rose-600 text-rose-700 bg-rose-50'
                        }`}
                      >
                        {c.status === 'PASSED' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        <span>{c.status}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Subtab 2: PII Audit */}
      {activeSubTab === 'pii' && (
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
            <div>
              <h3 className="meta font-bold text-[#1a1a1a]">Personally Identifiable Information (PII) Scan</h3>
              <p className="text-xs text-[#1a1a1a]/60 mt-0.5">
                Heuristic and regex audit for sensitive data elements (GDPR, CCPA, HIPAA, PCI-DSS)
              </p>
            </div>
            <span className="tag border-[#1a1a1a] bg-[#f8f7f4]">
              {pii.length} Sensitive Columns Detected
            </span>
          </div>

          {pii.length === 0 ? (
            <div className="p-8 text-center bg-[#f8f7f4] border border-[#e2e1de]">
              <CheckCircle2 className="w-8 h-8 text-[#248a3d] mx-auto mb-2" />
              <div className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                Clean Privacy Audit
              </div>
              <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-md mx-auto">
                No high-risk PII identifiers (SSN, credit card, phone, or raw email) detected in column profiles.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {pii.map((p) => (
                <div key={p.id} className="p-4 bg-[#f8f7f4] border border-[#e2e1de] flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono-space text-sm font-bold text-[#1a1a1a]">{p.column}</span>
                      <span className="tag border-rose-600 text-rose-700 bg-rose-50 text-[10px]">
                        {p.piiType}
                      </span>
                      <span className="tag border-[#1a1a1a]/30 text-[#1a1a1a] text-[10px]">
                        Risk: {p.riskLevel}
                      </span>
                    </div>
                    <p className="text-xs text-[#1a1a1a]/70 font-sans">
                      {p.recommendation}
                    </p>
                  </div>

                  <div className="meta text-[#1a1a1a]/50 text-right shrink-0">
                    <div>Confidence: {Math.round(p.confidence * 100)}%</div>
                    <div className="text-[10px]">Sample: {p.sampleDetected[0] || 'N/A'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Subtab 3: Analytical Test Suite */}
      {activeSubTab === 'tests' && (
        <div className="bg-white border border-[#1a1a1a]">
          <div className="p-4 bg-[#f8f7f4] border-b border-[#e2e1de] flex items-center justify-between">
            <div>
              <h3 className="meta font-bold text-[#1a1a1a]">Local Analytical Checks</h3>
              <p className="text-xs text-[#1a1a1a]/60 mt-0.5">
                Dataset checks run during ingestion. Unsupported checks are reported as skipped; this is not a continuous monitor.
              </p>
            </div>
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10 font-bold">
              {testResults.filter((t) => t.status === 'PASSED').length} / {testResults.filter((t) => t.status !== 'SKIPPED').length} evaluated checks passed · {testResults.filter((t) => t.status === 'SKIPPED').length} skipped
            </span>
          </div>

          <div className="divide-y divide-[#e2e1de]">
            {testResults.map((t) => (
              <div key={t.id} className="p-4 flex items-start justify-between gap-4 hover:bg-[#f8f7f4]">
                <div className="flex items-start space-x-3">
                  <div className="w-5 h-5 mt-0.5 shrink-0">
                    {t.status === 'PASSED' ? <CheckCircle2 className="w-5 h-5 text-[#248a3d]" /> : t.status === 'FAILED' ? <XCircle className="w-5 h-5 text-rose-700" /> : <AlertTriangle className="w-5 h-5 text-amber-600" />}
                  </div>
                  <div>
                    <h4 className="font-mono-space text-xs font-bold text-[#1a1a1a]">{t.name}</h4>
                    <p className="text-xs text-[#1a1a1a]/70 font-sans mt-0.5">{t.details}</p>
                    <span className="meta text-[#1a1a1a]/40 mt-1 block">Category: {t.category}</span>
                  </div>
                </div>

                <div className="meta text-[#1a1a1a]/50 text-right shrink-0">
                  <span className={`tag text-[10px] ${t.status === 'PASSED' ? 'border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10' : t.status === 'FAILED' ? 'border-rose-700 text-rose-700 bg-rose-50' : 'border-amber-600 text-amber-700 bg-amber-50'}`}>
                    {t.status}
                  </span>
                  <div className="text-[10px] mt-1">{t.durationMs}ms</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Subtab 4: RBAC Simulation */}
      {activeSubTab === 'rbac' && (
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
            <div>
              <h3 className="meta font-bold text-[#1a1a1a]">Local Role Capability Preview</h3>
              <p className="text-xs text-[#1a1a1a]/60 mt-0.5">
                This UI preview does not authenticate users or enforce server-side permissions.
              </p>
            </div>
            <span className="tag border-amber-600 text-amber-700 bg-amber-50">Not enforced</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['Admin', 'Data Engineer', 'Analyst', 'Executive', 'Viewer'] as const).map((role) => (
              <button
                key={role}
                onClick={() => setSelectedRole(role)}
                className={selectedRole === role ? 'btn-black !py-1.5' : 'btn-outline !py-1.5'}
              >
                <span>{role}</span>
              </button>
            ))}
          </div>

          <div className="p-5 bg-[#f8f7f4] border border-[#e2e1de] space-y-4">
            <div className="flex items-center space-x-2 pb-2 border-b border-[#e2e1de]">
              <Lock className="w-4 h-4 text-[#1a1a1a]" />
              <span className="meta font-bold text-[#1a1a1a]">Authorized Capabilities for [{selectedRole}]</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {permissionsMatrix[selectedRole].map((perm) => (
                <div key={perm} className="flex items-center space-x-2 text-xs font-mono-space text-[#1a1a1a]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#248a3d]" />
                  <span>{perm}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Subtab 5: Audit Trail */}
      {activeSubTab === 'audit' && (
        <div className="bg-white border border-[#1a1a1a]">
          <div className="p-4 bg-[#f8f7f4] border-b border-[#e2e1de] flex items-center justify-between">
            <h3 className="meta font-bold text-[#1a1a1a]">System Audit Log &bull; Traceable Ledger</h3>
              <span className="meta text-[#1a1a1a]/50">Local session records only</span>
          </div>

          <div className="divide-y divide-[#e2e1de]">
            {auditLogs.length === 0 && <div className="p-6 text-xs font-mono-space text-[#1a1a1a]/60">No audit events were captured for this dataset. Server-retained audit logging is not configured.</div>}
            {auditLogs.map((log) => (
              <div key={log.id} className="p-4 flex items-center justify-between text-xs font-mono-space hover:bg-[#f8f7f4]">
                <div>
                  <div className="font-bold text-[#1a1a1a]">
                    [{log.action}] &bull; {log.details}
                  </div>
                  <div className="meta text-[#1a1a1a]/40 mt-0.5">
                    Actor: {log.actor} ({log.role}) &bull; Category: {log.category}
                  </div>
                </div>
                <div className="meta text-[#1a1a1a]/50 text-right">
                  <div>{log.timestamp}</div>
                  <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10 text-[9px] mt-1 inline-block">
                    {log.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
