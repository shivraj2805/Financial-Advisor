import React, { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  ArrowRightCircle,
  CheckCircle2,
  AlertTriangle,
  PlusCircle,
  Clock,
  ShieldCheck,
  Compass,
  ExternalLink,
  Target,
  TrendingUp,
  Wallet
} from 'lucide-react';
import { formatINR, formatINRCompact } from '../../utils/sipCalculations';
import { mutualFundApi } from '../../services/mutualFundApi';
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

const GoalDetailsSection = ({
  goal,
  evaluation,
  isAuthenticated,
  onCreateSipPlan,
  onUpdateProgress,
  updatingProgress,
  onNavigateFunds
}) => {
  const [contributionInput, setContributionInput] = useState('');
  const [progressNote, setProgressNote] = useState('');
  const [progressError, setProgressError] = useState('');
  const [showFundExplorer, setShowFundExplorer] = useState(false);
  const [mfLoading, setMfLoading] = useState(false);
  const [mfSchemes, setMfSchemes] = useState([]);
  const [mfCategory, setMfCategory] = useState('');
  const [mfError, setMfError] = useState('');
  const [chartView, setChartView] = useState('trajectory');

  if (!evaluation) {
    return (
      <FinancialEmptyState
        icon={Target}
        title="No Financial Goal Selected"
        description="Select a saved goal or run a goal calculation first to inspect inflation-adjusted targets, capital separation, shortfall bridges, and growth projections."
      />
    );
  }

  const {
    inputs,
    horizon,
    targets,
    existingCapital,
    requiredSipPlan,
    budgetFeasibility,
    actualProgress,
    yearlyBreakdown
  } = evaluation;

  const isSavedGoal = Boolean(goal?._id);
  const logs = goal?.progressLogs || [];

  const handleLogContribution = async (e) => {
    e.preventDefault();
    setProgressError('');
    const num = Number(contributionInput);
    if (contributionInput === '' || !Number.isFinite(num) || num <= 0) {
      setProgressError('Enter a positive rupee amount to log as actual savings.');
      return;
    }
    const requestId = `prog-${goal._id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const ok = await onUpdateProgress(goal._id, {
      addedContribution: num,
      note: progressNote.trim() || 'Savings contribution added',
      clientRequestId: requestId
    });
    if (ok) {
      setContributionInput('');
      setProgressNote('');
    }
  };

  const loadSampleFunds = async (cat = mfCategory) => {
    setMfLoading(true);
    setMfError('');
    try {
      const res = await mutualFundApi.listFunds({
        page: 1,
        limit: 6,
        category: cat || undefined,
        planType: 'Direct',
        optionType: 'Growth'
      });
      if (res?.success) {
        setMfSchemes(res.data || []);
      } else {
        setMfError(res?.error || 'Could not load mutual fund schemes.');
      }
    } catch {
      setMfError('Mutual fund database is currently unavailable.');
    } finally {
      setMfLoading(false);
    }
  };

  const actualSavedToday = actualProgress.totalActualSavedAndInvested || 0;
  const projectedWithBudget = budgetFeasibility.projectedCorpusWithBudget || 0;
  const capitalBreakdownData = [
    {
      stage: 'Today (Actual)',
      'Actual Saved Capital': actualSavedToday,
      'Projected Growth & SIPs': 0,
      'Remaining Shortfall': Math.max(0, targets.futureTargetAmount - actualSavedToday)
    },
    {
      stage: 'At Target Date',
      'Actual Saved Capital': actualSavedToday,
      'Projected Growth & SIPs': Math.max(0, projectedWithBudget - actualSavedToday),
      'Remaining Shortfall': Math.max(0, budgetFeasibility.shortfallWithBudget || 0)
    }
  ];

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="bg-gradient-to-r from-emerald-50/80 via-white to-blue-50/70 border border-emerald-200/90 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
              {inputs.category}
            </span>
            {horizon.isExpired && (
              <FinancialStatusBadge status="neutral" label="Matured (0 months remaining)" />
            )}
            <FinancialStatusBadge
              status={budgetFeasibility.isFeasible ? 'success' : 'warning'}
              label={
                budgetFeasibility.isFeasible
                  ? 'Feasible with Monthly Commitment'
                  : `Shortfall: ${formatINR(budgetFeasibility.shortfallWithBudget)}`
              }
            />
          </div>
          <h3 className="text-xl font-bold text-slate-900">{inputs.goalName}</h3>
          <p className="text-xs text-slate-600 flex flex-wrap items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>
              Horizon: {horizon.durationYears} years ({horizon.totalMonths} months) · Target:{' '}
              {horizon.targetDate ? new Date(horizon.targetDate).toLocaleDateString('en-IN') : '—'} ·{' '}
              {inputs.contributionTiming === 'beginning' ? 'Beginning-of-month SIP' : 'End-of-month SIP'}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => onCreateSipPlan(evaluation)}
          className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-colors shrink-0"
        >
          <ArrowRightCircle className="w-4 h-4" />
          Create SIP Plan for This Goal
        </button>
      </div>

      {/* Key Financial Breakdown Grid (Actual vs Projected strictly separated) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <FinancialMetricCard
          label="Today's Cost (Real)"
          value={formatINR(targets.todaysCost)}
          subtext={`Real return: ${targets.realAnnualReturn}% p.a.`}
          tone="neutral"
          badge="Real"
          icon={Target}
          tooltipText="Estimated cost of your goal in today's purchasing power before future inflation."
        />

        <FinancialMetricCard
          label="Inflation-Adjusted Target"
          value={formatINR(targets.futureTargetAmount)}
          subtext={`+${formatINR(targets.inflationImpactAmount)} (@ ${inputs.expectedInflation}% inf)`}
          tone="warning"
          badge="Future"
          testId="goal-future-target"
          icon={TrendingUp}
          tooltipText="Projected future nominal target cost adjusted annually for your expected inflation rate."
        />

        <FinancialMetricCard
          label="Required Monthly SIP"
          value={formatINR(requiredSipPlan.requiredMonthlySip)}
          subtext={
            requiredSipPlan.strategy === 'stepup'
              ? `${requiredSipPlan.stepUpPercentage}% step-up (Flat: ${formatINR(requiredSipPlan.requiredRegularMonthlySip)})`
              : `${requiredSipPlan.benchmarkStepUpPct}% step-up option: ${formatINR(requiredSipPlan.requiredStepUpInitialSip)}/mo`
          }
          tone="info"
          badge="Projected"
          testId="goal-required-sip"
          icon={Clock}
          tooltipText="Deterministic monthly SIP computed by sipCalculationService to bridge the remaining corpus gap."
        />

        <FinancialMetricCard
          label="Actual Saved & Invested Today"
          value={formatINR(actualProgress.totalActualSavedAndInvested)}
          subtext={`${actualProgress.goalCompletionPct}% of future target (actual capital)`}
          tone="primary"
          badge="Actual"
          testId="goal-actual-saved"
          icon={Wallet}
          tooltipText="Real capital already allocated today, kept strictly separate from projected compounding returns."
        >
          <FinancialProgressBar
            value={actualProgress.goalCompletionPct}
            label="Actual Funding"
            color="emerald"
            height="h-1.5"
          />
        </FinancialMetricCard>
      </div>

      {/* Capital Separation & Feasibility Details */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={`${FINADVISE_TOKENS.surfaces.card} p-5 space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Actual Capital vs. Projected Compounding Returns
            </h4>
            <FinancialStatusBadge status="success" label="Verified Split" />
          </div>
          <div className="space-y-2 text-xs sm:text-sm">
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Current Savings Allocated (Actual)</span>
              <strong className="text-slate-900 tabular-nums">
                {formatINR(existingCapital.currentSavings)}
              </strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Existing Earmarked Investments (Actual)</span>
              <strong className="text-slate-900 tabular-nums">
                {formatINR(existingCapital.existingInvestmentAmount)}
              </strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">
                Projected FV of Existing Capital (@ {inputs.expectedReturn}%)
              </span>
              <strong className="text-blue-700 tabular-nums">
                {formatINR(existingCapital.futureValueOfExistingSavings)}
              </strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Remaining Corpus Needed via SIP</span>
              <strong className="text-orange-700 tabular-nums">
                {formatINR(existingCapital.remainingCorpusGap)}
              </strong>
            </div>
            {budgetFeasibility.linkedSipMonthlyContribution > 0 && (
              <>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">
                    Linked SIP Corpus ({formatINR(budgetFeasibility.linkedSipMonthlyContribution)}/mo, own strategy)
                  </span>
                  <strong className="text-blue-700 tabular-nums">
                    {formatINR(budgetFeasibility.linkedSipProjectedCorpus)}
                  </strong>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600">
                    Additional Unallocated Budget ({formatINR(budgetFeasibility.unallocatedMonthlyBudget)}/mo)
                  </span>
                  <strong className="text-indigo-700 tabular-nums">
                    {formatINR(budgetFeasibility.unallocatedBudgetProjectedCorpus)}
                  </strong>
                </div>
              </>
            )}
            <div className="flex justify-between py-1.5">
              <span className="text-slate-600">
                Total Monthly Commitment ({formatINR(budgetFeasibility.effectiveMonthlyCommitment)}/mo) Projects
              </span>
              <strong
                className={`tabular-nums ${
                  budgetFeasibility.isFeasible ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {formatINR(budgetFeasibility.projectedCorpusWithBudget)}
              </strong>
            </div>
          </div>
          <FinancialInsightCard tone="info" icon={ShieldCheck}>
            {actualProgress.separationDisclosure}
          </FinancialInsightCard>
        </div>

        {/* Feasibility & Alternatives OR Progress Contribution Log */}
        <div className="space-y-4">
          {!budgetFeasibility.isFeasible && budgetFeasibility.alternatives && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-2.5">
              <h4 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                Ways to Bridge the {formatINR(budgetFeasibility.shortfallWithBudget)} Shortfall
              </h4>
              <p className="text-xs text-amber-900">
                Your assumptions stay unchanged. Adjust one or more levers below if you want to reach{' '}
                {formatINR(targets.futureTargetAmount)}:
              </p>
              <ul className="text-xs text-amber-950 space-y-1.5 list-disc pl-4">
                <li>
                  <strong>Increase Monthly SIP:</strong> Add{' '}
                  {formatINR(budgetFeasibility.alternatives.additionalMonthlySipNeeded)}/mo (total{' '}
                  {formatINR(budgetFeasibility.alternatives.requiredMonthlySipTotal)}/mo).
                </li>
                <li>
                  <strong>Extend Duration:</strong>{' '}
                  {budgetFeasibility.alternatives.extendedTotalYears
                    ? `Extend to ${budgetFeasibility.alternatives.extendedTotalYears} years (+${budgetFeasibility.alternatives.extraMonthsNeeded} months) at current budget.`
                    : 'Not reachable within 50 years at the current monthly budget alone.'}
                </li>
                <li>
                  <strong>Add Annual SIP Step-Up:</strong>{' '}
                  {budgetFeasibility.alternatives.requiredStepUpPctWithBudget !== null
                    ? `Increase SIP by ${budgetFeasibility.alternatives.requiredStepUpPctWithBudget}% annually on your ${formatINR(budgetFeasibility.effectiveMonthlyCommitment)}/mo budget.`
                    : 'Step-up up to 100%/yr alone cannot bridge this gap at current budget.'}
                </li>
                <li>
                  <strong>Scale Today&apos;s Cost Target:</strong> Affordable today-cost ceiling is{' '}
                  {formatINR(budgetFeasibility.alternatives.maxAffordableTodayCost)} (-
                  {formatINR(budgetFeasibility.alternatives.targetReductionToday)}).
                </li>
                <li>
                  <strong>Increase Initial Savings Today:</strong> Add{' '}
                  {formatINR(budgetFeasibility.alternatives.additionalInitialSavingsNeeded)} upfront.
                </li>
              </ul>
            </div>
          )}

          {/* Update Actual Saved Progress (for saved goals) */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3 shadow-sm">
            <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <PlusCircle className="w-4 h-4 text-green-700" />
              Update Actual Savings Progress
            </h4>
            {!isAuthenticated || !isSavedGoal ? (
              <p className="text-xs text-gray-600">
                Save this goal to your account to log ongoing contributions and track actual savings milestones across sessions.
              </p>
            ) : (
              <>
                <form onSubmit={handleLogContribution} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="number"
                    min="1"
                    step="any"
                    aria-label="Add savings amount"
                    placeholder="Add Amount (₹)"
                    value={contributionInput}
                    onChange={(e) => setContributionInput(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                  <input
                    type="text"
                    maxLength={200}
                    aria-label="Progress note"
                    placeholder="Note (e.g. Monthly top-up)"
                    value={progressNote}
                    onChange={(e) => setProgressNote(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                  <button
                    type="submit"
                    disabled={updatingProgress}
                    className="px-4 py-2 bg-green-700 hover:bg-green-800 disabled:bg-green-300 text-white rounded-lg text-xs font-semibold"
                  >
                    {updatingProgress ? 'Logging...' : 'Log Savings'}
                  </button>
                </form>
                {progressError && <p className="text-xs text-red-600">{progressError}</p>}

                {logs.length > 0 && (
                  <div className="max-h-32 overflow-y-auto border-t border-gray-100 pt-2 space-y-1.5">
                    {[...logs]
                      .reverse()
                      .slice(0, 6)
                      .map((l, idx) => {
                        const delta = l.netChange !== undefined ? l.netChange : l.amountAdded;
                        const prefix = delta < 0 ? '-' : '+';
                        return (
                          <div
                            key={idx}
                            className="flex justify-between text-[11px] text-gray-600 bg-gray-50 px-2.5 py-1.5 rounded"
                          >
                            <span>
                              <strong className={delta < 0 ? 'text-red-700' : 'text-emerald-700'}>
                                {prefix}{formatINR(Math.abs(delta))}
                              </strong>{' '}
                              · {l.note || 'Contribution'}
                            </span>
                            <span className="text-gray-400">
                              {l.recordedAt ? new Date(l.recordedAt).toLocaleDateString('en-IN') : ''}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Growth Chart */}
      <FinancialChartContainer
        title="Goal Corpus Trajectory vs. Inflated Target & Budget Path"
        subtitle="Compares required SIP accumulation, your budget path, and the inflation-adjusted target cost over time."
        footerNote="Projections use deterministic backend compounding; actual saved capital and simulated investment growth remain separated."
        actions={
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setChartView('trajectory')}
              className={`px-2.5 py-1 rounded-md font-medium ${
                chartView === 'trajectory'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Trajectory
            </button>
            <button
              type="button"
              onClick={() => setChartView('split')}
              className={`px-2.5 py-1 rounded-md font-medium ${
                chartView === 'split'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Actual vs Projected
            </button>
          </div>
        }
      >
        <ResponsiveContainer width="100%" height="100%">
          {chartView === 'trajectory' ? (
            <AreaChart data={yearlyBreakdown}>
              <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
              <XAxis dataKey="periodLabel" tick={FINADVISE_TOKENS.charts.axisTick} minTickGap={20} />
              <YAxis
                width={80}
                tickFormatter={formatINRCompact}
                tick={FINADVISE_TOKENS.charts.axisTick}
              />
              <Tooltip
                formatter={(val) => formatINR(val)}
                contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Area
                type="monotone"
                dataKey="requiredPlanCorpus"
                stroke={FINADVISE_TOKENS.charts.invested}
                fill={FINADVISE_TOKENS.charts.investedLight}
                strokeWidth={2}
                name="Required SIP Plan Corpus"
              />
              <Area
                type="monotone"
                dataKey="budgetPlanCorpus"
                stroke={FINADVISE_TOKENS.charts.returns}
                fill={FINADVISE_TOKENS.charts.returnsLight}
                strokeWidth={2}
                name="Your Monthly Budget Path"
              />
              <Area
                type="monotone"
                dataKey="inflatedTargetAtPeriod"
                stroke={FINADVISE_TOKENS.charts.target}
                fill={FINADVISE_TOKENS.charts.targetLight}
                strokeWidth={2}
                name="Inflated Goal Cost"
              />
            </AreaChart>
          ) : (
            <BarChart data={capitalBreakdownData}>
              <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
              <XAxis dataKey="stage" tick={FINADVISE_TOKENS.charts.axisTick} />
              <YAxis
                width={80}
                tickFormatter={formatINRCompact}
                tick={FINADVISE_TOKENS.charts.axisTick}
              />
              <Tooltip
                formatter={(val) => formatINR(val)}
                contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar
                dataKey="Actual Saved Capital"
                stackId="goal"
                fill={FINADVISE_TOKENS.charts.returns}
              />
              <Bar
                dataKey="Projected Growth & SIPs"
                stackId="goal"
                fill={FINADVISE_TOKENS.charts.invested}
              />
              <Bar
                dataKey="Remaining Shortfall"
                stackId="goal"
                fill={FINADVISE_TOKENS.charts.target}
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
      </FinancialChartContainer>

      {/* Educational Mutual Fund Explorer Integration */}
      <div className={`${FINADVISE_TOKENS.surfaces.card} p-5 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Compass className="w-4 h-4 text-blue-600" />
              Explore Verified Mutual Funds for This Horizon
            </h4>
            <p className="text-xs text-slate-500">
              Educational data fetched directly from FinAdvise&apos;s AMFI/mfnav.in database — never auto-recommended as guaranteed outcomes.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !showFundExplorer;
                setShowFundExplorer(next);
                if (next && mfSchemes.length === 0) loadSampleFunds(mfCategory);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100"
            >
              {showFundExplorer ? 'Hide Schemes' : 'Browse Schemes'}
            </button>
            <button
              type="button"
              onClick={onNavigateFunds}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50"
            >
              Full Funds Discovery
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {showFundExplorer && (
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={mfCategory}
                onChange={(e) => {
                  setMfCategory(e.target.value);
                  loadSampleFunds(e.target.value);
                }}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                <option value="">All Categories</option>
                <option value="Equity">Equity</option>
                <option value="Debt">Debt</option>
                <option value="Hybrid">Hybrid</option>
              </select>
              <span className="text-[11px] text-amber-800 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200">
                Educational data only — historical NAV does not guarantee future returns.
              </span>
            </div>

            {mfLoading ? (
              <FinancialLoadingSkeleton count={3} />
            ) : mfError ? (
              <p className="text-xs text-red-600">{mfError}</p>
            ) : mfSchemes.length === 0 ? (
              <FinancialEmptyState
                icon={Compass}
                title="No schemes currently synced for this filter"
                description="Try switching category or open Full Funds Discovery to search the entire database."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {mfSchemes.map((s) => (
                  <div
                    key={s.schemeCode}
                    className="border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5 bg-slate-50/70 hover:bg-white transition-colors"
                  >
                    <p className="font-bold text-slate-900 line-clamp-1">{s.schemeName}</p>
                    <p className="text-slate-500">
                      {s.fundHouse || 'AMC N/A'} · {s.category || 'Category N/A'}
                    </p>
                    <div className="flex justify-between pt-1.5 border-t border-slate-200/70">
                      <span className="tabular-nums">
                        Latest NAV: {s.latestNAV ? `₹${s.latestNAV}` : 'Unavailable'}
                      </span>
                      <span className="text-blue-700 font-semibold tabular-nums">
                        {s.returns?.threeYearsCAGR != null
                          ? `3Y: ${s.returns.threeYearsCAGR}%`
                          : '3Y CAGR: N/A'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default GoalDetailsSection;
