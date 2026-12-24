import React, { useState, useMemo } from 'react';
import {
  FlaskConical,
  Download,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';
import { DatasetState } from '../types/dataset';
import { useTheme } from '../context/ThemeContext';

interface ExperimentsLabViewProps {
  dataset: DatasetState;
}

// Standard normal CDF & inverse normal approximation (Abramowitz & Stegun / Acklam)
function normalCDF(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const prob =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - prob : prob;
}

function invNormalCDF(p: number): number {
  if (p <= 0) return -6;
  if (p >= 1) return 6;
  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239;
  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;
  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838;
  const c4 = -2.549732539343734;
  const c5 = 4.374664141464968;
  const c6 = 2.938163982698783;
  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;
  const plow = 0.02425;
  const phigh = 1 - plow;

  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
    );
  }
  if (p > phigh) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(
      (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
    );
  }
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
    (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1)
  );
}

interface SubgroupResult {
  segment: string;
  nA: number;
  nB: number;
  meanA: number;
  meanB: number;
  diff: number;
  ciLow: number;
  ciHigh: number;
  relLiftPct: number;
  pValue: number;
}

export const ExperimentsLabView: React.FC<ExperimentsLabViewProps> = ({ dataset }) => {
  const { isDark } = useTheme();

  const catCols = useMemo(
    () =>
      dataset.profile.columns.filter(
        (c) =>
          (c.dataType === 'categorical' || c.dataType === 'boolean') &&
          !c.isIdentifier &&
          c.uniqueCount >= 2 &&
          c.uniqueCount <= 25
      ),
    [dataset]
  );

  const numCols = useMemo(
    () => dataset.profile.columns.filter((c) => c.dataType === 'numerical' && !c.isConstant),
    [dataset]
  );

  const [variantCol, setVariantCol] = useState<string>(() => catCols[0]?.name || '');
  const [outcomeCol, setOutcomeCol] = useState<string>(() => {
    const m = numCols.find((c) => /profit|rev|sale|amount|value|score|ltv/i.test(c.name));
    return m ? m.name : numCols[0]?.name || '';
  });
  const [segmentCol, setSegmentCol] = useState<string>(() => catCols[1]?.name || '');
  const [alphaLevel, setAlphaLevel] = useState<number>(0.05);
  const [targetPower, setTargetPower] = useState<number>(0.8);

  // Extract distinct values of variantCol
  const variantValues = useMemo(() => {
    if (!variantCol) return [];
    const counts = new Map<string, number>();
    dataset.cleanedRows.forEach((r) => {
      const k = String(r[variantCol] ?? '').trim();
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([v]) => v);
  }, [dataset.cleanedRows, variantCol]);

  const [controlVal, setControlVal] = useState<string>('');
  const [treatmentVal, setTreatmentVal] = useState<string>('');

  const effectiveControl = variantValues.includes(controlVal) ? controlVal : variantValues[0] || '';
  const effectiveTreatment =
    variantValues.includes(treatmentVal) && treatmentVal !== effectiveControl
      ? treatmentVal
      : variantValues.find((v) => v !== effectiveControl) || variantValues[1] || '';

  const experiment = useMemo(() => {
    const rows = dataset.cleanedRows || [];
    if (!variantCol || !outcomeCol || !effectiveControl || !effectiveTreatment || effectiveControl === effectiveTreatment) {
      return null;
    }

    const valsA: number[] = [];
    const valsB: number[] = [];

    rows.forEach((r) => {
      const grp = String(r[variantCol] ?? '').trim();
      const y = Number(r[outcomeCol]);
      if (!isFinite(y)) return;
      if (grp === effectiveControl) valsA.push(y);
      else if (grp === effectiveTreatment) valsB.push(y);
    });

    if (valsA.length < 3 || valsB.length < 3) return null;

    const calcStats = (arr: number[]) => {
      const n = arr.length;
      const mean = arr.reduce((a, b) => a + b, 0) / n;
      const variance = arr.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, n - 1);
      return { n, mean, variance, std: Math.sqrt(variance) };
    };

    const stA = calcStats(valsA);
    const stB = calcStats(valsB);

    const diff = stB.mean - stA.mean;
    const se = Math.sqrt(stA.variance / stA.n + stB.variance / stB.n);
    const zCrit = invNormalCDF(1 - alphaLevel / 2);
    const tStat = se > 0 ? diff / se : 0;
    const pValue = Math.min(1, Math.max(1e-12, 2 * (1 - normalCDF(Math.abs(tStat)))));
    const ciLow = diff - zCrit * se;
    const ciHigh = diff + zCrit * se;
    const relLiftPct = stA.mean !== 0 ? (diff / Math.abs(stA.mean)) * 100 : 0;

    // Pooled SD & Cohen's d
    const pooledVar =
      ((stA.n - 1) * stA.variance + (stB.n - 1) * stB.variance) / Math.max(1, stA.n + stB.n - 2);
    const pooledStd = Math.max(1e-9, Math.sqrt(pooledVar));
    const cohensD = diff / pooledStd;

    // Sample Ratio Mismatch (SRM) 50/50 check
    const totalN = stA.n + stB.n;
    const expected = totalN / 2;
    const srmChiSq = ((stA.n - expected) ** 2 + (stB.n - expected) ** 2) / Math.max(1, expected);
    // For df=1, p = 2 * (1 - Phi(sqrt(chi2)))
    const srmPVal = 2 * (1 - normalCDF(Math.sqrt(srmChiSq)));

    // Statistical Power achieved at current n & observed effect
    const zBeta = Math.abs(tStat) - zCrit;
    const achievedPower = normalCDF(zBeta);

    // Required N per arm for selected target power & MDE curve
    const zAlpha = invNormalCDF(1 - alphaLevel / 2);
    const zTarget = invNormalCDF(targetPower);
    const mdeCurve = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5].map((pctMde) => {
      const absDelta = Math.max(1e-6, Math.abs(stA.mean) * pctMde);
      const reqN = Math.ceil((2 * pooledVar * (zAlpha + zTarget) ** 2) / (absDelta * absDelta));
      return {
        mdePct: Math.round(pctMde * 100),
        requiredPerArm: Math.min(1_000_000, reqN),
      };
    });

    // Subgroup heterogeneous treatment effects
    const subgroups: SubgroupResult[] = [];
    if (segmentCol && segmentCol !== variantCol) {
      const map = new Map<string, { a: number[]; b: number[] }>();
      rows.forEach((r) => {
        const seg = String(r[segmentCol] ?? 'Unknown').trim() || 'Unknown';
        const grp = String(r[variantCol] ?? '').trim();
        const y = Number(r[outcomeCol]);
        if (!isFinite(y)) return;
        const entry = map.get(seg) || { a: [], b: [] };
        if (grp === effectiveControl) entry.a.push(y);
        else if (grp === effectiveTreatment) entry.b.push(y);
        map.set(seg, entry);
      });

      map.forEach((entry, seg) => {
        if (entry.a.length >= 2 && entry.b.length >= 2) {
          const sa = calcStats(entry.a);
          const sb = calcStats(entry.b);
          const d = sb.mean - sa.mean;
          const s = Math.sqrt(sa.variance / sa.n + sb.variance / sb.n);
          const z = s > 0 ? d / s : 0;
          const p = Math.min(1, Math.max(1e-10, 2 * (1 - normalCDF(Math.abs(z)))));
          subgroups.push({
            segment: seg,
            nA: sa.n,
            nB: sb.n,
            meanA: sa.mean,
            meanB: sb.mean,
            diff: d,
            ciLow: d - zCrit * s,
            ciHigh: d + zCrit * s,
            relLiftPct: sa.mean !== 0 ? (d / Math.abs(sa.mean)) * 100 : 0,
            pValue: p,
          });
        }
      });
      subgroups.sort((x, y) => y.diff - x.diff);
    }

    return {
      stA,
      stB,
      diff,
      se,
      tStat,
      pValue,
      ciLow,
      ciHigh,
      relLiftPct,
      cohensD,
      srmChiSq,
      srmPVal,
      achievedPower,
      isSignificant: pValue < alphaLevel,
      mdeCurve,
      subgroups,
    };
  }, [
    dataset.cleanedRows,
    variantCol,
    outcomeCol,
    segmentCol,
    effectiveControl,
    effectiveTreatment,
    alphaLevel,
    targetPower,
  ]);

  const handleExportDossier = () => {
    if (!experiment) return;
    const payload = {
      dataset: dataset.name,
      variantColumn: variantCol,
      outcomeColumn: outcomeCol,
      controlArm: effectiveControl,
      treatmentArm: effectiveTreatment,
      alphaLevel,
      results: {
        controlMean: experiment.stA.mean,
        treatmentMean: experiment.stB.mean,
        absoluteLift: experiment.diff,
        relativeLiftPct: Number(experiment.relLiftPct.toFixed(2)),
        confidenceInterval: [experiment.ciLow, experiment.ciHigh],
        welchTStat: experiment.tStat,
        pValue: experiment.pValue,
        cohensD: experiment.cohensD,
        achievedPower: experiment.achievedPower,
        srmPValue: experiment.srmPVal,
      },
      subgroups: experiment.subgroups,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `datalens_ab_experiment_${outcomeCol}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const subSurface = isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200';

  if (!experiment) {
    return (
      <div className={`rounded-2xl border p-10 text-center ${cardBg}`}>
        <FlaskConical className={`w-10 h-10 mx-auto mb-3 ${mutedText}`} />
        <h2 className="text-lg font-bold">Experimentation &amp; Power Lab</h2>
        <p className={`text-sm mt-1 max-w-md mx-auto ${mutedText}`}>
          Requires a categorical variant dimension with at least 2 groups (min 3 records each) and a numerical outcome metric.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Controls */}
      <div className={`rounded-2xl border p-6 ${cardBg}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className={`flex flex-wrap items-center gap-2 text-xs font-medium ${mutedText}`}>
              <span className="text-amber-600 dark:text-amber-400 font-semibold">Frequentist Inference &amp; Power</span>
              <span aria-hidden="true">·</span>
              <span>Welch&apos;s t-Test</span>
              <span aria-hidden="true">·</span>
              <span>SRM Audit &amp; Subgroup Forest Plot</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              A/B Experimentation &amp; Power Lab
            </h1>
            <p className={`text-sm max-w-2xl ${mutedText}`}>
              Compare treatment vs control arms with Welch confidence intervals, Cohen&apos;s d effect size, sample ratio mismatch diagnostics, and heterogeneous segment uplift.
            </p>
          </div>

          <button
            onClick={handleExportDossier}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors whitespace-nowrap self-start lg:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            Export Experiment Dossier
          </button>
        </div>

        {/* Selectors */}
        <div className="mt-5 pt-5 border-t border-slate-800/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
          <div>
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Variant Dimension</label>
            <select
              value={variantCol}
              onChange={(e) => {
                setVariantCol(e.target.value);
                setControlVal('');
                setTreatmentVal('');
              }}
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
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Control (Baseline)</label>
            <select
              value={effectiveControl}
              onChange={(e) => setControlVal(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${subSurface}`}
            >
              {variantValues.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Treatment (Challenger)</label>
            <select
              value={effectiveTreatment}
              onChange={(e) => setTreatmentVal(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${subSurface}`}
            >
              {variantValues
                .filter((v) => v !== effectiveControl)
                .map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Primary Outcome</label>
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
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Subgroup Slicer</label>
            <select
              value={segmentCol}
              onChange={(e) => setSegmentCol(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${subSurface}`}
            >
              <option value="">None</option>
              {catCols
                .filter((c) => c.name !== variantCol)
                .map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Significance (α)</label>
            <select
              value={alphaLevel}
              onChange={(e) => setAlphaLevel(parseFloat(e.target.value))}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-mono font-medium ${subSurface}`}
            >
              <option value="0.10">α = 0.10 (90% CI)</option>
              <option value="0.05">α = 0.05 (95% CI)</option>
              <option value="0.01">α = 0.01 (99% CI)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Verdict & KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium flex items-center justify-between ${mutedText}`}>
            <span>Relative Lift ({effectiveTreatment} vs {effectiveControl})</span>
            {experiment.isSignificant ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            )}
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              experiment.relLiftPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}
          >
            {experiment.relLiftPct >= 0 ? '+' : ''}
            {experiment.relLiftPct.toFixed(2)}%
          </div>
          <div className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            Δ = {experiment.diff >= 0 ? '+' : ''}
            {experiment.diff.toFixed(2)} ({experiment.isSignificant ? 'Statistically Significant' : 'Inconclusive'})
          </div>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Welch p-Value &amp; t-Stat</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {experiment.pValue < 0.0001 ? '< 0.0001' : experiment.pValue.toFixed(4)}
          </div>
          <div className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            t = {experiment.tStat.toFixed(2)} · Cohen&apos;s d = {experiment.cohensD.toFixed(2)}
          </div>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Achieved Power (1 − β)</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-blue-500">
            {(experiment.achievedPower * 100).toFixed(1)}%
          </div>
          <div className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            n_A = {experiment.stA.n} · n_B = {experiment.stB.n}
          </div>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Arm Allocation Balance (SRM)</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              experiment.srmPVal < 0.01 ? 'text-amber-500' : 'text-emerald-500'
            }`}
          >
            {((experiment.stB.n / (experiment.stA.n + experiment.stB.n)) * 100).toFixed(1)}%
          </div>
          <div className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            Treatment share · χ² p = {experiment.srmPVal.toFixed(3)}
          </div>
        </div>
      </div>

      {/* Forest Plot & MDE Power Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Subgroup Forest Plot */}
        <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
          <div>
            <h2 className="text-base font-bold">Confidence Interval Forest Plot</h2>
            <p className={`text-xs ${mutedText}`}>
              Mean difference ({effectiveTreatment} − {effectiveControl}) with {Math.round((1 - alphaLevel) * 100)}% Welch intervals across overall &amp; sliced cohorts
            </p>
          </div>

          {(() => {
            const forestRows = [
              {
                label: 'Overall Pool',
                diff: experiment.diff,
                ciLow: experiment.ciLow,
                ciHigh: experiment.ciHigh,
                n: experiment.stA.n + experiment.stB.n,
                sig: experiment.isSignificant,
              },
              ...experiment.subgroups.slice(0, 7).map((sg) => ({
                label: sg.segment,
                diff: sg.diff,
                ciLow: sg.ciLow,
                ciHigh: sg.ciHigh,
                n: sg.nA + sg.nB,
                sig: sg.pValue < alphaLevel,
              })),
            ];
            const minX = Math.min(0, ...forestRows.map((r) => r.ciLow));
            const maxX = Math.max(0, ...forestRows.map((r) => r.ciHigh));
            const span = maxX - minX || 1;
            const padL = 128;
            const padR = 24;
            const w = 480 - padL - padR;
            const rowH = 30;
            const svgH = 26 + forestRows.length * rowH;
            const mx = (v: number) => padL + ((v - minX) / span) * w;

            return (
              <div className={`rounded-xl border p-3 ${subSurface}`}>
                <svg viewBox={`0 0 480 ${svgH}`} className="w-full">
                  <line
                    x1={mx(0)}
                    y1={8}
                    x2={mx(0)}
                    y2={svgH - 14}
                    stroke={isDark ? '#475569' : '#94a3b8'}
                    strokeDasharray="3 3"
                  />
                  {forestRows.map((r, idx) => {
                    const y = 20 + idx * rowH;
                    const color = r.sig ? (r.diff >= 0 ? '#10b981' : '#f43f5e') : '#64748b';
                    return (
                      <g key={r.label}>
                        <text
                          x={padL - 8}
                          y={y + 4}
                          textAnchor="end"
                          fontSize="10"
                          fontWeight={idx === 0 ? '700' : '500'}
                          fill={isDark ? '#e2e8f0' : '#1e293b'}
                        >
                          {r.label.length > 16 ? r.label.slice(0, 15) + '…' : r.label}
                        </text>
                        <line
                          x1={mx(r.ciLow)}
                          y1={y}
                          x2={mx(r.ciHigh)}
                          y2={y}
                          stroke={color}
                          strokeWidth="2"
                        />
                        <line x1={mx(r.ciLow)} y1={y - 4} x2={mx(r.ciLow)} y2={y + 4} stroke={color} strokeWidth="1.5" />
                        <line x1={mx(r.ciHigh)} y1={y - 4} x2={mx(r.ciHigh)} y2={y + 4} stroke={color} strokeWidth="1.5" />
                        <circle cx={mx(r.diff)} cy={y} r={idx === 0 ? 5 : 4} fill={color} />
                      </g>
                    );
                  })}
                  <text x={mx(0)} y={svgH - 2} textAnchor="middle" fontSize="9" fontFamily="monospace" fill="#64748b">
                    0 (Null)
                  </text>
                </svg>
              </div>
            );
          })()}
        </div>

        {/* Sample Size vs MDE Power Planner */}
        <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-500" />
                Minimum Detectable Effect (MDE) Curve
              </h2>
              <p className={`text-xs ${mutedText}`}>
                Required sample size per arm to detect target lift at {Math.round(targetPower * 100)}% power
              </p>
            </div>
            <div className="flex items-center gap-1 text-xs">
              {[0.8, 0.9, 0.95].map((pwr) => (
                <button
                  key={pwr}
                  onClick={() => setTargetPower(pwr)}
                  className={`px-2 py-1 rounded-lg font-mono font-semibold ${
                    targetPower === pwr ? 'bg-blue-600 text-white' : `${subSurface} border ${mutedText}`
                  }`}
                >
                  {Math.round(pwr * 100)}%
                </button>
              ))}
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${subSurface}`}>
            <svg viewBox="0 0 440 210" className="w-full h-52">
              {(() => {
                const pad = { top: 18, right: 20, bottom: 28, left: 60 };
                const w = 440 - pad.left - pad.right;
                const h = 210 - pad.top - pad.bottom;
                const pts = experiment.mdeCurve;
                const maxN = Math.max(...pts.map((p) => p.requiredPerArm), 10);
                const mx = (i: number) => pad.left + (i / (pts.length - 1)) * w;
                const my = (v: number) => pad.top + h - (v / maxN) * h;
                const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(i)} ${my(p.requiredPerArm)}`).join(' ');

                return (
                  <>
                    {[0, 0.5, 1].map((t) => {
                      const gy = pad.top + h * (1 - t);
                      return (
                        <g key={t}>
                          <line x1={pad.left} y1={gy} x2={pad.left + w} y2={gy} stroke={isDark ? '#1e293b' : '#e2e8f0'} strokeDasharray="3 3" />
                          <text x={pad.left - 8} y={gy + 3} textAnchor="end" fontSize="9" fontFamily="monospace" fill="#64748b">
                            {Math.round(maxN * t).toLocaleString()}
                          </text>
                        </g>
                      );
                    })}
                    <path d={pathD} fill="none" stroke="#3b82f6" strokeWidth="2.4" />
                    {pts.map((p, i) => (
                      <g key={p.mdePct}>
                        <circle cx={mx(i)} cy={my(p.requiredPerArm)} r="4" fill="#3b82f6" />
                        <text x={mx(i)} y={200} textAnchor="middle" fontSize="9" fontFamily="monospace" fill="#64748b">
                          {p.mdePct}%
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        </div>
      </div>

      {/* Heterogeneous Subgroup Uplift Register */}
      {experiment.subgroups.length > 0 && (
        <div className={`rounded-2xl border p-5 ${cardBg}`}>
          <div className="mb-3">
            <h3 className="text-base font-bold">Heterogeneous Treatment Effect by {segmentCol}</h3>
            <p className={`text-xs ${mutedText}`}>
              Detects segment-level sign reversals (Simpson&apos;s Paradox) and localized lift outliers.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className={`border-b ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2 pr-4 font-semibold">{segmentCol}</th>
                  <th className="py-2 px-4 font-semibold text-right">n_A / n_B</th>
                  <th className="py-2 px-4 font-semibold text-right">Control Mean</th>
                  <th className="py-2 px-4 font-semibold text-right">Treatment Mean</th>
                  <th className="py-2 px-4 font-semibold text-right">Relative Lift</th>
                  <th className="py-2 pl-4 font-semibold text-right">p-Value</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
                {experiment.subgroups.map((sg) => (
                  <tr key={sg.segment} className={isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                    <td className="py-2.5 pr-4 font-semibold">{sg.segment}</td>
                    <td className={`py-2.5 px-4 text-right font-mono tabular-nums ${mutedText}`}>
                      {sg.nA} / {sg.nB}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{sg.meanA.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{sg.meanB.toFixed(2)}</td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                        sg.relLiftPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {sg.relLiftPct >= 0 ? '+' : ''}
                      {sg.relLiftPct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 pl-4 text-right font-mono tabular-nums">
                      {sg.pValue < 0.001 ? '< 0.001' : sg.pValue.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
