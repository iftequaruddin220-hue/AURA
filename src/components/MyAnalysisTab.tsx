import React, { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  Database,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { ActiveTab, DatasetState, SavedInsightBookmark } from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  listSavedInsights,
  loadLocalSavedInsights,
  migrateLegacyLocalInsightsToWorkspace,
  removeSavedInsight,
} from '../lib/savedInsightsClient';

interface MyAnalysisTabProps {
  dataset: DatasetState | null;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const MyAnalysisTab: React.FC<MyAnalysisTabProps> = ({ onNavigateTab }) => {
  const { isAuthenticated, activeWorkspaceId, getIdToken } = useAuth();
  const [bookmarks, setBookmarks] = useState<SavedInsightBookmark[]>([]);
  const [source, setSource] = useState<'POSTGRESQL' | 'BROWSER_LOCAL'>(
    isAuthenticated ? 'POSTGRESQL' : 'BROWSER_LOCAL'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [legacyLocalCount, setLegacyLocalCount] = useState(0);
  const [migrating, setMigrating] = useState(false);
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const loadBookmarks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = isAuthenticated ? await getIdToken() : null;
      const result = await listSavedInsights({
        isAuthenticated,
        token,
        workspaceId: activeWorkspaceId,
      });
      setSource(result.source);
      if (result.ok) {
        setBookmarks(result.items);
      } else {
        setBookmarks([]);
        setError(result.error || 'Could not load saved insights.');
      }

      if (isAuthenticated) {
        const localLegacy = await loadLocalSavedInsights();
        setLegacyLocalCount(localLegacy.length);
      } else {
        setLegacyLocalCount(0);
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, activeWorkspaceId, getIdToken]);

  useEffect(() => {
    void loadBookmarks();
  }, [loadBookmarks]);

  const handleDeleteBookmark = async (id: string) => {
    setError(null);
    const token = isAuthenticated ? await getIdToken() : null;
    const res = await removeSavedInsight(id, { isAuthenticated, token });
    if (!res.ok) {
      setError(res.error || 'Failed to delete saved insight.');
      return;
    }
    setBookmarks((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMigrateLegacyLocal = async () => {
    setMigrating(true);
    setError(null);
    setStatusMessage(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setError('Sign in again to migrate local bookmarks.');
        return;
      }
      const result = await migrateLegacyLocalInsightsToWorkspace({
        token,
        workspaceId: activeWorkspaceId,
      });
      setStatusMessage(
        result.failedCount > 0
          ? `Migrated ${result.migratedCount} bookmark(s) to PostgreSQL (${result.failedCount} could not be migrated).`
          : `Migrated ${result.migratedCount} browser-local bookmark(s) into your workspace database.`
      );
      await loadBookmarks();
    } finally {
      setMigrating(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(bookmarks, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aura-saved-insights-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredBookmarks = bookmarks.filter((b) => {
    const matchesType = filterType === 'ALL' || b.type === filterType;
    const matchesSearch =
      b.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.preview.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesType && matchesSearch;
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E4E7EC]">
          <div>
            {source === 'POSTGRESQL' ? (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-medium text-[#065F46] mb-2">
                <Database className="w-3.5 h-3.5" />
                Workspace database (PostgreSQL synced)
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-xs font-medium text-[#92400E] mb-2">
                Saved on this device (browser-local · sign in to sync)
              </div>
            )}
            <h2 className="text-xl font-bold text-[#111827] tracking-tight">
              Saved Views &amp; Bookmarked Insights
            </h2>
            <p className="text-xs text-[#667085] mt-1 max-w-2xl">
              {source === 'POSTGRESQL'
                ? 'Pinned insights, metrics, and What-If scenarios stored in your authenticated PostgreSQL workspace.'
                : 'Pinned insights stored locally in this browser. Sign in to persist bookmarks in your workspace database.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E7EC] bg-[#F9FAFB] px-2.5 py-1.5 text-xs font-medium text-[#344054] aura-tabular">
              <Bookmark className="w-3.5 h-3.5 text-[#2563EB]" />
              {bookmarks.length} Saved Insight{bookmarks.length === 1 ? '' : 's'}
            </span>
            {bookmarks.length > 0 && (
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadBookmarks()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Optional migration banner for existing browser-local bookmarks */}
        {isAuthenticated && legacyLocalCount > 0 && (
          <div className="mt-4 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#1E3A8A]">
              Found <strong>{legacyLocalCount}</strong> older browser-local bookmark{legacyLocalCount === 1 ? '' : 's'} on this device. Migrate them into your PostgreSQL workspace to keep them across devices.
            </div>
            <button
              type="button"
              disabled={migrating}
              onClick={() => void handleMigrateLegacyLocal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 shrink-0 cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              {migrating ? 'Migrating…' : 'Migrate to Workspace'}
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]"
          >
            {error}
          </div>
        )}

        {statusMessage && (
          <div className="mt-4 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs text-[#065F46]">
            {statusMessage}
          </div>
        )}

        {/* Filter and Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-5">
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'INSIGHT', 'METRIC', 'SCENARIO', 'FORECAST'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  filterType === t
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-white text-[#344054] border-[#E4E7EC] hover:bg-[#F9FAFB]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#667085]" />
            <input
              type="text"
              placeholder="Search saved insights..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 bg-white border border-[#E4E7EC] rounded-lg text-xs text-[#111827] w-64"
            />
          </div>
        </div>
      </div>

      {/* Bookmarks Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full bg-white border border-[#E4E7EC] rounded-xl p-12 text-center text-xs text-[#667085]">
            Loading saved insights…
          </div>
        ) : filteredBookmarks.length === 0 ? (
          <div className="col-span-full bg-white border border-[#E4E7EC] rounded-xl p-12 text-center text-xs text-[#667085]">
            No saved insights found in this view. Bookmark insights from the Autonomous Brief to save them here.
          </div>
        ) : (
          filteredBookmarks.map((b) => (
            <div
              key={b.id}
              className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-3 hover:border-[#2563EB]/50 transition-all flex flex-col justify-between shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="inline-flex items-center rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
                    {b.type}
                  </span>
                  <span className="text-[11px] text-[#667085] aura-tabular">
                    {new Date(b.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <h4 className="text-base font-semibold text-[#111827] leading-snug">
                  {b.title}
                </h4>
                <p className="text-xs text-[#475467] mt-2 leading-relaxed">
                  {b.preview}
                </p>
              </div>

              <div className="pt-3 border-t border-[#E4E7EC] flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => onNavigateTab(b.targetTab)}
                  className="text-[#2563EB] hover:underline font-medium flex items-center space-x-1 cursor-pointer"
                >
                  <span>Open in {b.targetTab}</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteBookmark(b.id)}
                  className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                  title="Remove saved insight"
                  aria-label="Remove saved insight"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
