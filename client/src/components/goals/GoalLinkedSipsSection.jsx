import React, { useState } from 'react';
import { Link2, Unlink, ArrowRightCircle, AlertTriangle, Plus, TrendingUp } from 'lucide-react';
import { formatINR } from '../../utils/sipCalculations';
import { FINADVISE_TOKENS } from '../../theme/designTokens';
import {
  FinancialSectionHeader,
  FinancialEmptyState,
  FinancialStatusBadge,
  FinancialInsightCard
} from '../ui';

const GoalLinkedSipsSection = ({
  goal,
  evaluation,
  isAuthenticated,
  savedSipPlans,
  onLinkSipPlan,
  onUnlinkSipPlan,
  onCreateSipPlan
}) => {
  const [selectedSipToLink, setSelectedSipToLink] = useState('');
  const [busy, setBusy] = useState(false);

  if (!isAuthenticated) {
    return (
      <FinancialEmptyState
        icon={Link2}
        title="Sign in to Link Saved SIP Plans"
        description="Once signed in, you can transfer any goal directly into the SIP Investment Planner and track linked SIP plans here."
      />
    );
  }

  if (!goal?._id) {
    return (
      <FinancialEmptyState
        icon={Link2}
        title="Select or Save a Goal First"
        description="Select or save a financial goal first to attach saved SIP plans, or preview creating a SIP plan directly:"
        actionLabel={evaluation ? 'Create SIP Plan for This Goal' : undefined}
        onAction={evaluation ? () => onCreateSipPlan(evaluation) : undefined}
      />
    );
  }

  const linked = goal.linkedSipPlans || [];
  const linkedIdsSet = new Set(linked.map((s) => String(s._id)));
  const availableToLink = (savedSipPlans || []).filter((p) => !linkedIdsSet.has(String(p._id)));

  const handleLink = async () => {
    if (!selectedSipToLink) return;
    setBusy(true);
    try {
      await onLinkSipPlan(goal._id, selectedSipToLink);
      setSelectedSipToLink('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className={`${FINADVISE_TOKENS.surfaces.card} p-5`}>
        <FinancialSectionHeader
          icon={Link2}
          title={`Connected SIP Plans for "${goal.goalName}"`}
          badge={`${linked.length} Linked`}
          subtitle={
            <span>
              Combined Monthly Linked SIP Commitment:{' '}
              <strong className="text-blue-700 tabular-nums">
                {formatINR(evaluation?.budgetFeasibility?.linkedSipMonthlyContribution || 0)}/mo
              </strong>
            </span>
          }
          actions={
            <button
              type="button"
              onClick={() => onCreateSipPlan(evaluation)}
              className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-xs font-semibold shadow-sm shrink-0"
            >
              <ArrowRightCircle className="w-4 h-4" />
              Create SIP Plan for This Goal
            </button>
          }
        />
      </div>

      {goal.disconnectedSipCount > 0 && (
        <FinancialInsightCard tone="warning" icon={AlertTriangle}>
          {goal.disconnectedSipCount} previously linked SIP plan(s) were deleted or disconnected and excluded safely from commitment totals.
        </FinancialInsightCard>
      )}

      {/* Attach an existing saved SIP plan */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-2.5 sm:items-center">
        <select
          aria-label="Select saved SIP plan to link"
          value={selectedSipToLink}
          onChange={(e) => setSelectedSipToLink(e.target.value)}
          className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm bg-white"
        >
          <option value="">
            {availableToLink.length > 0
              ? 'Select an existing saved SIP plan to connect...'
              : 'No unlinked saved SIP plans available'}
          </option>
          {availableToLink.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name} ({p.planType} ·{' '}
              {formatINR(
                p.calculatedSummary?.requiredMonthlySip || p.inputs?.monthlyInvestment || 0
              )}
              /mo)
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!selectedSipToLink || busy}
          onClick={handleLink}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Link SIP Plan
        </button>
      </div>

      {linked.length === 0 ? (
        <FinancialEmptyState
          icon={TrendingUp}
          title="No SIP plans linked yet"
          description="Click Create SIP Plan for This Goal above to configure and save one in the SIP Planner with your confirmation."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {linked.map((sip) => (
            <div
              key={sip._id}
              className={`${FINADVISE_TOKENS.surfaces.card} p-4 hover:shadow-md transition-shadow flex flex-col justify-between gap-3`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <FinancialStatusBadge status="info" label={`${sip.planType} SIP`} />
                    {Number(sip.stepUpValue) > 0 && (
                      <FinancialStatusBadge
                        status="success"
                        label={
                          sip.stepUpType === 'fixed'
                            ? `+${formatINR(sip.stepUpValue)}/yr`
                            : `+${sip.stepUpValue}% step-up`
                        }
                      />
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 truncate">{sip.name}</h4>
                </div>
                <button
                  type="button"
                  onClick={() => onUnlinkSipPlan(goal._id, sip._id)}
                  title="Disconnect SIP from goal"
                  className="inline-flex items-center gap-1 text-xs text-red-600 hover:bg-red-50 px-2.5 py-1.5 rounded-lg border border-red-200 shrink-0"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Unlink
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 rounded-lg p-3 text-xs border border-slate-100">
                <div>
                  <span className="text-slate-500 block">Monthly SIP</span>
                  <strong className="text-slate-900 tabular-nums">
                    {formatINR(sip.monthlyContribution)}/mo · {sip.years} yrs @ {sip.annualReturn}%
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Projected SIP Maturity</span>
                  <strong className="text-emerald-700 tabular-nums">
                    {formatINR(sip.maturityValue)}
                  </strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default GoalLinkedSipsSection;
