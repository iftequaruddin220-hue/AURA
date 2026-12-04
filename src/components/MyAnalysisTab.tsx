import React, { useState } from 'react';
import {
  Bookmark,
  Sparkles,
  TrendingUp,
  History,
  Trash2,
  ExternalLink,
  Search,
  Filter,
  BarChart3,
  HelpCircle,
} from 'lucide-react';
import { SavedInsightBookmark, ActiveTab, DatasetState } from '../types';
import { enterprisePlatform } from '../lib/enterprisePlatformService';

interface MyAnalysisTabProps {
  dataset: DatasetState | null;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const MyAnalysisTab: React.FC<MyAnalysisTabProps> = ({
  dataset,
  onNavigateTab,
}) => {
  const [bookmarks, setBookmarks] = useState<SavedInsightBookmark[]>(
    enterprisePlatform.getBookmarks()
  );
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const handleDeleteBookmark = (id: string) => {
    enterprisePlatform.removeBookmark(id);
    setBookmarks(enterprisePlatform.getBookmarks());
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
            <div className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-xs font-medium text-[#92400E] mb-2">
              Saved on this device (browser-local)
            </div>
            <h2 className="text-xl font-bold text-[#111827] tracking-tight">
              Saved Views &amp; Bookmarked Insights
            </h2>
            <p className="text-xs text-[#667085] mt-1 max-w-2xl">
              Pinned insights, metrics, and What-If scenarios stored locally in this browser. Bookmarks are device-local and do not sync across team members.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <span className="inline-flex items-center rounded-md border border-[#E4E7EC] bg-[#F9FAFB] px-2.5 py-1 text-xs font-medium text-[#344054] aura-tabular">
              {bookmarks.length} Local Bookmark{bookmarks.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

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
              placeholder="Search local bookmarks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 bg-white border border-[#E4E7EC] rounded-lg text-xs text-[#111827] w-64"
            />
          </div>
        </div>
      </div>

      {/* Bookmarks Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredBookmarks.length === 0 ? (
          <div className="col-span-full bg-white border border-[#e2e1de] p-12 text-center text-xs font-mono-space text-[#1a1a1a]/60">
            No saved insights found in this view. Bookmark insights from the Autonomous Analyst or Metrics Studio.
          </div>
        ) : (
          filteredBookmarks.map((b) => (
            <div
              key={b.id}
              className="bg-white border border-[#e2e1de] p-5 space-y-3 hover:border-[#1a1a1a] transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10 font-bold">
                    {b.type}
                  </span>
                  <span className="text-[10px] text-[#1a1a1a]/50 font-mono-space">
                    {new Date(b.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <h4 className="font-serif-cormorant text-xl font-bold text-[#1a1a1a] leading-tight">
                  {b.title}
                </h4>
                <p className="text-xs text-[#1a1a1a]/70 font-mono-space mt-2 leading-relaxed">
                  {b.preview}
                </p>
              </div>

              <div className="pt-3 border-t border-[#e2e1de] flex items-center justify-between text-xs font-mono-space">
                <button
                  onClick={() => onNavigateTab(b.targetTab)}
                  className="text-[#248a3d] hover:underline font-bold flex items-center space-x-1 cursor-pointer"
                >
                  <span>Open in {b.targetTab}</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
                <button
                  onClick={() => handleDeleteBookmark(b.id)}
                  className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                  title="Remove bookmark"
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
