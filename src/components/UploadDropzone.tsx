import React, { useState, useRef } from 'react';
import {
  Upload,
  CheckCircle2,
  AlertCircle,
  Layers,
  ArrowRight,
  Shield,
  BarChart,
  BrainCircuit,
} from 'lucide-react';
import { SAMPLE_DATASETS } from '../data/sampleDatasets';
import { useTheme } from '../context/ThemeContext';

interface UploadDropzoneProps {
  onFileSelect: (file: File) => void;
  onSelectSample: (sampleId: string) => void;
  isProcessing: boolean;
  processingStep?: string;
  error?: string | null;
}

const SAMPLE_ACCENTS = [
  { labelColor: 'text-emerald-600 dark:text-emerald-400', linkColor: 'text-emerald-600 dark:text-emerald-400' },
  { labelColor: 'text-violet-600 dark:text-violet-400', linkColor: 'text-violet-600 dark:text-violet-400' },
  { labelColor: 'text-sky-600 dark:text-sky-400', linkColor: 'text-sky-600 dark:text-sky-400' },
  { labelColor: 'text-amber-600 dark:text-amber-400', linkColor: 'text-amber-600 dark:text-amber-400' },
];

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({
  onFileSelect,
  onSelectSample,
  isProcessing,
  processingStep,
  error,
}) => {
  const { isDark } = useTheme();
  const [isDragOver, setIsDragOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndUpload(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      validateAndUpload(e.target.files[0]);
    }
  };

  const validateAndUpload = (file: File) => {
    const validExtensions = ['.csv', '.xlsx', '.xls', '.txt'];
    const fileName = file.name.toLowerCase();
    const isValid = validExtensions.some((ext) => fileName.endsWith(ext));
    if (!isValid) {
      setFileError('Please select a valid CSV, TSV, XLSX, or XLS dataset file.');
      return;
    }
    setFileError(null);
    onFileSelect(file);
  };

  const steps = [
    'Parsing dataset headers & schema integrity',
    'Detecting statistical & semantic column types',
    'Auditing missing cells & duplicate rows',
    'Formulating optimal data cleaning pipeline',
    'Computing exploratory summary statistics (EDA)',
    'Synthesizing dataset-aware executive KPIs',
    'Building correlation matrices & smart visualizations',
    'Generating automated natural language insights',
  ];

  const cardBg = isDark
    ? 'bg-slate-900/85 border-slate-800/85 text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const subSurface = isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50 border-slate-200/80';
  const displayError = fileError || error;

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-10">
      {/* Hero Header Section */}
      <div className="text-center space-y-3 max-w-3xl mx-auto">
        <div className={`text-xs font-medium ${mutedText}`}>
          <span className="text-sky-600 dark:text-sky-400 font-semibold">Automated Data Intelligence</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span className="text-indigo-600 dark:text-indigo-400 font-semibold">Predictive AutoML</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Prescriptive Decision Lab</span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight text-balance">
          Drop any dataset.{' '}
          <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-500 via-sky-500 to-teal-500">
            Unlock instant KPIs, charts &amp; AutoML.
          </span>
        </h1>
        <p className={`text-sm sm:text-base leading-relaxed max-w-2xl mx-auto ${mutedText}`}>
          Upload CSV or Excel files to run automated statistical profiling, data hygiene remediation, causal inference, conformal forecasting, and executive reporting in seconds.
        </p>
      </div>

      {/* Main Upload Dropzone Container */}
      <div className={`rounded-3xl border p-6 sm:p-8 ${cardBg}`}>
        {isProcessing ? (
          <div className="py-10 px-4 max-w-lg mx-auto text-center space-y-6">
            <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
              <div className="w-20 h-20 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin flex items-center justify-center">
                <BrainCircuit className="w-8 h-8 text-sky-500" />
              </div>
            </div>

            <div>
              <h3 className="text-xl font-bold">Profiling &amp; Modeling Dataset...</h3>
              <p className="text-xs text-indigo-500 font-semibold mt-1">
                {processingStep || 'Running autonomous analytical engine'}
              </p>
            </div>

            <div className={`space-y-2.5 text-left p-5 rounded-2xl border ${subSurface}`}>
              {steps.map((step, idx) => (
                <div key={idx} className="flex items-center gap-3 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="font-medium truncate">{step}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center cursor-pointer transition-colors duration-200 ${
              isDragOver
                ? 'border-indigo-500 bg-indigo-500/10'
                : isDark
                ? 'border-slate-700/90 hover:border-indigo-500 bg-slate-950/35 hover:bg-indigo-500/5'
                : 'border-slate-300 hover:border-indigo-500 bg-slate-50/70 hover:bg-indigo-50/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,.txt"
              className="hidden"
              onChange={handleFileChange}
            />

            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-600 to-sky-500 text-white flex items-center justify-center mx-auto mb-5 shadow-md shadow-indigo-500/20">
              <Upload className="w-7 h-7" />
            </div>

            <h3 className="text-lg sm:text-xl font-bold tracking-tight">
              Drag &amp; drop your CSV or Excel dataset here
            </h3>
            <p className={`text-xs sm:text-sm mt-1.5 max-w-md mx-auto ${mutedText}`}>
              Direct upload for CSV, XLSX, and XLS up to 50MB. Instant automated parsing with zero configuration.
            </p>

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition-colors"
              >
                Browse Local Files
              </button>
            </div>

            <div className={`mt-6 flex flex-wrap items-center justify-center gap-2 text-xs font-mono ${mutedText}`}>
              <span className="text-sky-600 dark:text-sky-400 font-semibold">.CSV</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">.XLSX</span>
              <span aria-hidden="true">·</span>
              <span className="text-violet-600 dark:text-violet-400 font-semibold">.XLS</span>
              <span aria-hidden="true">·</span>
              <span className="font-sans">High-Throughput In-Memory Parser</span>
            </div>
          </div>
        )}

        {displayError && (
          <div className="mt-4 p-4 bg-rose-500/10 border border-rose-500/30 rounded-2xl flex items-center gap-3 text-xs text-rose-500 font-medium">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{displayError}</span>
          </div>
        )}
      </div>

      {/* Demo Sample Datasets Section */}
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Layers className="w-5 h-5 text-indigo-500" />
            <span>Or Explore Instant Pre-Loaded Enterprise Datasets</span>
          </h2>
          <p className={`text-xs mt-0.5 ${mutedText}`}>
            1-click benchmark datasets with realistic schemas, data hygiene flags, and domain KPIs
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {SAMPLE_DATASETS.map((sample, idx) => {
            const pal = SAMPLE_ACCENTS[idx % SAMPLE_ACCENTS.length];
            return (
              <button
                key={sample.id}
                onClick={() => onSelectSample(sample.id)}
                className={`text-left group rounded-2xl border p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-indigo-500/40 flex flex-col justify-between space-y-4 ${cardBg}`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-semibold capitalize ${pal.labelColor}`}>
                      {sample.category}
                    </span>
                    <span className={`font-mono tabular-nums ${mutedText}`}>
                      {sample.rowsCount} rows
                    </span>
                  </div>
                  <h3 className="font-bold text-sm">{sample.name}</h3>
                  <p className={`text-xs line-clamp-2 leading-relaxed ${mutedText}`}>
                    {sample.description}
                  </p>
                </div>

                <div className={`pt-3 border-t flex items-center justify-between text-xs font-semibold ${isDark ? 'border-slate-800/80' : 'border-slate-100'} ${pal.linkColor}`}>
                  <span>Load Live Demo</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Feature Highlights Grid */}
      <div className={`grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
        <div className={`p-5 rounded-2xl border space-y-2 ${cardBg}`}>
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${isDark ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-50 text-emerald-600'}`}>
            <Shield className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-bold">Autonomous Data Hygiene</h4>
          <p className={`text-xs leading-relaxed ${mutedText}`}>
            Identifies missing cells, duplicate rows, invalid types, and statistical outliers with instant remediation.
          </p>
        </div>

        <div className={`p-5 rounded-2xl border space-y-2 ${cardBg}`}>
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${isDark ? 'bg-sky-500/15 text-sky-400' : 'bg-sky-50 text-sky-600'}`}>
            <BarChart className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-bold">Predictive ML &amp; What-If</h4>
          <p className={`text-xs leading-relaxed ${mutedText}`}>
            Fits regression, conformal uncertainty bands, and Pareto optimization surfaces with live simulations.
          </p>
        </div>

        <div className={`p-5 rounded-2xl border space-y-2 ${cardBg}`}>
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${isDark ? 'bg-violet-500/18 text-violet-400' : 'bg-violet-50 text-violet-600'}`}>
            <BrainCircuit className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-bold">AI Executive Intelligence</h4>
          <p className={`text-xs leading-relaxed ${mutedText}`}>
            Natural language analyst that generates SQL queries, Python/R notebooks, and printable PDF dossiers.
          </p>
        </div>
      </div>
    </div>
  );
};
