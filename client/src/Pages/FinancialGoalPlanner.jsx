import React, { useState, useEffect, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FileBarChart,
  GitCompare,
  Link2,
  Sparkles,
  Plus,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';
import { toast } from 'react-toastify';
import NavBar from '../components/NavBar';
import AuthContext from '../Authorisation/AuthProvider';
import { financialGoalApi } from '../services/financialGoalApi';
import { sipApi } from '../services/sipApi';
import {
  FinancialPageHeader,
  FinancialInsightCard
} from '../components/ui';
import { FINADVISE_TOKENS } from '../theme/designTokens';
import GoalDashboardOverview from '../components/goals/GoalDashboardOverview';
import GoalFormModal from '../components/goals/GoalFormModal';
import GoalDetailsSection from '../components/goals/GoalDetailsSection';
import GoalScenarioSimulator from '../components/goals/GoalScenarioSimulator';
import GoalLinkedSipsSection from '../components/goals/GoalLinkedSipsSection';
import GeminiGoalAdvisorPanel from '../components/goals/GeminiGoalAdvisorPanel';

const TABS = [
  { id: 'dashboard', label: 'Goals Dashboard', icon: LayoutDashboard },
  { id: 'details', label: 'Goal Details & Progress', icon: FileBarChart },
  { id: 'scenarios', label: 'Scenario Simulator', icon: GitCompare },
  { id: 'sips', label: 'Linked SIP Plans', icon: Link2 },
  { id: 'ai', label: 'Gemini AI Advisor', icon: Sparkles }
];

const FinancialGoalPlanner = () => {
  const auth = useContext(AuthContext) || {};
  const isAuthenticated = Boolean(auth.isAuthenticated);
  const navigate = useNavigate();

  const [language, setLanguage] = useState('en');
  const [activeTab, setActiveTab] = useState('dashboard');

  // Goals & Portfolio state
  const [goals, setGoals] = useState([]);
  const [dashboardSummary, setDashboardSummary] = useState(null);
  const [loadingGoals, setLoadingGoals] = useState(false);
  const [statusFilter, setStatusFilter] = useState('active');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [goalsError, setGoalsError] = useState('');

  // Active selected or guest-previewed goal
  const [selectedGoal, setSelectedGoal] = useState(null);
  const [guestEvaluation, setGuestEvaluation] = useState(null);

  // Create / Edit modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [submittingForm, setSubmittingForm] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Progress update state
  const [updatingProgress, setUpdatingProgress] = useState(false);

  // Saved SIP plans for linking
  const [savedSipPlans, setSavedSipPlans] = useState([]);

  // Gemini AI Advisor state
  const [aiInsights, setAiInsights] = useState('');
  const [aiVerifiedContext, setAiVerifiedContext] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const loadPortfolio = useCallback(async () => {
    if (!isAuthenticated) {
      setGoals([]);
      setDashboardSummary(null);
      setSavedSipPlans([]);
      return;
    }
    setLoadingGoals(true);
    setGoalsError('');
    try {
      const [goalsRes, sipRes] = await Promise.all([
        financialGoalApi.getGoals({ status: statusFilter, category: categoryFilter }),
        sipApi.getPlans().catch(() => ({ success: false, plans: [] }))
      ]);

      if (goalsRes?.success && goalsRes.data) {
        const list = goalsRes.data.goals || [];
        setGoals(list);
        setDashboardSummary(goalsRes.data.dashboardSummary || null);

        setSelectedGoal((prev) => {
          if (prev) {
            const refreshed = list.find((g) => g._id === prev._id);
            if (refreshed) return refreshed;
          }
          return list[0] || null;
        });
      }
      if (sipRes?.success) {
        setSavedSipPlans(sipRes.plans || []);
      }
    } catch (err) {
      setGoalsError(err.response?.data?.error || 'Could not load your financial goals.');
    } finally {
      setLoadingGoals(false);
    }
  }, [isAuthenticated, statusFilter, categoryFilter]);

  useEffect(() => {
    loadPortfolio();
  }, [loadPortfolio]);

  const activeEvaluation = selectedGoal ? selectedGoal.evaluation : guestEvaluation;
  const activeGoalInputs = activeEvaluation?.inputs || null;

  const handleOpenCreate = () => {
    setEditingGoal(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (goal) => {
    setEditingGoal(goal);
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (sanitizedPayload) => {
    setSubmittingForm(true);
    try {
      if (!isAuthenticated) {
        // Guest mode: stateless backend calculation preview
        const res = await financialGoalApi.calculate(sanitizedPayload);
        if (res?.success) {
          setGuestEvaluation(res.data);
          setSelectedGoal(null);
          setAiInsights('');
          setAiVerifiedContext(null);
          setIsFormOpen(false);
          setActiveTab('details');
          toast.success('Goal projection calculated by FinAdvise backend engine');
        }
        return;
      }

      if (editingGoal?._id) {
        const res = await financialGoalApi.updateGoal(editingGoal._id, sanitizedPayload);
        if (res?.success && res.data) {
          setSelectedGoal(res.data);
          setIsFormOpen(false);
          setEditingGoal(null);
          setAiInsights('');
          setAiVerifiedContext(null);
          toast.success(`Updated goal "${res.data.goalName}"`);
          await loadPortfolio();
          setActiveTab('details');
        }
      } else {
        const res = await financialGoalApi.createGoal(sanitizedPayload);
        if (res?.success && res.data) {
          setSelectedGoal(res.data);
          setGuestEvaluation(null);
          setIsFormOpen(false);
          setAiInsights('');
          setAiVerifiedContext(null);
          toast.success(`Created goal "${res.data.goalName}"`);
          await loadPortfolio();
          setActiveTab('details');
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not save or calculate goal');
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleSelectGoal = (goal) => {
    setSelectedGoal(goal);
    setGuestEvaluation(null);
    setAiInsights('');
    setAiVerifiedContext(null);
    setAiError('');
    setActiveTab('details');
  };

  const handleStatusChange = async (goal, nextStatus, label) => {
    try {
      const res = await financialGoalApi.updateProgress(goal._id, {
        status: nextStatus,
        note: `Marked ${nextStatus}`
      });
      if (res?.success) {
        toast.success(`${label} "${goal.goalName}"`);
        await loadPortfolio();
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not update goal status');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?._id) return;
    setDeleting(true);
    try {
      await financialGoalApi.deleteGoal(deleteTarget._id);
      toast.success(`Deleted goal "${deleteTarget.goalName}"`);
      if (selectedGoal?._id === deleteTarget._id) {
        setSelectedGoal(null);
        setAiInsights('');
        setAiVerifiedContext(null);
        setAiError('');
      }
      setDeleteTarget(null);
      await loadPortfolio();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to delete goal');
    } finally {
      setDeleting(false);
    }
  };

  const handleUpdateProgress = async (goalId, payload) => {
    setUpdatingProgress(true);
    try {
      const res = await financialGoalApi.updateProgress(goalId, payload);
      if (res?.success && res.data) {
        setSelectedGoal(res.data);
        toast.success('Updated actual savings progress');
        await loadPortfolio();
        return true;
      }
      return false;
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update goal progress');
      return false;
    } finally {
      setUpdatingProgress(false);
    }
  };

  const handleLinkSipPlan = async (goalId, sipPlanId) => {
    try {
      const res = await financialGoalApi.linkSipPlan(goalId, sipPlanId);
      if (res?.success && res.data) {
        setSelectedGoal(res.data);
        setAiInsights('');
        setAiVerifiedContext(null);
        toast.success('Linked SIP plan to financial goal');
        await loadPortfolio();
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to link SIP plan');
    }
  };

  const handleUnlinkSipPlan = async (goalId, sipPlanId) => {
    try {
      const res = await financialGoalApi.unlinkSipPlan(goalId, sipPlanId);
      if (res?.success && res.data) {
        setSelectedGoal(res.data);
        setAiInsights('');
        setAiVerifiedContext(null);
        toast.info('Disconnected SIP plan from financial goal');
        await loadPortfolio();
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to unlink SIP plan');
    }
  };

  const handleCreateSipPlanForGoal = (evaluation) => {
    const p = evaluation?.sipPlannerTransferPayload;
    if (!p) return;

    navigate('/ppf', {
      state: {
        openCalculator: 'sip',
        monthlyInvestment: p.requiredMonthlySip,
        durationYears: p.years,
        annualReturn: p.annualReturn,
        stepUpEnabled: p.stepUpEnabled,
        stepUpType: p.stepUpType,
        stepUpValue: p.stepUpValue,
        goalContext: {
          goalId: selectedGoal?._id || p.goalId || null,
          goalLabel: p.goalName,
          category: p.category,
          todaysCost: p.todaysCost,
          targetCorpus: p.inflationAdjustedTarget,
          existingSavings: p.existingSavings,
          contributionTiming: p.contributionTiming,
          durationMonths: p.durationMonths,
          exactDurationYears: p.exactDurationYears,
          isDurationAdjustedForSip: Boolean(p.isDurationAdjustedForSip),
          durationWarning: p.durationWarning || null,
          isAlreadyCovered: Boolean(p.isAlreadyCovered)
        }
      }
    });
  };

  const handleGenerateAiInsights = async (question = '') => {
    if (!activeGoalInputs) return;
    setAiLoading(true);
    setAiError('');
    try {
      const res = selectedGoal?._id
        ? await financialGoalApi.getSavedGoalAiInsights(selectedGoal._id, question)
        : await financialGoalApi.getAiInsightsStateless(activeGoalInputs, question);

      if (res?.success && res.data) {
        setAiInsights(res.data.insights);
        setAiVerifiedContext(res.data.verifiedContext);
      }
    } catch (err) {
      setAiError(
        err.response?.data?.error || 'Unable to generate Gemini AI goal insights right now.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <>
      <NavBar
        language={language}
        toggleLanguage={() => setLanguage(language === 'en' ? 'hi' : 'en')}
      />

      <div className={FINADVISE_TOKENS.surfaces.pageCanvas}>
        <div className={FINADVISE_TOKENS.surfaces.mainContainer}>
          <FinancialPageHeader
            title="FinAdvise Financial Goal Planner"
            subtitle="Organize life goals, calculate inflation-adjusted targets, compare investment scenarios, connect SIP plans, and review AI insights."
            tooltipText="Compounds today's goal cost at expected annual inflation, grows existing savings separately, and calculates required SIP via the FinAdvise SIP Engine."
            activePlanner="goals"
            badgeLabel={
              isAuthenticated
                ? `${dashboardSummary?.activeGoalsCount ?? 0} Active`
                : 'Guest Preview'
            }
            actions={
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-sm shrink-0"
              >
                <Plus className="w-4 h-4" />
                New Financial Goal
              </button>
            }
          />

          {goalsError && (
            <div
              role="alert"
              className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3.5 text-sm"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{goalsError}</span>
            </div>
          )}

          {/* Segmented Tabs */}
          <div className={FINADVISE_TOKENS.surfaces.tabBar} role="tablist" aria-label="Financial Goal Planner views">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all ${
                    active
                      ? 'bg-white text-emerald-800 shadow-sm border border-emerald-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Views */}
          {activeTab === 'dashboard' && (
            <GoalDashboardOverview
              isAuthenticated={isAuthenticated}
              goals={goals}
              dashboardSummary={dashboardSummary}
              loading={loadingGoals}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              categoryFilter={categoryFilter}
              setCategoryFilter={setCategoryFilter}
              selectedGoalId={selectedGoal?._id}
              onSelectGoal={handleSelectGoal}
              onOpenCreate={handleOpenCreate}
              onEditGoal={handleOpenEdit}
              onArchiveGoal={(g) => handleStatusChange(g, 'archived', 'Archived goal')}
              onCompleteGoal={(g) => handleStatusChange(g, 'completed', 'Completed goal')}
              onReactivateGoal={(g) => handleStatusChange(g, 'active', 'Reactivated goal')}
              onDeleteRequest={(g) => setDeleteTarget(g)}
            />
          )}

          {activeTab === 'details' && (
            <GoalDetailsSection
              goal={selectedGoal}
              evaluation={activeEvaluation}
              isAuthenticated={isAuthenticated}
              onCreateSipPlan={handleCreateSipPlanForGoal}
              onUpdateProgress={handleUpdateProgress}
              updatingProgress={updatingProgress}
              onNavigateFunds={() => navigate('/mutual-funds')}
            />
          )}

          {activeTab === 'scenarios' && (
            <GoalScenarioSimulator
              goalInputs={activeGoalInputs}
              savedGoalId={selectedGoal?._id || null}
            />
          )}

          {activeTab === 'sips' && (
            <GoalLinkedSipsSection
              goal={selectedGoal}
              evaluation={activeEvaluation}
              isAuthenticated={isAuthenticated}
              savedSipPlans={savedSipPlans}
              onLinkSipPlan={handleLinkSipPlan}
              onUnlinkSipPlan={handleUnlinkSipPlan}
              onCreateSipPlan={handleCreateSipPlanForGoal}
            />
          )}

          {activeTab === 'ai' && (
            <GeminiGoalAdvisorPanel
              goalInputs={activeGoalInputs}
              insights={aiInsights}
              verifiedContext={aiVerifiedContext}
              loading={aiLoading}
              error={aiError}
              onGenerateInsights={handleGenerateAiInsights}
            />
          )}

          {/* Compliance Disclaimer */}
          <FinancialInsightCard icon={ShieldCheck} tone="neutral">
            <strong>Educational Planning Notice:</strong> All inflation-adjusted targets, SIP requirements, scenario outcomes, and feasibility calculations are deterministic projections under your chosen assumptions and are not guaranteed investment returns.
          </FinancialInsightCard>
        </div>
      </div>

      {/* Create / Edit Goal Modal */}
      <GoalFormModal
        isOpen={isFormOpen}
        editingGoal={editingGoal}
        submitting={submittingForm}
        isAuthenticated={isAuthenticated}
        onClose={() => {
          setIsFormOpen(false);
          setEditingGoal(null);
        }}
        onSubmit={handleFormSubmit}
      />

      {/* Confirm Delete Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-red-100">
            <h3 className="text-base font-bold text-gray-900">Delete Financial Goal?</h3>
            <p className="text-xs sm:text-sm text-gray-600">
              Are you sure you want to delete <strong>&ldquo;{deleteTarget.goalName}&rdquo;</strong>? Your saved SIP plans will remain intact, but this goal&apos;s progress history will be removed.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default FinancialGoalPlanner;
