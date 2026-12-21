import React, { useState, useEffect } from 'react';
import {
  BookmarkPlus,
  Trash2,
  FolderOpen,
  Lock,
  Compass,
  ShieldAlert,
  Link2,
  ExternalLink
} from 'lucide-react';
import { mutualFundApi } from '../../services/mutualFundApi';
import { formatINR } from '../../utils/sipCalculations';

const MF_CATEGORIES = [
  { id: 'Equity', label: 'Equity Funds' },
  { id: 'Debt', label: 'Debt Funds' },
  { id: 'Hybrid', label: 'Hybrid Funds' },
  { id: 'index', label: 'Index Funds' },
  { id: 'elss', label: 'ELSS (Tax Saver)' }
];

const RetirementGoalsAndFundsSection = ({
  isAuthenticated,
  savedPlans = [],
  savedSipPlans = [],
  savingPlan,
  selectedLinkedSipIds = [],
  setSelectedLinkedSipIds,
  onSavePlan,
  onLoadPlan,
  onDeletePlan,
  onNavigateFunds
}) => {
  const [planName, setPlanName] = useState('');
  const [planNotes, setPlanNotes] = useState('');

  // Mutual Fund explorer state
  const [mfCategory, setMfCategory] = useState('Equity');
  const [mfFunds, setMfFunds] = useState([]);
  const [loadingMf, setLoadingMf] = useState(false);

  useEffect(() => {
    let active = true;
    const loadMf = async () => {
      setLoadingMf(true);
      try {
        const res = await mutualFundApi.listFunds({
          category: mfCategory,
          planType: 'Direct',
          limit: 6,
          sortBy: 'schemeName',
          sortOrder: 'asc'
        });
        if (active && res?.success) {
          setMfFunds(res.data || []);
        }
      } catch {
        if (active) setMfFunds([]);
      } finally {
        if (active) setLoadingMf(false);
      }
    };
    loadMf();
    return () => {
      active = false;
    };
  }, [mfCategory]);

  const toggleLinkSip = (id) => {
    setSelectedLinkedSipIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!planName.trim()) return;
    const ok = await onSavePlan({
      planName: planName.trim(),
      notes: planNotes.trim(),
      linkedSipPlanIds: selectedLinkedSipIds
    });
    if (ok) {
      setPlanName('');
      setPlanNotes('');
    }
  };

  return (
    <div className="space-y-8">
      {/* 1. Saved Retirement Plans & Goal Tracker */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-gray-800">Retirement Goal Tracker &amp; Saved Plans</h3>

        {!isAuthenticated ? (
          <div className="bg-white border border-orange-200 rounded-xl p-6 text-center space-y-2 shadow-sm">
            <Lock className="w-8 h-8 text-orange-500 mx-auto" />
            <p className="font-semibold text-gray-800">
              Sign in to Save Retirement Plans &amp; Link SIP Goals
            </p>
            <p className="text-xs text-gray-600 max-w-md mx-auto">
              Save multiple retirement roadmaps, track completion percentage, and link your saved FinAdvise SIP plans.
            </p>
            <a
              href="/login"
              className="inline-block mt-2 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-xs font-semibold"
            >
              Login to Track Goals
            </a>
          </div>
        ) : (
          <>
            <form
              onSubmit={handleSave}
              className="bg-orange-50/70 border border-orange-200 rounded-xl p-4 sm:p-5 space-y-4"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="Retirement Plan Name (e.g. Retire Early at 55)"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                />
                <input
                  type="text"
                  maxLength={500}
                  placeholder="Notes (optional)"
                  value={planNotes}
                  onChange={(e) => setPlanNotes(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                />
                <button
                  type="submit"
                  disabled={savingPlan || !planName.trim()}
                  className="inline-flex items-center justify-center gap-1.5 bg-orange-600 hover:bg-orange-700 disabled:bg-orange-300 text-white px-4 py-2 rounded-lg text-sm font-semibold"
                >
                  <BookmarkPlus className="w-4 h-4" />
                  {savingPlan ? 'Saving...' : 'Save Retirement Plan'}
                </button>
              </div>

              {savedSipPlans.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5 text-orange-600" />
                    Link Existing Saved SIP Plans to Track Progress:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {savedSipPlans.map((sp) => {
                      const active = selectedLinkedSipIds.includes(sp._id);
                      const monthlyAmt =
                        sp.calculatedSummary?.requiredMonthlySip ||
                        sp.inputs?.monthlyInvestment ||
                        sp.inputs?.initialMonthlyInvestment ||
                        0;
                      return (
                        <button
                          key={sp._id}
                          type="button"
                          onClick={() => toggleLinkSip(sp._id)}
                          className={`px-2.5 py-1 rounded-full text-xs border font-medium transition-colors ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-gray-700 border-gray-300 hover:border-emerald-400'
                          }`}
                        >
                          {sp.name} ({formatINR(monthlyAmt)}/mo)
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </form>

            {savedPlans.length === 0 ? (
              <p className="text-xs text-gray-500 bg-gray-50 p-4 rounded-xl border border-dashed">
                No saved retirement plans yet. Save your active retirement profile above to start tracking progress.
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {savedPlans.map((plan) => {
                  const prog = plan.goalProgress || {};
                  const pct = prog.goalCompletionPct ?? 0;
                  return (
                    <div
                      key={plan._id}
                      className="bg-white border border-gray-200 rounded-xl p-4 space-y-3 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-gray-900">{plan.planName}</h4>
                          <p className="text-xs text-gray-500">
                            Age {plan.currentAge} → Retire {plan.retirementAge} · Life Exp {plan.lifeExpectancy}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            prog.status === 'ahead_or_on_track'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {pct}% Funded
                        </span>
                      </div>

                      <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 100 ? 'bg-emerald-600' : 'bg-orange-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <span className="text-gray-400 block">Target Corpus</span>
                          <strong className="text-orange-700">{formatINR(prog.targetCorpus)}</strong>
                        </div>
                        <div>
                          <span className="text-gray-400 block">Projected</span>
                          <strong className="text-blue-700">{formatINR(prog.projectedCorpus)}</strong>
                        </div>
                        <div>
                          <span className="text-gray-400 block">Additional SIP Needed</span>
                          <strong className="text-emerald-700">
                            {formatINR(prog.additionalMonthlySipNeeded)}/mo
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => onLoadPlan(plan)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          Load Plan
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePlan(plan._id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* 2. Real Indian Mutual Fund Data Explorer */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-gray-800 flex items-center gap-2">
              <Compass className="w-5 h-5 text-blue-600" />
              Explore Verified Mutual Fund Categories for Long-Term Planning
            </h3>
            <p className="text-xs text-gray-500">
              Live schemes synced in your FinAdvise MongoDB catalog (educational exploration only).
            </p>
          </div>
          {onNavigateFunds && (
            <button
              type="button"
              onClick={onNavigateFunds}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
            >
              Open Full Fund Discovery
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3 text-xs">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            Historical mutual fund performance is past data only and is <strong>not guaranteed</strong> to continue in retirement. Your retirement projection uses your manually chosen return rates.
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {MF_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setMfCategory(c.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                mfCategory === c.id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {loadingMf ? (
          <p className="text-xs text-gray-500">Loading verified schemes...</p>
        ) : mfFunds.length === 0 ? (
          <p className="text-xs text-gray-500">
            No schemes currently stored for {mfCategory}. Sync AMFI data from the Mutual Funds page to explore schemes.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {mfFunds.map((f) => (
              <div key={f.schemeCode} className="border border-gray-200 rounded-lg p-3 text-xs space-y-1.5">
                <p className="font-bold text-gray-900 line-clamp-1">{f.schemeName}</p>
                <p className="text-gray-500">
                  {f.canonicalFundHouse || f.fundHouse || 'AMC N/A'} · NAV:{' '}
                  <strong>{f.latestNAV ? `₹${f.latestNAV}` : 'N/A'}</strong>
                </p>
                <div className="flex flex-wrap gap-3 text-[11px]">
                  <span>
                    3Y CAGR:{' '}
                    <strong>
                      {f.returns?.threeYearsCAGR !== null && f.returns?.threeYearsCAGR !== undefined
                        ? `${f.returns.threeYearsCAGR}%`
                        : 'Insufficient Data'}
                    </strong>
                  </span>
                  <span>
                    Risk:{' '}
                    <strong>
                      {f.riskometer || f.riskProfile?.label || 'Estimated'}
                    </strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default RetirementGoalsAndFundsSection;
