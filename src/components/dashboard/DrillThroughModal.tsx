import React, { useState } from 'react';
import { X, Download, FileSpreadsheet, ChevronLeft, ChevronRight } from 'lucide-react';
import { DrillThroughData } from './types';
import { formatSmartNumber } from '../../lib/dashboardVisualEngine';

interface DrillThroughModalProps {
  data: DrillThroughData | null;
  onClose: () => void;
}

export const DrillThroughModal: React.FC<DrillThroughModalProps> = ({ data, onClose }) => {
  const [page, setPage] = useState(1);
  const pageSize = 10;

  if (!data || !data.isOpen) return null;

  const { dimensionCol, dimensionValue, records, totalRecords, aggregatedValue, metricLabel } = data;
  const totalPages = Math.ceil(records.length / pageSize) || 1;
  const currentRecords = records.slice((page - 1) * pageSize, page * pageSize);
  const columns = records.length > 0 ? Object.keys(records[0]) : [];

  const handleExportCsv = () => {
    if (records.length === 0) return;
    const headers = columns;
    const csvRows = records.map((r) =>
      headers.map((h) => `"${String(r[h] !== undefined ? r[h] : '').replace(/"/g, '""')}"`).join(',')
    );
    const content = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...csvRows].join('\n');
    const encodedUri = encodeURI(content);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `DrillThrough_${dimensionCol}_${dimensionValue}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white border-2 border-[#1a1a1a] shadow-2xl max-w-5xl w-full max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-[#e2e1de] flex items-center justify-between bg-[#f8f7f4]">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-[#1a1a1a] text-white">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[10px] font-mono-space font-bold uppercase bg-[#248a3d]/10 text-[#248a3d] px-2 py-0.5 border border-[#248a3d]">
                  Granular Drill-Through Record Ledger
                </span>
                <span className="text-xs font-mono-space text-[#1a1a1a]/50">
                  {totalRecords.toLocaleString()} transactions
                </span>
              </div>
              <h2 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a] mt-0.5">
                {dimensionCol}: <span className="font-bold">{dimensionValue}</span>
              </h2>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleExportCsv}
              className="px-3 py-1.5 bg-white border border-[#1a1a1a] text-xs font-mono-space font-bold text-[#1a1a1a] hover:bg-[#f8f7f4] flex items-center space-x-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Ledger</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-[#eae8e3] text-[#1a1a1a] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Aggregate KPI Summary Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 border-b border-[#e2e1de] bg-white">
          <div className="border-l-2 border-[#1a1a1a] pl-3">
            <span className="text-[10px] font-mono-space uppercase text-[#1a1a1a]/50">
              Aggregated {metricLabel || 'Volume'}
            </span>
            <div className="font-mono-space text-xl font-bold text-[#1a1a1a]">
              {formatSmartNumber(aggregatedValue, true)}
            </div>
          </div>
          <div className="border-l-2 border-[#248a3d] pl-3">
            <span className="text-[10px] font-mono-space uppercase text-[#1a1a1a]/50">
              Contributing Transactions
            </span>
            <div className="font-mono-space text-xl font-bold text-[#1a1a1a]">
              {totalRecords.toLocaleString()}
            </div>
          </div>
          <div className="border-l-2 border-[#1a1a1a] pl-3">
            <span className="text-[10px] font-mono-space uppercase text-[#1a1a1a]/50">
              Average Unit Value
            </span>
            <div className="font-mono-space text-xl font-bold text-[#1a1a1a]">
              {formatSmartNumber(totalRecords > 0 ? aggregatedValue / totalRecords : 0, true)}
            </div>
          </div>
        </div>

        {/* Data Table */}
        <div className="flex-1 overflow-auto p-4">
          <table className="w-full text-left border-collapse text-xs font-mono-space">
            <thead>
              <tr className="border-b-2 border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a] uppercase text-[10px]">
                {columns.map((c) => (
                  <th key={c} className="py-2 px-3 whitespace-nowrap">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2e1de]">
              {currentRecords.map((r, idx) => (
                <tr key={idx} className="hover:bg-[#f8f7f4]">
                  {columns.map((c) => (
                    <td key={c} className="py-2 px-3 whitespace-nowrap max-w-xs truncate">
                      {String(r[c] !== undefined && r[c] !== null ? r[c] : '-')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="p-3 border-t border-[#e2e1de] bg-[#f8f7f4] flex items-center justify-between text-xs font-mono-space">
          <span className="text-[#1a1a1a]/60">
            Showing {(page - 1) * pageSize + 1} - {Math.min(page * pageSize, records.length)} of {records.length} records
          </span>
          <div className="flex items-center space-x-1">
            <button
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="px-2 py-1 border border-[#1a1a1a] bg-white disabled:opacity-30 hover:bg-[#f8f7f4] cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-bold">
              {page} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              className="px-2 py-1 border border-[#1a1a1a] bg-white disabled:opacity-30 hover:bg-[#f8f7f4] cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
