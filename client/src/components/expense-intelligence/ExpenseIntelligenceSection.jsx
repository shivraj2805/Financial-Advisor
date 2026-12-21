import React, { useState, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  Sparkles,
  HeartPulse,
  TrendingUp,
  AlertTriangle,
  CalendarClock,
  SlidersHorizontal,
  Check,
  X,
  Pencil,
  ShieldAlert,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  CheckCircle2
} from 'lucide-react';
import { expenseIntelligenceApi } from '../../services/expenseIntelligenceApi';
import { formatINR, formatINRCompact } from '../../utils/sipCalculations';
import { FINADVISE_TOKENS } from '../../theme/designTokens';
import {
  FinancialMetricCard,
  FinancialStatusBadge,
  FinancialProgressBar,
  FinancialEmptyState,
  FinancialChartContainer,
  FinancialInsightCard,
  FinancialLoadingSkeleton
} from '../ui';
import GeminiExpenseAdvisorPanel from './GeminiExpenseAdvisorPanel';

const ExpenseIntelligenceSection = ({ transactions = [] }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bundle, setBundle] = useState(null);

  // Expandable detail state to prevent Dashboard clutter
  const [showScoreBreakdown, setShowScoreBreakdown] = useState(false);
  const [showAllInsights, setShowAllInsights] = useState(false);
  const [showPredictionChart, setShowPredictionChart] = useState(false);

  // Budget edit & mutation busy states
  const [editingCategory, setEditingCategory] = useState(null);
  const [customBudgetInput, setCustomBudgetInput] = useState('');
  const [busyKey, setBusyKey] = useState('');

  // Embedded Advisor chat state
  const [aiBriefing, setAiBriefing] = useState('');
  const [aiMessages, setAiMessages] = useState([]);
  const [aiVerifiedSummary, setAiVerifiedSummary] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const transactionSignatureKey = `${transactions.length}:${transactions[0]?._id || ''}`;

  const loadIntelligence = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await expenseIntelligenceApi.getDashboardBundle();
      if (res?.success && res.data) {
        setBundle(res.data);
      } else {
        setError(res?.error || 'Could not load AI Financial Intelligence.');
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Unable to load AI Financial Intelligence right now. Your dashboard totals above remain unaffected.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIntelligence();
  }, [loadIntelligence, transactionSignatureKey]);

  const handleBudgetDecision = async (category, status, customBudget) => {
    setBusyKey(category);
    try {
      const res = await expenseIntelligenceApi.updateBudgetDecision(category, {
        status,
        ...(customBudget !== undefined ? { customBudget: Number(customBudget) } : {})
      });
      if (res?.success && res.data) {
        setBundle((prev) => (prev ? { ...prev, budgets: res.data } : prev));
        setEditingCategory(null);
        setCustomBudgetInput('');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update budget recommendation.');
    } finally {
      setBusyKey('');
    }
  };

  const handleAnomalyDecision = async (transactionId, status) => {
    setBusyKey(transactionId);
    try {
      const res = await expenseIntelligenceApi.updateAnomalyDecision(transactionId, { status });
      if (res?.success && res.data) {
        setBundle((prev) => (prev ? { ...prev, anomalies: res.data } : prev));
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update unusual transaction status.');
    } finally {
      setBusyKey('');
    }
  };

  const handleGenerateBriefing = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await expenseIntelligenceApi.generateAiInsights();
      if (res?.success && res.data) {
        setAiBriefing(res.data.insights);
        setAiVerifiedSummary(res.data.verifiedSummary);
      }
    } catch (err) {
      setAiError(
        err.response?.data?.error ||
          'Gemini AI service is currently unavailable. Deterministic metrics remain valid.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleAskQuestion = async (question) => {
    setAiLoading(true);
    setAiError('');
    const nextHistory = [...aiMessages, { role: 'user', content: question }];
    setAiMessages(nextHistory);
    try {
      const res = await expenseIntelligenceApi.chat(question, aiMessages);
      if (res?.success && res.data) {
        setAiMessages([...nextHistory, { role: 'assistant', content: res.data.insights }]);
        setAiVerifiedSummary(res.data.verifiedSummary);
      }
    } catch (err) {
      setAiError(
        err.response?.data?.error || 'Unable to process your question via Gemini AI right now.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <section
      aria-labelledby="ai-financial-intelligence-heading"
      className="space-y-6"
    >
      {/* Section Heading */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="ai-financial-intelligence-heading"
                  className="text-xl sm:text-2xl font-bold text-slate-900"
                >
                  AI Financial Intelligence
                </h2>
                {bundle?.overview?.activeMonthLabel && (
                  <FinancialStatusBadge
                    status="info"
                    label={`${bundle.overview.activeMonthLabel} Analysis`}
                  />
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Understand your spending habits, discover savings opportunities, and make smarter financial decisions.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadIntelligence}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Insights
          </button>
        </div>

        {loading && !bundle ? (
          <div className="space-y-4">
            <FinancialLoadingSkeleton variant="cards" count={3} />
          </div>
        ) : error ? (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <p className="text-xs sm:text-sm font-medium text-red-700">{error}</p>
            <button
              type="button"
              onClick={loadIntelligence}
              className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold shrink-0"
            >
              Retry
            </button>
          </div>
        ) : !bundle?.overview?.hasData ? (
          <FinancialEmptyState
            icon={Sparkles}
            title="Start Adding Transactions to Unlock AI Intelligence"
            description="Once you log at least 2 income or expense entries (manually or via Receipt Upload), FinAdvise will compute your deterministic Financial Health Score, category budgets, end-of-month predictions, and unusual spending alerts."
          />
        ) : (
          <div className="space-y-6">
            {/* A. Financial Health Score + Savings Opportunities Strip */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {bundle.overview.insufficientDataForScore || !bundle.overview.healthScore ? (
                <FinancialMetricCard
                  label="Financial Health Score"
                  value="Pending Data"
                  testId="expense-health-score"
                  tone="neutral"
                  badge="Needs History"
                  icon={HeartPulse}
                  subtext="Add expense + income entries so FinAdvise can score cashflow without fabricating metrics."
                />
              ) : (
                <FinancialMetricCard
                  label="Financial Health Score"
                  value={`${bundle.overview.healthScore.score}/100`}
                  testId="expense-health-score"
                  tone={
                    bundle.overview.healthScore.score >= 70
                      ? 'primary'
                      : bundle.overview.healthScore.score >= 50
                        ? 'warning'
                        : 'danger'
                  }
                  badge={bundle.overview.healthScore.band}
                  hero
                  icon={HeartPulse}
                  tooltipText="Deterministic score derived from savings rate, expense-to-income ratio, spending consistency, budget adherence, and unusual spending patterns."
                  subtext={bundle.overview.healthScore.explanation}
                >
                  <FinancialProgressBar
                    value={bundle.overview.healthScore.score}
                    label="Health Index"
                    color={
                      bundle.overview.healthScore.score >= 70
                        ? 'emerald'
                        : bundle.overview.healthScore.score >= 50
                          ? 'orange'
                          : 'purple'
                    }
                    height="h-1.5"
                  />
                </FinancialMetricCard>
              )}

              <FinancialMetricCard
                label="Savings Opportunities"
                value={`${formatINR(bundle.budgets?.totalPotentialMonthlySavings || 0)}/mo`}
                tone="primary"
                badge="Advisory Estimate"
                icon={TrendingUp}
                tooltipText="Estimated monthly savings from trimming discretionary/elevated categories without modifying your actual transaction records."
                subtext={`Active month rate: ${
                  bundle.overview.metrics.savingsRatePct !== null
                    ? `${bundle.overview.metrics.savingsRatePct}%`
                    : 'No income logged'
                }`}
              />

              <FinancialMetricCard
                label="Essential vs Discretionary"
                value={`${bundle.overview.metrics.essentialSharePct}% / ${bundle.overview.metrics.discretionarySharePct}%`}
                tone="info"
                badge="Actual Split"
                tooltipText="Share of monthly expenses across Essentials (Housing, Utilities, Healthcare, Education, Insurance) vs Discretionary (Entertainment, Shopping, Travel)."
                subtext={`Avg daily spend: ${formatINR(bundle.overview.metrics.averageDailyExpenditure)}/day`}
              />

              <FinancialMetricCard
                label={`End-of-Month Spend (${bundle.forecast?.activeMonthLabel || ''})`}
                value={
                  bundle.forecast?.endOfMonthPrediction
                    ? formatINR(bundle.forecast.endOfMonthPrediction.predictedEndOfMonthExpense)
                    : '—'
                }
                testId="forecast-predicted-expense"
                tone="warning"
                badge="Estimate"
                icon={CalendarClock}
                tooltipText="Deterministic end-of-month estimate combining actual spent to date with daily variable spending pace."
                subtext={
                  bundle.forecast?.endOfMonthPrediction
                    ? `Est. EOM Savings: ${formatINR(bundle.forecast.endOfMonthPrediction.estimatedEndOfMonthSavings)}`
                    : 'Add expense history'
                }
              />
            </div>

            {/* Positive & Negative Factors Breakdown (Expandable) */}
            {bundle.overview.healthScore && (
              <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    What Is Driving Your Financial Health Score
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowScoreBreakdown((p) => !p)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    {showScoreBreakdown ? 'Hide Score Formula Factors' : 'Inspect Score Breakdown'}
                    {showScoreBreakdown ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-white border border-emerald-200/80 rounded-lg p-3 space-y-1.5">
                    <span className="font-bold text-emerald-800 block">Positive Factors</span>
                    {bundle.overview.healthScore.positiveFactors.length > 0 ? (
                      <ul className="space-y-1 text-slate-700">
                        {bundle.overview.healthScore.positiveFactors.map((f, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-500">Log consistent income and budget adherence to add positive drivers.</p>
                    )}
                  </div>

                  <div className="bg-white border border-amber-200/80 rounded-lg p-3 space-y-1.5">
                    <span className="font-bold text-amber-900 block">Areas Affecting Score</span>
                    {bundle.overview.healthScore.negativeFactors.length > 0 ? (
                      <ul className="space-y-1 text-slate-700">
                        {bundle.overview.healthScore.negativeFactors.map((f, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-500">No negative cashflow or unusual spending drags flagged.</p>
                    )}
                  </div>
                </div>

                {showScoreBreakdown && bundle.overview.healthScore.breakdown && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-200 text-center text-[11px]">
                    <div className="bg-white p-2 rounded-lg border border-slate-100">
                      <span className="text-slate-500 block">Savings Rate</span>
                      <strong className="text-slate-900">{bundle.overview.healthScore.breakdown.savingsRatePts}/30</strong>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-slate-100">
                      <span className="text-slate-500 block">Expense Ratio</span>
                      <strong className="text-slate-900">{bundle.overview.healthScore.breakdown.expenseToIncomePts}/20</strong>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-slate-100">
                      <span className="text-slate-500 block">Consistency</span>
                      <strong className="text-slate-900">{bundle.overview.healthScore.breakdown.consistencyPts}/15</strong>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-slate-100">
                      <span className="text-slate-500 block">Budgets / Mix</span>
                      <strong className="text-slate-900">{bundle.overview.healthScore.breakdown.budgetAdherencePts}/20</strong>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-slate-100 col-span-2 sm:col-span-1">
                      <span className="text-slate-500 block">Anomaly Control</span>
                      <strong className="text-slate-900">{bundle.overview.healthScore.breakdown.anomalyControlPts}/15</strong>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* B. AI Spending Insights */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">AI Spending Insights</h3>
                {(bundle.insights?.structuredInsights?.length || 0) > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllInsights((p) => !p)}
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    {showAllInsights
                      ? 'Show Top 3 Insights'
                      : `View All ${bundle.insights.structuredInsights.length} Insights`}
                  </button>
                )}
              </div>

              {bundle.insights?.structuredInsights?.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {(showAllInsights
                    ? bundle.insights.structuredInsights
                    : bundle.insights.structuredInsights.slice(0, 3)
                  ).map((ins) => (
                    <div
                      key={ins.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 shadow-sm flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm font-bold text-slate-900 leading-snug">{ins.title}</h4>
                          <FinancialStatusBadge
                            status={
                              ins.severity === 'High'
                                ? 'danger'
                                : ins.severity === 'Medium'
                                  ? 'warning'
                                  : ins.severity === 'Positive' || ins.severity === 'Opportunity'
                                    ? 'success'
                                    : 'info'
                            }
                            label={ins.severity}
                            className="shrink-0"
                          />
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">{ins.explanation}</p>
                        <p className="text-[11px] font-semibold text-slate-700 bg-slate-50 rounded-md px-2.5 py-1 border border-slate-100">
                          {ins.supportingMetrics}
                        </p>
                      </div>
                      <p className="text-[11px] text-emerald-800 bg-emerald-50/70 rounded-md px-2.5 py-1.5 border border-emerald-100">
                        <strong>Action:</strong> {ins.recommendation}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <FinancialInsightCard tone="info">
                  Record a few more expense categories across months to surface month-over-month category insights.
                </FinancialInsightCard>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Section 4 (Dashboard Item): Smart Budget Recommendations */}
      {bundle?.overview?.hasData && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Smart Budget Recommendations
                </h3>
                <FinancialStatusBadge
                  status="success"
                  label={`Potential Savings: ${formatINR(bundle.budgets?.totalPotentialMonthlySavings || 0)}/mo`}
                />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{bundle.budgets?.note}</p>
            </div>
          </div>

          {!bundle.budgets?.hasData ? (
            <FinancialInsightCard tone="info">
              Add expense transactions to generate personalized monthly category budget targets.
            </FinancialInsightCard>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Historical Average</th>
                    <th className="px-4 py-3 text-right">Current Month</th>
                    <th className="px-4 py-3 text-right">Recommended Budget</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bundle.budgets.recommendations.map((rec) => {
                    const isEditing = editingCategory === rec.category;
                    const busy = busyKey === rec.category;
                    return (
                      <tr key={rec.category} className={rec.status === 'dismissed' ? 'opacity-60 bg-slate-50/50' : ''}>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {rec.category}
                          <span className="block text-[11px] font-normal text-slate-500">
                            {rec.suggestion}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                          {formatINR(rec.historicalAverage)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-900">
                          {formatINR(rec.currentMonthSpend)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">
                          {isEditing ? (
                            <input
                              type="number"
                              min="100"
                              step="100"
                              aria-label={`Custom budget for ${rec.category}`}
                              value={customBudgetInput}
                              onChange={(e) => setCustomBudgetInput(e.target.value)}
                              className="w-24 px-2 py-1 border border-slate-300 rounded text-right text-xs font-semibold"
                            />
                          ) : (
                            formatINR(rec.effectiveBudget)
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <FinancialStatusBadge
                            status={
                              rec.status === 'accepted' || rec.status === 'edited'
                                ? 'success'
                                : rec.status === 'dismissed'
                                  ? 'neutral'
                                  : rec.isOverBudget
                                    ? 'warning'
                                    : 'info'
                            }
                            label={
                              rec.status === 'edited'
                                ? 'Custom Budget'
                                : rec.status === 'accepted'
                                  ? 'Accepted'
                                  : rec.status === 'dismissed'
                                    ? 'Dismissed'
                                    : rec.isOverBudget
                                      ? 'Over Suggested'
                                      : 'Suggested'
                            }
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy || !customBudgetInput || Number(customBudgetInput) <= 0}
                                  onClick={() => handleBudgetDecision(rec.category, 'edited', customBudgetInput)}
                                  className="px-2.5 py-1 bg-emerald-700 text-white rounded text-xs font-semibold"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCategory(null)}
                                  className="px-2 py-1 border border-slate-300 rounded text-xs text-slate-600"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleBudgetDecision(rec.category, 'accepted')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 text-xs font-semibold"
                                >
                                  <Check className="w-3 h-3" />
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setEditingCategory(rec.category);
                                    setCustomBudgetInput(String(rec.effectiveBudget));
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 text-xs font-semibold"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleBudgetDecision(rec.category, 'dismissed')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200 text-xs font-semibold"
                                >
                                  <X className="w-3 h-3" />
                                  Dismiss
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Section 5 (Dashboard Item): Spending Predictions & Unusual Transactions */}
      {bundle?.overview?.hasData && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* D. Expense Prediction */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-900">Spending Predictions</h3>
                <FinancialStatusBadge status="warning" label="Statistical Estimate" />
              </div>
              {bundle.forecast?.categoryForecasts?.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPredictionChart((p) => !p)}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  {showPredictionChart ? 'Hide Chart' : 'Compare Categories Chart'}
                </button>
              )}
            </div>

            {bundle.forecast?.endOfMonthPrediction && (
              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
                <div>
                  <span className="text-slate-500 block">
                    Predicted Month-End ({bundle.forecast.endOfMonthPrediction.activeMonthLabel})
                  </span>
                  <strong className="text-base font-bold text-slate-900 tabular-nums">
                    {formatINR(bundle.forecast.endOfMonthPrediction.predictedEndOfMonthExpense)}
                  </strong>
                  <span className="block text-[11px] text-slate-500">
                    Spent so far: {formatINR(bundle.forecast.endOfMonthPrediction.spentSoFar)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">
                    {bundle.forecast.isSufficientHistory
                      ? `Next Month (${bundle.forecast.nextMonthLabel}) Est.`
                      : 'Estimated Monthly Savings'}
                  </span>
                  <strong className="text-base font-bold text-blue-700 tabular-nums">
                    {bundle.forecast.isSufficientHistory
                      ? formatINR(bundle.forecast.forecast.predictedTotalExpense)
                      : formatINR(bundle.forecast.endOfMonthPrediction.estimatedEndOfMonthSavings)}
                  </strong>
                  <span className="block text-[11px] text-slate-500">
                    {bundle.forecast.isSufficientHistory
                      ? `Est. Savings: ${formatINR(bundle.forecast.forecast.estimatedMonthlySavings)}`
                      : `Confidence: ${bundle.forecast.forecast?.confidence}`}
                  </span>
                </div>
              </div>
            )}

            {!bundle.forecast?.isSufficientHistory && (
              <FinancialInsightCard tone="warning">
                {bundle.forecast?.message}
              </FinancialInsightCard>
            )}

            {bundle.forecast?.atRiskCategories?.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-950 space-y-1">
                <span className="font-bold block">Categories at Risk of Exceeding Budget:</span>
                <p>
                  {bundle.forecast.atRiskCategories
                    .map(
                      (c) =>
                        `${c.category} (Est. ${formatINR(c.endOfMonthEstimate ?? c.predictedAmount)} vs ${formatINR(c.budgetTarget)} target)`
                    )
                    .join(' · ')}
                </p>
              </div>
            )}

            {showPredictionChart && bundle.forecast?.categoryForecasts?.length > 0 && (
              <FinancialChartContainer
                title="Expected Category Spend vs. Historical Average"
                heightClass="h-56"
                footerNote={bundle.forecast.estimateDisclaimer}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bundle.forecast.categoryForecasts.slice(0, 6)}>
                    <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
                    <XAxis dataKey="category" tick={FINADVISE_TOKENS.charts.axisTick} minTickGap={16} />
                    <YAxis width={70} tickFormatter={formatINRCompact} tick={FINADVISE_TOKENS.charts.axisTick} />
                    <Tooltip
                      formatter={(val) => formatINR(val)}
                      contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="historicalAverage" fill={FINADVISE_TOKENS.charts.invested} name="Historical Avg" />
                    <Bar dataKey="predictedAmount" fill={FINADVISE_TOKENS.charts.target} name="Predicted (Est.)" />
                  </BarChart>
                </ResponsiveContainer>
              </FinancialChartContainer>
            )}

            <p className="text-[11px] text-slate-500">
              {bundle.forecast?.estimateDisclaimer}
            </p>
          </div>

          {/* E. Unusual Transaction Detection */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-900">Unusual Transaction Detection</h3>
                <FinancialStatusBadge
                  status={bundle.anomalies?.summary?.activeFlagged > 0 ? 'warning' : 'success'}
                  label={`${bundle.anomalies?.summary?.activeFlagged || 0} Active`}
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-500">{bundle.anomalies?.observationLabel}</p>

            {bundle.anomalies?.insufficientHistory ? (
              <FinancialInsightCard tone="info">
                Log at least 3 expense entries to enable statistical outlier checks.
              </FinancialInsightCard>
            ) : bundle.anomalies?.anomalies?.length === 0 ? (
              <FinancialInsightCard tone="success" icon={Check}>
                No unusual spending spikes or rapid repeat transactions detected.
              </FinancialInsightCard>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {bundle.anomalies.anomalies.map((item) => {
                  const busy = busyKey === item.transactionId;
                  return (
                    <div
                      key={item.transactionId}
                      className={`border rounded-xl p-3 text-xs space-y-2 ${
                        item.status === 'dismissed'
                          ? 'bg-slate-50/70 border-slate-200 opacity-65'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <FinancialStatusBadge
                              status={
                                item.status === 'dismissed'
                                  ? 'neutral'
                                  : item.severity === 'High'
                                    ? 'danger'
                                    : item.severity === 'Medium'
                                      ? 'warning'
                                      : 'info'
                              }
                              label={`${item.severity} · ${item.confidencePct}% confidence`}
                            />
                            <span className="text-slate-500">
                              {item.category} · {new Date(item.date).toLocaleDateString('en-IN')}
                            </span>
                          </div>
                          <p className="font-bold text-slate-900">{item.description}</p>
                          <p className="text-slate-600 mt-0.5">{item.whyFlagged}</p>
                        </div>
                        <strong className="text-sm font-extrabold text-slate-900 tabular-nums shrink-0">
                          {formatINR(item.amount)}
                        </strong>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                        <span className="text-[11px] font-medium text-amber-800">
                          {item.label} · Status: <strong className="capitalize">{item.status}</strong>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {item.status !== 'reviewed' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleAnomalyDecision(item.transactionId, 'reviewed')}
                              className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 font-semibold"
                            >
                              Mark Reviewed
                            </button>
                          )}
                          {item.status !== 'dismissed' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleAnomalyDecision(item.transactionId, 'dismissed')}
                              className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200 font-semibold"
                            >
                              Dismiss
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Embedded AI Financial Advisor Chat */}
      <GeminiExpenseAdvisorPanel
        briefing={aiBriefing}
        messages={aiMessages}
        verifiedSummary={
          aiVerifiedSummary ||
          (bundle?.overview?.hasData
            ? {
                activeMonthLabel: bundle.overview.activeMonthLabel,
                metrics: bundle.overview.metrics,
                endOfMonthPrediction: bundle.forecast?.endOfMonthPrediction,
                totalPotentialMonthlySavings: bundle.budgets?.totalPotentialMonthlySavings || 0
              }
            : null)
        }
        loading={aiLoading}
        error={aiError}
        onGenerateBriefing={handleGenerateBriefing}
        onAskQuestion={handleAskQuestion}
      />
    </section>
  );
};

export default ExpenseIntelligenceSection;
