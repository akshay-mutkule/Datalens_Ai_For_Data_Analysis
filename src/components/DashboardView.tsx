import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Users,
  ShoppingCart,
  Percent,
  Sparkles,
  Filter,
  RefreshCw,
  ArrowUpRight,
  BarChart3,
  Activity,
  SlidersHorizontal,
  Share2,
  Flame,
  Trophy,
  Scale,
  Terminal,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
  ScatterChart,
  Scatter,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { DatasetState, FilterState } from '../types/dataset';
import { useTheme } from '../context/ThemeContext';
import { generateKPIs, generateSmartCharts } from '../services/dataEngine';

interface DashboardViewProps {
  dataset: DatasetState;
  onNavigateToTab: (tab: string) => void;
}

const KPI_ICON_STYLES = [
  { light: 'bg-emerald-50 text-emerald-600', dark: 'bg-emerald-500/15 text-emerald-400' },
  { light: 'bg-indigo-50 text-indigo-600', dark: 'bg-indigo-500/18 text-indigo-400' },
  { light: 'bg-sky-50 text-sky-600', dark: 'bg-sky-500/15 text-sky-400' },
  { light: 'bg-amber-50 text-amber-600', dark: 'bg-amber-500/15 text-amber-400' },
  { light: 'bg-violet-50 text-violet-600', dark: 'bg-violet-500/18 text-violet-400' },
  { light: 'bg-rose-50 text-rose-600', dark: 'bg-rose-500/15 text-rose-400' },
];

const INSIGHT_LABEL_COLORS: Record<string, string> = {
  performance: 'text-emerald-600 dark:text-emerald-400',
  growth: 'text-sky-600 dark:text-sky-400',
  anomaly: 'text-rose-600 dark:text-rose-400',
  correlation: 'text-violet-600 dark:text-violet-400',
  breakdown: 'text-amber-600 dark:text-amber-400',
  recommendation: 'text-indigo-600 dark:text-indigo-400',
};

const CHART_PALETTE = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  dataset,
  onNavigateToTab,
}) => {
  const { isDark } = useTheme();
  const [selectedFilters, setSelectedFilters] = useState<FilterState>({});

  // 1. Identify low-to-medium cardinality columns for Smart Filters
  const filterableColumns = useMemo(() => {
    return dataset.profile.columns.filter(
      (c) =>
        c.dataType === 'categorical' &&
        !c.isIdentifier &&
        c.uniqueCount >= 2 &&
        c.uniqueCount <= 12
    );
  }, [dataset.profile.columns]);

  // 2. Filtered rows computation
  const filteredRows = useMemo(() => {
    let result = dataset.cleanedRows;
    for (const [col, values] of Object.entries(selectedFilters)) {
      if (Array.isArray(values) && values.length > 0) {
        result = result.filter((row) => (values as string[]).includes(String(row[col])));
      }
    }
    return result;
  }, [dataset.cleanedRows, selectedFilters]);

  const hasActiveFilters = Object.keys(selectedFilters).length > 0;

  // 3. Recompute KPIs & Charts dynamically when sliced (or streamed)
  const activeKpis = useMemo(() => {
    if (!hasActiveFilters) return dataset.kpis;
    return generateKPIs(filteredRows, dataset.profile);
  }, [hasActiveFilters, filteredRows, dataset.profile, dataset.kpis]);

  const activeCharts = useMemo(() => {
    if (!hasActiveFilters) return dataset.charts;
    return generateSmartCharts(filteredRows, dataset.profile);
  }, [hasActiveFilters, filteredRows, dataset.profile, dataset.charts]);

  const handleFilterChange = (colName: string, value: string) => {
    setSelectedFilters((prev) => {
      if (!value || value === 'ALL') {
        const next = { ...prev };
        delete next[colName];
        return next;
      }
      return { ...prev, [colName]: [value] };
    });
  };

  const clearAllFilters = () => {
    setSelectedFilters({});
  };

  const getKPIIcon = (category: string) => {
    const cat = category.toLowerCase();
    if (cat.includes('sales') || cat.includes('revenue') || cat.includes('monetary') || cat.includes('finance')) {
      return <DollarSign className="w-4 h-4" />;
    }
    if (cat.includes('user') || cat.includes('customer') || cat.includes('population') || cat.includes('employee')) {
      return <Users className="w-4 h-4" />;
    }
    if (cat.includes('rate') || cat.includes('percent') || cat.includes('ratio') || cat.includes('churn')) {
      return <Percent className="w-4 h-4" />;
    }
    if (cat.includes('volume') || cat.includes('count') || cat.includes('order') || cat.includes('quantity')) {
      return <ShoppingCart className="w-4 h-4" />;
    }
    return <Activity className="w-4 h-4" />;
  };

  const cardBg = isDark
    ? 'bg-slate-900/85 border-slate-800/85 text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900';

  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const subSurface = isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50/90 border-slate-200/80';
  const gridStroke = isDark ? '#1e293b' : '#f1f5f9';
  const axisStroke = isDark ? '#334155' : '#e2e8f0';
  const tickFill = isDark ? '#94a3b8' : '#64748b';
  const tooltipStyle = isDark
    ? { backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '10px', color: '#f8fafc', fontSize: '12px' }
    : { backgroundColor: '#ffffff', borderColor: '#e2e8f0', borderRadius: '10px', color: '#0f172a', fontSize: '12px', boxShadow: '0 8px 24px -6px rgba(15,23,42,0.12)' };

  return (
    <div className="space-y-6">
      {/* Smart Dimension Slicers */}
      {filterableColumns.length > 0 && (
        <div className={`rounded-2xl border p-5 transition-colors ${cardBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Filter className="w-3.5 h-3.5 text-indigo-500" />
              <span>Dimension Cross-Filters</span>
              {hasActiveFilters && (
                <span className={`font-mono tabular-nums font-normal ${mutedText}`}>
                  · {filteredRows.length.toLocaleString()} of {dataset.cleanedRows.length.toLocaleString()} rows
                </span>
              )}
            </div>
            {hasActiveFilters && (
              <button
                onClick={clearAllFilters}
                className="text-xs text-indigo-500 hover:text-indigo-400 font-semibold flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {filterableColumns.map((col) => {
              const currentVal = selectedFilters[col.name]?.[0] || 'ALL';
              const options = col.topCategories || [];

              return (
                <div key={col.name} className="space-y-1">
                  <label className={`text-xs font-medium truncate block capitalize ${mutedText}`}>
                    {col.name.replace(/_/g, ' ')}
                  </label>
                  <select
                    value={currentVal}
                    onChange={(e) => handleFilterChange(col.name, e.target.value)}
                    className={`w-full text-xs font-medium rounded-xl border px-3 py-2 focus:ring-2 focus:ring-indigo-500/25 focus:outline-none transition ${subSurface} ${
                      isDark ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    <option value="ALL">All ({col.totalCount})</option>
                    {options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.value} ({opt.count})
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Clean Jewel-Toned KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {activeKpis.map((kpi, index) => {
          const isPositive = (kpi.changePercent || 0) >= 0;
          const iconTone = KPI_ICON_STYLES[index % KPI_ICON_STYLES.length];
          return (
            <div
              key={kpi.id || index}
              className={`rounded-2xl border p-4 transition-transform duration-150 hover:-translate-y-0.5 flex flex-col justify-between ${cardBg}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-medium ${mutedText}`}>
                  {kpi.category}
                </span>
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isDark ? iconTone.dark : iconTone.light
                  }`}
                >
                  {getKPIIcon(kpi.category)}
                </div>
              </div>

              <div className="my-3">
                <span className={`text-xs font-medium line-clamp-1 block mb-1 ${mutedText}`} title={kpi.label}>
                  {kpi.label}
                </span>
                <div className="text-2xl font-bold font-mono tabular-nums tracking-tight">
                  {kpi.value}
                </div>
              </div>

              {kpi.changePercent !== undefined ? (
                <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums">
                  <span
                    className={`flex items-center gap-1 font-semibold ${
                      isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isPositive ? (
                      <TrendingUp className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5" />
                    )}
                    {isPositive ? '+' : ''}
                    {kpi.changePercent}%
                  </span>
                  <span className={`text-[11px] font-sans truncate ${mutedText}`}>
                    · {kpi.changeLabel || 'vs baseline'}
                  </span>
                </div>
              ) : (
                <div className={`text-[11px] ${mutedText}`}>
                  {hasActiveFilters ? 'Filtered slice' : 'Derived metric'}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Multi-Color Charts Grid */}
      {activeCharts.length === 0 ? (
        <div className={`rounded-2xl border p-10 text-center ${cardBg}`}>
          <p className="text-sm font-semibold">No records match the active filter combination</p>
          <p className={`text-xs mt-1 ${mutedText}`}>Reset dimension filters above to restore dashboard visualizations.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {activeCharts.map((chart, chartIdx) => (
            <div
              key={chart.id}
              className={`rounded-2xl border p-5 transition-colors space-y-4 ${cardBg}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-bold text-sm tracking-tight truncate">{chart.title}</h3>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>{chart.description}</p>
                </div>
                <span className={`text-xs font-mono capitalize shrink-0 ${mutedText}`}>
                  {chart.chartType}
                </span>
              </div>

              <div className="h-64 w-full pt-1">
                <ResponsiveContainer width="100%" height="100%">
                  {chart.chartType === 'area' ? (
                    <AreaChart data={chart.data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id={`grad_${chart.id}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#4f46e5" stopOpacity={isDark ? 0.42 : 0.28} />
                          <stop offset="60%" stopColor="#0ea5e9" stopOpacity={isDark ? 0.16 : 0.1} />
                          <stop offset="100%" stopColor="#14b8a6" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                      <XAxis dataKey={chart.xAxisKey} tick={{ fontSize: 11, fill: tickFill }} stroke={axisStroke} />
                      <YAxis tick={{ fontSize: 11, fill: tickFill }} stroke={axisStroke} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Area
                        type="monotone"
                        dataKey={chart.yAxisKeys[0]}
                        stroke="#4f46e5"
                        strokeWidth={2.4}
                        fillOpacity={1}
                        fill={`url(#grad_${chart.id})`}
                        activeDot={{ r: 5, fill: '#0ea5e9', stroke: isDark ? '#0f172a' : '#ffffff', strokeWidth: 2 }}
                      />
                    </AreaChart>
                  ) : chart.chartType === 'bar' ? (
                    <BarChart data={chart.data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                      <XAxis dataKey={chart.xAxisKey} tick={{ fontSize: 11, fill: tickFill }} stroke={axisStroke} />
                      <YAxis tick={{ fontSize: 11, fill: tickFill }} stroke={axisStroke} />
                      <Tooltip contentStyle={tooltipStyle} cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(79,70,229,0.05)' }} />
                      <Bar dataKey={chart.yAxisKeys[0]} radius={[7, 7, 0, 0]}>
                        {chart.data.map((_, idx) => (
                          <Cell key={`bar-cell-${idx}`} fill={CHART_PALETTE[(idx + chartIdx) % CHART_PALETTE.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  ) : chart.chartType === 'donut' ? (
                    <PieChart>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: '11px', color: tickFill }} />
                      <Pie
                        data={chart.data}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={88}
                        paddingAngle={3}
                        strokeWidth={0}
                      >
                        {chart.data.map((_, idx) => (
                          <Cell key={`cell-${idx}`} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                        ))}
                      </Pie>
                    </PieChart>
                  ) : chart.chartType === 'scatter' ? (
                    <ScatterChart margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis type="number" dataKey="x" name={chart.xAxisKey} tick={{ fontSize: 11, fill: tickFill }} stroke={axisStroke} />
                      <YAxis type="number" dataKey="y" name={chart.yAxisKeys[0]} tick={{ fontSize: 11, fill: tickFill }} stroke={axisStroke} />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={tooltipStyle} />
                      <Scatter name="Data Points" data={chart.data}>
                        {chart.data.map((_, idx) => (
                          <Cell key={`sc-cell-${idx}`} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} fillOpacity={0.85} />
                        ))}
                      </Scatter>
                    </ScatterChart>
                  ) : (
                    <LineChart data={chart.data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                      <XAxis dataKey={chart.xAxisKey} tick={{ fontSize: 11, fill: tickFill }} stroke={axisStroke} />
                      <YAxis tick={{ fontSize: 11, fill: tickFill }} stroke={axisStroke} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Line
                        type="monotone"
                        dataKey={chart.yAxisKeys[0]}
                        stroke="#0ea5e9"
                        strokeWidth={2.4}
                        dot={{ r: 3.5, fill: '#4f46e5', strokeWidth: 0 }}
                        activeDot={{ r: 5, fill: '#10b981', stroke: isDark ? '#0f172a' : '#ffffff', strokeWidth: 2 }}
                      />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>

              {chart.recommendationReason && (
                <div className={`pt-3 border-t text-xs truncate ${isDark ? 'border-slate-800/80' : 'border-slate-100'} ${mutedText}`}>
                  {chart.recommendationReason}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Automated Business Insights & Correlation Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 rounded-2xl border p-6 space-y-4 ${cardBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base">Empirical Business Intelligence Synthesis</h3>
              <p className={`text-xs ${mutedText}`}>
                Derived directly from multi-column statistical distributions
              </p>
            </div>
            <button
              onClick={() => onNavigateToTab('chat')}
              className="text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-200" />
              <span>Ask AI Analyst</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
            {dataset.insights.slice(0, 4).map((ins) => {
              const labelTone = INSIGHT_LABEL_COLORS[ins.category] || INSIGHT_LABEL_COLORS.recommendation;
              return (
                <div
                  key={ins.id}
                  className={`rounded-xl border p-4 space-y-1.5 ${subSurface}`}
                >
                  <div className={`flex items-center gap-2 text-xs font-medium ${mutedText}`}>
                    <span className={`capitalize font-semibold ${labelTone}`}>{ins.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`capitalize ${ins.importance === 'high' ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}`}>
                      {ins.importance} priority
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold">{ins.title}</h4>
                  <p className={`text-xs leading-relaxed ${mutedText}`}>{ins.text}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Correlation Matrix Summary & Clean Tinted Studio Launchers */}
        <div className={`rounded-2xl border p-6 flex flex-col justify-between ${cardBg}`}>
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-500" />
                Top Variable Correlations
              </h3>
              <button
                onClick={() => onNavigateToTab('graph')}
                className="text-xs text-indigo-500 hover:underline font-semibold"
              >
                Open Graph →
              </button>
            </div>

            {dataset.correlations.length > 0 ? (
              <div className="space-y-2.5">
                {dataset.correlations.slice(0, 5).map((corr, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${subSurface}`}
                  >
                    <div className="truncate font-medium">
                      <span>{corr.col1}</span>
                      <span className={`mx-1.5 ${mutedText}`}>↔</span>
                      <span>{corr.col2}</span>
                    </div>
                    <span
                      className={`font-mono tabular-nums font-bold shrink-0 ${
                        corr.correlation > 0.6
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : corr.correlation < -0.6
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-indigo-500 dark:text-indigo-400'
                      }`}
                    >
                      r = {corr.correlation}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className={`py-8 text-center text-xs ${mutedText}`}>
                Single or insufficient numerical columns for bivariate correlation.
              </div>
            )}
          </div>

          <div className={`pt-4 border-t mt-4 space-y-2.5 ${isDark ? 'border-slate-800/80' : 'border-slate-100'}`}>
            <span className={`text-xs font-semibold block ${mutedText}`}>
              Specialized Analytical Studios
            </span>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { id: 'optimizer', label: 'Pareto Optimizer', icon: SlidersHorizontal, color: 'text-violet-500' },
                { id: 'graph', label: 'Knowledge Graph', icon: Share2, color: 'text-sky-500' },
                { id: 'risk', label: 'Stress & Risk', icon: Flame, color: 'text-rose-500' },
                { id: 'arena', label: 'Model Arena', icon: Trophy, color: 'text-amber-500' },
                { id: 'causal', label: 'Causal AI', icon: Scale, color: 'text-emerald-500' },
                { id: 'sql', label: 'SQL Studio', icon: Terminal, color: 'text-indigo-500' },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <button
                    key={s.id}
                    onClick={() => onNavigateToTab(s.id)}
                    className={`flex items-center gap-2 text-left px-3 py-2 rounded-lg border font-medium transition-colors truncate ${subSurface} hover:border-indigo-500/40`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${s.color}`} />
                    <span className="truncate">{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
