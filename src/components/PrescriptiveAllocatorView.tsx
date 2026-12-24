import React, { useState, useMemo } from 'react';
import {
  Compass,
  Download,
  RefreshCw,
  ArrowUpRight,
  SlidersHorizontal,
} from 'lucide-react';
import { DatasetState } from '../types/dataset';
import { useTheme } from '../context/ThemeContext';

interface PrescriptiveAllocatorViewProps {
  dataset: DatasetState;
}

interface SegmentAlloc {
  segment: string;
  rowCount: number;
  currentAllocation: number;
  currentYield: number;
  marginalEfficiency: number;
  optimalAllocation: number;
  projectedYield: number;
  deltaPct: number;
}

export const PrescriptiveAllocatorView: React.FC<PrescriptiveAllocatorViewProps> = ({ dataset }) => {
  const { isDark } = useTheme();

  const catCols = useMemo(
    () =>
      dataset.profile.columns.filter(
        (c) => c.dataType === 'categorical' && !c.isIdentifier && c.uniqueCount >= 2 && c.uniqueCount <= 25
      ),
    [dataset]
  );

  const numCols = useMemo(
    () => dataset.profile.columns.filter((c) => c.dataType === 'numerical' && !c.isConstant),
    [dataset]
  );

  const [segmentCol, setSegmentCol] = useState<string>(() => catCols[0]?.name || '');
  const [outcomeCol, setOutcomeCol] = useState<string>(() => {
    const m = numCols.find((c) => /profit|rev|sale|amount|value|ltv/i.test(c.name));
    return m ? m.name : numCols[0]?.name || '';
  });
  const [resourceCol, setResourceCol] = useState<string>(() => {
    const m = numCols.find((c) => c.name !== outcomeCol && /cost|spend|discount|unit|quantity|price/i.test(c.name));
    return m ? m.name : '__count__';
  });

  const [budgetScalePct, setBudgetScalePct] = useState<number>(100); // 80% to 130% of current total
  const [maxShiftPct, setMaxShiftPct] = useState<number>(40); // Max +/- shift per segment
  const [elasticityGamma, setElasticityGamma] = useState<number>(0.72); // Concave diminishing returns exponent (0.5 - 0.95)

  // Solve Constrained Diminishing-Returns Resource Allocation via Projected Water-Filling / KKT
  const solution = useMemo(() => {
    const rows = dataset.cleanedRows || [];
    if (!segmentCol || !outcomeCol || rows.length === 0) return null;

    const map = new Map<string, { count: number; outcomeSum: number; resourceSum: number }>();
    rows.forEach((r) => {
      const seg = String(r[segmentCol] ?? 'Unknown').trim() || 'Unknown';
      const outVal = Number(r[outcomeCol]);
      if (!isFinite(outVal)) return;
      const resVal = resourceCol === '__count__' ? 1 : Math.max(0.01, Math.abs(Number(r[resourceCol]) || 0));
      const cur = map.get(seg) || { count: 0, outcomeSum: 0, resourceSum: 0 };
      cur.count += 1;
      cur.outcomeSum += Math.max(0, outVal);
      cur.resourceSum += resVal;
      map.set(seg, cur);
    });

    const rawSegments = Array.from(map.entries())
      .map(([segment, s]) => ({
        segment,
        rowCount: s.count,
        currentAllocation: s.resourceSum,
        currentYield: s.outcomeSum,
        // Empirical scale coefficient alpha_i so that alpha_i * (currentAllocation ^ gamma) == currentYield
        alpha: s.resourceSum > 0 ? s.outcomeSum / Math.pow(s.resourceSum, elasticityGamma) : 0,
        marginalEfficiency: s.resourceSum > 0 ? s.outcomeSum / s.resourceSum : 0,
      }))
      .sort((a, b) => b.marginalEfficiency - a.marginalEfficiency)
      .slice(0, 14);

    if (rawSegments.length < 2) return null;

    const totalCurrentRes = rawSegments.reduce((s, r) => s + r.currentAllocation, 0);
    const totalCurrentYield = rawSegments.reduce((s, r) => s + r.currentYield, 0);
    const targetBudget = totalCurrentRes * (budgetScalePct / 100);

    // Guardrail bounds [lo_i, hi_i]
    const shiftFrac = maxShiftPct / 100;
    const bounds = rawSegments.map((seg) => ({
      lo: Math.max(0.01, seg.currentAllocation * (1 - shiftFrac)),
      hi: Math.max(0.02, seg.currentAllocation * (1 + shiftFrac)),
    }));

    // Ensure targetBudget is feasible inside [sum(lo), sum(hi)]
    const minFeasible = bounds.reduce((s, b) => s + b.lo, 0);
    const maxFeasible = bounds.reduce((s, b) => s + b.hi, 0);
    const clampedBudget = Math.max(minFeasible, Math.min(maxFeasible, targetBudget));

    // Bisection on KKT shadow price (Lagrange multiplier lambda)
    // Marginal utility: alpha_i * gamma * x_i^(gamma - 1) = lambda  =>  x_i = (lambda / (alpha_i * gamma))^(1 / (gamma - 1))
    const solveForLambda = (lambda: number) =>
      rawSegments.map((seg, idx) => {
        if (seg.alpha <= 0) return bounds[idx].lo;
        const rawX = Math.pow(lambda / (seg.alpha * elasticityGamma), 1 / (elasticityGamma - 1));
        return Math.max(bounds[idx].lo, Math.min(bounds[idx].hi, rawX));
      });

    let loLam = 1e-9;
    let hiLam = 1e9;
    for (let iter = 0; iter < 60; iter++) {
      const mid = Math.sqrt(loLam * hiLam);
      const allocs = solveForLambda(mid);
      const sum = allocs.reduce((a, b) => a + b, 0);
      if (sum > clampedBudget) {
        loLam = mid; // higher shadow price reduces allocation
      } else {
        hiLam = mid;
      }
    }

    const optimalAllocs = solveForLambda(Math.sqrt(loLam * hiLam));
    const segments: SegmentAlloc[] = rawSegments.map((seg, idx) => {
      const opt = optimalAllocs[idx];
      const projYield = seg.alpha * Math.pow(opt, elasticityGamma);
      const deltaPct = seg.currentAllocation > 0 ? ((opt - seg.currentAllocation) / seg.currentAllocation) * 100 : 0;
      return {
        segment: seg.segment,
        rowCount: seg.rowCount,
        currentAllocation: seg.currentAllocation,
        currentYield: seg.currentYield,
        marginalEfficiency: seg.marginalEfficiency,
        optimalAllocation: opt,
        projectedYield: projYield,
        deltaPct,
      };
    });

    const totalOptimalRes = segments.reduce((s, r) => s + r.optimalAllocation, 0);
    const totalProjectedYield = segments.reduce((s, r) => s + r.projectedYield, 0);
    const netLift = totalProjectedYield - totalCurrentYield;
    const netLiftPct = totalCurrentYield > 0 ? (netLift / totalCurrentYield) * 100 : 0;

    return {
      segments,
      totalCurrentRes,
      totalOptimalRes,
      totalCurrentYield,
      totalProjectedYield,
      netLift,
      netLiftPct,
    };
  }, [dataset.cleanedRows, segmentCol, outcomeCol, resourceCol, budgetScalePct, maxShiftPct, elasticityGamma]);

  const handleExportPlan = () => {
    if (!solution) return;
    const payload = {
      dataset: dataset.name,
      segmentColumn: segmentCol,
      outcomeColumn: outcomeCol,
      resourceColumn: resourceCol,
      constraints: { budgetScalePct, maxShiftPct, elasticityGamma },
      summary: {
        baselineYield: solution.totalCurrentYield,
        projectedYield: solution.totalProjectedYield,
        netLiftPercent: Number(solution.netLiftPct.toFixed(2)),
      },
      reallocationTable: solution.segments,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `datalens_prescriptive_allocation_${segmentCol}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const subSurface = isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200';

  if (!solution) {
    return (
      <div className={`rounded-2xl border p-10 text-center ${cardBg}`}>
        <Compass className={`w-10 h-10 mx-auto mb-3 ${mutedText}`} />
        <h2 className="text-lg font-bold">Prescriptive Resource Allocator</h2>
        <p className={`text-sm mt-1 max-w-md mx-auto ${mutedText}`}>
          Requires at least one categorical grouping dimension (2–25 segments) and one numerical outcome metric.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Constraints */}
      <div className={`rounded-2xl border p-6 ${cardBg}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className={`flex flex-wrap items-center gap-2 text-xs font-medium ${mutedText}`}>
              <span className={isDark ? 'text-emerald-400 font-semibold' : 'text-emerald-600 font-semibold'}>
                Constrained Convex Optimization
              </span>
              <span aria-hidden="true">·</span>
              <span>KKT Water-Filling Solver</span>
              <span aria-hidden="true">·</span>
              <span>Diminishing Returns Elasticity</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Prescriptive Resource Allocator
            </h1>
            <p className={`text-sm max-w-2xl ${mutedText}`}>
              Reallocate budget, effort, or volume across {solution.segments.length} segments under box guardrails to maximize total {outcomeCol}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={() => {
                setBudgetScalePct(100);
                setMaxShiftPct(40);
                setElasticityGamma(0.72);
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                isDark
                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reset Constraints
            </button>

            <button
              onClick={handleExportPlan}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Allocation Plan
            </button>
          </div>
        </div>

        {/* Selectors & Guardrails */}
        <div className="mt-5 pt-5 border-t border-slate-800/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
          <div>
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Segment Dimension</label>
            <select
              value={segmentCol}
              onChange={(e) => setSegmentCol(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${subSurface}`}
            >
              {catCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.uniqueCount})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Objective Yield</label>
            <select
              value={outcomeCol}
              onChange={(e) => setOutcomeCol(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${subSurface}`}
            >
              {numCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Resource Input</label>
            <select
              value={resourceCol}
              onChange={(e) => setResourceCol(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${subSurface}`}
            >
              {numCols
                .filter((c) => c.name !== outcomeCol)
                .map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              <option value="__count__">Record Capacity (Volume)</option>
            </select>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className={mutedText}>Budget Envelope</span>
              <span className="font-mono tabular-nums font-semibold text-blue-500">{budgetScalePct}%</span>
            </div>
            <input
              type="range"
              min="80"
              max="130"
              step="5"
              value={budgetScalePct}
              onChange={(e) => setBudgetScalePct(parseInt(e.target.value, 10))}
              className="w-full accent-blue-600 cursor-pointer h-1.5 rounded-lg"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className={mutedText}>Max Shift / Seg</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-500">±{maxShiftPct}%</span>
            </div>
            <input
              type="range"
              min="10"
              max="80"
              step="5"
              value={maxShiftPct}
              onChange={(e) => setMaxShiftPct(parseInt(e.target.value, 10))}
              className="w-full accent-emerald-500 cursor-pointer h-1.5 rounded-lg"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className={mutedText}>Elasticity (γ)</span>
              <span className="font-mono tabular-nums font-semibold text-amber-500">{elasticityGamma.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0.50"
              max="0.92"
              step="0.02"
              value={elasticityGamma}
              onChange={(e) => setElasticityGamma(parseFloat(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer h-1.5 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Baseline {outcomeCol}</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {solution.totalCurrentYield.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>Historical empirical total</div>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Optimized {outcomeCol}</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-emerald-500">
            {solution.totalProjectedYield.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>Subject to ±{maxShiftPct}% guardrails</div>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Prescriptive Net Lift</div>
          <div className={`text-2xl font-bold font-mono tabular-nums mt-1 flex items-center gap-1 ${solution.netLiftPct >= 0 ? 'text-emerald-500' : 'text-amber-500'}`}>
            <ArrowUpRight className="w-5 h-5" />
            {solution.netLiftPct >= 0 ? '+' : ''}{solution.netLiftPct.toFixed(2)}%
          </div>
          <div className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            {solution.netLift >= 0 ? '+' : ''}{solution.netLift.toLocaleString(undefined, { maximumFractionDigits: 0 })} units
          </div>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Top Efficiency Segment</div>
          <div className="text-lg font-bold truncate mt-1" title={solution.segments[0]?.segment}>
            {solution.segments[0]?.segment}
          </div>
          <div className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            Yield ratio {solution.segments[0]?.marginalEfficiency.toFixed(2)}x
          </div>
        </div>
      </div>

      {/* Reallocation Visual Comparison + Table */}
      <div className={`rounded-2xl border p-5 space-y-5 ${cardBg}`}>
        <div>
          <h2 className="text-base font-bold flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-blue-500" />
            Segment Reallocation Schedule ({segmentCol})
          </h2>
          <p className={`text-xs mt-0.5 ${mutedText}`}>
            Shifts input allocation toward higher marginal-yield segments until marginal returns equalize across unconstrained bounds.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className={`border-b ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                <th className="py-2.5 pr-4 font-semibold">Segment</th>
                <th className="py-2.5 px-4 font-semibold text-right">Records</th>
                <th className="py-2.5 px-4 font-semibold text-right">Yield / Input</th>
                <th className="py-2.5 px-4 font-semibold text-right">Current Input</th>
                <th className="py-2.5 px-4 font-semibold text-right">Optimal Input</th>
                <th className="py-2.5 px-4 font-semibold text-right">Reallocation</th>
                <th className="py-2.5 pl-4 font-semibold text-right">Projected {outcomeCol}</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
              {solution.segments.map((seg) => (
                <tr key={seg.segment} className={isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                  <td className="py-2.5 pr-4 font-semibold">{seg.segment}</td>
                  <td className={`py-2.5 px-4 text-right font-mono tabular-nums ${mutedText}`}>
                    {seg.rowCount}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {seg.marginalEfficiency.toFixed(2)}x
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {seg.currentAllocation.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-blue-500">
                    {seg.optimalAllocation.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                  </td>
                  <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${seg.deltaPct >= 0 ? 'text-emerald-500' : 'text-rose-400'}`}>
                    {seg.deltaPct >= 0 ? '+' : ''}{seg.deltaPct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 pl-4 text-right font-mono tabular-nums font-semibold">
                    {seg.projectedYield.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
