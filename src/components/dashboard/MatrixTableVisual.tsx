import React, { useState, useMemo } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown, Search, Download, ExternalLink } from 'lucide-react';
import { ComputedDataPoint, formatSmartNumber } from '../../lib/dashboardVisualEngine';

interface MatrixTableVisualProps {
  data: ComputedDataPoint[];
  dimensionLabel: string;
  metricLabel: string;
  secondaryMetricLabel?: string;
  onRowClick?: (dimensionValue: string) => void;
  onDrillThrough?: (dimensionValue: string) => void;
  activeFilterValue?: string;
}

export const MatrixTableVisual: React.FC<MatrixTableVisualProps> = ({
  data,
  dimensionLabel,
  metricLabel,
  secondaryMetricLabel,
  onRowClick,
  onDrillThrough,
  activeFilterValue,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortCol, setSortCol] = useState<'name' | 'value' | 'secondaryValue' | 'sharePct'>('value');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const maxVal = useMemo(() => {
    return data.reduce((max, item) => Math.max(max, item.value), 1);
  }, [data]);

  // Filter & Sort
  const processedData = useMemo(() => {
    let list = data;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter((d) => d.name.toLowerCase().includes(q));
    }

    list = [...list].sort((a, b) => {
      const vA = a[sortCol];
      const vB = b[sortCol];
      if (typeof vA === 'string' && typeof vB === 'string') {
        return sortAsc ? vA.localeCompare(vB) : vB.localeCompare(vA);
      }
      const numA = typeof vA === 'number' && Number.isFinite(vA) ? vA : -Infinity;
      const numB = typeof vB === 'number' && Number.isFinite(vB) ? vB : -Infinity;
      return sortAsc ? numA - numB : numB - numA;
    });

    return list;
  }, [data, searchTerm, sortCol, sortAsc]);

  const totalPages = Math.ceil(processedData.length / pageSize) || 1;
  const paginatedRows = processedData.slice((page - 1) * pageSize, page * pageSize);

  const totalValSum = useMemo(() => {
    return data.reduce((s, d) => s + d.value, 0);
  }, [data]);
  const hasShares = useMemo(() => data.some((d) => d.sharePct !== undefined), [data]);

  const handleSort = (col: 'name' | 'value' | 'secondaryValue' | 'sharePct') => {
    if (sortCol === col) {
      setSortAsc(!sortAsc);
    } else {
      setSortCol(col);
      setSortAsc(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [dimensionLabel, metricLabel, secondaryMetricLabel || 'Secondary', 'Share %', 'Count'];
    const rows = processedData.map((d) => [
      `"${d.name.replace(/"/g, '""')}"`,
      d.value,
      d.secondaryValue !== undefined ? d.secondaryValue : '',
      d.sharePct !== undefined ? `${d.sharePct}%` : 'N/A',
      d.count,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${dimensionLabel}_Matrix_Scorecard.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Search & Export Bar */}
      <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-[#e2e1de]">
        <div className="relative flex-1 max-w-xs">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#1a1a1a]/40" />
          <input
            type="text"
            placeholder={`Search ${dimensionLabel}...`}
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            className="w-full pl-8 pr-3 py-1 bg-[#f8f7f4] border border-[#e2e1de] text-xs font-mono-space outline-none focus:border-[#1a1a1a]"
          />
        </div>

        <button
          onClick={handleExportCsv}
          className="text-[11px] font-mono-space text-[#1a1a1a]/70 hover:text-[#1a1a1a] flex items-center space-x-1 p-1 hover:bg-[#f8f7f4] cursor-pointer"
          title="Export matrix data as CSV"
        >
          <Download className="w-3.5 h-3.5" />
          <span>CSV</span>
        </button>
      </div>

      {/* Table */}
      <div className="overflow-x-auto flex-1 min-h-[220px]">
        <table className="w-full text-left border-collapse text-xs font-mono-space">
          <thead>
            <tr className="border-b-2 border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a] uppercase text-[10px] tracking-wider">
              <th
                onClick={() => handleSort('name')}
                className="py-2 px-3 cursor-pointer select-none hover:bg-[#eae8e3]"
              >
                <div className="flex items-center space-x-1">
                  <span>{dimensionLabel}</span>
                  {sortCol === 'name' ? (
                    sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                  ) : (
                    <ArrowUpDown className="w-3 h-3 opacity-30" />
                  )}
                </div>
              </th>

              <th
                onClick={() => handleSort('value')}
                className="py-2 px-3 cursor-pointer select-none hover:bg-[#eae8e3] text-right"
              >
                <div className="flex items-center justify-end space-x-1">
                  <span>{metricLabel}</span>
                  {sortCol === 'value' ? (
                    sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                  ) : (
                    <ArrowUpDown className="w-3 h-3 opacity-30" />
                  )}
                </div>
              </th>

              {secondaryMetricLabel && (
                <th
                  onClick={() => handleSort('secondaryValue')}
                  className="py-2 px-3 cursor-pointer select-none hover:bg-[#eae8e3] text-right"
                >
                  <div className="flex items-center justify-end space-x-1">
                    <span>{secondaryMetricLabel}</span>
                    {sortCol === 'secondaryValue' ? (
                      sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-30" />
                    )}
                  </div>
                </th>
              )}

              <th
                onClick={() => handleSort('sharePct')}
                className="py-2 px-3 cursor-pointer select-none hover:bg-[#eae8e3] text-right"
              >
                <div className="flex items-center justify-end space-x-1">
                  <span>Share %</span>
                  {sortCol === 'sharePct' ? (
                    sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                  ) : (
                    <ArrowUpDown className="w-3 h-3 opacity-30" />
                  )}
                </div>
              </th>

              <th className="py-2 px-3 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#e2e1de]">
            {paginatedRows.map((row) => {
              const isSelected = activeFilterValue === row.name;
              const barWidthPct = Math.max(3, Math.round((row.value / maxVal) * 100));

              return (
                <tr
                  key={row.name}
                  onClick={() => onRowClick && onRowClick(row.name)}
                  className={`hover:bg-[#f8f7f4] transition-colors cursor-pointer ${
                    isSelected ? 'bg-amber-50 font-bold' : ''
                  }`}
                >
                  {/* Dimension Name */}
                  <td className="py-2 px-3 text-[#1a1a1a] font-medium max-w-[160px] truncate">
                    {row.name}
                  </td>

                  {/* Primary Metric with Inline Data Bar */}
                  <td className="py-2 px-3 text-right">
                    <div className="flex flex-col items-end">
                      <span className="font-bold">{row.formattedValue}</span>
                      <div className="w-24 bg-gray-100 h-1.5 mt-1 overflow-hidden">
                        <div
                          className="bg-[#1a1a1a] h-full"
                          style={{ width: `${barWidthPct}%` }}
                        />
                      </div>
                    </div>
                  </td>

                  {/* Secondary Metric */}
                  {secondaryMetricLabel && (
                    <td className="py-2 px-3 text-right text-[#1a1a1a]/80">
                      {row.formattedSecondaryValue || '-'}
                    </td>
                  )}

                  {/* Share % */}
                  <td className="py-2 px-3 text-right">
                    <span className="px-1.5 py-0.5 bg-[#f8f7f4] border border-[#e2e1de] text-[10px]">
                      {row.sharePct !== undefined ? `${row.sharePct}%` : '-'}
                    </span>
                  </td>

                  {/* Drill-through action */}
                  <td className="py-2 px-3 text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDrillThrough && onDrillThrough(row.name);
                      }}
                      className="text-[10px] text-[#248a3d] hover:underline flex items-center justify-end space-x-0.5 cursor-pointer"
                      title="Open full drill-through transactions"
                    >
                      <span>Drill</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>

          {/* Subtotals / Totals Footer */}
          <tfoot>
            <tr className="border-t-2 border-[#1a1a1a] bg-[#f8f7f4] font-bold text-[#1a1a1a]">
              <td className="py-2 px-3">Total ({processedData.length} items)</td>
              <td className="py-2 px-3 text-right">{formatSmartNumber(totalValSum, true)}</td>
              {secondaryMetricLabel && <td className="py-2 px-3 text-right">-</td>}
              <td className="py-2 px-3 text-right">{hasShares ? '100.0%' : '—'}</td>
              <td className="py-2 px-3"></td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-3 border-t border-[#e2e1de] text-xs font-mono-space">
          <span className="text-[#1a1a1a]/60">
            Page {page} of {totalPages}
          </span>
          <div className="flex space-x-1">
            <button
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="px-2 py-0.5 border border-[#1a1a1a] disabled:opacity-30 hover:bg-[#f8f7f4] cursor-pointer"
            >
              Prev
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              className="px-2 py-0.5 border border-[#1a1a1a] disabled:opacity-30 hover:bg-[#f8f7f4] cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
