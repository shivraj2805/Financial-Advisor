import React from 'react';
import {
  Target,
  Plus,
  Archive,
  CheckCircle2,
  Pencil,
  Trash2,
  Eye,
  Link2,
  Home,
  Car,
  GraduationCap,
  Heart,
  Plane,
  Shield,
  Briefcase,
  Landmark,
  Wallet
} from 'lucide-react';
import { formatINR, formatINRCompact } from '../../utils/sipCalculations';
import { GOAL_CATEGORIES } from '../../utils/financialGoalValidation';
import {
  FinancialMetricCard,
  FinancialStatusBadge,
  FinancialProgressBar,
  FinancialEmptyState,
  FinancialLoadingSkeleton
} from '../ui';

const CATEGORY_ICONS = {
  'Buying a House': Home,
  'Buying a Car': Car,
  'Higher Education': GraduationCap,
  Marriage: Heart,
  'International Travel': Plane,
  'Emergency Fund': Shield,
  'Business Startup': Briefcase,
  'Retirement-related personal goals': Landmark,
  'Custom Financial Goals': Target
};

const GoalDashboardOverview = ({
  isAuthenticated,
  goals,
  dashboardSummary,
  loading,
  statusFilter,
  setStatusFilter,
  categoryFilter,
  setCategoryFilter,
  selectedGoalId,
  onSelectGoal,
  onOpenCreate,
  onEditGoal,
  onArchiveGoal,
  onCompleteGoal,
  onReactivateGoal,
  onDeleteRequest
}) => {
  const summary = dashboardSummary || {
    totalGoals: 0,
    activeGoalsCount: 0,
    completedGoalsCount: 0,
    archivedGoalsCount: 0,
    totalTargetAmount: 0,
    totalCurrentSavings: 0,
    totalRemainingAmount: 0,
    overallCompletionPct: 0
  };

  return (
    <div className="space-y-6">
      {/* Portfolio KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <FinancialMetricCard
          label="Total Goals"
          value={summary.totalGoals}
          tone="neutral"
          icon={Target}
          subtext={`${summary.archivedGoalsCount || 0} archived`}
        />
        <FinancialMetricCard
          label="Active Goals"
          value={summary.activeGoalsCount}
          testId="kpi-active-goals"
          tone="primary"
          subtext="In progress"
        />
        <FinancialMetricCard
          label="Completed"
          value={summary.completedGoalsCount || 0}
          tone="success"
          icon={CheckCircle2}
          subtext="Goals achieved"
        />
        <FinancialMetricCard
          label="Total Target Corpus"
          value={formatINRCompact(summary.totalTargetAmount)}
          testId="kpi-total-target"
          tone="info"
          badge="Inflated"
          subtext={formatINR(summary.totalTargetAmount)}
        />
        <FinancialMetricCard
          label="Allocated Savings"
          value={formatINRCompact(summary.totalCurrentSavings)}
          testId="kpi-total-saved"
          tone="primary"
          badge="Actual"
          subtext={`Remaining: ${formatINRCompact(summary.totalRemainingAmount)}`}
        />
        <FinancialMetricCard
          label="Overall Funding"
          value={`${summary.overallCompletionPct}%`}
          testId="kpi-overall-completion"
          tone="accent"
        >
          <span data-testid="kpi-total-remaining" className="sr-only">
            {formatINRCompact(summary.totalRemainingAmount)}
          </span>
          <FinancialProgressBar
            value={summary.overallCompletionPct}
            label="Portfolio funded"
            color="purple"
          />
        </FinancialMetricCard>
      </div>

      {/* Filters & Create CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {['active', 'completed', 'archived', 'all'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {st}
            </button>
          ))}

          <select
            aria-label="Filter goals by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-300 text-slate-700"
          >
            <option value="">All Categories</option>
            {GOAL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center justify-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Create Financial Goal
        </button>
      </div>

      {/* Goals List */}
      {!isAuthenticated ? (
        <FinancialEmptyState
          icon={Wallet}
          title="Sign in to Save & Track Persistent Financial Goals"
          description="You can preview calculations, simulate scenarios, and ask Gemini AI right away, or sign in to save multiple goals to your FinAdvise account."
        />
      ) : loading ? (
        <FinancialLoadingSkeleton variant="cards" count={3} />
      ) : goals.length === 0 ? (
        <FinancialEmptyState
          icon={Target}
          title="No Financial Goals Found"
          description="Create your first goal (House, Education, Car, Marriage, Travel, Emergency Fund) to compute inflation-adjusted SIP requirements and track funding progress."
          actionLabel="Create Your First Goal"
          onAction={onOpenCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {goals.map((goal) => {
            const ev = goal.evaluation;
            const isSelected = selectedGoalId === goal._id;
            const pct = ev?.actualProgress?.goalCompletionPct ?? 0;
            const isFeasible = ev?.budgetFeasibility?.isFeasible;
            const isCovered = ev?.existingCapital?.isAlreadyCovered;
            const isExpired = ev?.horizon?.isExpired;
            const linkedCount = goal.linkedSipPlans?.length || 0;
            const CategoryIcon = CATEGORY_ICONS[goal.category] || Target;

            let badgeStatus = 'info';
            let badgeText = 'On Track';
            if (goal.status === 'completed') {
              badgeStatus = 'success';
              badgeText = 'Completed';
            } else if (goal.status === 'archived') {
              badgeStatus = 'neutral';
              badgeText = 'Archived';
            } else if (isCovered) {
              badgeStatus = 'success';
              badgeText = 'Fully Funded';
            } else if (isExpired) {
              badgeStatus = 'warning';
              badgeText = 'Matured';
            } else if (!isFeasible) {
              badgeStatus = 'warning';
              badgeText = 'Underfunded';
            }

            return (
              <div
                key={goal._id}
                className={`bg-white rounded-xl border p-4 shadow-sm flex flex-col justify-between space-y-3.5 transition-all ${
                  isSelected
                    ? 'border-emerald-600 ring-2 ring-emerald-100'
                    : 'border-slate-200 hover:border-emerald-300'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-100 shrink-0">
                        <CategoryIcon className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 block truncate">
                          {goal.category}
                        </span>
                        <h4 className="text-base font-bold text-slate-900 truncate">
                          {goal.goalName}
                        </h4>
                      </div>
                    </div>

                    <FinancialStatusBadge status={badgeStatus} label={badgeText} className="shrink-0" />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-lg p-3 border border-slate-100">
                    <div>
                      <span className="text-slate-500 block text-[11px]">Today&apos;s Cost</span>
                      <strong className="text-slate-800 tabular-nums">
                        {formatINRCompact(ev?.targets?.todaysCost)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Inflated Target</span>
                      <strong className="text-orange-700 tabular-nums">
                        {formatINRCompact(ev?.targets?.futureTargetAmount)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Saved (Actual)</span>
                      <strong className="text-emerald-700 tabular-nums">
                        {formatINRCompact(ev?.actualProgress?.totalActualSavedAndInvested)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Required SIP/mo</span>
                      <strong className="text-blue-700 tabular-nums">
                        {formatINR(ev?.requiredSipPlan?.requiredMonthlySip)}
                      </strong>
                    </div>
                  </div>

                  <FinancialProgressBar
                    value={pct}
                    label={`Funding Progress · Target ${
                      goal.targetDate
                        ? new Date(goal.targetDate).toLocaleDateString('en-IN', {
                            month: 'short',
                            year: 'numeric'
                          })
                        : `${goal.durationYears} yrs`
                    }`}
                    rightLabel={`${pct}%`}
                    color={isCovered || pct >= 100 ? 'emerald' : isFeasible ? 'blue' : 'orange'}
                  />

                  {linkedCount > 0 && (
                    <div className="flex items-center gap-1.5 text-[11px] text-blue-700 font-semibold">
                      <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {linkedCount} linked SIP{linkedCount > 1 ? 's' : ''} (
                        {formatINR(ev?.budgetFeasibility?.linkedSipMonthlyContribution)}/mo)
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onSelectGoal(goal)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 px-2.5 py-1 rounded-md hover:bg-emerald-50"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Details
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditGoal(goal)}
                      title="Edit goal"
                      aria-label={`Edit ${goal.goalName}`}
                      className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {goal.status === 'active' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onCompleteGoal(goal)}
                          title="Mark completed"
                          aria-label={`Complete ${goal.goalName}`}
                          className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onArchiveGoal(goal)}
                          title="Archive goal"
                          aria-label={`Archive ${goal.goalName}`}
                          className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-md"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onReactivateGoal(goal)}
                        className="text-[11px] font-semibold text-blue-700 hover:underline px-1.5"
                      >
                        Reactivate
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteRequest(goal)}
                      title="Delete goal"
                      aria-label={`Delete ${goal.goalName}`}
                      className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default GoalDashboardOverview;
