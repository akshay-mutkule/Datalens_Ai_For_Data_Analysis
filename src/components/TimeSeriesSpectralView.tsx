import React, { useState, useMemo } from 'react';
import {
  Activity,
  Download,
  TrendingUp,
  AlertCircle,
  SlidersHorizontal,
} from 'lucide-react';
import { DatasetState } from '../types/dataset';
import { useTheme } from '../context/ThemeContext';

interface TimeSeriesSpectralViewProps {
  dataset: DatasetState;
}

interface SeriesPoint {
  label: string;
  observed: number;
  trend: number;
  seasonal: number;
  residual: number;
  cusum: number;
  isChangepoint: boolean;
}

export const TimeSeriesSpectralView: React.FC<TimeSeriesSpectralViewProps> = ({ dataset }) => {
  const { isDark } = useTheme();

  const numCols = useMemo(
    () => dataset.profile.columns.filter((c) => c.dataType === 'numerical' && !c.isConstant),
    [dataset]
  );
  const dateCols = useMemo(
    () => dataset.profile.columns.filter((c) => c.dataType === 'date'),
    [dataset]
  );

  const [metricCol, setMetricCol] = useState<string>(() => {
    const m = numCols.find((c) => /rev|sale|amount|profit|mrr|value|units/i.test(c.name));
    return m ? m.name : numCols[0]?.name || '';
  });

  const [dateCol, setDateCol] = useState<string>(() => dateCols[0]?.name || '__index__');
  const [periodLength, setPeriodLength] = useState<number>(6);
  const [cusumSensitivity, setCusumSensitivity] = useState<number>(1.8);
  const [forecastSteps, setForecastSteps] = useState<number>(6);

  // Aggregate & sort time series, compute STL-style decomposition, CUSUM changepoints, ACF, and DFT Power Spectrum
  const analysis = useMemo(() => {
    const rows = dataset.cleanedRows || [];
    if (!metricCol || rows.length < 6) return null;

    let rawSeries: { label: string; value: number }[] = [];

    if (dateCol !== '__index__') {
      const grouped = new Map<string, number>();
      rows.forEach((r) => {
        const dStr = String(r[dateCol] ?? '').trim();
        const val = Number(r[metricCol]);
        if (!dStr || !isFinite(val)) return;
        const d = new Date(dStr);
        if (isNaN(d.getTime())) return;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        grouped.set(key, (grouped.get(key) || 0) + val);
      });

      rawSeries = Array.from(grouped.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([label, value]) => ({ label, value }));
    }

    // Fallback to ordered record sequence (bucketed if very large) if date aggregation yields < 8 periods
    if (rawSeries.length < 8) {
      const valid = rows
        .map((r, i) => ({ label: `#${i + 1}`, value: Number(r[metricCol]) }))
        .filter((pt) => isFinite(pt.value));
      const maxPts = 64;
      if (valid.length > maxPts) {
        const bucketSize = Math.ceil(valid.length / maxPts);
        rawSeries = [];
        for (let i = 0; i < valid.length; i += bucketSize) {
          const slice = valid.slice(i, i + bucketSize);
          const avg = slice.reduce((s, p) => s + p.value, 0) / slice.length;
          rawSeries.push({ label: `B${Math.floor(i / bucketSize) + 1}`, value: avg });
        }
      } else {
        rawSeries = valid;
      }
    }

    const n = rawSeries.length;
    if (n < 6) return null;

    const y = rawSeries.map((p) => p.value);
    const effPeriod = Math.max(2, Math.min(Math.floor(n / 2), periodLength));
    const halfWin = Math.max(1, Math.floor(effPeriod / 2));

    // 1. Centered Moving Average Trend
    const trend = y.map((_, i) => {
      const lo = Math.max(0, i - halfWin);
      const hi = Math.min(n - 1, i + halfWin);
      let sum = 0;
      for (let k = lo; k <= hi; k++) sum += y[k];
      return sum / (hi - lo + 1);
    });

    // 2. Seasonal component (detrended phase average, zero-centered)
    const detrended = y.map((v, i) => v - trend[i]);
    const phaseSums = Array(effPeriod).fill(0);
    const phaseCounts = Array(effPeriod).fill(0);
    detrended.forEach((d, i) => {
      const p = i % effPeriod;
      phaseSums[p] += d;
      phaseCounts[p]++;
    });
    const phaseAvgs = phaseSums.map((s, p) => (phaseCounts[p] > 0 ? s / phaseCounts[p] : 0));
    const phaseMean = phaseAvgs.reduce((a, b) => a + b, 0) / effPeriod;
    const centeredPhase = phaseAvgs.map((v) => v - phaseMean);

    const seasonal = y.map((_, i) => centeredPhase[i % effPeriod]);
    const residual = y.map((v, i) => v - trend[i] - seasonal[i]);

    // 3. CUSUM Structural Changepoint Detection on detrended / residualized series
    const meanY = y.reduce((a, b) => a + b, 0) / n;
    const stdY = Math.max(1e-6, Math.sqrt(y.reduce((s, v) => s + (v - meanY) ** 2, 0) / n));
    const cusum: number[] = [];
    let acc = 0;
    const threshold = cusumSensitivity * stdY;
    const changepoints: { index: number; label: string; beforeMean: number; afterMean: number; shiftPct: number }[] = [];

    for (let i = 0; i < n; i++) {
      acc += y[i] - meanY;
      cusum.push(acc);
    }

    // Detect peaks in |CUSUM| separated by at least 3 periods
    let lastCp = -4;
    for (let i = 2; i < n - 2; i++) {
      const prevDiff = Math.abs(cusum[i] - cusum[i - 1]);
      const localExtrema =
        (cusum[i] >= cusum[i - 1] && cusum[i] > cusum[i + 1]) ||
        (cusum[i] <= cusum[i - 1] && cusum[i] < cusum[i + 1]);
      if (localExtrema && Math.abs(cusum[i]) > threshold && prevDiff > 0.25 * stdY && i - lastCp >= 3) {
        const beforeSlice = y.slice(Math.max(0, i - 4), i);
        const afterSlice = y.slice(i, Math.min(n, i + 4));
        const beforeMean = beforeSlice.reduce((a, b) => a + b, 0) / beforeSlice.length;
        const afterMean = afterSlice.reduce((a, b) => a + b, 0) / afterSlice.length;
        const shiftPct = beforeMean !== 0 ? ((afterMean - beforeMean) / Math.abs(beforeMean)) * 100 : 0;
        changepoints.push({ index: i, label: rawSeries[i].label, beforeMean, afterMean, shiftPct });
        lastCp = i;
      }
    }

    const cpSet = new Set(changepoints.map((c) => c.index));
    const points: SeriesPoint[] = rawSeries.map((pt, i) => ({
      label: pt.label,
      observed: pt.value,
      trend: trend[i],
      seasonal: seasonal[i],
      residual: residual[i],
      cusum: cusum[i],
      isChangepoint: cpSet.has(i),
    }));

    // 4. Autocorrelation Function (ACF) for lags 1..min(14, n-2)
    const maxLag = Math.min(14, Math.max(2, n - 2));
    const denom = y.reduce((s, v) => s + (v - meanY) ** 2, 0) || 1;
    const acf: { lag: number; value: number; significant: boolean }[] = [];
    const bartlettBand = 1.96 / Math.sqrt(n);
    for (let lag = 1; lag <= maxLag; lag++) {
      let num = 0;
      for (let t = lag; t < n; t++) {
        num += (y[t] - meanY) * (y[t - lag] - meanY);
      }
      const val = num / denom;
      acf.push({ lag, value: val, significant: Math.abs(val) > bartlettBand });
    }

    // 5. Discrete Fourier Transform (DFT) Power Spectrum on zero-mean detrended signal
    const maxFreqK = Math.max(2, Math.floor(n / 2));
    const spectrum: { k: number; period: number; power: number }[] = [];
    for (let k = 1; k <= maxFreqK; k++) {
      let re = 0;
      let im = 0;
      for (let t = 0; t < n; t++) {
        const angle = (2 * Math.PI * k * t) / n;
        re += detrended[t] * Math.cos(angle);
        im -= detrended[t] * Math.sin(angle);
      }
      const power = (re * re + im * im) / n;
      spectrum.push({
        k,
        period: n / k,
        power,
      });
    }
    const maxPower = Math.max(...spectrum.map((s) => s.power), 1e-6);
    const dominantPeak = spectrum.reduce((best, cur) => (cur.power > best.power ? cur : best), spectrum[0]);

    // 6. Damped Holt-style linear + seasonal projection
    const recentSlope = n >= 4 ? (trend[n - 1] - trend[Math.max(0, n - 4)]) / Math.min(3, n - 1) : 0;
    const residStd = Math.sqrt(residual.reduce((s, r) => s + r * r, 0) / n);
    const forecast = Array.from({ length: forecastSteps }, (_, h) => {
      const step = h + 1;
      const damp = Math.pow(0.88, step - 1);
      const projTrend = trend[n - 1] + recentSlope * step * damp;
      const projSeasonal = centeredPhase[(n + h) % effPeriod];
      const point = projTrend + projSeasonal;
      const interval = 1.645 * residStd * Math.sqrt(step);
      return {
        label: `+${step}`,
        point,
        lower: point - interval,
        upper: point + interval,
      };
    });

    // Variance attribution percentages
    const varTotal = y.reduce((s, v) => s + (v - meanY) ** 2, 0) || 1;
    const trendMean = trend.reduce((a, b) => a + b, 0) / n;
    const varTrend = trend.reduce((s, v) => s + (v - trendMean) ** 2, 0);
    const varSeasonal = seasonal.reduce((s, v) => s + v * v, 0);
    const varResid = residual.reduce((s, v) => s + v * v, 0);
    const normSum = varTrend + varSeasonal + varResid || varTotal;

    return {
      points,
      changepoints,
      acf,
      bartlettBand,
      spectrum: spectrum.map((s) => ({ ...s, relPower: (s.power / maxPower) * 100 })),
      dominantPeak,
      forecast,
      effPeriod,
      meanY,
      stdY,
      trendShare: (varTrend / normSum) * 100,
      seasonalShare: (varSeasonal / normSum) * 100,
      residualShare: (varResid / normSum) * 100,
    };
  }, [dataset.cleanedRows, metricCol, dateCol, periodLength, cusumSensitivity, forecastSteps]);

  const handleExportDecomposition = () => {
    if (!analysis) return;
    const payload = {
      dataset: dataset.name,
      metric: metricCol,
      periodLength: analysis.effPeriod,
      dominantSpectralPeriod: Number(analysis.dominantPeak.period.toFixed(2)),
      varianceAttribution: {
        trendPercent: Number(analysis.trendShare.toFixed(1)),
        seasonalPercent: Number(analysis.seasonalShare.toFixed(1)),
        residualPercent: Number(analysis.residualShare.toFixed(1)),
      },
      changepoints: analysis.changepoints,
      series: analysis.points,
      forecast: analysis.forecast,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `datalens_spectral_decomposition_${metricCol}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const subSurface = isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200';

  if (!analysis) {
    return (
      <div className={`rounded-2xl border p-10 text-center ${cardBg}`}>
        <Activity className={`w-10 h-10 mx-auto mb-3 ${mutedText}`} />
        <h2 className="text-lg font-bold">Spectral &amp; Changepoint Lab</h2>
        <p className={`text-sm mt-1 max-w-md mx-auto ${mutedText}`}>
          Requires a numerical metric with at least 6 sequential or temporal records to compute decomposition, ACF, and DFT power spectrum.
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
              <span className={isDark ? 'text-sky-400 font-semibold' : 'text-sky-600 font-semibold'}>
                Signal Processing &amp; Econometrics
              </span>
              <span aria-hidden="true">·</span>
              <span>Additive Decomposition</span>
              <span aria-hidden="true">·</span>
              <span>DFT Power Spectrum &amp; CUSUM Breaks</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Spectral &amp; Changepoint Lab
            </h1>
            <p className={`text-sm max-w-2xl ${mutedText}`}>
              Isolate structural trend, periodic seasonality, autocorrelation lag structure, and statistically significant regime shifts across {analysis.points.length} ordered periods.
            </p>
          </div>

          <button
            onClick={handleExportDecomposition}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors whitespace-nowrap self-start lg:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            Export Spectral JSON
          </button>
        </div>

        {/* Parameter Bar */}
        <div className="mt-5 pt-5 border-t border-slate-800/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Signal Metric</label>
            <select
              value={metricCol}
              onChange={(e) => setMetricCol(e.target.value)}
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
            <label className={`text-xs font-medium block mb-1 ${mutedText}`}>Temporal Axis</label>
            <select
              value={dateCol}
              onChange={(e) => setDateCol(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${subSurface}`}
            >
              {dateCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} (Monthly)
                </option>
              ))}
              <option value="__index__">Record Sequence Order</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className={`font-medium flex items-center gap-1 ${mutedText}`}>
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Seasonal Cycle
              </span>
              <span className="font-mono tabular-nums font-semibold text-blue-500">{analysis.effPeriod} periods</span>
            </div>
            <input
              type="range"
              min="2"
              max="12"
              value={periodLength}
              onChange={(e) => setPeriodLength(parseInt(e.target.value, 10))}
              className="w-full accent-blue-600 cursor-pointer h-1.5 rounded-lg"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className={`font-medium ${mutedText}`}>CUSUM Threshold</span>
              <span className="font-mono tabular-nums font-semibold text-amber-500">{cusumSensitivity.toFixed(1)}σ</span>
            </div>
            <input
              type="range"
              min="0.8"
              max="3.5"
              step="0.2"
              value={cusumSensitivity}
              onChange={(e) => setCusumSensitivity(parseFloat(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer h-1.5 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Variance Attribution & Spectral KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Trend Variance Share</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-blue-500">
            {analysis.trendShare.toFixed(1)}%
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>Secular trajectory strength</div>
        </div>
        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Seasonal Energy</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-emerald-500">
            {analysis.seasonalShare.toFixed(1)}%
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>Dominant DFT period {analysis.dominantPeak.period.toFixed(1)}</div>
        </div>
        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Residual Noise</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {analysis.residualShare.toFixed(1)}%
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>Unexplained irregular component</div>
        </div>
        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className={`text-xs font-medium ${mutedText}`}>Detected Changepoints</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-amber-500">
            {analysis.changepoints.length}
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>CUSUM breaks &gt; {cusumSensitivity.toFixed(1)}σ</div>
        </div>
      </div>

      {/* Decomposition & Forecast SVG Panel */}
      <div className={`rounded-2xl border p-5 ${cardBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold">Observed Signal, Trend &amp; Forecast Trajectory</h2>
            <p className={`text-xs ${mutedText}`}>
              Blue = Observed · Amber = Moving Trend · Emerald dashed = {forecastSteps}-period damped projection (90% CI) · Rose markers = Structural breaks
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className={mutedText}>Horizon</span>
            {[4, 6, 10].map((h) => (
              <button
                key={h}
                onClick={() => setForecastSteps(h)}
                className={`px-2.5 py-1 rounded-lg font-mono font-semibold ${
                  forecastSteps === h ? 'bg-blue-600 text-white' : `${subSurface} border ${mutedText}`
                }`}
              >
                +{h}
              </button>
            ))}
          </div>
        </div>

        <div className={`rounded-xl border p-3 ${subSurface}`}>
          <svg viewBox="0 0 820 260" className="w-full h-64">
            {(() => {
              const allPts = analysis.points;
              const fcPts = analysis.forecast;
              const totalLen = allPts.length + fcPts.length;
              const vals = [
                ...allPts.map((p) => p.observed),
                ...allPts.map((p) => p.trend),
                ...fcPts.map((f) => f.lower),
                ...fcPts.map((f) => f.upper),
              ];
              const minV = Math.min(...vals);
              const maxV = Math.max(...vals);
              const span = maxV - minV || 1;
              const pad = { top: 20, right: 20, bottom: 28, left: 62 };
              const w = 820 - pad.left - pad.right;
              const h = 260 - pad.top - pad.bottom;

              const mx = (i: number) => pad.left + (i / Math.max(1, totalLen - 1)) * w;
              const my = (v: number) => pad.top + h - ((v - minV) / span) * h;

              const obsPath = allPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(i)} ${my(p.observed)}`).join(' ');
              const trendPath = allPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(i)} ${my(p.trend)}`).join(' ');

              const lastIdx = allPts.length - 1;
              const fcLinePath =
                `M ${mx(lastIdx)} ${my(allPts[lastIdx].observed)} ` +
                fcPts.map((f, idx) => `L ${mx(lastIdx + 1 + idx)} ${my(f.point)}`).join(' ');

              const fcAreaPath =
                `M ${mx(lastIdx)} ${my(allPts[lastIdx].observed)} ` +
                fcPts.map((f, idx) => `L ${mx(lastIdx + 1 + idx)} ${my(f.upper)}`).join(' ') +
                ' ' +
                fcPts
                  .slice()
                  .reverse()
                  .map((f, idx) => `L ${mx(lastIdx + fcPts.length - idx)} ${my(f.lower)}`)
                  .join(' ') +
                ' Z';

              return (
                <>
                  {[0, 0.5, 1].map((t) => {
                    const gy = pad.top + h * (1 - t);
                    const labelV = minV + span * t;
                    return (
                      <g key={t}>
                        <line x1={pad.left} y1={gy} x2={pad.left + w} y2={gy} stroke={isDark ? '#1e293b' : '#e2e8f0'} strokeDasharray="3 3" />
                        <text x={pad.left - 8} y={gy + 3} textAnchor="end" fontSize="9" fontFamily="monospace" fill="#64748b">
                          {labelV.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </text>
                      </g>
                    );
                  })}

                  <path d={fcAreaPath} fill="#10b981" fillOpacity="0.14" />
                  <path d={obsPath} fill="none" stroke="#3b82f6" strokeWidth="2.2" />
                  <path d={trendPath} fill="none" stroke="#f59e0b" strokeWidth="1.8" />
                  <path d={fcLinePath} fill="none" stroke="#10b981" strokeWidth="2" strokeDasharray="5 4" />

                  {allPts.map((p, i) =>
                    p.isChangepoint ? (
                      <g key={i}>
                        <line x1={mx(i)} y1={pad.top} x2={mx(i)} y2={pad.top + h} stroke="#f43f5e" strokeWidth="1.2" strokeDasharray="3 3" />
                        <circle cx={mx(i)} cy={my(p.observed)} r="4.5" fill="#f43f5e" stroke="#ffffff" strokeWidth="1.5" />
                      </g>
                    ) : null
                  )}
                </>
              );
            })()}
          </svg>
        </div>
      </div>

      {/* ACF Correlogram & DFT Power Spectrum */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ACF Plot */}
        <div className={`rounded-2xl border p-5 ${cardBg}`}>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-base font-bold">Autocorrelation Correlogram (ACF)</h3>
              <p className={`text-xs ${mutedText}`}>
                Dashed lines mark 95% Bartlett significance bounds (±{analysis.bartlettBand.toFixed(2)})
              </p>
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${subSurface}`}>
            <svg viewBox="0 0 420 180" className="w-full h-44">
              {(() => {
                const pad = { top: 14, right: 16, bottom: 24, left: 36 };
                const w = 420 - pad.left - pad.right;
                const h = 180 - pad.top - pad.bottom;
                const midY = pad.top + h / 2;
                const barW = Math.max(8, w / analysis.acf.length - 6);
                const bandH = (analysis.bartlettBand * h) / 2;

                return (
                  <>
                    <rect
                      x={pad.left}
                      y={midY - bandH}
                      width={w}
                      height={bandH * 2}
                      fill="#3b82f6"
                      fillOpacity="0.08"
                    />
                    <line x1={pad.left} y1={midY} x2={pad.left + w} y2={midY} stroke={isDark ? '#334155' : '#cbd5e1'} />
                    <line x1={pad.left} y1={midY - bandH} x2={pad.left + w} y2={midY - bandH} stroke="#3b82f6" strokeDasharray="3 3" opacity="0.6" />
                    <line x1={pad.left} y1={midY + bandH} x2={pad.left + w} y2={midY + bandH} stroke="#3b82f6" strokeDasharray="3 3" opacity="0.6" />

                    {analysis.acf.map((item, idx) => {
                      const x = pad.left + (idx + 0.5) * (w / analysis.acf.length) - barW / 2;
                      const barH = (Math.abs(item.value) * h) / 2;
                      const y = item.value >= 0 ? midY - barH : midY;
                      return (
                        <g key={item.lag}>
                          <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={Math.max(2, barH)}
                            rx="2"
                            fill={item.significant ? '#f59e0b' : '#3b82f6'}
                          />
                          <text
                            x={x + barW / 2}
                            y={172}
                            textAnchor="middle"
                            fontSize="9"
                            fontFamily="monospace"
                            fill="#64748b"
                          >
                            L{item.lag}
                          </text>
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </svg>
          </div>
        </div>

        {/* DFT Power Spectrum */}
        <div className={`rounded-2xl border p-5 ${cardBg}`}>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-base font-bold">DFT Fourier Power Periodogram</h3>
              <p className={`text-xs ${mutedText}`}>
                Relative harmonic energy across frequencies · Peak at period {analysis.dominantPeak.period.toFixed(1)}
              </p>
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${subSurface}`}>
            <svg viewBox="0 0 420 180" className="w-full h-44">
              {(() => {
                const pad = { top: 14, right: 16, bottom: 24, left: 36 };
                const w = 420 - pad.left - pad.right;
                const h = 180 - pad.top - pad.bottom;
                const baseY = pad.top + h;
                const pts = analysis.spectrum;
                const barW = Math.max(6, Math.min(24, w / Math.max(1, pts.length) - 4));

                return (
                  <>
                    <line x1={pad.left} y1={baseY} x2={pad.left + w} y2={baseY} stroke={isDark ? '#334155' : '#cbd5e1'} />
                    {pts.map((s, idx) => {
                      const x = pad.left + (idx + 0.5) * (w / pts.length) - barW / 2;
                      const bh = (s.relPower / 100) * h;
                      const isPeak = s.k === analysis.dominantPeak.k;
                      return (
                        <g key={s.k}>
                          <rect
                            x={x}
                            y={baseY - bh}
                            width={barW}
                            height={Math.max(2, bh)}
                            rx="2"
                            fill={isPeak ? '#10b981' : '#6366f1'}
                          />
                          {idx % Math.max(1, Math.floor(pts.length / 8)) === 0 && (
                            <text
                              x={x + barW / 2}
                              y={172}
                              textAnchor="middle"
                              fontSize="9"
                              fontFamily="monospace"
                              fill="#64748b"
                            >
                              {s.period.toFixed(1)}p
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </svg>
          </div>
        </div>
      </div>

      {/* Structural Changepoint Register */}
      <div className={`rounded-2xl border p-5 ${cardBg}`}>
        <div className="mb-3">
          <h3 className="text-base font-bold flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-amber-500" />
            CUSUM Structural Regime Shifts
          </h3>
          <p className={`text-xs ${mutedText}`}>
            Periods where cumulative mean deviation exceeded {cusumSensitivity.toFixed(1)}σ.
          </p>
        </div>

        {analysis.changepoints.length === 0 ? (
          <div className={`p-4 rounded-xl border text-xs flex items-center gap-2 ${subSurface} ${mutedText}`}>
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>No structural regime breaks exceed {cusumSensitivity.toFixed(1)}σ. Lower the CUSUM threshold slider above to inspect subtler shifts.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className={`border-b ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2 pr-4 font-semibold">Period</th>
                  <th className="py-2 px-4 font-semibold text-right">Pre-Break Mean</th>
                  <th className="py-2 px-4 font-semibold text-right">Post-Break Mean</th>
                  <th className="py-2 pl-4 font-semibold text-right">Regime Shift</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
                {analysis.changepoints.map((cp) => (
                  <tr key={cp.index}>
                    <td className="py-2.5 pr-4 font-mono font-semibold">{cp.label}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {cp.beforeMean.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {cp.afterMean.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                    </td>
                    <td className={`py-2.5 pl-4 text-right font-mono tabular-nums font-semibold ${cp.shiftPct >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {cp.shiftPct >= 0 ? '+' : ''}{cp.shiftPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
