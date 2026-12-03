import React, { useState } from 'react';
import {
  FileText,
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Copy,
  Check,
} from 'lucide-react';
import { DatasetState } from '../types';
import {
  generateExecutiveReport,
  GeneratedExecutiveReport,
} from '../lib/executiveReportEngine';

interface ExecutiveReportTabProps {
  dataset: DatasetState;
}

export const ExecutiveReportTab: React.FC<ExecutiveReportTabProps> = ({ dataset }) => {
  const [report, setReport] = useState<GeneratedExecutiveReport>(() =>
    generateExecutiveReport(dataset)
  );
  const [copied, setCopied] = useState(false);

  const handleDownloadMarkdown = () => {
    const blob = new Blob([report.markdownContent], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Executive_Briefing_${dataset.filename.replace(/\.[^/.]+$/, '')}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyMarkdown = () => {
    navigator.clipboard.writeText(report.markdownContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Executive Intelligence Briefing ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Deterministic Executive Intelligence Briefing
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Comprehensive C-Suite brief synthesizing governed KPIs, profitability drivers, statistical anomalies, and forward projections into ready-to-publish formats.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={handleCopyMarkdown}
              className="btn-outline flex items-center space-x-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#248a3d]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Markdown'}</span>
            </button>
            <button
              onClick={handlePrint}
              className="btn-outline flex items-center space-x-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>
            <button
              onClick={handleDownloadMarkdown}
              className="btn-black flex items-center space-x-2"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download (.md)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable Executive Report Canvas */}
      <div className="bg-white border-2 border-[#1a1a1a] p-8 sm:p-12 space-y-8 shadow-sm print:border-none print:shadow-none print:p-0">
        {/* Document Header */}
        <div className="border-b-2 border-[#1a1a1a] pb-6 flex justify-between items-end">
          <div>
            <span className="font-mono-space text-xs font-bold text-[#248a3d] uppercase tracking-wider block">
              Confidential &bull; Executive Board Review
            </span>
            <h1 className="font-serif-cormorant text-4xl font-normal text-[#1a1a1a] mt-1">
              Executive Analytical Briefing
            </h1>
            <span className="text-xs font-mono-space text-[#1a1a1a]/60 mt-1 block">
              Dataset: <strong>{report.datasetName}</strong> &bull; Generated: {new Date(report.generatedAt).toLocaleDateString('en-US', { dateStyle: 'long' })}
            </span>
          </div>
          <div className="text-right font-mono-space text-xs">
            <span className="tag border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a]">
              AURA Autonomous Intelligence
            </span>
          </div>
        </div>

        {/* 1. Executive Summary */}
        <section className="space-y-3">
          <h2 className="font-mono-space text-xs font-bold text-[#1a1a1a] uppercase tracking-wider border-b border-[#e2e1de] pb-1.5">
            01 / Executive Summary
          </h2>
          <p className="text-sm font-sans text-[#1a1a1a] leading-relaxed">
            {report.executiveSummary}
          </p>
        </section>

        {/* 2. Governed KPI Scorecard */}
        <section className="space-y-3">
          <h2 className="font-mono-space text-xs font-bold text-[#1a1a1a] uppercase tracking-wider border-b border-[#e2e1de] pb-1.5">
            02 / Governed KPI Scorecard
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4 font-mono-space">
            {report.kpiScorecard.map((kpi) => (
              <div key={kpi.name} className="p-3.5 bg-[#f8f7f4] border border-[#e2e1de]">
                <span className="text-[10px] text-[#1a1a1a]/50 block uppercase truncate">{kpi.name}</span>
                <span className="text-lg font-bold text-[#1a1a1a] block mt-1 truncate">{kpi.value}</span>
                <span className="text-[9px] text-[#248a3d] font-bold mt-1 block">✓ {kpi.status}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Revenue & Profitability Analysis */}
        <section className="space-y-3">
          <h2 className="font-mono-space text-xs font-bold text-[#1a1a1a] uppercase tracking-wider border-b border-[#e2e1de] pb-1.5">
            03 / Revenue &amp; Profitability Dynamics
          </h2>
          <p className="text-sm font-sans text-[#1a1a1a] leading-relaxed">
            {report.revenueAndProfitAnalysis}
          </p>
        </section>

        {/* 4. Key Performance Drivers & Risks Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 font-sans text-xs">
          {/* Key Drivers */}
          <section className="space-y-3">
            <h2 className="font-mono-space text-xs font-bold text-[#1a1a1a] uppercase tracking-wider border-b border-[#e2e1de] pb-1.5 flex items-center space-x-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#248a3d]" />
              <span>04 / Key Performance Drivers</span>
            </h2>
            <ul className="space-y-2 text-[#1a1a1a]/80 list-disc pl-4 leading-relaxed">
              {report.keyDrivers.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </section>

          {/* Risks & Anomalies */}
          <section className="space-y-3">
            <h2 className="font-mono-space text-xs font-bold text-[#1a1a1a] uppercase tracking-wider border-b border-[#e2e1de] pb-1.5 flex items-center space-x-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
              <span>05 / Operational Risks &amp; Data Flags</span>
            </h2>
            <ul className="space-y-2 text-[#1a1a1a]/80 list-disc pl-4 leading-relaxed">
              {report.anomaliesAndRisks.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </section>
        </div>

        {/* 6. Forward-Looking Projection */}
        <section className="space-y-3">
          <h2 className="font-mono-space text-xs font-bold text-[#1a1a1a] uppercase tracking-wider border-b border-[#e2e1de] pb-1.5">
            06 / Forward-Looking Outlook (Forecast)
          </h2>
          <p className="text-sm font-sans text-[#1a1a1a] leading-relaxed">
            {report.forecastOutlook}
          </p>
        </section>

        {/* 7. Recommended Action Areas */}
        <section className="space-y-3">
          <h2 className="font-mono-space text-xs font-bold text-[#1a1a1a] uppercase tracking-wider border-b border-[#e2e1de] pb-1.5">
            07 / Recommended Strategic Actions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono-space text-xs">
            {report.recommendedActions.map((action, i) => (
              <div key={i} className="p-3 bg-[#fcfbf9] border border-[#e2e1de] space-y-1">
                <span className="text-[10px] text-[#248a3d] font-bold">Action Item #{i + 1}</span>
                <p className="text-[#1a1a1a] font-sans text-xs">{action}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Document Footer */}
        <div className="border-t border-[#e2e1de] pt-4 flex justify-between text-[11px] font-mono-space text-[#1a1a1a]/50">
          <span>AURA Autonomous Unified Reporting &amp; Analytics</span>
          <span>Based on the active browser dataset</span>
        </div>
      </div>
    </div>
  );
};
