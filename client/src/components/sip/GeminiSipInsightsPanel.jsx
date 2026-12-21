import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Sparkles, RefreshCw, ShieldCheck, AlertCircle } from 'lucide-react';
import { formatINR } from '../../utils/sipCalculations';
import { FinancialStatusBadge, FinancialInsightCard, FinancialLoadingSkeleton } from '../ui';

const GeminiSipInsightsPanel = ({
  insights,
  validatedMetrics,
  loading,
  error,
  canGenerate = true,
  validationError = '',
  onGenerateInsights
}) => {
  return (
    <div className="bg-gradient-to-br from-purple-50/80 via-white to-blue-50/60 border border-purple-200/90 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-purple-100 text-purple-700 border border-purple-200 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">
                Gemini AI Financial Insights
              </h3>
              <FinancialStatusBadge status="info" label="Backend-Grounded" />
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Explains your corpus, investment vs. compounding growth, annual step-up boost, inflation impact, and return sensitivity using backend-verified figures.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGenerateInsights}
          disabled={loading || !canGenerate}
          title={!canGenerate ? validationError : ''}
          className="inline-flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 disabled:bg-purple-300 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg text-sm font-semibold shadow-sm transition-colors shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Analyzing...' : insights ? 'Refresh AI Insights' : 'Generate AI Insights'}
        </button>
      </div>

      {validatedMetrics?.primaryResult && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-white/90 border border-purple-100 rounded-xl p-3.5 text-xs shadow-sm">
          <div>
            <span className="text-slate-500 block">Verified Invested</span>
            <span className="font-bold text-blue-700 tabular-nums">
              {formatINR(validatedMetrics.primaryResult.totalInvested)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Verified Growth</span>
            <span className="font-bold text-emerald-700 tabular-nums">
              {formatINR(validatedMetrics.primaryResult.totalInterest)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">10% Step-Up Corpus</span>
            <span className="font-bold text-purple-700 tabular-nums">
              {formatINR(validatedMetrics.stepUpBenchmark?.stepUpMaturityValue)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">
              Today&apos;s Purchasing Power (@{validatedMetrics.inflationContext?.assumedInflationRate}%)
            </span>
            <span className="font-bold text-orange-700 tabular-nums">
              {formatINR(validatedMetrics.inflationContext?.purchasingPowerToday)}
            </span>
          </div>
        </div>
      )}

      {!canGenerate && validationError && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>Fix input validation error before generating AI insights: {validationError}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !insights ? (
        <FinancialLoadingSkeleton variant="chart" />
      ) : insights ? (
        <div className="bg-white border border-purple-100 rounded-xl p-4 sm:p-5 space-y-2.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                Numbers verified by FinAdvise Calculation Engine before Gemini explanation
              </span>
            </div>
            <FinancialStatusBadge status="info" label="Educational Insight" />
          </div>
          <div className="prose prose-sm max-w-none text-slate-700">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{insights}</ReactMarkdown>
          </div>
        </div>
      ) : (
        <FinancialInsightCard tone="info" icon={Sparkles}>
          Click <strong>Generate AI Insights</strong> to get a plain-English breakdown of what your SIP projection means, how step-up SIPs and inflation change the outcome, and how sensitive your corpus is to return assumptions.
        </FinancialInsightCard>
      )}
    </div>
  );
};

export default GeminiSipInsightsPanel;
