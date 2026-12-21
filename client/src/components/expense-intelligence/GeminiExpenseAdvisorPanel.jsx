import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Sparkles, RefreshCw, ShieldCheck, AlertCircle, Send, ChevronDown, ChevronUp } from 'lucide-react';
import { formatINR } from '../../utils/sipCalculations';
import { FinancialStatusBadge, FinancialInsightCard, FinancialLoadingSkeleton } from '../ui';

const EXAMPLE_QUESTIONS = [
  'Where am I spending the most?',
  'How much did I spend on food this month?',
  'Compare my spending with last month.',
  'How can I save ₹5,000 monthly?',
  'Which categories should I reduce?',
  'Predict my expenses for the remaining month.',
  'Why did my expenses increase?'
];

const GeminiExpenseAdvisorPanel = ({
  briefing,
  messages,
  verifiedSummary,
  loading,
  error,
  onGenerateBriefing,
  onAskQuestion
}) => {
  const [question, setQuestion] = useState('');
  const [expandedBriefing, setExpandedBriefing] = useState(true);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || loading) return;
    setQuestion('');
    await onAskQuestion(trimmed);
  };

  return (
    <div className="bg-gradient-to-br from-emerald-50/60 via-white to-slate-50 border border-emerald-200/90 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                Ask Your Expense Advisor
              </h3>
              <FinancialStatusBadge status="info" label="Backend-Verified Data" />
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Ask contextual questions grounded strictly in your actual transaction history, INR budgets, and statistical forecasts.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGenerateBriefing}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-300 text-white px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold shadow-sm shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Analyzing...' : briefing ? 'Refresh AI Summary' : 'Explain My Finances'}
        </button>
      </div>

      {verifiedSummary?.metrics && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-white border border-emerald-100 rounded-xl p-3 text-xs">
          <div>
            <span className="text-slate-500 block">Actual Spend ({verifiedSummary.activeMonthLabel})</span>
            <strong className="text-slate-900 tabular-nums">
              {formatINR(verifiedSummary.metrics.totalMonthlyExpenses)}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block">Actual Net Savings</span>
            <strong
              className={`tabular-nums ${
                verifiedSummary.metrics.monthlySavings >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatINR(verifiedSummary.metrics.monthlySavings)}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block">End-of-Month (Estimate)</span>
            <strong className="text-blue-700 tabular-nums">
              {verifiedSummary.endOfMonthPrediction
                ? formatINR(verifiedSummary.endOfMonthPrediction.predictedEndOfMonthExpense)
                : 'Insufficient Data'}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block">Savings Potential (Est.)</span>
            <strong className="text-emerald-700 tabular-nums">
              {formatINR(verifiedSummary.totalPotentialMonthlySavings)}/mo
            </strong>
          </div>
        </div>
      )}

      {/* Example Prompts */}
      <div className="space-y-2">
        <span className="text-xs font-semibold text-slate-600">Try asking:</span>
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => onAskQuestion(q)}
              className="text-xs px-3 py-1 rounded-full bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 transition-colors text-left"
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            maxLength={500}
            aria-label="Ask Your Expense Advisor"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a follow-up question (e.g. How can I save ₹5,000 monthly?)"
            className="flex-1 px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-300 text-white rounded-lg text-sm font-semibold shrink-0"
          >
            <Send className="w-4 h-4" />
            Ask Advisor
          </button>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs sm:text-sm"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !briefing && messages.length === 0 && (
        <FinancialLoadingSkeleton variant="chart" />
      )}

      {messages.length > 0 && (
        <div className="space-y-3">
          {messages.map((msg, idx) =>
            msg.role === 'user' ? (
              <div key={msg.id || `user-${idx}`} className="flex justify-end">
                <div className="bg-emerald-700 text-white text-xs sm:text-sm px-4 py-2 rounded-2xl rounded-br-sm max-w-2xl shadow-sm">
                  {msg.content}
                </div>
              </div>
            ) : (
              <div
                key={msg.id || `assistant-${idx}`}
                className="bg-white border border-emerald-100 rounded-xl p-4 space-y-2 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    Actual figures from stored transactions · Predictions &amp; tips are estimates
                  </span>
                  <FinancialStatusBadge status="info" label="AI Advisor" />
                </div>
                <div className="prose prose-sm max-w-none text-slate-700">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {briefing && messages.length === 0 && (
        <div className="bg-white border border-emerald-100 rounded-xl p-4 space-y-2 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              FinAdvise Deterministic Engine + Gemini Explanation · Estimates are not guarantees
            </span>
            <button
              type="button"
              onClick={() => setExpandedBriefing((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              {expandedBriefing ? 'Collapse' : 'Expand'}
              {expandedBriefing ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
          {expandedBriefing && (
            <div className="prose prose-sm max-w-none text-slate-700">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{briefing}</ReactMarkdown>
            </div>
          )}
        </div>
      )}

      {!loading && !briefing && messages.length === 0 && (
        <FinancialInsightCard tone="info" icon={Sparkles}>
          Click <strong>Explain My Finances</strong> or choose any question above to get concise, transaction-verified recommendations.
        </FinancialInsightCard>
      )}
    </div>
  );
};

export default GeminiExpenseAdvisorPanel;
