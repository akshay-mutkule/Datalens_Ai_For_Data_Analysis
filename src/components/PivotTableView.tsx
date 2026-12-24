import React, { useState, useMemo } from 'react';
import { Grid, Download, Flame } from 'lucide-react';
import { DatasetState } from '../types/dataset';
import { computePivotTable, formatNumber } from '../services/dataEngine';
import { useTheme } from '../context/ThemeContext';

interface PivotTableViewProps {
  dataset: DatasetState;
}

export const PivotTableView: React.FC<PivotTableViewProps> = ({ dataset }) => {
  const { isDark } = useTheme();

  const catCols = useMemo(
    () =>
      dataset.profile.columns.filter(
        (c) => c.dataType === 'categorical' || c.dataType === 'date' || c.dataType === 'boolean'
      ),
    [dataset.profile.columns]
  );
  const numCols = useMemo(
    () => dataset.profile.columns.filter((c) => c.dataType === 'numerical' && !c.isIdentifier),
    [dataset.profile.columns]
  );

  const [rowField, setRowField] = useState<string>(catCols[0]?.name || dataset.headers[0] || '');
  const [colField, setColField] = useState<string>(catCols[1]?.name || catCols[0]?.name || '');
  const [valField, setValField] = useState<string>(numCols[0]?.name || '');
  const [aggregation, setAggregation] = useState<'sum' | 'avg' | 'count' | 'min' | 'max'>('sum');
  const [enableHeatmap, setEnableHeatmap] = useState<boolean>(true);

  const pivotData = useMemo(() => {
    if (!rowField || !colField) {
      return { rows: [], cols: [], matrix: [], rowTotals: [], colTotals: [], grandTotal: 0 };
    }
    return computePivotTable(dataset.cleanedRows, {
      rowField,
      colField,
      valField,
      aggregation,
    });
  }, [dataset.cleanedRows, rowField, colField, valField, aggregation]);

  const { minVal, maxVal } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const row of pivotData.matrix) {
      for (const val of row) {
        if (val !== null && !isNaN(val)) {
          if (val < min) min = val;
          if (val > max) max = val;
        }
      }
    }
    return { minVal: min === Infinity ? 0 : min, maxVal: max === -Infinity ? 1 : max };
  }, [pivotData.matrix]);

  // Chromatic indigo -> sky -> teal heatmap scale tuned for dark and light modes
  const getCellStyle = (val: number | null): React.CSSProperties => {
    if (!enableHeatmap || val === null || maxVal === minVal) return {};
    const ratio = Math.max(0, Math.min(1, (val - minVal) / (maxVal - minVal)));

    // Interpolate RGB: indigo (99,102,241) -> sky (14,165,233) -> teal (20,184,166)
    let r: number;
    let g: number;
    let b: number;
    if (ratio < 0.5) {
      const t = ratio * 2;
      r = Math.round(99 + (14 - 99) * t);
      g = Math.round(102 + (165 - 102) * t);
      b = Math.round(241 + (233 - 241) * t);
    } else {
      const t = (ratio - 0.5) * 2;
      r = Math.round(14 + (20 - 14) * t);
      g = Math.round(165 + (184 - 165) * t);
      b = Math.round(233 + (166 - 233) * t);
    }

    const alpha = isDark ? 0.1 + ratio * 0.42 : 0.08 + ratio * 0.34;
    return {
      backgroundColor: `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`,
    };
  };

  const handleExportCSV = () => {
    if (pivotData.rows.length === 0) return;
    const headerRow = [rowField, ...pivotData.cols, 'Total'];
    const rowsText: string[] = [headerRow.map((h) => `"${h}"`).join(',')];

    for (let i = 0; i < pivotData.rows.length; i++) {
      const rKey = pivotData.rows[i];
      const rValues = pivotData.matrix[i].map((v) => (v !== null ? v : ''));
      const rTotal = pivotData.rowTotals[i];
      rowsText.push([`"${rKey}"`, ...rValues, rTotal].join(','));
    }

    const colTotalsRow = ['"Total"', ...pivotData.colTotals, pivotData.grandTotal];
    rowsText.push(colTotalsRow.join(','));

    const csvContent = 'data:text/csv;charset=utf-8,' + rowsText.join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `pivot_${rowField}_vs_${colField}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const cardClass = isDark
    ? 'bg-slate-900/90 border-slate-800/80 text-slate-100'
    : 'bg-white border-slate-200/80 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const selectClass = isDark
    ? 'bg-slate-950/70 border-slate-800 text-slate-100 focus:border-teal-500/60 focus:outline-none'
    : 'bg-slate-50 border-slate-200 text-slate-800 focus:border-teal-500 focus:outline-none';
  const borderSubtle = isDark ? 'border-slate-800/80' : 'border-slate-200/80';

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Controls */}
      <div className={`rounded-2xl border p-6 space-y-5 ${cardClass}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                isDark ? 'bg-teal-500/15 text-teal-400' : 'bg-teal-50 text-teal-600'
              }`}
            >
              <Grid className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className={`flex flex-wrap items-center gap-2 text-xs font-medium ${mutedText}`}>
                <span className={isDark ? 'text-teal-400 font-semibold' : 'text-teal-600 font-semibold'}>
                  Cross-Tabulation
                </span>
                <span aria-hidden="true">·</span>
                <span>Multi-Dimensional Aggregation</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                Pivot Matrix Studio
              </h2>
              <p className={`text-xs sm:text-sm ${mutedText}`}>
                Slice and compare metrics across any pair of categorical dimensions and aggregation functions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => setEnableHeatmap(!enableHeatmap)}
              className={`flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors border ${
                enableHeatmap
                  ? isDark
                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/30 hover:bg-sky-500/20'
                    : 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
                  : isDark
                  ? 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Heatmap: {enableHeatmap ? 'On' : 'Off'}</span>
            </button>
            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Configuration Controls */}
        <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-5 border-t ${borderSubtle}`}>
          <div>
            <label className={`text-xs font-medium block mb-1.5 ${mutedText}`}>
              Row Dimension
            </label>
            <select
              value={rowField}
              onChange={(e) => setRowField(e.target.value)}
              className={`w-full text-xs border rounded-xl px-3 py-2 font-medium transition-colors ${selectClass}`}
            >
              {catCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`text-xs font-medium block mb-1.5 ${mutedText}`}>
              Column Dimension
            </label>
            <select
              value={colField}
              onChange={(e) => setColField(e.target.value)}
              className={`w-full text-xs border rounded-xl px-3 py-2 font-medium transition-colors ${selectClass}`}
            >
              {catCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`text-xs font-medium block mb-1.5 ${mutedText}`}>
              Value Metric
            </label>
            <select
              value={valField}
              onChange={(e) => setValField(e.target.value)}
              className={`w-full text-xs border rounded-xl px-3 py-2 font-medium transition-colors ${selectClass}`}
            >
              {numCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`text-xs font-medium block mb-1.5 ${mutedText}`}>
              Aggregation
            </label>
            <select
              value={aggregation}
              onChange={(e) =>
                setAggregation(e.target.value as 'sum' | 'avg' | 'count' | 'min' | 'max')
              }
              className={`w-full text-xs border rounded-xl px-3 py-2 font-semibold transition-colors ${selectClass} ${
                isDark ? 'text-teal-300' : 'text-teal-700'
              }`}
            >
              <option value="sum">SUM (Total)</option>
              <option value="avg">AVERAGE (Mean)</option>
              <option value="count">COUNT (Records)</option>
              <option value="max">MAX (Highest)</option>
              <option value="min">MIN (Lowest)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Dynamic Pivot Grid Table */}
      <div className={`rounded-2xl border p-6 space-y-4 ${cardClass}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-sm">
              {rowField} × {colField}
            </span>
            <span className={mutedText}>·</span>
            <span className={`font-mono text-[11px] ${mutedText}`}>
              {aggregation.toUpperCase()}({valField})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {enableHeatmap && maxVal > minVal && (
              <div className={`flex items-center gap-2 text-[11px] tabular-nums ${mutedText}`}>
                <span>{formatNumber(minVal, 1)}</span>
                <div
                  className="w-20 h-2 rounded-full"
                  style={{
                    background: isDark
                      ? 'linear-gradient(90deg, rgba(99,102,241,0.22), rgba(14,165,233,0.42), rgba(20,184,166,0.62))'
                      : 'linear-gradient(90deg, rgba(99,102,241,0.16), rgba(14,165,233,0.3), rgba(20,184,166,0.45))',
                  }}
                />
                <span>{formatNumber(maxVal, 1)}</span>
              </div>
            )}
            <div className={`text-xs font-medium ${mutedText}`}>
              Grand Total:{' '}
              <strong
                className={`font-mono text-sm tabular-nums ${
                  isDark ? 'text-teal-300' : 'text-teal-700'
                }`}
              >
                {formatNumber(pivotData.grandTotal, 2)}
              </strong>
            </div>
          </div>
        </div>

        <div className={`overflow-x-auto max-h-[520px] rounded-xl border ${borderSubtle}`}>
          <table className="w-full text-xs text-left border-collapse">
            <thead
              className={`sticky top-0 backdrop-blur-sm z-10 border-b ${
                isDark
                  ? 'bg-slate-950/90 border-slate-800 text-slate-300'
                  : 'bg-slate-50/95 border-slate-200 text-slate-600'
              }`}
            >
              <tr>
                <th
                  className={`py-3 px-4 font-semibold whitespace-nowrap ${
                    isDark ? 'bg-slate-950 text-slate-200' : 'bg-slate-50 text-slate-800'
                  }`}
                >
                  {rowField} \ {colField}
                </th>
                {pivotData.cols.map((col) => (
                  <th
                    key={col}
                    className="py-3 px-4 font-semibold text-right whitespace-nowrap"
                  >
                    {col}
                  </th>
                ))}
                <th
                  className={`py-3 px-4 font-bold text-right whitespace-nowrap ${
                    isDark
                      ? 'text-teal-300 bg-teal-500/10'
                      : 'text-teal-800 bg-teal-50/90'
                  }`}
                >
                  Total
                </th>
              </tr>
            </thead>
            <tbody
              className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-100'}`}
            >
              {pivotData.rows.map((rKey, rowIdx) => (
                <tr
                  key={rKey}
                  className={isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/70'}
                >
                  <td
                    className={`py-2.5 px-4 font-semibold whitespace-nowrap ${
                      isDark
                        ? 'text-slate-200 bg-slate-950/40'
                        : 'text-slate-800 bg-slate-50/50'
                    }`}
                  >
                    {rKey}
                  </td>
                  {pivotData.matrix[rowIdx].map((val, colIdx) => (
                    <td
                      key={colIdx}
                      className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap transition-colors ${
                        isDark ? 'text-slate-100' : 'text-slate-800'
                      }`}
                      style={getCellStyle(val)}
                    >
                      {val !== null ? formatNumber(val, 2) : '—'}
                    </td>
                  ))}
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                      isDark
                        ? 'text-teal-300 bg-teal-500/10'
                        : 'text-teal-700 bg-teal-50/60'
                    }`}
                  >
                    {formatNumber(pivotData.rowTotals[rowIdx], 2)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot
              className={`sticky bottom-0 font-bold border-t z-10 ${
                isDark
                  ? 'bg-slate-950/95 border-slate-700 text-slate-100'
                  : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            >
              <tr>
                <td className={`py-3 px-4 ${isDark ? 'bg-slate-950' : 'bg-slate-50'}`}>Total</td>
                {pivotData.colTotals.map((tot, idx) => (
                  <td key={idx} className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatNumber(tot, 2)}
                  </td>
                ))}
                <td
                  className={`py-3 px-4 text-right font-mono tabular-nums font-extrabold ${
                    isDark
                      ? 'text-teal-200 bg-teal-500/20'
                      : 'text-teal-800 bg-teal-100/80'
                  }`}
                >
                  {formatNumber(pivotData.grandTotal, 2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
