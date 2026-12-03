import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Layers,
  FileSpreadsheet,
  Check,
  Plus,
  Trash2,
  ArrowRight,
  GitMerge,
  Link,
  Combine,
  CheckCircle2,
  AlertTriangle,
  Upload,
  Info
} from 'lucide-react';
import { DatasetState } from '../types';

interface MergeFilesModalProps {
  isOpen: boolean;
  onClose: () => void;
  datasets: DatasetState[];
  activeDatasetId: string | null;
  onSelectDataset: (filename: string) => void;
  onDeleteDataset: (filename: string) => void;
  onUploadMoreFiles: (files: File[]) => void;
  onExecuteUnion: (selectedFiles: string[], customName?: string) => void;
  onExecuteJoin: (
    leftFile: string,
    rightFile: string,
    joinKey: string,
    joinType: 'left' | 'inner' | 'full',
    customName?: string
  ) => void;
}

export const MergeFilesModal: React.FC<MergeFilesModalProps> = ({
  isOpen,
  onClose,
  datasets,
  activeDatasetId,
  onSelectDataset,
  onDeleteDataset,
  onUploadMoreFiles,
  onExecuteUnion,
  onExecuteJoin,
}) => {
  const [activeTab, setActiveTab] = useState<'manage' | 'union' | 'join'>('manage');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Union State
  const [selectedUnionFiles, setSelectedUnionFiles] = useState<string[]>([]);
  const [unionName, setUnionName] = useState<string>('');

  // Join State
  const [leftFile, setLeftFile] = useState<string>('');
  const [rightFile, setRightFile] = useState<string>('');
  const [selectedJoinKey, setSelectedJoinKey] = useState<string>('');
  const [joinType, setJoinType] = useState<'left' | 'inner' | 'full'>('left');
  const [joinName, setJoinName] = useState<string>('');

  // Initialize selection defaults
  React.useEffect(() => {
    if (datasets.length >= 2) {
      setSelectedUnionFiles([datasets[0].filename, datasets[1].filename]);
      setLeftFile(datasets[0].filename);
      setRightFile(datasets[1].filename);
    } else if (datasets.length === 1) {
      setSelectedUnionFiles([datasets[0].filename]);
      setLeftFile(datasets[0].filename);
      setRightFile('');
    }
  }, [datasets]);

  // Compute common columns between left and right file for join
  const commonJoinColumns = useMemo(() => {
    if (!leftFile || !rightFile || leftFile === rightFile) return [];
    const dLeft = datasets.find((d) => d.filename === leftFile);
    const dRight = datasets.find((d) => d.filename === rightFile);
    if (!dLeft || !dRight || dLeft.cleanedRows.length === 0 || dRight.cleanedRows.length === 0) return [];

    const leftKeys = Object.keys(dLeft.cleanedRows[0]);
    const rightKeys = new Set(Object.keys(dRight.cleanedRows[0]));

    return leftKeys.filter((k) => rightKeys.has(k) && k !== '_source_file');
  }, [leftFile, rightFile, datasets]);

  // Set default join key when common columns change
  React.useEffect(() => {
    if (commonJoinColumns.length > 0) {
      // Prioritize columns that look like IDs or Keys
      const idKey = commonJoinColumns.find(
        (k) =>
          k.toLowerCase().includes('id') ||
          k.toLowerCase().includes('code') ||
          k.toLowerCase().includes('key')
      );
      setSelectedJoinKey(idKey || commonJoinColumns[0]);
    } else {
      setSelectedJoinKey('');
    }
  }, [commonJoinColumns]);

  // Union Preview Stats
  const unionStats = useMemo(() => {
    const picked = datasets.filter((d) => selectedUnionFiles.includes(d.filename));
    const totalRows = picked.reduce((acc, d) => acc + d.cleanedRows.length, 0);
    const allCols = new Set<string>();
    picked.forEach((d) => {
      if (d.cleanedRows[0]) {
        Object.keys(d.cleanedRows[0]).forEach((c) => allCols.add(c));
      }
    });
    return {
      fileCount: picked.length,
      totalRows,
      colCount: allCols.size,
    };
  }, [datasets, selectedUnionFiles]);

  if (!isOpen) return null;

  const handleUnionSubmit = () => {
    if (selectedUnionFiles.length < 2) return;
    onExecuteUnion(selectedUnionFiles, unionName.trim() || undefined);
    onClose();
  };

  const handleJoinSubmit = () => {
    if (!leftFile || !rightFile || !selectedJoinKey) return;
    onExecuteJoin(leftFile, rightFile, selectedJoinKey, joinType, joinName.trim() || undefined);
    onClose();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onUploadMoreFiles(Array.from(e.target.files));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1a1a1a]/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6">
      <div className="bg-white border-2 border-[#1a1a1a] max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl relative">
        {/* Modal Header */}
        <div className="p-5 sm:p-6 bg-[#f8f7f4] border-b border-[#1a1a1a] flex items-center justify-between">
          <div>
            <div className="meta text-[#248a3d] font-bold mb-1 flex items-center space-x-2">
              <Layers className="w-3.5 h-3.5" />
              <span>[ Multi-Dataset Workspace &amp; Merge Studio ]</span>
            </div>
            <h2 className="font-serif-cormorant text-2xl sm:text-3xl font-semibold text-[#1a1a1a] tracking-tight">
              Manage, Toggle &amp; Merge Datasets
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
              {datasets.length} dataset{datasets.length === 1 ? '' : 's'} loaded in workspace &bull; Switch active analysis or combine files
            </p>
          </div>

          <button
            onClick={onClose}
            className="text-[#1a1a1a]/60 hover:text-[#1a1a1a] p-1.5 border border-[#1a1a1a]/30 hover:border-[#1a1a1a] bg-white cursor-pointer transition-colors"
            title="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Navigation Tabs */}
        <div className="px-6 bg-white border-b border-[#e2e1de] flex items-center space-x-4">
          <button
            onClick={() => setActiveTab('manage')}
            className={`py-3 text-xs font-mono-space uppercase tracking-wider font-bold border-b-2 cursor-pointer transition-all ${
              activeTab === 'manage'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            All Datasets ({datasets.length})
          </button>
          <button
            onClick={() => setActiveTab('union')}
            className={`py-3 text-xs font-mono-space uppercase tracking-wider font-bold border-b-2 flex items-center space-x-1.5 cursor-pointer transition-all ${
              activeTab === 'union'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <Combine className="w-3.5 h-3.5" />
            <span>Union / Append Rows</span>
          </button>
          <button
            onClick={() => setActiveTab('join')}
            className={`py-3 text-xs font-mono-space uppercase tracking-wider font-bold border-b-2 flex items-center space-x-1.5 cursor-pointer transition-all ${
              activeTab === 'join'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span>Relational Join on Key</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {/* TAB 1: MANAGE & TOGGLE DATASETS */}
          {activeTab === 'manage' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="meta text-[#1a1a1a] font-bold">Loaded Datasets in Session</span>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-black !py-1.5 !px-3 text-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Upload More Files</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".xlsx,.xls,.csv,.tsv,.json"
                  onChange={handleFileInputChange}
                  className="hidden"
                />
              </div>

              {datasets.length === 0 ? (
                <div className="text-center py-12 border-2 border-dashed border-[#1a1a1a]/30 p-8">
                  <FileSpreadsheet className="w-8 h-8 text-[#1a1a1a]/40 mx-auto mb-2" />
                  <p className="font-mono-space text-xs text-[#1a1a1a]/60">No datasets currently loaded.</p>
                </div>
              ) : (
                <div className="border border-[#1a1a1a] divide-y divide-[#e2e1de] bg-white">
                  {datasets.map((d) => {
                    const isActive = d.filename === activeDatasetId;
                    return (
                      <div
                        key={d.filename}
                        className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                          isActive ? 'bg-[#248a3d]/5 border-l-4 border-l-[#248a3d]' : 'hover:bg-[#f8f7f4]'
                        }`}
                      >
                        <div className="space-y-1 max-w-lg">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono-space font-bold text-sm text-[#1a1a1a] truncate" title={d.filename}>
                              {d.filename}
                            </span>
                            {isActive && (
                              <span className="text-[10px] font-mono-space font-bold px-2 py-0.5 bg-[#248a3d] text-white">
                                ACTIVE ANALYTICS
                              </span>
                            )}
                            {d.isMerged && (
                              <span className="text-[10px] font-mono-space font-bold px-2 py-0.5 bg-[#1a1a1a] text-white">
                                MERGED
                              </span>
                            )}
                          </div>
                          <div className="text-[0.7rem] font-mono-space text-[#1a1a1a]/60 flex flex-wrap items-center gap-3">
                            <span>Format: {d.fileType}</span>
                            <span>&bull;</span>
                            <span>{d.cleanedRows.length.toLocaleString()} Clean Rows</span>
                            <span>&bull;</span>
                            <span>{d.columnProfiles.length} Columns</span>
                            <span>&bull;</span>
                            <span>Domain: {d.domain.inferredDomain}</span>
                            <span>&bull;</span>
                            <span className="text-[#248a3d] font-semibold">Health: {d.qualityReport.healthScore}</span>
                          </div>
                        </div>

                        <div className="flex items-center space-x-2 shrink-0">
                          {!isActive ? (
                            <button
                              onClick={() => {
                                onSelectDataset(d.filename);
                                onClose();
                              }}
                              className="btn-outline !py-1.5 !px-3 text-xs flex items-center space-x-1.5 cursor-pointer"
                              title="Set this dataset as active for all tabs"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Switch to File</span>
                            </button>
                          ) : (
                            <span className="text-xs font-mono-space text-[#248a3d] font-bold px-3 py-1 flex items-center space-x-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Currently Active</span>
                            </span>
                          )}

                          <button
                            onClick={() => onDeleteDataset(d.filename)}
                            className="p-2 text-rose-600 hover:text-rose-800 hover:bg-rose-50 border border-transparent hover:border-rose-300 cursor-pointer transition-colors"
                            title="Remove file from workspace"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {datasets.length >= 2 && (
                <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de] flex items-center justify-between">
                  <div className="text-xs text-[#1a1a1a]/70 font-mono-space">
                    Want to combine these files? Use <strong>Union / Append</strong> to stack rows or <strong>Relational Join</strong> to link them by an ID key.
                  </div>
                  <div className="flex space-x-2">
                    <button
                      onClick={() => setActiveTab('union')}
                      className="btn-outline !py-1 !px-3 text-xs"
                    >
                      Union Merge &rarr;
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: UNION / APPEND ROWS */}
          {activeTab === 'union' && (
            <div className="space-y-6">
              <div className="p-4 bg-[#fcfbf9] border border-[#1a1a1a]">
                <h3 className="font-serif-cormorant text-xl font-semibold text-[#1a1a1a] mb-1">
                  Union &bull; Stack Multiple Datasets
                </h3>
                <p className="text-xs text-[#1a1a1a]/70 leading-relaxed font-sans">
                  Combine rows from multiple files (e.g. multi-month reports, regional branches, or sequential batches) into one consolidated dataset. AURA preserves all columns and automatically appends a <code className="bg-[#e6e4e0] px-1 py-0.5 font-mono-space">_source_file</code> column for origin tracking.
                </p>
              </div>

              {/* Selection Checkboxes */}
              <div>
                <span className="meta text-[#1a1a1a] font-bold block mb-2">Select Datasets to Union:</span>
                <div className="border border-[#1a1a1a] divide-y divide-[#e2e1de] bg-white">
                  {datasets.map((d) => {
                    const isChecked = selectedUnionFiles.includes(d.filename);
                    return (
                      <label
                        key={d.filename}
                        className="p-3.5 flex items-center justify-between cursor-pointer hover:bg-[#f8f7f4]"
                      >
                        <div className="flex items-center space-x-3">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedUnionFiles((prev) => [...prev, d.filename]);
                              } else {
                                setSelectedUnionFiles((prev) => prev.filter((f) => f !== d.filename));
                              }
                            }}
                            className="w-4 h-4 text-[#1a1a1a] accent-[#1a1a1a]"
                          />
                          <span className="font-mono-space text-xs font-bold text-[#1a1a1a]">
                            {d.filename}
                          </span>
                        </div>
                        <div className="text-[0.68rem] font-mono-space text-[#1a1a1a]/60">
                          {d.cleanedRows.length.toLocaleString()} rows &bull; {d.columnProfiles.length} cols
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Union Preview Metrics */}
              <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de] grid grid-cols-3 gap-4 text-center font-mono-space text-xs">
                <div>
                  <div className="text-[0.65rem] text-[#1a1a1a]/50 uppercase">Files Selected</div>
                  <div className="text-xl font-bold text-[#1a1a1a] mt-1">{unionStats.fileCount}</div>
                </div>
                <div>
                  <div className="text-[0.65rem] text-[#1a1a1a]/50 uppercase">Combined Rows</div>
                  <div className="text-xl font-bold text-[#248a3d] mt-1">{unionStats.totalRows.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-[0.65rem] text-[#1a1a1a]/50 uppercase">Aligned Schema Cols</div>
                  <div className="text-xl font-bold text-[#1a1a1a] mt-1">{unionStats.colCount}</div>
                </div>
              </div>

              {/* Output Dataset Name */}
              <div>
                <label className="meta text-[#1a1a1a] font-bold block mb-1.5">
                  Consolidated Dataset Name (Optional):
                </label>
                <input
                  type="text"
                  value={unionName}
                  onChange={(e) => setUnionName(e.target.value)}
                  placeholder={`Merged_Union_${selectedUnionFiles.length}_Files`}
                  className="w-full p-2.5 bg-[#f8f7f4] border border-[#1a1a1a] text-xs font-mono-space focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('manage')}
                  className="btn-outline !py-2 !px-4 text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedUnionFiles.length < 2}
                  onClick={handleUnionSubmit}
                  className="btn-black !py-2 !px-5 text-xs flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Combine className="w-3.5 h-3.5" />
                  <span>Execute Union Merge</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: RELATIONAL JOIN */}
          {activeTab === 'join' && (
            <div className="space-y-6">
              <div className="p-4 bg-[#fcfbf9] border border-[#1a1a1a]">
                <h3 className="font-serif-cormorant text-xl font-semibold text-[#1a1a1a] mb-1">
                  Relational Join &bull; Merge on Common Key
                </h3>
                <p className="text-xs text-[#1a1a1a]/70 leading-relaxed font-sans">
                  Horizontally enrich one dataset with attributes from another based on an ID or matching key column (e.g., Transactions + Customers, or Orders + Products).
                </p>
              </div>

              {datasets.length < 2 ? (
                <div className="p-6 border border-amber-300 bg-amber-50 text-amber-900 text-xs font-mono-space">
                  At least 2 datasets must be loaded to execute a relational join. Please upload another file first.
                </div>
              ) : (
                <>
                  {/* Select Left and Right Dataset */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="meta text-[#1a1a1a] font-bold block mb-1.5">Primary / Left Table:</label>
                      <select
                        value={leftFile}
                        onChange={(e) => setLeftFile(e.target.value)}
                        className="w-full p-2.5 bg-[#f8f7f4] border border-[#1a1a1a] text-xs font-mono-space"
                      >
                        {datasets.map((d) => (
                          <option key={d.filename} value={d.filename}>
                            {d.filename} ({d.cleanedRows.length} rows)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="meta text-[#1a1a1a] font-bold block mb-1.5">Lookup / Right Table:</label>
                      <select
                        value={rightFile}
                        onChange={(e) => setRightFile(e.target.value)}
                        className="w-full p-2.5 bg-[#f8f7f4] border border-[#1a1a1a] text-xs font-mono-space"
                      >
                        {datasets
                          .filter((d) => d.filename !== leftFile)
                          .map((d) => (
                            <option key={d.filename} value={d.filename}>
                              {d.filename} ({d.cleanedRows.length} rows)
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  {/* Join Key Selection */}
                  <div>
                    <label className="meta text-[#1a1a1a] font-bold block mb-1.5">
                      Matching Join Key Column:
                    </label>
                    {commonJoinColumns.length > 0 ? (
                      <div className="flex flex-wrap gap-2 mb-2">
                        {commonJoinColumns.map((col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() => setSelectedJoinKey(col)}
                            className={`px-3 py-1.5 text-xs font-mono-space border cursor-pointer transition-all ${
                              selectedJoinKey === col
                                ? 'bg-[#1a1a1a] text-white border-[#1a1a1a] font-bold'
                                : 'bg-[#f8f7f4] text-[#1a1a1a] border-[#e2e1de] hover:border-[#1a1a1a]'
                            }`}
                          >
                            {col}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="p-3 bg-rose-50 border border-rose-300 text-rose-800 text-xs font-mono-space mb-2">
                        No identical column names detected between the two selected files. Ensure both datasets share a key column (e.g. id, customer_id).
                      </div>
                    )}
                  </div>

                  {/* Join Type */}
                  <div>
                    <label className="meta text-[#1a1a1a] font-bold block mb-1.5">Join Type:</label>
                    <div className="grid grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => setJoinType('left')}
                        className={`p-3 border text-left cursor-pointer transition-all ${
                          joinType === 'left' ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white' : 'border-[#e2e1de] bg-[#f8f7f4] text-[#1a1a1a]'
                        }`}
                      >
                        <div className="font-mono-space font-bold text-xs">LEFT JOIN</div>
                        <div className="text-[0.65rem] opacity-80 mt-1">Keep all left rows, attach matching right fields</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setJoinType('inner')}
                        className={`p-3 border text-left cursor-pointer transition-all ${
                          joinType === 'inner' ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white' : 'border-[#e2e1de] bg-[#f8f7f4] text-[#1a1a1a]'
                        }`}
                      >
                        <div className="font-mono-space font-bold text-xs">INNER JOIN</div>
                        <div className="text-[0.65rem] opacity-80 mt-1">Keep only rows that match in both datasets</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setJoinType('full')}
                        className={`p-3 border text-left cursor-pointer transition-all ${
                          joinType === 'full' ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white' : 'border-[#e2e1de] bg-[#f8f7f4] text-[#1a1a1a]'
                        }`}
                      >
                        <div className="font-mono-space font-bold text-xs">FULL OUTER</div>
                        <div className="text-[0.65rem] opacity-80 mt-1">Keep all rows from both tables</div>
                      </button>
                    </div>
                  </div>

                  {/* Custom Name */}
                  <div>
                    <label className="meta text-[#1a1a1a] font-bold block mb-1.5">Joined Dataset Name:</label>
                    <input
                      type="text"
                      value={joinName}
                      onChange={(e) => setJoinName(e.target.value)}
                      placeholder={`Joined_${leftFile}_and_${rightFile}`}
                      className="w-full p-2.5 bg-[#f8f7f4] border border-[#1a1a1a] text-xs font-mono-space focus:outline-hidden"
                    />
                  </div>

                  <div className="flex items-center justify-end space-x-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('manage')}
                      className="btn-outline !py-2 !px-4 text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!leftFile || !rightFile || !selectedJoinKey}
                      onClick={handleJoinSubmit}
                      className="btn-black !py-2 !px-5 text-xs flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>Execute Relational Join</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
