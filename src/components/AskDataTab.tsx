import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Sparkles,
  Copy,
  Check,
  FileCode,
  Terminal,
  ShieldCheck,
  BarChart2,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { DatasetState, EvidenceBlock } from '../types';
import { executeDeterministicQuery } from '../lib/deterministicAnalytics';
import { postJson } from '../lib/apiClient';
import { useAuth } from '../contexts/AuthContext';

interface Message {
  id: string;
  sender: 'user' | 'aura';
  text: string;
  evidence?: EvidenceBlock;
  breakdown?: { name: string; value: number; sharePct?: number }[];
  daxSnippet?: string;
  sqlSnippet?: string;
  suggestedActions?: string[];
  timestamp: string;
}

interface AskDataTabProps {
  dataset: DatasetState;
}

export const AskDataTab: React.FC<AskDataTabProps> = ({ dataset }) => {
  const { isAuthenticated, activeWorkspaceId, getIdToken } = useAuth();
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'msg-welcome',
      sender: 'aura',
      text: `Hello, I am **AURA**. I can answer using the computed metrics and the evidence shown with each response. AI-generated explanations require a signed-in workspace session and configured provider, and should be reviewed against the data.\n\nActive dataset: **${dataset.filename}** (${dataset.cleanedRows.length.toLocaleString()} records, ${dataset.columnProfiles.length} columns).`,
      suggestedActions: [
        'Why did gross margin decline?',
        'Which segments or regions are underperforming?',
        'What are the primary statistical anomalies in this dataset?',
        'Generate a DAX measure for YoY revenue growth',
      ],
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const [inputQuery, setInputQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (queryText: string) => {
    if (!queryText.trim() || isLoading) return;

    const userMsg: Message = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: queryText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputQuery('');
    setIsLoading(true);

    let deterministic: ReturnType<typeof executeDeterministicQuery> | null = null;
    try {
      deterministic = executeDeterministicQuery(
        queryText,
        dataset.cleanedRows,
        dataset.semanticMetrics || [],
        dataset.columnProfiles
      );

      if (!isAuthenticated) {
        setMessages((prev) => [
          ...prev,
          {
            id: `aura-${Date.now()}`,
            sender: 'aura',
            text: deterministic?.evidence
              ? `**Deterministic result:** ${deterministic.evidence.metricName} = ${deterministic.evidence.formattedValue}.\n\n*Sign in to an authenticated workspace to enable AI narrative synthesis over this evidence.*`
              : 'Sign in to an authenticated workspace to query the AI reasoning service. Deterministic metric calculations remain available locally.',
            evidence: deterministic?.evidence,
            breakdown: deterministic?.breakdown,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        return;
      }

      const token = await getIdToken();
      if (!token) {
        throw new Error('Authentication session expired. Please sign in again to use AI reasoning.');
      }

      const data = await postJson<{
        answer: string;
        aiStatus?: 'available' | 'unavailable';
        daxSnippet?: string | null;
        sqlSnippet?: string | null;
        suggestedActions?: string[];
      }>(
        '/api/ask',
        {
          workspaceId: activeWorkspaceId || undefined,
          question: queryText,
          datasetProfile: {
            filename: dataset.filename,
            rowCount: dataset.cleanedRows.length,
            columnCount: dataset.columnProfiles.length,
          },
          kpis: dataset.kpis.map((k) => ({ name: k.name, value: k.value, formula: k.formula })),
          columns: dataset.columnProfiles.map((p) => ({
            name: p.name,
            type: p.inferredType,
            category: p.semanticCategory,
          })),
          deterministicEvidence: deterministic.evidence,
        },
        { token }
      );

      const auraMsg: Message = {
        id: `aura-${Date.now()}`,
        sender: 'aura',
        text: data.aiStatus === 'unavailable'
          ? `${data.answer || 'No answer was generated.'}\n\n*AI reasoning is unavailable; only the deterministic evidence above is available.*`
          : data.answer || 'No answer was returned.',
        evidence: deterministic?.evidence,
        breakdown: deterministic?.breakdown,
        daxSnippet: data.daxSnippet || undefined,
        sqlSnippet: data.sqlSnippet || undefined,
        suggestedActions: data.suggestedActions || [],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, auraMsg]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `aura-${Date.now()}`,
          sender: 'aura',
          text: deterministic?.evidence
            ? `**Deterministic result:** ${deterministic.evidence.metricName} = ${deterministic.evidence.formattedValue}.\n\n${err?.message || 'AI reasoning is unavailable for this request.'}`
            : err?.message || 'The analytics service could not process this question. Check your sign-in session and try again.',
          evidence: deterministic?.evidence,
          breakdown: deterministic?.breakdown,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (code: string, id: string) => {
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Deterministic Analytics ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Ask AURA &mdash; Conversational Analytics
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Query computed metrics in natural language. Evidence cards show deterministic results when the query can be resolved; AI explanations require a configured provider and may need review.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
              Evidence Shown
            </span>
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
              AI Output Requires Review
            </span>
          </div>
        </div>
      </div>

      {/* Chat Messages Container */}
      <div className="bg-white border border-[#1a1a1a] flex flex-col h-[650px] overflow-hidden">
        {/* Message Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start space-x-3 ${
                msg.sender === 'user' ? 'flex-row-reverse space-x-reverse' : ''
              }`}
            >
              {/* Avatar Indicator */}
              <div
                className={`w-7 h-7 flex items-center justify-center shrink-0 font-mono-space text-xs font-bold border ${
                  msg.sender === 'user'
                    ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                    : 'bg-white text-[#1a1a1a] border-[#1a1a1a]'
                }`}
              >
                {msg.sender === 'user' ? 'U' : 'A'}
              </div>

              {/* Message Bubble */}
              <div
                className={`max-w-2xl p-5 text-xs leading-relaxed space-y-4 ${
                  msg.sender === 'user'
                    ? 'bg-[#1a1a1a] text-white font-sans text-sm'
                    : 'bg-[#f8f7f4] border border-[#e2e1de] text-[#1a1a1a]'
                }`}
              >
                {/* Deterministic Evidence Card if available */}
                {msg.evidence && (
                  <div className="bg-white border-2 border-[#1a1a1a] p-4 space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#e2e1de]">
                      <div className="flex items-center space-x-1.5 text-[#248a3d] font-bold meta">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Deterministic Evidence Block</span>
                      </div>
                      <span
                        className={`tag text-[9px] ${
                          msg.evidence.confidenceLevel === 'HIGH'
                            ? 'border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10'
                            : 'border-amber-600 text-amber-700 bg-amber-50'
                        }`}
                      >
                        Confidence: {msg.evidence.confidenceLevel}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="meta text-[#1a1a1a]/50 block">Calculated Metric</span>
                        <div className="font-mono-space text-lg font-bold text-[#1a1a1a]">
                          {msg.evidence.formattedValue}
                        </div>
                        <span className="meta text-[#1a1a1a]/40">{msg.evidence.metricName}</span>
                      </div>

                      <div>
                        <span className="meta text-[#1a1a1a]/50 block">Top Segment</span>
                        <div className="font-mono-space text-lg font-bold text-[#1a1a1a] truncate">
                          {msg.evidence.topSegment || 'N/A'}
                        </div>
                        <span className="meta text-[#248a3d] font-bold">
                          {msg.evidence.topSegmentSharePct !== undefined ? `${msg.evidence.topSegmentSharePct}% share` : 'Share N/A'}
                        </span>
                      </div>
                    </div>

                    {/* Breakdown bars */}
                    {msg.breakdown && msg.breakdown.length > 0 && (
                      <div className="pt-2 border-t border-[#e2e1de] space-y-1.5">
                        <span className="meta text-[#1a1a1a]/50 block">Segment Distribution:</span>
                        <div className="space-y-1">
                          {msg.breakdown.slice(0, 4).map((b) => (
                            <div key={b.name} className="flex items-center justify-between text-[11px] font-mono-space">
                              <span className="text-[#1a1a1a]/80 truncate max-w-[150px]">{b.name}</span>
                              {b.sharePct !== undefined ? (
                                <div className="flex items-center space-x-2">
                                  <div className="w-20 bg-[#f0eee9] h-2 border border-[#e2e1de] overflow-hidden">
                                    <div className="bg-[#1a1a1a] h-full" style={{ width: `${Math.min(100, Math.max(0, b.sharePct))}%` }} />
                                  </div>
                                  <span className="w-10 text-right text-[#1a1a1a] font-bold">{b.sharePct}%</span>
                                </div>
                              ) : (
                                <span className="text-right text-[#1a1a1a] font-bold">{b.value.toLocaleString()}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="meta text-[#1a1a1a]/40 text-[10px] pt-1">
                      {msg.evidence.methodology}
                    </div>
                  </div>
                )}

                {/* AI Reasoning Narrative */}
                <div className="font-sans text-xs sm:text-sm leading-relaxed">
                  <ReactMarkdown>{msg.text}</ReactMarkdown>
                </div>

                {/* DAX Snippet if provided */}
                {msg.daxSnippet && (
                  <div className="bg-white border border-[#1a1a1a] p-3.5 mt-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#e2e1de] mb-2">
                      <span className="meta text-[#1a1a1a] font-bold flex items-center space-x-1.5">
                        <Terminal className="w-3.5 h-3.5" />
                        <span>Generated DAX Measure</span>
                      </span>
                      <button
                        onClick={() => handleCopy(msg.daxSnippet!, `${msg.id}-dax`)}
                        className="flex items-center space-x-1 meta text-[#1a1a1a] hover:underline"
                      >
                        {copiedId === `${msg.id}-dax` ? (
                          <Check className="w-3 h-3 text-[#248a3d]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedId === `${msg.id}-dax` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="font-mono-space text-xs text-[#1a1a1a] overflow-x-auto whitespace-pre-wrap">
                      {msg.daxSnippet}
                    </pre>
                  </div>
                )}

                {/* SQL Snippet if provided */}
                {msg.sqlSnippet && (
                  <div className="bg-white border border-[#1a1a1a] p-3.5 mt-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#e2e1de] mb-2">
                      <span className="meta text-[#1a1a1a] font-bold flex items-center space-x-1.5">
                        <FileCode className="w-3.5 h-3.5" />
                        <span>Generated SQL Transformation</span>
                      </span>
                      <button
                        onClick={() => handleCopy(msg.sqlSnippet!, `${msg.id}-sql`)}
                        className="flex items-center space-x-1 meta text-[#1a1a1a] hover:underline"
                      >
                        {copiedId === `${msg.id}-sql` ? (
                          <Check className="w-3 h-3 text-[#248a3d]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedId === `${msg.id}-sql` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="font-mono-space text-xs text-[#1a1a1a] overflow-x-auto whitespace-pre-wrap">
                      {msg.sqlSnippet}
                    </pre>
                  </div>
                )}

                {/* Suggested Action Chips */}
                {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                  <div className="pt-3 border-t border-[#e2e1de] space-y-2">
                    <span className="meta text-[#1a1a1a]/50 block">
                      Suggested Inquiries:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {msg.suggestedActions.map((action, idx) => (
                        <button
                          key={idx}
                          onClick={() => handleSend(action)}
                          className="tag border-[#1a1a1a]/40 bg-white text-[#1a1a1a] hover:bg-[#1a1a1a] hover:text-white transition-colors text-left"
                        >
                          {action}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  className={`meta ${
                    msg.sender === 'user' ? 'text-white/60 text-right' : 'text-[#1a1a1a]/40'
                  }`}
                >
                  {msg.timestamp}
                </div>
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex items-start space-x-3">
              <div className="w-7 h-7 flex items-center justify-center shrink-0 font-mono-space text-xs font-bold border border-[#1a1a1a] bg-white text-[#1a1a1a]">
                A
              </div>
              <div className="bg-[#f8f7f4] border border-[#e2e1de] p-4 text-xs font-mono-space text-[#1a1a1a]/70 flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-[#1a1a1a] animate-spin" />
                <span>Executing deterministic query and synthesizing reasoning...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Form */}
        <div className="p-4 bg-[#f8f7f4] border-t border-[#1a1a1a]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend(inputQuery);
            }}
            className="flex items-center space-x-2"
          >
            <input
              type="text"
              placeholder="Ask an analytical question e.g. 'Why did margin decline?', 'Show underperforming regions'..."
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              disabled={isLoading}
              className="flex-1 bg-white border border-[#1a1a1a] px-4 py-2.5 text-xs text-[#1a1a1a] font-mono-space placeholder-[#1a1a1a]/40 focus:outline-none focus:bg-white"
            />
            <button
              type="submit"
              disabled={isLoading || !inputQuery.trim()}
              className="btn-black shrink-0 !py-2.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Query</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
