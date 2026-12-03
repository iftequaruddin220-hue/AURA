import React, { useRef, useState, useEffect } from 'react';
import {
  Upload,
  Download,
  Trash2,
  AlertTriangle,
  X,
  ChevronDown,
  GitMerge,
  Check,
  Plus,
  Search,
  Shield,
  LogIn,
  LogOut,
  User as UserIcon,
} from 'lucide-react';
import { DatasetState, UserRole } from '../types';
import { useAuth } from '../contexts/AuthContext';

interface HeaderProps {
  dataset?: DatasetState | null;
  datasets?: DatasetState[];
  activeDatasetId?: string | null;
  onSelectDataset?: (filename: string) => void;
  onFileUpload: (files: File[]) => void;
  onOpenExport: () => void;
  onOpenMergeModal?: () => void;
  onDeleteFile?: () => void;
  isAnalyzing: boolean;
  onOpenCommandPalette?: () => void;
  onOpenAdmin?: () => void;
  currentRole?: UserRole;
  onRoleChange?: (role: UserRole) => void;
}

export const Header: React.FC<HeaderProps> = ({
  dataset,
  datasets = [],
  activeDatasetId,
  onSelectDataset,
  onFileUpload,
  onOpenExport,
  onOpenMergeModal,
  onDeleteFile,
  onOpenCommandPalette,
  onOpenAdmin,
}) => {
  const { isAuthenticated, profile, signInWithGoogle, signOutUser, isLoading: authLoading } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showFileDropdown, setShowFileDropdown] = useState(false);
  const [showAccountDropdown, setShowAccountDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const accountDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowFileDropdown(false);
      }
      if (accountDropdownRef.current && !accountDropdownRef.current.contains(event.target as Node)) {
        setShowAccountDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFileUpload(Array.from(e.target.files));
    }
  };

  const isExcellent = dataset?.qualityReport.healthScore === 'EXCELLENT';
  const effectiveDatasets = datasets.length > 0 ? datasets : dataset ? [dataset] : [];

  return (
    <header className="h-16 bg-[#f8f7f4] border-b-2 border-[#1a1a1a] px-4 sm:px-8 lg:px-10 flex items-center justify-between sticky top-0 z-40 transition-colors">
      {/* Brand Identity & File Switcher */}
      <div className="flex items-center space-x-3 sm:space-x-4">
        <div className="flex items-baseline space-x-2.5">
          <span className="font-serif-cormorant text-3xl sm:text-4xl italic font-semibold tracking-tight text-[#1a1a1a] select-none">
            Aura.
          </span>
          <span className="hidden sm:inline-block tag border-[#1a1a1a]/40 text-[#1a1a1a] bg-[#e6e4e0]/60">
            Autonomous Senior Analyst
          </span>
        </div>

        {/* Dataset Quick Switcher Dropdown (when files loaded) */}
        {effectiveDatasets.length > 0 && (
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setShowFileDropdown((prev) => !prev)}
              className="flex items-center space-x-2 px-3 py-1.5 bg-white border border-[#1a1a1a] hover:bg-[#f4f2ee] text-xs font-mono-space transition-colors cursor-pointer shadow-2xs"
              title="Toggle active dataset or merge files"
            >
              <span className="w-2 h-2 rounded-full bg-[#248a3d]" />
              <span className="font-bold text-[#1a1a1a] max-w-[140px] sm:max-w-[180px] truncate">
                {dataset?.filename || 'Select File'}
              </span>
              {effectiveDatasets.length > 1 && (
                <span className="text-[10px] px-1.5 py-0.2 bg-[#1a1a1a] text-white font-bold">
                  {effectiveDatasets.length} Files
                </span>
              )}
              <ChevronDown className="w-3.5 h-3.5 text-[#1a1a1a]/60" />
            </button>

            {/* Dropdown Menu */}
            {showFileDropdown && (
              <div className="absolute left-0 mt-1 w-72 sm:w-80 bg-white border-2 border-[#1a1a1a] shadow-xl z-50 p-2 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-2 py-1.5 meta text-[#1a1a1a]/60 border-b border-[#e2e1de] flex items-center justify-between">
                  <span>Switch Active File ({effectiveDatasets.length})</span>
                  <button
                    onClick={() => {
                      setShowFileDropdown(false);
                      onOpenMergeModal?.();
                    }}
                    className="text-[#248a3d] font-bold hover:underline cursor-pointer"
                  >
                    Manage / Merge &rarr;
                  </button>
                </div>

                <div className="max-h-60 overflow-y-auto divide-y divide-[#e2e1de] py-1">
                  {effectiveDatasets.map((d) => {
                    const isCurrent = d.filename === (dataset?.filename || activeDatasetId);
                    return (
                      <button
                        key={d.filename}
                        onClick={() => {
                          onSelectDataset?.(d.filename);
                          setShowFileDropdown(false);
                        }}
                        className={`w-full text-left p-2 flex items-center justify-between text-xs font-mono-space transition-colors cursor-pointer ${
                          isCurrent ? 'bg-[#248a3d]/10 text-[#1a1a1a] font-bold' : 'hover:bg-[#f8f7f4] text-[#1a1a1a]/80'
                        }`}
                      >
                        <div className="truncate pr-2">
                          <div className="truncate">{d.filename}</div>
                          <div className="text-[0.65rem] text-[#1a1a1a]/50 font-normal">
                            {d.cleanedRows.length.toLocaleString()} rows &bull; {d.domain.inferredDomain}
                          </div>
                        </div>
                        {isCurrent && <Check className="w-4 h-4 text-[#248a3d] shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-[#e2e1de] flex items-center justify-between gap-2">
                  <button
                    onClick={() => {
                      setShowFileDropdown(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex-1 py-1.5 px-2 bg-[#f8f7f4] border border-[#1a1a1a]/40 hover:border-[#1a1a1a] text-[0.7rem] font-mono-space text-center flex items-center justify-center space-x-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Upload File</span>
                  </button>
                  {effectiveDatasets.length >= 2 && (
                    <button
                      onClick={() => {
                        setShowFileDropdown(false);
                        onOpenMergeModal?.();
                      }}
                      className="flex-1 py-1.5 px-2 bg-[#1a1a1a] text-white border border-[#1a1a1a] hover:bg-[#2d2d2d] text-[0.7rem] font-mono-space text-center flex items-center justify-center space-x-1 cursor-pointer"
                    >
                      <GitMerge className="w-3 h-3" />
                      <span>Merge Files</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Center / Right Metadata & Action Buttons */}
      <div className="flex items-center space-x-2 sm:space-x-3">
        {/* Monospace Metadata Tag */}
        {dataset && (
          <div className="hidden xl:flex items-center space-x-2 meta text-[#1a1a1a]/70 mr-1">
            <span className="flex items-center space-x-1">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isExcellent ? 'bg-[#248a3d]' : 'bg-amber-600'
                }`}
              />
              <span>Health: {dataset.qualityReport.healthScore}</span>
            </span>
            <span>&bull;</span>
            <span>{dataset.cleanedRows.length.toLocaleString()} Rows</span>
          </div>
        )}

        {/* Hidden File Input supporting multiple files */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv,.tsv,.json"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Global Command Palette Trigger */}
        {onOpenCommandPalette && (
          <button
            onClick={onOpenCommandPalette}
            className="hidden sm:flex items-center space-x-2 px-3 py-1.5 bg-[#f4f2ee] hover:bg-[#e6e4e0] border border-[#1a1a1a] text-xs font-mono-space transition-colors cursor-pointer"
            title="Open Global Command Palette (⌘K / Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-[#1a1a1a]" />
            <span className="font-bold text-[#1a1a1a]">Command</span>
            <kbd className="text-[10px] bg-white border border-[#e2e1de] px-1 py-0.2 rounded-xs font-mono-space">
              ⌘K
            </kbd>
          </button>
        )}

        {/* Upload Button */}
        <button
          onClick={() => fileInputRef.current?.click()}
          className="btn-black flex items-center space-x-1.5 !px-3 sm:!px-4"
          title="Upload CSV, Excel, or JSON files (supports multiple files)"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{dataset ? '+ Add File' : 'Upload Data'}</span>
        </button>

        {/* Merge / Workspace Files Button */}
        {dataset && (
          <button
            onClick={onOpenMergeModal}
            className="btn-outline flex items-center space-x-1.5 !px-3 sm:!px-4"
            title="Manage multiple files or execute Union / Relational Join"
          >
            <GitMerge className="w-3.5 h-3.5 text-[#248a3d]" />
            <span className="hidden sm:inline">
              {effectiveDatasets.length >= 2 ? 'Merge / Files' : 'Files & Merge'}
            </span>
            {effectiveDatasets.length > 1 && (
              <span className="text-[10px] px-1.5 py-0.2 bg-[#1a1a1a] text-white font-mono-space font-bold rounded-xs">
                {effectiveDatasets.length}
              </span>
            )}
          </button>
        )}

        {/* Export Button (only active if dataset is loaded) */}
        {dataset && (
          <button
            onClick={onOpenExport}
            className="btn-outline flex items-center space-x-1.5 !px-3 sm:!px-4"
            title="Export Cleaned Dataset, SQL, DAX, or Briefing"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
        )}

        {/* Delete File Button (only active if dataset is loaded) */}
        {dataset && (
          <button
            onClick={() => setShowDeleteModal(true)}
            className="btn-outline flex items-center space-x-1.5 !px-3 sm:!px-4 hover:border-rose-600 hover:text-rose-700 hover:bg-rose-50/60 transition-colors"
            title="Delete current dataset from workspace"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
            <span className="hidden md:inline">Delete File</span>
          </button>
        )}

        {/* Authenticated User / Sign In */}
        {!authLoading && (
          <div className="relative" ref={accountDropdownRef}>
            {isAuthenticated && profile ? (
              <>
                <button
                  onClick={() => setShowAccountDropdown((prev) => !prev)}
                  className="flex items-center space-x-2 px-3 py-1.5 bg-white border border-[#1a1a1a] hover:bg-[#f4f2ee] text-xs font-mono-space transition-colors cursor-pointer"
                  title="Workspace account and role"
                >
                  <UserIcon className="w-3.5 h-3.5 text-[#248a3d]" />
                  <span className="hidden lg:inline font-bold text-[#1a1a1a] max-w-[120px] truncate">
                    {profile.displayName || profile.email}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.2 bg-[#248a3d]/10 text-[#248a3d] border border-[#248a3d]/40 font-bold">
                    {profile.role}
                  </span>
                  <ChevronDown className="w-3 h-3 text-[#1a1a1a]/60" />
                </button>
                {showAccountDropdown && (
                  <div className="absolute right-0 mt-1 w-64 bg-white border-2 border-[#1a1a1a] shadow-xl z-50 p-3 space-y-2 text-xs font-mono-space">
                    <div className="pb-2 border-b border-[#e2e1de]">
                      <div className="font-bold text-[#1a1a1a] truncate">{profile.displayName}</div>
                      <div className="text-[11px] text-[#1a1a1a]/60 truncate">{profile.email}</div>
                      <div className="text-[10px] text-[#248a3d] font-bold mt-1">
                        Verified Role: {profile.role}
                      </div>
                    </div>
                    {onOpenAdmin && (
                      <button
                        onClick={() => {
                          setShowAccountDropdown(false);
                          onOpenAdmin();
                        }}
                        className="w-full text-left px-2 py-1.5 hover:bg-[#f8f7f4] flex items-center space-x-2 cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5 text-[#1a1a1a]" />
                        <span>Workspaces &amp; Access Control</span>
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setShowAccountDropdown(false);
                        void signOutUser();
                      }}
                      className="w-full text-left px-2 py-1.5 hover:bg-rose-50 text-rose-700 flex items-center space-x-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </>
            ) : (
              <button
                onClick={() => void signInWithGoogle()}
                className="btn-outline flex items-center space-x-1.5 !px-3"
                title="Sign in with Google for PostgreSQL workspace persistence"
              >
                <LogIn className="w-3.5 h-3.5 text-[#248a3d]" />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteModal && dataset && (
        <div className="fixed inset-0 z-50 bg-[#1a1a1a]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-md w-full p-6 shadow-xl relative animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={() => setShowDeleteModal(false)}
              className="absolute top-4 right-4 text-[#1a1a1a]/60 hover:text-[#1a1a1a] p-1 cursor-pointer"
              title="Cancel"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start space-x-3 mb-4">
              <div className="w-10 h-10 bg-rose-100 border border-rose-300 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <div className="meta text-rose-700 font-bold mb-1">[ Confirm File Deletion ]</div>
                <h3 className="font-serif-cormorant text-2xl font-semibold text-[#1a1a1a] leading-tight">
                  Delete Loaded Dataset?
                </h3>
              </div>
            </div>

            <p className="text-xs text-[#1a1a1a]/70 leading-relaxed font-sans mb-4">
              You are about to delete <strong className="font-mono-space text-[#1a1a1a]">{dataset.filename}</strong> ({dataset.cleanedRows.length.toLocaleString()} records).
              {effectiveDatasets.length > 1
                ? ' Remaining loaded files will remain available in your workspace.'
                : ' This will unload all calculated KPIs and return to the file upload screen.'}
            </p>

            <div className="p-3 bg-[#f8f7f4] border border-[#e2e1de] mb-6 text-[0.7rem] font-mono-space text-[#1a1a1a]/70">
              <div className="flex justify-between py-0.5">
                <span>File Name:</span>
                <span className="font-semibold text-[#1a1a1a]">{dataset.filename}</span>
              </div>
              <div className="flex justify-between py-0.5">
                <span>Total Rows:</span>
                <span className="font-semibold text-[#1a1a1a]">{dataset.rawRows.length.toLocaleString()}</span>
              </div>
              <div className="flex justify-between py-0.5">
                <span>Inferred Domain:</span>
                <span className="font-semibold text-[#1a1a1a]">{dataset.domain.inferredDomain}</span>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-3">
              <button
                onClick={() => setShowDeleteModal(false)}
                className="btn-outline !py-2 !px-4 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowDeleteModal(false);
                  onDeleteFile?.();
                }}
                className="btn-black !bg-rose-700 !border-rose-700 hover:!bg-rose-800 !py-2 !px-4 text-xs flex items-center space-x-1.5 cursor-pointer text-white"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
