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
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Personal Analytical Workspace ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              My Analysis &amp; Saved Insights
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Curated bookmarked insights, favorite metrics, pinned What-If scenarios, and historical questions saved across your active workspace.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
              {bookmarks.length} Pinned Assets
            </span>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-6">
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'INSIGHT', 'METRIC', 'SCENARIO', 'FORECAST'].map((t) => (
              <button
                key={t}
                onClick={() => setFilterType(t)}
                className={filterType === t ? 'btn-black !py-1 text-xs' : 'btn-outline !py-1 text-xs'}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#1a1a1a]/40" />
            <input
              type="text"
              placeholder="Search saved analysis..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 bg-white border border-[#1a1a1a] text-xs font-mono-space w-64"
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
