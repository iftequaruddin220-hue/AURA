import React from 'react';
import { X, History, RotateCcw, Clock, Check } from 'lucide-react';
import { DashboardVersion } from './types';

interface VersionHistoryModalProps {
  isOpen: boolean;
  versions: DashboardVersion[];
  currentVersionId?: string;
  onClose: () => void;
  onRestore: (version: DashboardVersion) => void;
}

export const VersionHistoryModal: React.FC<VersionHistoryModalProps> = ({
  isOpen,
  versions,
  currentVersionId,
  onClose,
  onRestore,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white border-2 border-[#1a1a1a] shadow-2xl max-w-lg w-full">
        {/* Header */}
        <div className="p-4 border-b border-[#e2e1de] bg-[#f8f7f4] flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="p-1.5 bg-[#1a1a1a] text-white">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-serif-cormorant text-xl font-normal text-[#1a1a1a]">
                Dashboard Version History
              </h3>
              <p className="text-[10px] font-mono-space text-[#1a1a1a]/60">
                Snapshots and automated rollback checkpoint ledger
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-[#eae8e3] text-[#1a1a1a] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* List of Versions */}
        <div className="p-4 max-h-80 overflow-y-auto space-y-3 font-mono-space text-xs">
          {versions.length === 0 ? (
            <div className="text-center py-6 text-[#1a1a1a]/40">
              No previous snapshot versions saved for this dashboard yet.
            </div>
          ) : (
            versions.map((ver, idx) => {
              const versionKey = ver.id || ver.versionId || `ver-${ver.timestamp || idx}-${idx}`;
              const isCurrent = (currentVersionId && (currentVersionId === ver.id || currentVersionId === ver.versionId)) || idx === 0;

              return (
                <div
                  key={versionKey}
                  className={`p-3 border flex items-center justify-between transition-all ${
                    isCurrent
                      ? 'border-[#1a1a1a] bg-[#f8f7f4]'
                      : 'border-[#e2e1de] bg-white hover:border-[#1a1a1a]/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center space-x-2 mb-1">
                      <span className="font-bold text-[#1a1a1a]">{ver.versionName}</span>
                      {isCurrent && (
                        <span className="text-[9px] bg-[#248a3d] text-white px-1.5 py-0.2 font-bold flex items-center space-x-0.5">
                          <Check className="w-2.5 h-2.5" />
                          <span>Active</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#1a1a1a]/50 flex items-center space-x-1">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(ver.timestamp).toLocaleString()}</span>
                    </div>
                    <div className="text-[10px] text-[#1a1a1a]/70 mt-1">
                      {ver.description || ver.comment || 'Saved Snapshot'} &bull;{' '}
                      {ver.definition?.visuals?.length ?? ver.visualCount ?? 0} visuals
                    </div>
                  </div>

                  {!isCurrent && (
                    <button
                      onClick={() => {
                        onRestore(ver);
                        onClose();
                      }}
                      className="px-2.5 py-1 border border-[#1a1a1a] text-[#1a1a1a] hover:bg-[#1a1a1a] hover:text-white transition-colors text-[10px] font-bold flex items-center space-x-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-[#e2e1de] bg-[#f8f7f4] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 border border-[#1a1a1a] text-xs font-mono-space font-bold hover:bg-white cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
