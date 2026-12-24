import React, { useState, useEffect } from 'react';
import { Calendar, Sparkles, Clock } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { DatasetState, CohortAnalysisResult } from '../types/dataset';
import { useTheme } from '../context/ThemeContext';

interface CohortAnalysisViewProps {
  dataset: DatasetState;
}

export const CohortAnalysisView: React.FC<CohortAnalysisViewProps> = ({ dataset }) => {
  const { isDark } = useTheme();
  const [result, setResult] = useState<CohortAnalysisResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const fetchCohorts = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/dataset/${dataset.id}/cohorts`);
        if (res.ok) {
          const data = await res.json();
          setResult(data);
        }
      } catch (err) {
        console.error('Cohort error:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchCohorts();
  }, [dataset.id]);

  // Chromatic indigo -> sky -> emerald retention scale tuned for dark and light modes
  const getRetentionStyle = (rate: number): string => {
    if (isDark) {
      if (rate >= 80) return 'bg-emerald-500/85 text-white font-bold';
      if (rate >= 65) return 'bg-teal-500/70 text-white font-semibold';
      if (rate >= 50) return 'bg-sky-500/55 text-sky-50 font-semibold';
      if (rate >= 35) return 'bg-indigo-500/45 text-indigo-100 font-medium';
      if (rate >= 20) return 'bg-indigo-500/28 text-indigo-200 font-medium';
      if (rate > 0) return 'bg-indigo-500/15 text-indigo-300';
      return 'bg-slate-800/60 text-slate-500';
    }
    if (rate >= 80) return 'bg-emerald-600 text-white font-bold';
    if (rate >= 65) return 'bg-teal-500 text-white font-semibold';
    if (rate >= 50) return 'bg-sky-500 text-white font-semibold';
    if (rate >= 35) return 'bg-indigo-200 text-indigo-950 font-medium';
    if (rate >= 20) return 'bg-indigo-100 text-indigo-900 font-medium';
    if (rate > 0) return 'bg-indigo-50 text-indigo-700';
    return 'bg-slate-50 text-slate-400';
  };

  const cardClass = isDark
    ? 'bg-slate-900/90 border-slate-800/80 text-slate-100'
    : 'bg-white border-slate-200/80 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const borderSubtle = isDark ? 'border-slate-800/80' : 'border-slate-200/80';

  return (
    <div className="space-y-6 pb-8">
      {/* Header Card */}
      <div className={`rounded-2xl border p-6 ${cardClass}`}>
        <div className="flex items-start gap-3.5">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              isDark ? 'bg-sky-500/15 text-sky-400' : 'bg-sky-50 text-sky-600'
            }`}
          >
            <Calendar className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className={`flex flex-wrap items-center gap-2 text-xs font-medium ${mutedText}`}>
              <span className={isDark ? 'text-sky-400 font-semibold' : 'text-sky-600 font-semibold'}>
                Temporal Cohort Dynamics
              </span>
              <span aria-hidden="true">·</span>
              <span>Retention Decay &amp; Lifecycle Matrix</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              Longitudinal Cohort Retention
            </h2>
            <p className={`text-xs sm:text-sm max-w-2xl ${mutedText}`}>
              Tracks active record retention across consecutive monthly intervals to evaluate lifecycle health and churn velocity.
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className={`rounded-2xl border p-12 text-center space-y-2 ${cardClass}`}>
          <div className="w-6 h-6 border-2 border-sky-500/30 border-t-sky-500 rounded-full animate-spin mx-auto" />
          <p className={`text-xs ${mutedText}`}>Computing cohort retention matrices…</p>
        </div>
      ) : result && result.hasCohortData ? (
        <>
          {/* Summary Insight Card */}
          <div className={`rounded-2xl border p-5 flex items-start gap-3.5 ${cardClass}`}>
            <div
              className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                isDark ? 'bg-indigo-500/15 text-indigo-300' : 'bg-indigo-50 text-indigo-600'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="space-y-0.5">
              <div className={`text-xs font-semibold ${isDark ? 'text-indigo-300' : 'text-indigo-600'}`}>
                Cohort Lifecycle Synthesis
              </div>
              <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {result.keyCohortTakeaway}
              </p>
            </div>
          </div>

          {/* Retention Curve Chart */}
          <div className={`rounded-2xl border p-6 space-y-4 ${cardClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-sm sm:text-base">
                  Average Retention Decay Curve
                </h3>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Cross-cohort average active percentage over subsequent monthly offsets.
                </p>
              </div>
              <span className={`text-xs font-medium ${mutedText}`}>Cross-cohort average</span>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={result.overallRetentionCurve.map((c) => ({
                    period: c.periodIndex === 0 ? 'Month 0' : `+${c.periodIndex}M`,
                    rate: c.averageRetentionPercent,
                  }))}
                  margin={{ top: 10, right: 20, bottom: 10, left: 4 }}
                >
                  <defs>
                    <linearGradient id="cohortRetentionFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0ea5e9" stopOpacity={isDark ? 0.35 : 0.25} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? '#1e293b' : '#f1f5f9'}
                  />
                  <XAxis
                    dataKey="period"
                    stroke={isDark ? '#94a3b8' : '#64748b'}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    unit="%"
                    domain={[0, 100]}
                    stroke={isDark ? '#94a3b8' : '#64748b'}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#e2e8f0',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                      color: isDark ? '#f8fafc' : '#0f172a',
                    }}
                    formatter={(val: number) => [`${val}%`, 'Average Retention']}
                  />
                  <Area
                    type="monotone"
                    dataKey="rate"
                    stroke="#0ea5e9"
                    strokeWidth={2.5}
                    fill="url(#cohortRetentionFill)"
                    dot={{
                      r: 4,
                      fill: '#6366f1',
                      strokeWidth: 2,
                      stroke: isDark ? '#0f172a' : '#ffffff',
                    }}
                    activeDot={{ r: 6, fill: '#10b981' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Triangular Cohort Matrix Heatmap Table */}
          <div className={`rounded-2xl border p-6 space-y-4 ${cardClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-sm sm:text-base">
                  Cohort Activity Matrix (% Retained)
                </h3>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Active share retained from each cohort's initial inception size.
                </p>
              </div>
              <div className={`flex items-center gap-2 text-[11px] tabular-nums ${mutedText}`}>
                <span>0%</span>
                <div
                  className="w-24 h-2 rounded-full"
                  style={{
                    background: isDark
                      ? 'linear-gradient(90deg, rgba(99,102,241,0.22), rgba(14,165,233,0.6), rgba(16,185,129,0.85))'
                      : 'linear-gradient(90deg, #e0e7ff, #0ea5e9, #059669)',
                  }}
                />
                <span>100%</span>
              </div>
            </div>

            <div className={`overflow-x-auto rounded-xl border ${borderSubtle}`}>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr
                    className={`border-b ${
                      isDark
                        ? 'bg-slate-950/90 border-slate-800 text-slate-300'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Cohort Month</th>
                    <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">
                      Inception Size
                    </th>
                    {Array.from({ length: result.maxPeriods }).map((_, idx) => (
                      <th key={idx} className="py-3 px-3 font-semibold text-center whitespace-nowrap">
                        {idx === 0 ? 'Month 0' : `+${idx}M`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody
                  className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-100'}`}
                >
                  {result.cohortRows.map((cohort) => (
                    <tr
                      key={cohort.cohortLabel}
                      className={isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/70'}
                    >
                      <td className="py-2.5 px-4 font-semibold whitespace-nowrap">
                        {cohort.cohortLabel}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${mutedText}`}
                      >
                        {cohort.initialSize.toLocaleString()}
                      </td>
                      {Array.from({ length: result.maxPeriods }).map((_, offset) => {
                        const p = cohort.periods.find((x) => x.periodIndex === offset);
                        if (!p) {
                          return (
                            <td
                              key={offset}
                              className={`py-2 px-2 text-center ${
                                isDark ? 'text-slate-700' : 'text-slate-300'
                              }`}
                            >
                              —
                            </td>
                          );
                        }
                        return (
                          <td key={offset} className="py-1.5 px-1.5 text-center">
                            <div
                              className={`py-1.5 px-2 rounded-lg text-xs font-mono tabular-nums transition-colors ${getRetentionStyle(
                                p.retentionRatePercent
                              )}`}
                            >
                              {p.retentionRatePercent}%
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className={`rounded-2xl border p-12 text-center space-y-3 ${cardClass}`}>
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
              isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-400'
            }`}
          >
            <Clock className="w-6 h-6" />
          </div>
          <h3 className="font-semibold text-base">Date Timestamp Required</h3>
          <p className={`text-xs max-w-md mx-auto ${mutedText}`}>
            Cohort retention analysis requires a recognized date or timestamp column (such as Order Date or Signup Date) in your dataset.
          </p>
        </div>
      )}
    </div>
  );
};
