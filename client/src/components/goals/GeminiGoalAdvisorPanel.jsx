import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Sparkles, RefreshCw, ShieldCheck, AlertCircle, Send } from 'lucide-react';
import { formatINR } from '../../utils/sipCalculations';
import { FinancialStatusBadge, FinancialInsightCard, FinancialLoadingSkeleton } from '../ui';

const QUICK_PROMPTS = [
  'Is my goal achievable with my current monthly budget?',
  'How does inflation change what I need to save?',
  'How much difference does a 10% annual SIP step-up make?',
  'What are my best alternatives if there is a shortfall?'
];

const GeminiGoalAdvisorPanel = ({
  goalInputs,
  insights,
  verifiedContext,
  loading,
  error,
  onGenerateInsights
}) => {
  const [question, setQuestion] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!goalInputs) return;
    onGenerateInsights(question);
  };

  return (
    <div className="bg-gradient-to-br from-purple-50/80 via-white to-emerald-50/50 border border-purple-200/90 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-purple-100 text-purple-700 border border-purple-200 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">Gemini AI Financial Goal Advisor</h3>
              <FinancialStatusBadge status="info" label="Backend-Grounded" />
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Explains goal feasibility, inflation impact, required monthly SIP, step-up acceleration, and shortfall alternatives using strictly backend-verified calculations.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onGenerateInsights(question)}
          disabled={loading || !goalInputs}
          className="inline-flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 disabled:bg-purple-300 text-white px-4 py-2 rounded-lg text-sm font-semibold shadow-sm shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Analyzing...' : insights ? 'Refresh AI Insights' : 'Analyze This Goal'}
        </button>
      </div>

      <div className="space-y-2.5">
        <span className="text-xs font-semibold text-slate-600">Ask a question or pick a prompt:</span>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading || !goalInputs}
              onClick={() => {
                setQuestion(q);
                onGenerateInsights(q);
              }}
              className="text-xs px-3 py-1 rounded-full bg-white hover:bg-purple-50 text-purple-800 border border-purple-200 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask Gemini about your goal plan (e.g. What if I extend by 2 years?)"
            className="flex-1 px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          />
          <button
            type="submit"
            disabled={loading || !goalInputs}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-lg text-sm font-semibold shrink-0"
          >
            <Send className="w-4 h-4" />
            Ask
          </button>
        </form>
      </div>

      {verifiedContext?.targets && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-white/90 border border-purple-100 rounded-xl p-3.5 text-xs shadow-sm">
          <div>
            <span className="text-slate-500 block">Backend Future Target</span>
            <span className="font-bold text-orange-700 tabular-nums">
              {formatINR(verifiedContext.targets.futureTargetAmount)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Required Monthly SIP</span>
            <span className="font-bold text-blue-700 tabular-nums">
              {formatINR(verifiedContext.requiredSipPlan?.requiredMonthlySip)}/mo
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Actual Saved Today</span>
            <span className="font-bold text-emerald-700 tabular-nums">
              {formatINR(verifiedContext.actualProgress?.totalActualSavedAndInvested)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Feasibility</span>
            <span className="font-bold text-slate-800">
              {verifiedContext.budgetFeasibility?.isFeasible ? 'On Track' : 'Shortfall Exists'}
            </span>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !insights ? (
        <FinancialLoadingSkeleton variant="chart" />
      ) : insights ? (
        <div className="space-y-3">
          {question.trim() && (
            <div className="flex justify-end">
              <div className="bg-blue-600 text-white text-xs sm:text-sm px-4 py-2 rounded-2xl rounded-br-sm max-w-2xl shadow-sm">
                {question}
              </div>
            </div>
          )}
          <div className="bg-white border border-purple-100 rounded-xl p-4 sm:p-5 space-y-2.5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  Backed by FinAdvise Deterministic Goal Engine · Projections are non-guaranteed estimates
                </span>
              </div>
              <FinancialStatusBadge status="info" label="Educational Insight" />
            </div>
            <div className="prose prose-sm max-w-none text-slate-700">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{insights}</ReactMarkdown>
            </div>
          </div>
        </div>
      ) : (
        <FinancialInsightCard tone="info" icon={Sparkles}>
          Click <strong>Analyze This Goal</strong> or choose a prompt above for an educational explanation strictly grounded in backend-calculated figures.
        </FinancialInsightCard>
      )}
    </div>
  );
};

export default GeminiGoalAdvisorPanel;
