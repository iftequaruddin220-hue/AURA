import React, { useState } from 'react';
import { X, LayoutDashboard, Sparkles, Check, FileSpreadsheet } from 'lucide-react';
import { DashboardDefinition, DashboardType } from './types';
import { generateAutoDashboard } from '../../lib/dashboardVisualEngine';
import { DatasetState } from '../../types';

interface CreateDashboardModalProps {
  isOpen: boolean;
  datasets: DatasetState[];
  currentDataset: DatasetState;
  onClose: () => void;
  onCreate: (dashboard: DashboardDefinition) => void;
}

export const CreateDashboardModal: React.FC<CreateDashboardModalProps> = ({
  isOpen,
  datasets,
  currentDataset,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [selectedType, setSelectedType] = useState<DashboardType>('Executive');
  const [selectedDatasetFilename, setSelectedDatasetFilename] = useState(currentDataset.filename);
  const [template, setTemplate] = useState<'recommended' | 'blank' | 'sales' | 'operations'>('recommended');

  if (!isOpen) return null;

  const targetDataset = datasets.find((d) => d.filename === selectedDatasetFilename) || currentDataset;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // If recommended, use auto-synthesis as base with custom name
    let baseDashboard = generateAutoDashboard(targetDataset, selectedType);
    if (template === 'blank') {
      baseDashboard.visuals = [];
    }

    const created: DashboardDefinition = {
      ...baseDashboard,
      id: `dash-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: name.trim() || `${selectedType} Intelligence Cockpit`,
      type: selectedType,
      updatedAt: new Date().toISOString(),
      datasetFilename: targetDataset.filename,
      status: 'Draft',
    };

    onCreate(created);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white border-2 border-[#1a1a1a] shadow-2xl max-w-xl w-full">
        {/* Header */}
        <div className="p-5 border-b border-[#e2e1de] bg-[#f8f7f4] flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-[#1a1a1a] text-white">
              <LayoutDashboard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                Create Enterprise BI Dashboard
              </h3>
              <p className="text-xs font-mono-space text-[#1a1a1a]/60">
                Design custom analytical cockpit or start from verified schema templates
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-[#eae8e3] text-[#1a1a1a] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs font-mono-space">
          {/* Dashboard Name */}
          <div>
            <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
              Dashboard Name
            </label>
            <input
              type="text"
              placeholder="e.g. Q3 Executive Performance Cockpit"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#f8f7f4] border border-[#1a1a1a] p-2.5 text-xs font-mono-space outline-none"
            />
          </div>

          {/* Dataset Selector */}
          <div>
            <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
              Source Dataset
            </label>
            <select
              value={selectedDatasetFilename}
              onChange={(e) => setSelectedDatasetFilename(e.target.value)}
              className="w-full bg-[#f8f7f4] border border-[#1a1a1a] p-2.5 text-xs font-mono-space outline-none cursor-pointer"
            >
              {datasets.map((d) => (
                <option key={d.filename} value={d.filename}>
                  {d.filename} ({d.cleanedRows.length.toLocaleString()} rows, {d.columnProfiles.length} cols)
                </option>
              ))}
            </select>
          </div>

          {/* Type / Persona */}
          <div>
            <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
              Domain / Analytical Cockpit Persona
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(['Executive', 'Sales', 'Finance', 'Operations', 'Marketing', 'Customer Analytics', 'Product Analytics', 'Custom'] as DashboardType[]).map((t) => (
                <button
                  type="button"
                  key={t}
                  onClick={() => setSelectedType(t)}
                  className={`p-2 border text-center transition-all cursor-pointer ${
                    selectedType === t
                      ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white font-bold'
                      : 'border-[#e2e1de] bg-[#f8f7f4] text-[#1a1a1a] hover:border-[#1a1a1a]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Starter Template */}
          <div>
            <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
              Starting Layout Configuration
            </label>
            <div className="space-y-2">
              <label
                onClick={() => setTemplate('recommended')}
                className={`p-3 border flex items-start space-x-3 cursor-pointer transition-all ${
                  template === 'recommended'
                    ? 'border-[#1a1a1a] bg-[#f8f7f4]'
                    : 'border-[#e2e1de] bg-white hover:border-[#1a1a1a]/40'
                }`}
              >
                <input
                  type="radio"
                  name="template"
                  checked={template === 'recommended'}
                  onChange={() => setTemplate('recommended')}
                  className="accent-[#1a1a1a] mt-0.5"
                />
                <div>
                  <div className="font-bold text-[#1a1a1a]">AURA Intelligent Template (Recommended)</div>
                  <div className="text-[10px] text-[#1a1a1a]/60">
                    Automatically seeds top 4 KPI cards, 4 analytical visuals, cross-filters, and executive narrative cards.
                  </div>
                </div>
              </label>

              <label
                onClick={() => setTemplate('blank')}
                className={`p-3 border flex items-start space-x-3 cursor-pointer transition-all ${
                  template === 'blank'
                    ? 'border-[#1a1a1a] bg-[#f8f7f4]'
                    : 'border-[#e2e1de] bg-white hover:border-[#1a1a1a]/40'
                }`}
              >
                <input
                  type="radio"
                  name="template"
                  checked={template === 'blank'}
                  onChange={() => setTemplate('blank')}
                  className="accent-[#1a1a1a] mt-0.5"
                />
                <div>
                  <div className="font-bold text-[#1a1a1a]">Blank Canvas</div>
                  <div className="text-[10px] text-[#1a1a1a]/60">
                    Start with an empty workspace and construct custom visuals from the Field Well.
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-4 border-t border-[#e2e1de] flex justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#1a1a1a] font-bold hover:bg-[#f8f7f4] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#1a1a1a] text-white font-bold hover:bg-black cursor-pointer"
            >
              Create Dashboard
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
