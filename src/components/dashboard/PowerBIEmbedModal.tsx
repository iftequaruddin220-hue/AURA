import React, { useState } from 'react';
import {
  X,
  Shield,
  Layers,
  Copy,
  Check,
  HelpCircle,
  FileCode,
  Download,
  AlertCircle,
  Link2,
} from 'lucide-react';
import { DatasetState } from '../../types';

interface PowerBIEmbedModalProps {
  isOpen: boolean;
  onClose: () => void;
  dataset: DatasetState;
}

function validatePowerBiHttpsUrl(raw: string): { valid: boolean; reason?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, reason: 'Enter a valid https:// Power BI embed URL.' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, reason: 'Embed URL must use https://.' };
    }
    const host = parsed.hostname.toLowerCase();
    const isPowerBiHost =
      host === 'app.powerbi.com' ||
      host.endsWith('.powerbi.com') ||
      host.endsWith('.powerbigov.us');
    if (!isPowerBiHost) {
      return {
        valid: false,
        reason: 'Only official Power BI embed hosts (*.powerbi.com / *.powerbigov.us) are permitted.',
      };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Invalid URL format.' };
  }
}

export const PowerBIEmbedModal: React.FC<PowerBIEmbedModalProps> = ({
  isOpen,
  onClose,
  dataset,
}) => {
  const [activeTab, setActiveTab] = useState<'preview' | 'export_dax' | 'export_m' | 'guide'>('preview');
  const [copied, setCopied] = useState(false);
  const [customEmbedUrl, setCustomEmbedUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);

  if (!isOpen) return null;

  const columns = dataset.cleanedRows.length > 0 ? Object.keys(dataset.cleanedRows[0]) : [];
  const numCols = columns.filter((c) => typeof dataset.cleanedRows[0]?.[c] === 'number');

  const primaryMeasure = numCols[0] || 'Sales';
  const secondaryMeasure = numCols[1] || 'Profit';

  const daxScript = `// ==========================================
// AURA -> Power BI Semantic Model Draft
// Dataset: ${dataset.filename}
// Table: Fact_Transactions
// Generated at: ${new Date().toISOString()}
// ==========================================

// 1. Core Additive Measures
[Total ${primaryMeasure}] =
SUM('Fact_Transactions'[${primaryMeasure}])

${numCols.length > 1 ? `[Total ${secondaryMeasure}] =\nSUM('Fact_Transactions'[${secondaryMeasure}])\n` : ''}
[Transaction Count] =
COUNTROWS('Fact_Transactions')

// 2. Non-Additive Ratio Measures (Ratio of Aggregations)
${numCols.length > 1 ? `[${secondaryMeasure} Margin %] =\nDIVIDE( [Total ${secondaryMeasure}], [Total ${primaryMeasure}], 0 )\n` : ''}
[Average ${primaryMeasure} per Transaction] =
DIVIDE( [Total ${primaryMeasure}], [Transaction Count], 0 )

// 3. Time Intelligence (Requires Dim_Date Calendar Table)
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

  const powerQueryMScript = `// ==========================================
// AURA Power Query M Data Ingestion Draft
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

  const urlCheck = validatePowerBiHttpsUrl(customEmbedUrl);

  const handleEnablePreview = () => {
    const validation = validatePowerBiHttpsUrl(customEmbedUrl);
    if (!validation.valid) {
      setUrlError(validation.reason || 'Invalid Power BI HTTPS embed URL.');
      setPreviewUrl(null);
      return;
    }
    setUrlError(null);
    setPreviewUrl(customEmbedUrl.trim());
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
                Power BI Embed Preview
              </h3>
              <p className="text-xs font-mono-space text-[#1a1a1a]/60">
                Direct HTTPS Embed Preview &amp; Local DAX / Power Query M Draft Export
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#1a1a1a]/50 hover:text-[#1a1a1a] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-[#1a1a1a] bg-[#f8f7f4] px-6">
          <button
            onClick={() => setActiveTab('preview')}
            className={`py-3 px-4 text-xs font-mono-space uppercase tracking-wider border-b-2 transition-all flex items-center space-x-2 cursor-pointer ${
              activeTab === 'preview'
                ? 'border-[#1a1a1a] text-[#1a1a1a] font-bold bg-white'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Embed Preview</span>
          </button>
          <button
            onClick={() => setActiveTab('export_dax')}
            className={`py-3 px-4 text-xs font-mono-space uppercase tracking-wider border-b-2 transition-all flex items-center space-x-2 cursor-pointer ${
              activeTab === 'export_dax'
                ? 'border-[#1a1a1a] text-[#1a1a1a] font-bold bg-white'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>DAX Draft Script</span>
          </button>
          <button
            onClick={() => setActiveTab('export_m')}
            className={`py-3 px-4 text-xs font-mono-space uppercase tracking-wider border-b-2 transition-all flex items-center space-x-2 cursor-pointer ${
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
            className={`py-3 px-4 text-xs font-mono-space uppercase tracking-wider border-b-2 transition-all flex items-center space-x-2 cursor-pointer ${
              activeTab === 'guide'
                ? 'border-[#1a1a1a] text-[#1a1a1a] font-bold bg-white'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Integration Notes</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#f4f3ef]">
          {activeTab === 'preview' && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="bg-white border border-[#1a1a1a] p-6">
                <div className="flex items-start space-x-3 mb-4">
                  <div className="p-2 bg-amber-100 text-amber-800 rounded-xs mt-0.5">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-serif-cormorant text-xl text-[#1a1a1a] font-bold">
                      Direct Power BI Embed URL Preview Only
                    </h4>
                    <p className="text-xs font-mono-space text-[#1a1a1a]/75 mt-1 leading-relaxed">
                      Microsoft Entra ID OAuth and server-side Power BI embed-token minting are <strong>not implemented</strong> in this build. You can preview an existing Power BI Service secure embed link (from Power BI &gt; File &gt; Embed report) or export DAX and Power Query M draft scripts for Power BI Desktop.
                    </p>
                  </div>
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-mono-space uppercase text-[#1a1a1a]/60 mb-1">
                    Power BI HTTPS Embed URL (*.powerbi.com):
                  </label>
                  <input
                    type="url"
                    placeholder="https://app.powerbi.com/reportEmbed?reportId=..."
                    value={customEmbedUrl}
                    onChange={(e) => {
                      setCustomEmbedUrl(e.target.value);
                      if (urlError) setUrlError(null);
                    }}
                    className="w-full bg-[#f8f7f4] border border-[#1a1a1a] px-3 py-2 text-xs font-mono-space text-[#1a1a1a] outline-none"
                  />
                  {urlError && (
                    <p role="alert" className="text-xs font-mono-space text-rose-700 mt-1.5">
                      {urlError}
                    </p>
                  )}
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-[#e2e1de] pt-4">
                  <div className="flex items-center space-x-2 text-xs font-mono-space text-[#1a1a1a]/60">
                    <Shield className="w-4 h-4 text-[#248a3d]" />
                    <span>HTTPS Power BI hosts only &bull; No client secrets stored</span>
                  </div>
                  <button
                    onClick={handleEnablePreview}
                    disabled={!urlCheck.valid}
                    className={`px-4 py-2 text-xs font-mono-space uppercase tracking-wider transition-colors ${
                      urlCheck.valid
                        ? 'bg-[#1a1a1a] text-[#f8f7f4] hover:bg-[#333333] cursor-pointer'
                        : 'bg-[#d4d3cf] text-[#1a1a1a]/40 cursor-not-allowed'
                    }`}
                  >
                    Load Embed Preview
                  </button>
                </div>
              </div>

              {previewUrl && (
                <div className="bg-white border border-[#1a1a1a] p-4">
                  <h4 className="text-xs font-mono-space uppercase text-[#1a1a1a] mb-2 font-bold">
                    Power BI Embed Preview:
                  </h4>
                  <iframe
                    title="Power BI Embed Preview"
                    src={previewUrl}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                    className="w-full h-[400px] border border-[#e2e1de]"
                    allowFullScreen
                  />
                </div>
              )}
            </div>
          )}

          {activeTab === 'export_dax' && (
            <div className="h-full flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-mono-space text-[#1a1a1a]/70">
                  Draft DAX measures generated from [{dataset.filename}] — validate in Power BI Desktop
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handleCopy(daxScript)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-[#1a1a1a] text-xs font-mono-space hover:bg-[#f8f7f4] transition-colors cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#248a3d]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy DAX'}</span>
                  </button>
                  <button
                    onClick={() => handleDownload(daxScript, `${dataset.filename.replace(/\.[^/.]+$/, '')}_Measures.dax`)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#1a1a1a] text-[#f8f7f4] text-xs font-mono-space hover:bg-[#333333] transition-colors cursor-pointer"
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
                  Power Query M draft script for Power BI Desktop ingestion
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handleCopy(powerQueryMScript)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-[#1a1a1a] text-xs font-mono-space hover:bg-[#f8f7f4] transition-colors cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#248a3d]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy M Script'}</span>
                  </button>
                  <button
                    onClick={() => handleDownload(powerQueryMScript, `${dataset.filename.replace(/\.[^/.]+$/, '')}_Ingest.m`)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#1a1a1a] text-[#f8f7f4] text-xs font-mono-space hover:bg-[#333333] transition-colors cursor-pointer"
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
                  Using AURA Drafts with Power BI Desktop
                </h4>
                <p className="text-xs font-mono-space text-[#1a1a1a]/70 mb-6 leading-relaxed">
                  Because Entra ID / Power BI Service token exchange is not implemented in this version, use the local script export workflow below to import your dataset into Power BI Desktop:
                </p>

                <div className="space-y-4">
                  <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
                    <div className="flex items-center space-x-2 text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                      <span className="w-5 h-5 bg-[#1a1a1a] text-white flex items-center justify-center text-[10px]">1</span>
                      <span>Import Table via Power Query</span>
                    </div>
                    <p className="text-xs font-mono-space text-[#1a1a1a]/60 pl-7">
                      Open Power BI Desktop, click &ldquo;Transform Data&rdquo; &gt; &ldquo;Advanced Editor&rdquo;, and paste the generated Power Query M script. Update the local file path before loading.
                    </p>
                  </div>

                  <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
                    <div className="flex items-center space-x-2 text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                      <span className="w-5 h-5 bg-[#1a1a1a] text-white flex items-center justify-center text-[10px]">2</span>
                      <span>Create &amp; Validate DAX Measures</span>
                    </div>
                    <p className="text-xs font-mono-space text-[#1a1a1a]/60 pl-7">
                      Create measures from the DAX Draft Script tab and relate <code className="bg-white px-1 border border-[#ccc]">Fact_Transactions[Date]</code> to a dedicated Calendar table for time-intelligence formulas.
                    </p>
                  </div>

                  <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
                    <div className="flex items-center space-x-2 text-xs font-mono-space font-bold text-[#1a1a1a] mb-1">
                      <span className="w-5 h-5 bg-[#1a1a1a] text-white flex items-center justify-center text-[10px]">3</span>
                      <span>Optional Embed Preview</span>
                    </div>
                    <p className="text-xs font-mono-space text-[#1a1a1a]/60 pl-7">
                      After publishing to Power BI Service, paste an HTTPS embed URL from File &gt; Embed report in the Embed Preview tab.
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
