import React, { useState, useMemo } from 'react';
import {
  ShieldCheck,
  Download,
  SlidersHorizontal,
} from 'lucide-react';
import { DatasetState } from '../types/dataset';
import { useTheme } from '../context/ThemeContext';

interface ConformalUncertaintyViewProps {
  dataset: DatasetState;
}

function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let maxR = c;
    for (let r = c + 1; r < n; r++) {
      if (Math.abs(M[r][c]) > Math.abs(M[maxR][c])) maxR = r;
    }
    [M[c], M[maxR]] = [M[maxR], M[c]];
    const piv = Math.abs(M[c][c]) < 1e-10 ? 1e-10 : M[c][c];
    for (let j = c; j <= n; j++) M[c][j] /= piv;
    for (let r = 0; r < n; r++) {
      if (r !== c) {
        const f = M[r][c];
        for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
      }
    }
  }
  return M.map((r) => r[n]);
}

function fitRidge(X: number[][], y: number[], lambda = 1.0) {
  const n = X.length;
  const d = X[0]?.length || 1;
  const means = Array(d).fill(0);
  const stds = Array(d).fill(1);
  for (let j = 0; j < d; j++) {
    const col = X.map((r) => r[j]);
    const m = col.reduce((a, b) => a + b, 0) / Math.max(1, n);
    const v = col.reduce((s, val) => s + (val - m) ** 2, 0) / Math.max(1, n);
    means[j] = m;
    stds[j] = Math.max(1e-6, Math.sqrt(v));
  }
  const yMean = y.reduce((a, b) => a + b, 0) / Math.max(1, n);
  const Z = X.map((row) => [1, ...row.map((v, j) => Math.max(-4, Math.min(4, (v - means[j]) / stds[j])))]);
  const p = 1 + d;
  const XtX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
  const Xty: number[] = Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    const zi = Z[i];
    const yi = y[i] - yMean;
    for (let a = 0; a < p; a++) {
      Xty[a] += zi[a] * yi;
      for (let b = 0; b < p; b++) XtX[a][b] += zi[a] * zi[b];
    }
  }
  for (let a = 1; a < p; a++) XtX[a][a] += lambda;
  const w = solveLinear(XtX, Xty);

  const predict = (row: number[]) => {
    const z = [1, ...row.map((v, j) => Math.max(-4, Math.min(4, (v - means[j]) / stds[j])))];
    return yMean + z.reduce((s, val, idx) => s + val * w[idx], 0);
  };
  return { predict };
}

export const ConformalUncertaintyView: React.FC<ConformalUncertaintyViewProps> = ({ dataset }) => {
  const { isDark } = useTheme();

  const numCols = useMemo(
    () => dataset.profile.columns.filter((c) => c.dataType === 'numerical' && !c.isIdentifier && !c.isConstant),
    [dataset]
  );

  const [targetCol, setTargetCol] = useState<string>(() => {
    const m = numCols.find((c) => /profit|rev|sale|amount|value|ltv/i.test(c.name));
    return m ? m.name : numCols[0]?.name || '';
  });
  const [coveragePct, setCoveragePct] = useState<number>(90);
  const [adaptiveMode, setAdaptiveMode] = useState<'split' | 'locally_weighted'>('locally_weighted');

  const predictors = useMemo(
    () => numCols.filter((c) => c.name !== targetCol).slice(0, 6).map((c) => c.name),
    [numCols, targetCol]
  );

  const conformal = useMemo(() => {
    const rows = dataset.cleanedRows || [];
    if (!targetCol || predictors.length === 0 || rows.length < 18) return null;

    const validRows: { x: number[]; y: number; rawIndex: number }[] = [];
    rows.forEach((r, idx) => {
      const yVal = Number(r[targetCol]);
      const xVals = predictors.map((p) => Number(r[p]));
      if (isFinite(yVal) && xVals.every((v) => isFinite(v))) {
        validRows.push({ x: xVals, y: yVal, rawIndex: idx + 1 });
      }
    });

    if (validRows.length < 18) return null;

    // Deterministic stride split: 50% train, 25% calibration, 25% test
    const train: typeof validRows = [];
    const calib: typeof validRows = [];
    const test: typeof validRows = [];
    validRows.forEach((item, i) => {
      const mod = i % 4;
      if (mod === 0 || mod === 1) train.push(item);
      else if (mod === 2) calib.push(item);
      else test.push(item);
    });

    const baseModel = fitRidge(
      train.map((t) => t.x),
      train.map((t) => t.y),
      1.2
    );

    // Secondary difficulty / scale estimator sigma_hat(x) trained on log(|residual| + eps)
    const trainAbsErr = train.map((t) => Math.log(Math.max(1e-3, Math.abs(t.y - baseModel.predict(t.x)))));
    const scaleModel = fitRidge(
      train.map((t) => t.x),
      trainAbsErr,
      2.5
    );
    const getSigma = (x: number[]) =>
      adaptiveMode === 'locally_weighted' ? Math.max(0.15, Math.min(8.0, Math.exp(scaleModel.predict(x)))) : 1;

    // Nonconformity scores on Calibration set
    const calibScores = calib
      .map((c) => Math.abs(c.y - baseModel.predict(c.x)) / getSigma(c.x))
      .sort((a, b) => a - b);

    const getQuantileQ = (cov: number) => {
      const alpha = 1 - cov / 100;
      const nCal = calibScores.length;
      const qLevel = Math.min(1, Math.max(0, Math.ceil((nCal + 1) * (1 - alpha)) / nCal));
      const qIdx = Math.min(nCal - 1, Math.max(0, Math.floor(qLevel * (nCal - 1))));
      return calibScores[qIdx];
    };

    const qAlpha = getQuantileQ(coveragePct);

    // Evaluate on held-out Test fold
    const testPoints = test.map((pt, idx) => {
      const pred = baseModel.predict(pt.x);
      const radius = qAlpha * getSigma(pt.x);
      const lower = pred - radius;
      const upper = pred + radius;
      const covered = pt.y >= lower && pt.y <= upper;
      return {
        idx: idx + 1,
        rawIndex: pt.rawIndex,
        actual: pt.y,
        predicted: pred,
        lower,
        upper,
        width: upper - lower,
        covered,
      };
    });

    const empiricalCoverage =
      (testPoints.filter((p) => p.covered).length / Math.max(1, testPoints.length)) * 100;
    const avgWidth = testPoints.reduce((s, p) => s + p.width, 0) / Math.max(1, testPoints.length);
    const rmse = Math.sqrt(
      testPoints.reduce((s, p) => s + (p.actual - p.predicted) ** 2, 0) / Math.max(1, testPoints.length)
    );

    // Calibration reliability curve across [50, 60, 70, 80, 90, 95, 99]
    const calibrationCurve = [50, 60, 70, 80, 90, 95, 99].map((nom) => {
      const qN = getQuantileQ(nom);
      const covCount = test.filter((pt) => {
        const pred = baseModel.predict(pt.x);
        const rad = qN * getSigma(pt.x);
        return pt.y >= pred - rad && pt.y <= pred + rad;
      }).length;
      const emp = (covCount / Math.max(1, test.length)) * 100;
      return { nominal: nom, empirical: emp };
    });

    return {
      trainCount: train.length,
      calibCount: calib.length,
      testCount: test.length,
      qAlpha,
      empiricalCoverage,
      avgWidth,
      rmse,
      testPoints,
      calibrationCurve,
    };
  }, [dataset.cleanedRows, targetCol, predictors, coveragePct, adaptiveMode]);

  const handleExportJSON = () => {
    if (!conformal) return;
    const payload = {
      dataset: dataset.name,
      targetColumn: targetCol,
      predictors,
      mode: adaptiveMode,
      nominalCoveragePct: coveragePct,
      empiricalCoveragePct: Number(conformal.empiricalCoverage.toFixed(2)),
      conformalQuantile: conformal.qAlpha,
      avgIntervalWidth: conformal.avgWidth,
      calibrationCurve: conformal.calibrationCurve,
      testIntervals: conformal.testPoints.slice(0, 100),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `datalens_conformal_intervals_${targetCol}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const subSurface = isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200';

  if (!conformal) {
    return (
      <div className={`rounded-2xl border p-10 text-center ${cardBg}`}>
        <ShieldCheck className={`w-10 h-10 mx-auto mb-3 ${mutedText}`} />
        <h2 className="text-lg font-bold">Conformal Uncertainty &amp; Calibration Lab</h2>
        <p className={`text-sm mt-1 max-w-md mx-auto ${mutedText}`}>
          Requires at least 2 numerical columns and 18 valid records for Train / Calibration / Test conformal splitting.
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
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Distribution-Free Guarantees</span>
              <span aria-hidden="true">·</span>
              <span>Split Conformal Prediction</span>
              <span aria-hidden="true">·</span>
              <span>Heteroscedastic Residual Scaling</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Conformal Uncertainty &amp; Calibration Lab
            </h1>
            <p className={`text-sm max-w-2xl ${mutedText}`}>
              Wraps point regressions in finite-sample calibrated prediction bands ({conformal.trainCount} train · {conformal.calibCount} calibration · {conformal.testCount} held-out test records).
            </p>
          </div>

          <button
            onClick={handleExportJSON}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap self-start lg:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            Export Calibrated Intervals
          </button>
        </div>

        {/* Configuration Row */}
        <div className="mt-5 pt-5 border-t border-slate-800/40 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Target Metric</label>
            <select
              value={targetCol}
              onChange={(e) => setTargetCol(e.target.value)}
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
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Nonconformity Kernel</label>
            <div className={`grid grid-cols-2 p-1 rounded-xl border ${subSurface}`}>
              <button
                onClick={() => setAdaptiveMode('locally_weighted')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  adaptiveMode === 'locally_weighted' ? 'bg-blue-600 text-white' : mutedText
                }`}
              >
                Adaptive Scaled
              </button>
              <button
                onClick={() => setAdaptiveMode('split')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  adaptiveMode === 'split' ? 'bg-blue-600 text-white' : mutedText
                }`}
              >
                Constant Band
              </button>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className={`font-medium flex items-center gap-1 ${mutedText}`}>
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Target Coverage (1 − α)
              </span>
              <span className="font-mono tabular-nums font-semibold text-emerald-500">{coveragePct}%</span>
            </div>
            <input
              type="range"
              min="60"
              max="99"
              step="1"
              value={coveragePct}
              onChange={(e) => setCoveragePct(parseInt(e.target.value, 10))}
              className="w-full accent-emerald-500 cursor-pointer h-1.5 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Held-Out Empirical Coverage</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              Math.abs(conformal.empiricalCoverage - coveragePct) <= 6 ? 'text-emerald-500' : 'text-amber-500'
            }`}
          >
            {conformal.empiricalCoverage.toFixed(1)}%
          </div>
          <div className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            Target nominal: {coveragePct}%
          </div>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Mean Band Width</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-blue-500">
            {conformal.avgWidth.toLocaleString(undefined, { maximumFractionDigits: 1 })}
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>
            {adaptiveMode === 'locally_weighted' ? 'Heteroscedastic σ(x) scaled' : 'Uniform split quantile'}
          </div>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Conformal Quantile (q̂)</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {conformal.qAlpha.toFixed(2)}
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>From {conformal.calibCount} calibration scores</div>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Out-of-Sample RMSE</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {conformal.rmse.toLocaleString(undefined, { maximumFractionDigits: 1 })}
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>{predictors.length} covariates used</div>
        </div>
      </div>

      {/* Interval Band Plot & Reliability Calibration */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 rounded-2xl border p-5 space-y-3 ${cardBg}`}>
          <div>
            <h2 className="text-base font-bold">Held-Out Test Prediction Bands</h2>
            <p className={`text-xs ${mutedText}`}>
              Blue line = predicted mean · Shaded region = {coveragePct}% conformal interval · Emerald dots = inside band · Rose dots = miscovered
            </p>
          </div>

          <div className={`rounded-xl border p-3 ${subSurface}`}>
            <svg viewBox="0 0 640 240" className="w-full h-60">
              {(() => {
                const slice = conformal.testPoints.slice(0, 48);
                const vals = slice.flatMap((p) => [p.lower, p.upper, p.actual]);
                const minV = Math.min(...vals);
                const maxV = Math.max(...vals);
                const span = maxV - minV || 1;
                const pad = { top: 16, right: 16, bottom: 24, left: 56 };
                const w = 640 - pad.left - pad.right;
                const h = 240 - pad.top - pad.bottom;
                const mx = (i: number) => pad.left + (i / Math.max(1, slice.length - 1)) * w;
                const my = (v: number) => pad.top + h - ((v - minV) / span) * h;

                const areaD =
                  slice.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(i)} ${my(p.upper)}`).join(' ') +
                  ' ' +
                  slice
                    .slice()
                    .reverse()
                    .map((p, i) => `L ${mx(slice.length - 1 - i)} ${my(p.lower)}`)
                    .join(' ') +
                  ' Z';

                const predD = slice.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(i)} ${my(p.predicted)}`).join(' ');

                return (
                  <>
                    {[0, 0.5, 1].map((t) => {
                      const gy = pad.top + h * (1 - t);
                      return (
                        <g key={t}>
                          <line x1={pad.left} y1={gy} x2={pad.left + w} y2={gy} stroke={isDark ? '#1e293b' : '#e2e8f0'} strokeDasharray="3 3" />
                          <text x={pad.left - 8} y={gy + 3} textAnchor="end" fontSize="9" fontFamily="monospace" fill="#64748b">
                            {(minV + span * t).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                          </text>
                        </g>
                      );
                    })}
                    <path d={areaD} fill="#3b82f6" fillOpacity="0.16" />
                    <path d={predD} fill="none" stroke="#3b82f6" strokeWidth="1.8" />
                    {slice.map((p, i) => (
                      <circle
                        key={p.idx}
                        cx={mx(i)}
                        cy={my(p.actual)}
                        r="3.2"
                        fill={p.covered ? '#10b981' : '#f43f5e'}
                      />
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        </div>

        {/* Reliability Calibration Curve */}
        <div className={`rounded-2xl border p-5 space-y-3 ${cardBg}`}>
          <div>
            <h2 className="text-base font-bold">Calibration Reliability Curve</h2>
            <p className={`text-xs ${mutedText}`}>
              Empirical test coverage vs requested nominal level (diagonal = ideal)
            </p>
          </div>

          <div className={`rounded-xl border p-3 ${subSurface}`}>
            <svg viewBox="0 0 260 220" className="w-full h-56">
              {(() => {
                const pad = { top: 14, right: 14, bottom: 26, left: 36 };
                const w = 260 - pad.left - pad.right;
                const h = 220 - pad.top - pad.bottom;
                const mx = (v: number) => pad.left + ((v - 45) / 55) * w;
                const my = (v: number) => pad.top + h - ((v - 45) / 55) * h;
                const lineD = conformal.calibrationCurve
                  .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${mx(pt.nominal)} ${my(Math.max(45, Math.min(100, pt.empirical)))}`)
                  .join(' ');

                return (
                  <>
                    <line
                      x1={mx(45)}
                      y1={my(45)}
                      x2={mx(100)}
                      y2={my(100)}
                      stroke={isDark ? '#475569' : '#94a3b8'}
                      strokeDasharray="4 4"
                    />
                    <path d={lineD} fill="none" stroke="#10b981" strokeWidth="2.2" />
                    {conformal.calibrationCurve.map((pt) => (
                      <circle
                        key={pt.nominal}
                        cx={mx(pt.nominal)}
                        cy={my(Math.max(45, Math.min(100, pt.empirical)))}
                        r="3.5"
                        fill="#10b981"
                      />
                    ))}
                    {[50, 75, 100].map((v) => (
                      <text key={v} x={mx(v)} y={210} textAnchor="middle" fontSize="9" fontFamily="monospace" fill="#64748b">
                        {v}%
                      </text>
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
};
