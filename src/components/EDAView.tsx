import React, { useState, useMemo } from 'react';
import {
  Hash,
  Type,
  Layers,
  Grid,
  FlaskConical,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { DatasetState, HypothesisTestResult } from '../types/dataset';
import { formatNumber, runHypothesisTests } from '../services/dataEngine';
import { useTheme } from '../context/ThemeContext';

interface EDAViewProps {
  dataset: DatasetState;
}

export const EDAView: React.FC<EDAViewProps> = ({ dataset }) => {
  const { isDark } = useTheme();
  const [selectedCorrCell, setSelectedCorrCell] = useState<{ col1: string; col2: string; r: number } | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'stats' | 'hypothesis' | 'outliers'>('stats');

  const numCols = dataset.profile.columns.filter((c) => c.dataType === 'numerical' && c.stats && !c.isIdentifier);
  const catCols = dataset.profile.columns.filter((c) => c.dataType === 'categorical' && !c.isIdentifier);

  // Compute Hypothesis Tests
  const hypothesisTests: HypothesisTestResult[] = useMemo(() => {
    return runHypothesisTests(dataset.cleanedRows, dataset.profile);
  }, [dataset.cleanedRows, dataset.profile]);

  // Correlation heatmap matrix mapping
  const numNames = numCols.map((c) => c.name);
  const corrMap = new Map<string, number>();

  for (const pair of dataset.correlations) {
    corrMap.set(`${pair.col1}:${pair.col2}`, pair.correlation);
    corrMap.set(`${pair.col2}:${pair.col1}`, pair.correlation);
  }

  const getCorrelationColor = (r: number) => {
    if (r === 1) return 'bg-blue-600 text-white font-bold';
    if (r >= 0.7) return 'bg-emerald-600 text-white font-bold';
    if (r >= 0.4) return 'bg-emerald-400 text-slate-950 font-semibold';
    if (r >= 0.1) return isDark ? 'bg-emerald-950/60 text-emerald-300' : 'bg-emerald-100 text-slate-800';
    if (r > -0.1) return isDark ? 'bg-slate-800/70 text-slate-300' : 'bg-slate-50 text-slate-600';
    if (r >= -0.4) return isDark ? 'bg-rose-950/60 text-rose-300' : 'bg-rose-100 text-slate-800';
    if (r >= -0.7) return 'bg-rose-500 text-white font-semibold';
    return 'bg-rose-600 text-white font-bold';
  };

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const subSurface = isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200';
  const dividerClass = isDark ? 'divide-slate-800/70' : 'divide-slate-100';

  return (
    <div className="space-y-6 pb-12">
      {/* Sub-Navigation Header */}
      <div className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${cardBg}`}>
        <div>
          <h2 className="text-base font-bold flex items-center gap-2">
            <Layers className="w-5 h-5 text-blue-500" />
            Exploratory Data Analysis (EDA) &amp; Statistical Inference
          </h2>
          <p className={`text-xs mt-0.5 ${mutedText}`}>
            Parametric metrics, bivariate correlations, categorical cohorts, and automated statistical hypothesis testing.
          </p>
        </div>

        <div className={`flex items-center p-1 rounded-xl border ${subSurface}`}>
          <button
            onClick={() => setActiveSubTab('stats')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              activeSubTab === 'stats' ? 'bg-blue-600 text-white' : mutedText
            }`}
          >
            Summary &amp; Correlations
          </button>
          <button
            onClick={() => setActiveSubTab('hypothesis')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeSubTab === 'hypothesis' ? 'bg-blue-600 text-white' : mutedText
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Hypothesis Testing ({hypothesisTests.length})
          </button>
          <button
            onClick={() => setActiveSubTab('outliers')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              activeSubTab === 'outliers' ? 'bg-blue-600 text-white' : mutedText
            }`}
          >
            Outlier Deep-Dive
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: STATS & CORRELATIONS */}
      {activeSubTab === 'stats' && (
        <div className="space-y-6">
          {/* 1. Numerical Descriptive Statistics Table */}
          <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
            <div className={`p-5 border-b flex items-center justify-between ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
              <div>
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Hash className="w-4 h-4 text-blue-500" />
                  Descriptive Numerical Statistics
                </h3>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Parametric and non-parametric statistical metrics for continuous attributes
                </p>
              </div>
              <span className={`text-xs font-mono tabular-nums font-semibold ${mutedText}`}>
                {numCols.length} Numerical Variables
              </span>
            </div>

            {numCols.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className={`text-xs font-semibold border-b ${isDark ? 'bg-slate-950/60 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                    <tr>
                      <th className="py-3 px-4">Column</th>
                      <th className="py-3 px-3 text-right">Mean</th>
                      <th className="py-3 px-3 text-right">Median</th>
                      <th className="py-3 px-3 text-right">Min</th>
                      <th className="py-3 px-3 text-right">Max</th>
                      <th className="py-3 px-3 text-right">Std Dev</th>
                      <th className="py-3 px-3 text-right">Q1 (25%)</th>
                      <th className="py-3 px-3 text-right">Q3 (75%)</th>
                      <th className="py-3 px-3 text-right">IQR</th>
                      <th className="py-3 px-3 text-right">Skewness</th>
                      <th className="py-3 px-3 text-right">Outliers</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${dividerClass}`}>
                    {numCols.map((col) => {
                      const s = col.stats!;
                      return (
                        <tr key={col.name} className={isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                          <td className="py-3 px-4 font-semibold">{col.name}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">{formatNumber(s.mean)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(s.median)}</td>
                          <td className={`py-3 px-3 text-right font-mono tabular-nums ${mutedText}`}>{formatNumber(s.min)}</td>
                          <td className={`py-3 px-3 text-right font-mono tabular-nums ${mutedText}`}>{formatNumber(s.max)}</td>
                          <td className={`py-3 px-3 text-right font-mono tabular-nums ${mutedText}`}>{formatNumber(s.stdDev)}</td>
                          <td className={`py-3 px-3 text-right font-mono tabular-nums ${mutedText}`}>{formatNumber(s.q1)}</td>
                          <td className={`py-3 px-3 text-right font-mono tabular-nums ${mutedText}`}>{formatNumber(s.q3)}</td>
                          <td className={`py-3 px-3 text-right font-mono tabular-nums ${mutedText}`}>{formatNumber(s.iqr)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <span className={Math.abs(s.skewness) > 1 ? 'text-amber-500 font-semibold' : mutedText}>
                              {s.skewness}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">
                            <span className={s.outlierCount > 0 ? 'text-purple-400' : mutedText}>
                              {s.outlierCount}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className={`p-8 text-center text-xs ${mutedText}`}>
                No continuous numerical columns detected in this dataset.
              </div>
            )}
          </div>

          {/* 2. Pearson Correlation Heatmap Matrix */}
          {numNames.length >= 2 && (
            <div className={`rounded-2xl border p-6 space-y-4 ${cardBg}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <Grid className="w-4 h-4 text-indigo-500" />
                    Pearson Correlation Heatmap Matrix
                  </h3>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    Bivariate correlation coefficient r ∈ [-1.0, +1.0] across continuous metrics
                  </p>
                </div>

                <div className={`flex items-center gap-1.5 text-[11px] font-mono tabular-nums ${mutedText}`}>
                  <span className="text-rose-500 font-semibold">-1.0</span>
                  <span aria-hidden="true">·</span>
                  <span>0.0</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-500 font-semibold">+1.0</span>
                </div>
              </div>

              <div className="overflow-x-auto pt-2">
                <table className="text-center text-xs border-collapse">
                  <thead>
                    <tr>
                      <th className="p-2 text-left font-medium"></th>
                      {numNames.map((name) => (
                        <th key={name} className={`p-2 font-semibold truncate max-w-[100px] ${mutedText}`} title={name}>
                          {name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {numNames.map((rowName) => (
                      <tr key={rowName}>
                        <td className="p-2 text-left font-semibold whitespace-nowrap">{rowName}</td>
                        {numNames.map((colName) => {
                          const r = rowName === colName ? 1.0 : (corrMap.get(`${rowName}:${colName}`) ?? 0);
                          return (
                            <td
                              key={colName}
                              onClick={() => setSelectedCorrCell({ col1: rowName, col2: colName, r })}
                              className={`p-2.5 m-0.5 rounded cursor-pointer transition-opacity hover:opacity-80 font-mono tabular-nums text-xs ${getCorrelationColor(r)}`}
                              title={`${rowName} vs ${colName}: r = ${r}`}
                            >
                              {r.toFixed(2)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedCorrCell && (
                <div className={`p-3 border rounded-xl text-xs flex items-center justify-between ${subSurface}`}>
                  <div>
                    Selected: <span className="font-bold">{selectedCorrCell.col1}</span> vs{' '}
                    <span className="font-bold">{selectedCorrCell.col2}</span> — Pearson r ={' '}
                    <span className="font-bold font-mono tabular-nums">{selectedCorrCell.r}</span>
                  </div>
                  <button
                    onClick={() => setSelectedCorrCell(null)}
                    className={`text-xs font-medium hover:underline ${mutedText}`}
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 3. Categorical Distributions Grid */}
          {catCols.length > 0 && (
            <div className="space-y-4">
              <div>
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Type className="w-4 h-4 text-indigo-500" />
                  Categorical Distributions &amp; Frequency Analysis
                </h3>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Unique value cardinality and top proportional cohorts
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {catCols.map((col) => (
                  <div key={col.name} className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-xs truncate" title={col.name}>
                        {col.name}
                      </h4>
                      <span className={`text-xs font-mono tabular-nums ${mutedText}`}>
                        {col.uniqueCount} unique
                      </span>
                    </div>

                    <div className="space-y-2">
                      {col.topCategories?.slice(0, 5).map((cat) => (
                        <div key={cat.value} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium truncate max-w-[160px]" title={cat.value}>
                              {cat.value}
                            </span>
                            <span className={`font-mono tabular-nums text-[11px] ${mutedText}`}>
                              {cat.count.toLocaleString()} ({cat.percentage}%)
                            </span>
                          </div>
                          <div className={`w-full rounded-full h-1.5 overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                            <div className="bg-indigo-500 h-full rounded-full" style={{ width: `${cat.percentage}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: STATISTICAL HYPOTHESIS TESTING */}
      {activeSubTab === 'hypothesis' && (
        <div className="space-y-6">
          <div className={`rounded-2xl border p-5 ${cardBg}`}>
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isDark ? 'bg-indigo-500/15 text-indigo-400' : 'bg-indigo-50 text-indigo-600'}`}>
                <FlaskConical className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm">Automated Statistical Hypothesis Testing</h3>
                <p className={`text-xs ${mutedText}`}>
                  Inferential statistics testing for group mean variances, independence, and distribution normality (α = 0.05).
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {hypothesisTests.map((t, idx) => (
              <div key={idx} className={`rounded-2xl border p-5 space-y-3 flex flex-col justify-between ${cardBg}`}>
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-indigo-400 capitalize">
                      {t.testType.replace(/_/g, ' ')}
                    </span>
                    <span className={`font-semibold flex items-center gap-1 ${t.isSignificant ? 'text-emerald-500' : mutedText}`}>
                      {t.isSignificant && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {t.isSignificant ? 'Statistically Significant' : 'No Significant Effect'}
                    </span>
                  </div>

                  <h4 className="text-sm font-bold">{t.title}</h4>

                  <div className={`rounded-xl p-3 text-xs space-y-1.5 border ${subSurface}`}>
                    <div className="flex justify-between">
                      <span className={mutedText}>Test Statistic ({t.testStatisticName || 'Statistic'}):</span>
                      <span className="font-mono tabular-nums font-bold">
                        {typeof t.testStatisticValue === 'number' ? t.testStatisticValue.toFixed(3) : t.testStatisticValue}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className={mutedText}>p-value:</span>
                      <span className={`font-mono tabular-nums font-bold ${t.pValue < 0.05 ? 'text-emerald-500' : ''}`}>
                        {t.pValue < 0.001 ? '< 0.001' : t.pValue}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className={mutedText}>Significance Threshold (α):</span>
                      <span className="font-mono tabular-nums">0.05</span>
                    </div>
                  </div>
                </div>

                <div className={`pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
                  <p className={`text-xs leading-relaxed ${mutedText}`}>
                    <strong className={isDark ? 'text-slate-200' : 'text-slate-900'}>Analytical Takeaway: </strong>
                    {t.conclusion}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: OUTLIER DEEP-DIVE */}
      {activeSubTab === 'outliers' && (
        <div className="space-y-6">
          <div className={`rounded-2xl border p-5 ${cardBg}`}>
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isDark ? 'bg-purple-500/15 text-purple-400' : 'bg-purple-50 text-purple-600'}`}>
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm">Interquartile Range (IQR) Outlier Profiling</h3>
                <p className={`text-xs ${mutedText}`}>
                  Observations beyond 1.5 × IQR [Q1 − 1.5×IQR, Q3 + 1.5×IQR] that may distort parametric analyses.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {numCols.map((col) => {
              const s = col.stats!;
              const lowerBound = Number((s.q1 - 1.5 * s.iqr).toFixed(2));
              const upperBound = Number((s.q3 + 1.5 * s.iqr).toFixed(2));
              const outlierPct = ((s.outlierCount / dataset.profile.totalRows) * 100).toFixed(1);

              return (
                <div key={col.name} className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold">{col.name}</h4>
                    <span className={`text-xs font-mono tabular-nums font-semibold ${s.outlierCount > 0 ? 'text-purple-400' : 'text-emerald-500'}`}>
                      {s.outlierCount} Outliers ({outlierPct}%)
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className={`flex justify-between text-[11px] font-mono tabular-nums ${mutedText}`}>
                      <span>Min: {formatNumber(s.min)}</span>
                      <span>Q1: {formatNumber(s.q1)}</span>
                      <span>Med: {formatNumber(s.median)}</span>
                      <span>Q3: {formatNumber(s.q3)}</span>
                      <span>Max: {formatNumber(s.max)}</span>
                    </div>
                    <div className={`h-2.5 rounded-full flex overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                      <div style={{ width: '25%' }} className={isDark ? 'bg-slate-700' : 'bg-slate-200'} />
                      <div style={{ width: '50%' }} className="bg-blue-500" />
                      <div style={{ width: '25%' }} className={isDark ? 'bg-slate-700' : 'bg-slate-200'} />
                    </div>
                  </div>

                  <div className={`rounded-xl p-3 text-xs space-y-1 font-mono tabular-nums border ${subSurface} ${mutedText}`}>
                    <div className="flex justify-between">
                      <span>Valid Lower Fence:</span>
                      <span className={`font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{formatNumber(lowerBound)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Valid Upper Fence:</span>
                      <span className={`font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{formatNumber(upperBound)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
