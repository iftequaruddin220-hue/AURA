import React, { useState } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileCheck,
  Activity,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { ActiveTab, DatasetState } from '../types';

interface GovernanceTabProps {
  dataset: DatasetState;
  onNavigateTab?: (tab: ActiveTab) => void;
}

export const GovernanceTab: React.FC<GovernanceTabProps> = ({ dataset, onNavigateTab }) => {
  const [activeSubTab, setActiveSubTab] = useState<'contracts' | 'pii' | 'tests'>('contracts');

  const contracts = dataset.dataContracts || [];
  const pii = dataset.piiFindings || [];
  const testResults = dataset.testSuiteResults || [];

  const passedContracts = contracts.filter((c) => c.status === 'PASSED').length;
  const passedTests = testResults.filter((t) => t.status === 'PASSED').length;
  const evaluatedTests = testResults.filter((t) => t.status !== 'SKIPPED').length;

  return (
    <div className="space-y-5">
      {/* Header & Sub-Navigation */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-lg font-bold text-slate-900 tracking-tight">
              Data Contracts, PII Scanning &amp; Analytical Checks
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              Deterministic schema contracts, masked PII pattern detection, and ingestion checks evaluated against the active dataset.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums shrink-0">
            <span>{passedContracts}/{contracts.length} contracts passing</span>
            <span aria-hidden="true">·</span>
            <span>{pii.length} PII finding{pii.length === 1 ? '' : 's'}</span>
          </div>
        </div>

        {/* Clean Segmented Sub-Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveSubTab('contracts')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'contracts'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>Data Contracts ({contracts.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('pii')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'pii'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>PII Scan ({pii.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('tests')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'tests'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Analytical Checks ({passedTests}/{evaluatedTests})</span>
            </button>
          </div>

          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('administration')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 hover:text-violet-900 cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Server RBAC &amp; Audit Logs</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Subtab 1: Data Contracts */}
      {activeSubTab === 'contracts' && (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">Active Data Contracts</h4>
            <span className="text-xs text-slate-500 tabular-nums">
              {contracts.length} rule{contracts.length === 1 ? '' : 's'} evaluated
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-3 px-4">Rule</th>
                  <th className="py-3 px-4">Target Column</th>
                  <th className="py-3 px-4">Type / Severity</th>
                  <th className="py-3 px-4 text-right">Conformance</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contracts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                      No data contracts evaluated for this dataset.
                    </td>
                  </tr>
                ) : (
                  contracts.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{c.name}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{c.description}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-800">{c.targetColumn}</td>
                      <td className="py-3 px-4 text-slate-600">
                        <span>{c.ruleType}</span>
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        <span className={c.severity === 'CRITICAL' ? 'text-rose-700 font-semibold' : 'text-amber-700 font-medium'}>
                          {c.severity}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {((c.passedCount / Math.max(1, c.totalEvaluated)) * 100).toFixed(1)}%
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {c.failedCount} failed / {c.totalEvaluated.toLocaleString()}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span
                          className={`inline-flex items-center justify-end gap-1 font-semibold ${
                            c.status === 'PASSED' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {c.status === 'PASSED' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          <span>{c.status}</span>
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

      {/* Subtab 2: PII Audit */}
      {activeSubTab === 'pii' && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Personally Identifiable Information (PII) Scan
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Heuristic and pattern scan for sensitive identifiers. Detected samples are masked; server DLP redacts PII prior to AI egress.
              </p>
            </div>
            <span className="text-xs font-medium text-slate-600 tabular-nums shrink-0">
              {pii.length} sensitive column{pii.length === 1 ? '' : 's'}
            </span>
          </div>

          {pii.length === 0 ? (
            <div className="py-10 text-center bg-slate-50/70 rounded-xl border border-slate-100">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto mb-2" />
              <div className="text-sm font-semibold text-slate-900">No high-risk PII detected</div>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                No SSN, payment card, phone, or raw email patterns were detected across column profiles.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pii.map((p) => (
                <div key={p.id} className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900">{p.column}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-semibold text-rose-700">{p.piiType}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-slate-600">Risk: {p.riskLevel}</span>
                    </div>
                    <p className="text-xs text-slate-600">{p.recommendation}</p>
                  </div>

                  <div className="text-xs text-slate-500 md:text-right shrink-0 tabular-nums">
                    <div className="font-medium text-slate-700">Confidence: {Math.round(p.confidence * 100)}%</div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      Masked sample: {p.sampleDetected[0] || 'N/A'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Subtab 3: Analytical Checks */}
      {activeSubTab === 'tests' && (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Ingestion Analytical Checks</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Deterministic invariants evaluated on dataset load. Unsupported checks are explicitly marked skipped.
              </p>
            </div>
            <span className="text-xs font-medium text-slate-600 tabular-nums shrink-0">
              {passedTests} / {evaluatedTests} passed · {testResults.filter((t) => t.status === 'SKIPPED').length} skipped
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {testResults.map((t) => (
              <div key={t.id} className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/50">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 shrink-0">
                    {t.status === 'PASSED' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : t.status === 'FAILED' ? (
                      <XCircle className="w-4 h-4 text-rose-600" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{t.name}</div>
                    <p className="text-xs text-slate-600 mt-0.5">{t.details}</p>
                    <div className="text-[11px] text-slate-400 mt-1">{t.category}</div>
                  </div>
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <div
                    className={`text-xs font-semibold ${
                      t.status === 'PASSED'
                        ? 'text-emerald-700'
                        : t.status === 'FAILED'
                        ? 'text-rose-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {t.status}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{t.durationMs}ms</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
