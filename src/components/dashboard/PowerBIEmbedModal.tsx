import React, { useState } from 'react';
import {
  X,
  ExternalLink,
  Shield,
  Layers,
  Copy,
  Check,
  HelpCircle,
  Play,
  FileCode,
  Download,
  AlertCircle,
  Key,
} from 'lucide-react';
import { DatasetState } from '../../types';

interface PowerBIEmbedModalProps {
  isOpen: boolean;
  onClose: () => void;
  dataset: DatasetState;
}

export const PowerBIEmbedModal: React.FC<PowerBIEmbedModalProps> = ({
  isOpen,
  onClose,
  dataset,
}) => {
  const [activeTab, setActiveTab] = useState<'config' | 'export_dax' | 'export_m' | 'guide'>('config');
  const [copied, setCopied] = useState(false);
  const [tenantId, setTenantId] = useState('');
  const [clientId, setClientId] = useState('');
  const [workspaceId, setWorkspaceId] = useState('');
  const [reportId, setReportId] = useState('');
  const [customEmbedUrl, setCustomEmbedUrl] = useState('');
  const [isConfigured, setIsConfigured] = useState(false);

  if (!isOpen) return null;

  // Extract real measures and columns from dataset
  const columns = dataset.cleanedRows.length > 0 ? Object.keys(dataset.cleanedRows[0]) : [];
  const numCols = columns.filter((c) => {
    const val = dataset.cleanedRows[0]?.[c];
    return typeof val === 'number';
  });

  const primaryMeasure = numCols[0] || 'Sales';
  const secondaryMeasure = numCols[1] || 'Profit';

  // Real DAX Semantic Model Script generated directly from dataset schema
  const daxScript = `// ==========================================
// AURA -> Power BI Enterprise Semantic Model
// Dataset: ${dataset.filename}
// Table: Fact_Transactions
// Generated at: ${new Date().toISOString()}
// ==========================================

// 1. Core Additive Measures
[Total ${primaryMeasure}] = 
SUM('Fact_Transactions'[${primaryMeasure}])

${numCols.length > 1 ? `[Total ${secondaryMeasure}] = \nSUM('Fact_Transactions'[${secondaryMeasure}])\n` : ''}
[Transaction Count] = 
COUNTROWS('Fact_Transactions')

// 2. Non-Additive Ratio Measures (Strict Ratio of Aggregations)
${numCols.length > 1 ? `[${secondaryMeasure} Margin %] = \nDIVIDE( [Total ${secondaryMeasure}], [Total ${primaryMeasure}], 0 )\n` : ''}
[Average ${primaryMeasure} per Transaction] = 
DIVIDE( [Total ${primaryMeasure}], [Transaction Count], 0 )

// 3. Time Intelligence (Referencing Dim_Date)
[Total ${primaryMeasure} YTD] = 
TOTALYTD( [Total ${primaryMeasure}], 'Dim_Date'[Full_Date] )

[Total ${primaryMeasure} Prior Year] = 
CALCULATE( [Total ${primaryMeasure}], SAMEPERIODLASTYEAR('Dim_Date'[Full_Date]) )

[Total ${primaryMeasure} YoY Growth %] = 
VAR CurrentVal = [Total ${primaryMeasure}]
VAR PriorVal = [Total ${primaryMeasure} Prior Year]
RETURN
DIVIDE( CurrentVal - PriorVal, PriorVal, 0 )
`;

  // Real Power Query M script for ingesting this table
  const powerQueryMScript = `// ==========================================
// AURA Power Query M Data Ingestion Script
// Source: ${dataset.filename}
// ==========================================
let
    Source = Csv.Document(File.Contents("C:\\Data\\${dataset.filename}"),[Delimiter=",", Columns=${columns.length}, Encoding=65001, QuoteStyle=QuoteStyle.None]),
    #"Promoted Headers" = Table.PromoteHeaders(Source, [PromoteAllScalars=true]),
    #"Changed Type" = Table.TransformColumnTypes(#"Promoted Headers",{
        ${columns.map((col) => `{"${col}", ${numCols.includes(col) ? 'type number' : 'type text'}}`).join(',\n        ')}
    })
in
    #"Changed Type"`;

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1a1a1a]/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#f8f7f4] border border-[#1a1a1a] shadow-2xl w-full max-w-5xl h-[85vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#1a1a1a] flex items-center justify-between bg-white">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 bg-[#f2c811] flex items-center justify-center font-bold text-black text-sm">
              PBI
            </div>
            <div>
              <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                Power BI Enterprise Integration
              </h3>
              <p className="text-xs font-mono-space text-[#1a1a1a]/60">
                Microsoft Fabric & Power BI Service Embedded Connector
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#1a1a1a]/50 hover:text-[#1a1a1a] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-[#1a1a1a] bg-[#f8f7f4] px-6">
          <button
            onClick={() => setActiveTab('config')}
            className={`py-3 px-4 text-xs font-mono-space uppercase tracking-wider border-b-2 transition-all flex items-center space-x-2 ${
              activeTab === 'config'
                ? 'border-[#1a1a1a] text-[#1a1a1a] font-bold bg-white'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>Integration Setup</span>
          </button>
          <button
            onClick={() => setActiveTab('export_dax')}
            className={`py-3 px-4 text-xs font-mono-space uppercase tracking-wider border-b-2 transition-all flex items-center space-x-2 ${
              activeTab === 'export_dax'
                ? 'border-[#1a1a1a] text-[#1a1a1a] font-bold bg-white'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>DAX Semantic Script</span>
          </button>
          <button
            onClick={() => setActiveTab('export_m')}
            className={`py-3 px-4 text-xs font-mono-space uppercase tracking-wider border-b-2 transition-all flex items-center space-x-2 ${
              activeTab === 'export_m'
                ? 'border-[#1a1a1a] text-[#1a1a1a] font-bold bg-white'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Power Query M</span>
          </button>
          <button
            onClick={() => setActiveTab('guide')}
            className={`py-3 px-4 text-xs font-mono-space uppercase tracking-wider border-b-2 transition-all flex items-center space-x-2 ${
              activeTab === 'guide'
                ? 'border-[#1a1a1a] text-[#1a1a1a] font-bold bg-white'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Enterprise Architecture Guide</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#f4f3ef]">
          {activeTab === 'config' && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="bg-white border border-[#1a1a1a] p-6">
                <div className="flex items-start space-x-3 mb-4">
                  <div className="p-2 bg-[#fef3c7] text-[#d97706] rounded-xs mt-0.5">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-serif-cormorant text-xl text-[#1a1a1a] font-bold">
                      Power BI Integration — Enterprise Configuration Required
                    </h4>
                    <p className="text-xs font-mono-space text-[#1a1a1a]/70 mt-1 leading-relaxed">
                      To embed reports from your Microsoft Power BI Service tenant without exposing client secrets, connect your Microsoft Entra ID (Azure AD) enterprise app registration below.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                  <div>
                    <label className="block text-xs font-mono-space uppercase text-[#1a1a1a]/60 mb-1">
                      Microsoft Entra Tenant ID:
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 00000000-0000-0000-0000-000000000000"
                      value={tenantId}
                      onChange={(e) => setTenantId(e.target.value)}
                      className="w-full bg-[#f8f7f4] border border-[#1a1a1a] px-3 py-2 text-xs font-mono-space text-[#1a1a1a] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono-space uppercase text-[#1a1a1a]/60 mb-1">
                      Application (Client) ID:
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 11111111-1111-1111-1111-111111111111"
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      className="w-full bg-[#f8f7f4] border border-[#1a1a1a] px-3 py-2 text-xs font-mono-space text-[#1a1a1a] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono-space uppercase text-[#1a1a1a]/60 mb-1">
                      Power BI Workspace (Group) ID:
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 22222222-2222-2222-2222-222222222222"
                      value={workspaceId}
                      onChange={(e) => setWorkspaceId(e.target.value)}
                      className="w-full bg-[#f8f7f4] border border-[#1a1a1a] px-3 py-2 text-xs font-mono-space text-[#1a1a1a] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono-space uppercase text-[#1a1a1a]/60 mb-1">
                      Report ID:
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 33333333-3333-3333-3333-333333333333"
                      value={reportId}
                      onChange={(e) => setReportId(e.target.value)}
                      className="w-full bg-[#f8f7f4] border border-[#1a1a1a] px-3 py-2 text-xs font-mono-space text-[#1a1a1a] outline-none"
                    />
                  </div>
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-mono-space uppercase text-[#1a1a1a]/60 mb-1">
                    Or Direct Secure Embed URL (from File &gt; Embed in Power BI Service):
                  </label>
                  <input
                    type="url"
                    placeholder="https://app.powerbi.com/reportEmbed?reportId=..."
                    value={customEmbedUrl}
                    onChange={(e) => setCustomEmbedUrl(e.target.value)}
                    className="w-full bg-[#f8f7f4] border border-[#1a1a1a] px-3 py-2 text-xs font-mono-space text-[#1a1a1a] outline-none"
                  />
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-[#e2e1de] pt-4">
                  <div className="flex items-center space-x-2 text-xs font-mono-space text-[#1a1a1a]/60">
                    <Shield className="w-4 h-4 text-[#248a3d]" />
                    <span>Never exposes Client Secrets to the browser</span>
                  </div>
                  <button
                    onClick={() => {
                      if (customEmbedUrl || (workspaceId && reportId)) {
                        setIsConfigured(true);
                      }
                    }}
                    className="px-4 py-2 bg-[#1a1a1a] text-[#f8f7f4] text-xs font-mono-space uppercase tracking-wider hover:bg-[#333333] transition-colors"
                  >
                    Save &amp; Connect Embed
                  </button>
                </div>
              </div>

              {/* Render Embed frame if user configured their own URL */}
              {isConfigured && customEmbedUrl ? (
                <div className="bg-white border border-[#1a1a1a] p-4">
                  <h4 className="text-xs font-mono-space uppercase text-[#1a1a1a] mb-2 font-bold">
                    Connected Power BI Tenant Embed Preview:
                  </h4>
                  <iframe
                    title="User Power BI Embed"
                    src={customEmbedUrl}
                    className="w-full h-[400px] border border-[#e2e1de]"
                    allowFullScreen
                  />
                </div>
              ) : null}
            </div>
          )}

          {activeTab === 'export_dax' && (
            <div className="h-full flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-mono-space text-[#1a1a1a]/70">
                  Ready-to-use DAX measures generated from [{dataset.filename}]
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handleCopy(daxScript)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-[#1a1a1a] text-xs font-mono-space hover:bg-[#f8f7f4] transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#248a3d]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy DAX'}</span>
                  </button>
                  <button
                    onClick={() => handleDownload(daxScript, `${dataset.filename.replace(/\.[^/.]+$/, '')}_Measures.dax`)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#1a1a1a] text-[#f8f7f4] text-xs font-mono-space hover:bg-[#333333] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .DAX</span>
                  </button>
                </div>
              </div>
              <pre className="flex-1 bg-[#1a1a1a] text-[#f8f7f4] p-4 text-xs font-mono-space overflow-auto leading-relaxed border border-[#1a1a1a]">
                {daxScript}
              </pre>
            </div>
          )}

          {activeTab === 'export_m' && (
            <div className="h-full flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-mono-space text-[#1a1a1a]/70">
                  Power Query M Script for automated Power BI Desktop / Fabric ingestion
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handleCopy(powerQueryMScript)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-[#1a1a1a] text-xs font-mono-space hover:bg-[#f8f7f4] transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#248a3d]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy M Script'}</span>
                  </button>
                  <button
                    onClick={() => handleDownload(powerQueryMScript, `${dataset.filename.replace(/\.[^/.]+$/, '')}_Ingest.m`)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#1a1a1a] text-[#f8f7f4] text-xs font-mono-space hover:bg-[#333333] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .M</span>
                  </button>
                </div>
              </div>
              <pre className="flex-1 bg-[#1a1a1a] text-[#f8f7f4] p-4 text-xs font-mono-space overflow-auto leading-relaxed border border-[#1a1a1a]">
                {powerQueryMScript}
              </pre>
            </div>
          )}

          {activeTab === 'guide' && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="bg-white border border-[#1a1a1a] p-6">
                <h4 className="font-serif-cormorant text-2xl text-[#1a1a1a] mb-2 font-bold">
                  Deploying AURA Models into Microsoft Power BI &amp; Fabric
                </h4>
                <p className="text-xs font-mono-space text-[#1a1a1a]/70 mb-6 leading-relaxed">
                  AURA provides complete semantic and schema parity with Microsoft Power BI. Follow these three steps to load your dataset into your Power BI reports:
                </p>

                <div className="space-y-4">
                  <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
                    <div className="flex items-center space-x-2 text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                      <span className="w-5 h-5 bg-[#1a1a1a] text-white flex items-center justify-center text-[10px]">1</span>
                      <span>Import Table via Power Query</span>
                    </div>
                    <p className="text-xs font-mono-space text-[#1a1a1a]/60 pl-7">
                      Open Power BI Desktop, click &ldquo;Transform Data&rdquo; &gt; &ldquo;Advanced Editor&rdquo;, and paste the generated Power Query M script from the &ldquo;Power Query M&rdquo; tab.
                    </p>
                  </div>

                  <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
                    <div className="flex items-center space-x-2 text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                      <span className="w-5 h-5 bg-[#1a1a1a] text-white flex items-center justify-center text-[10px]">2</span>
                      <span>Create DAX Measures &amp; Star Schema</span>
                    </div>
                    <p className="text-xs font-mono-space text-[#1a1a1a]/60 pl-7">
                      In Power BI Desktop, create a New Measure for each formula in the generated DAX Semantic Script tab. Add a relationship between <code className="bg-white px-1 border border-[#ccc]">Fact_Transactions[Date]</code> and <code className="bg-white px-1 border border-[#ccc]">Dim_Date[DateKey]</code>.
                    </p>
                  </div>

                  <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
                    <div className="flex items-center space-x-2 text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                      <span className="w-5 h-5 bg-[#1a1a1a] text-white flex items-center justify-center text-[10px]">3</span>
                      <span>Publish to Power BI Service</span>
                    </div>
                    <p className="text-xs font-mono-space text-[#1a1a1a]/60 pl-7">
                      Publish to your organization&apos;s workspace. Under File &gt; Embed, copy the secure embed link or authenticate via Microsoft Entra ID for embedded analytics.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
