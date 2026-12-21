import React, { useState, useEffect, useContext, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid
} from 'recharts';
import {
  User,
  TrendingUp,
  CalendarClock,
  Banknote,
  GitBranch,
  Target,
  Sparkles,
  ArrowRightCircle,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Wallet,
  Calendar
} from 'lucide-react';
import { toast } from 'react-toastify';
import NavBar from '../components/NavBar';
import AuthContext from '../Authorisation/AuthProvider';
import { retirementApi } from '../services/retirementApi';
import { sipApi } from '../services/sipApi';
import { formatINR, formatINRCompact } from '../utils/sipCalculations';
import {
  FinancialPageHeader,
  FinancialMetricCard,
  FinancialChartContainer,
  FinancialInsightCard,
  FinancialEmptyState,
  FinancialLoadingSkeleton,
  FinancialStatusBadge
} from '../components/ui';
import { FINADVISE_TOKENS } from '../theme/designTokens';
import RetirementProfileSection from '../components/retirement/RetirementProfileSection';
import RetirementIncomeAndScenariosSection from '../components/retirement/RetirementIncomeAndScenariosSection';
import RetirementGoalsAndFundsSection from '../components/retirement/RetirementGoalsAndFundsSection';
import GeminiRetirementInsightsPanel from '../components/retirement/GeminiRetirementInsightsPanel';

const TABS = [
  { id: 'profile', label: 'Overview & Profile', icon: User },
  { id: 'requiredSip', label: 'Required SIP', icon: TrendingUp },
  { id: 'ages', label: 'Age Comparison', icon: CalendarClock },
  { id: 'income', label: 'Retirement Income', icon: Banknote },
  { id: 'scenarios', label: 'Scenario Simulator', icon: GitBranch },
  { id: 'goals', label: 'Goals & Mutual Funds', icon: Target },
  { id: 'ai', label: 'Gemini AI Advisor', icon: Sparkles }
];

const PIE_COLORS = ['#2563EB', '#10B981', '#F97316'];

function buildSanitizedProfilePayload(profile) {
  const numOrNull = (v) =>
    v === '' || v === null || v === undefined ? undefined : Number(v);
  const numOrZero = (v) =>
    v === '' || v === null || v === undefined ? 0 : Number(v);

  const cleanBreakdown = {};
  for (const [k, v] of Object.entries(profile.expenseBreakdown || {})) {
    cleanBreakdown[k] = numOrZero(v);
  }

  return {
    currentAge: numOrNull(profile.currentAge),
    retirementAge: numOrNull(profile.retirementAge),
    lifeExpectancy: numOrNull(profile.lifeExpectancy),
    currentMonthlyIncome: numOrZero(profile.currentMonthlyIncome),
    currentMonthlyExpenses: numOrNull(profile.currentMonthlyExpenses),
    lifestylePreset: profile.lifestylePreset,
    expenseBreakdown: cleanBreakdown,
    inflationRate: numOrNull(profile.inflationRate),
    healthcareInflationRate: numOrNull(profile.healthcareInflationRate),
    preRetirementReturn: numOrNull(profile.preRetirementReturn),
    postRetirementReturn: numOrNull(profile.postRetirementReturn),
    contributionTiming: profile.contributionTiming,
    withdrawalTiming: profile.withdrawalTiming,
    stepUpEnabled: Boolean(profile.stepUpEnabled),
    stepUpType: profile.stepUpType,
    stepUpValue: numOrZero(profile.stepUpValue),
    currentMonthlySIPContribution: numOrZero(profile.currentMonthlySIPContribution),
    existingAssets: (profile.existingAssets || []).map((a) => ({
      ...a,
      currentValue: numOrZero(a.currentValue)
    }))
  };
}

const RetirementCalculator = ({ embedded = false, onOpenSipPlanner = null }) => {
  const auth = useContext(AuthContext) || {};
  const isAuthenticated = Boolean(auth.isAuthenticated);
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('profile');
  const [language, setLanguage] = useState('en');

  // Core Retirement Profile state (user-entered personal values start empty — zero hardcoded balances)
  const [profile, setProfile] = useState({
    currentAge: '',
    retirementAge: '',
    lifeExpectancy: '',
    currentMonthlyIncome: '',
    currentMonthlyExpenses: '',
    lifestylePreset: 'comfortable',
    expenseBreakdown: {
      housing: '',
      healthcare: '',
      food: '',
      transportation: '',
      travel: '',
      familyResponsibilities: '',
      insurance: ''
    },
    inflationRate: 6,
    healthcareInflationRate: 8,
    preRetirementReturn: 12,
    postRetirementReturn: 8,
    contributionTiming: 'beginning',
    withdrawalTiming: 'beginning',
    stepUpEnabled: false,
    stepUpType: 'percentage',
    stepUpValue: 10,
    currentMonthlySIPContribution: '',
    existingAssets: []
  });

  // Backend calculation states (only populated after user enters values and clicks Calculate)
  const [hasCalculated, setHasCalculated] = useState(false);
  const [calculation, setCalculation] = useState(null);
  const [calcError, setCalcError] = useState('');
  const [loadingCalc, setLoadingCalc] = useState(false);

  const [ageComparison, setAgeComparison] = useState(null);

  // Post-retirement Withdrawal state (blank until user enters or syncs from calculated plan)
  const [withdrawalInputs, setWithdrawalInputs] = useState({
    startingCorpus: '',
    monthlyWithdrawal: '',
    expectedReturn: 8,
    annualWithdrawalIncrease: 6,
    inflationRate: 6,
    retirementDuration: '',
    retirementAge: '',
    withdrawalTiming: 'beginning'
  });
  const [withdrawalResult, setWithdrawalResult] = useState(null);
  const [withdrawalError, setWithdrawalError] = useState('');

  // Multi-Scenario Simulator state (starts empty until user adds or generates scenarios)
  const [scenarios, setScenarios] = useState([]);
  const [scenarioResult, setScenarioResult] = useState(null);

  // Goals & Linked SIP Plans state
  const [savedPlans, setSavedPlans] = useState([]);
  const [savedSipPlans, setSavedSipPlans] = useState([]);
  const [selectedLinkedSipIds, setSelectedLinkedSipIds] = useState([]);
  const [savingPlan, setSavingPlan] = useState(false);

  // Gemini AI Advisor state
  const [aiInsights, setAiInsights] = useState('');
  const [aiVerifiedContext, setAiVerifiedContext] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const runCalculation = useCallback(
    async (profileOverride = null) => {
      const targetProfile = profileOverride || profile;
      if (
        targetProfile.currentAge === '' ||
        targetProfile.retirementAge === '' ||
        targetProfile.lifeExpectancy === '' ||
        targetProfile.currentMonthlyExpenses === ''
      ) {
        setCalcError(
          'Please enter Current Age, Retirement Age, Life Expectancy, and Current Monthly Expenses.'
        );
        return false;
      }

      const payload = buildSanitizedProfilePayload(targetProfile);
      setLoadingCalc(true);
      setCalcError('');
      try {
        const [calcRes, ageRes] = await Promise.all([
          retirementApi.calculate(payload),
          retirementApi.ageComparison(payload)
        ]);
        if (calcRes?.success) {
          skipNextAutoCalcRef.current = true;
          setCalculation(calcRes.data);
          setHasCalculated(true);
          setWithdrawalInputs({
            startingCorpus: calcRes.data.requiredCorpus,
            monthlyWithdrawal: calcRes.data.futureMonthlyExpense,
            expectedReturn: calcRes.data.inputs.postRetirementReturn,
            annualWithdrawalIncrease: calcRes.data.inputs.inflationRate,
            inflationRate: calcRes.data.inputs.inflationRate,
            retirementDuration: calcRes.data.retirementDuration,
            retirementAge: calcRes.data.inputs.retirementAge,
            withdrawalTiming: calcRes.data.inputs.withdrawalTiming
          });
        }
        if (ageRes?.success) {
          setAgeComparison(ageRes.data);
        }
        return true;
      } catch (err) {
        setCalcError(
          err.response?.data?.error || 'Please check retirement profile inputs'
        );
        setCalculation(null);
        return false;
      } finally {
        setLoadingCalc(false);
      }
    },
    [profile]
  );

  // Track explicit calculations so transitioning hasCalculated false -> true doesn't fire a duplicate API call
  const skipNextAutoCalcRef = useRef(false);

  // Recalculate automatically on edits ONLY after initial explicit calculation
  useEffect(() => {
    if (!hasCalculated) return;
    if (skipNextAutoCalcRef.current) {
      skipNextAutoCalcRef.current = false;
      return;
    }
    if (
      profile.currentAge === '' ||
      profile.retirementAge === '' ||
      profile.lifeExpectancy === '' ||
      profile.currentMonthlyExpenses === ''
    ) {
      return;
    }
    const timer = setTimeout(() => {
      runCalculation(profile);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasCalculated, profile]);

  // 2. Run Post-Retirement Withdrawal Depletion simulation on backend when user inputs are present
  const runWithdrawalSimulation = useCallback(async (inputsToRun = withdrawalInputs) => {
    if (
      inputsToRun.startingCorpus === '' ||
      inputsToRun.monthlyWithdrawal === '' ||
      inputsToRun.retirementDuration === ''
    ) {
      setWithdrawalError(
        'Please enter Starting Corpus, Monthly Withdrawal, and Retirement Duration (or Calculate your retirement plan first).'
      );
      return;
    }
    try {
      const res = await retirementApi.withdrawalPlan({
        ...inputsToRun,
        startingCorpus: Number(inputsToRun.startingCorpus),
        monthlyWithdrawal: Number(inputsToRun.monthlyWithdrawal),
        expectedReturn: Number(inputsToRun.expectedReturn),
        annualWithdrawalIncrease: Number(inputsToRun.annualWithdrawalIncrease),
        inflationRate: Number(inputsToRun.inflationRate),
        retirementDuration: Number(inputsToRun.retirementDuration),
        retirementAge: Number(inputsToRun.retirementAge || profile.retirementAge || 60)
      });
      if (res?.success) {
        setWithdrawalResult(res.data);
        setWithdrawalError('');
      }
    } catch (err) {
      setWithdrawalError(err.response?.data?.error || 'Invalid withdrawal parameters');
    }
  }, [withdrawalInputs, profile.retirementAge]);

  // 3. Run Scenario Simulator explicitly or when scenarios list has items and profile is calculated
  const runScenarioSimulation = useCallback(
    async (scenariosList = scenarios) => {
      if (!Array.isArray(scenariosList) || scenariosList.length === 0) {
        setScenarioResult(null);
        return;
      }
      if (
        profile.currentAge === '' ||
        profile.lifeExpectancy === '' ||
        profile.currentMonthlyExpenses === ''
      ) {
        return;
      }
      try {
        const res = await retirementApi.compareScenarios({
          baseProfile: buildSanitizedProfilePayload(profile),
          scenarios: scenariosList
        });
        if (res?.success) {
          setScenarioResult(res.data);
        }
      } catch {
        // Ignore transient invalid intermediate inputs
      }
    },
    [profile, scenarios]
  );

  useEffect(() => {
    if (!hasCalculated || scenarios.length === 0) return;
    const timer = setTimeout(() => {
      runScenarioSimulation(scenarios);
    }, 250);
    return () => clearTimeout(timer);
  }, [hasCalculated, scenarios, runScenarioSimulation]);

  // 4. Load User Saved Retirement Plans + SIP Plans when authenticated
  const fetchUserGoalData = useCallback(async () => {
    if (!isAuthenticated) {
      setSavedPlans([]);
      setSavedSipPlans([]);
      return;
    }
    try {
      const [retRes, sipRes] = await Promise.all([
        retirementApi.getPlans(),
        sipApi.getPlans()
      ]);
      if (retRes?.success) setSavedPlans(retRes.data || []);
      if (sipRes?.success) setSavedSipPlans(sipRes.plans || []);
    } catch {
      // Quiet fallback so unauthenticated/transient state does not crash page
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchUserGoalData();
  }, [fetchUserGoalData]);

  // Transfer calculated retirement SIP into existing SIP Calculator
  const handleCreateRetirementSipPlan = () => {
    if (!calculation?.sipPlannerTransferPayload) return;
    const payload = calculation.sipPlannerTransferPayload;

    if (typeof onOpenSipPlanner === 'function') {
      onOpenSipPlanner(payload);
      toast.success('Transferred retirement SIP target to SIP Planner');
      return;
    }

    navigate('/ppf', {
      state: {
        openCalculator: 'sip',
        monthlyInvestment: payload.monthlyInvestment,
        durationYears: payload.years,
        annualReturn: payload.annualReturn,
        stepUpEnabled: payload.stepUpEnabled,
        stepUpType: payload.stepUpType,
        stepUpValue: payload.stepUpValue,
        goalContext: {
          goalLabel: payload.goalLabel,
          targetCorpus: payload.targetCorpus,
          existingSavings: payload.existingSavings
        }
      }
    });
  };

  const handleSyncWithdrawalFromTarget = () => {
    if (!calculation) return;
    const nextInputs = {
      startingCorpus: calculation.requiredCorpus,
      monthlyWithdrawal: calculation.futureMonthlyExpense,
      expectedReturn: calculation.inputs.postRetirementReturn,
      annualWithdrawalIncrease: calculation.inputs.inflationRate,
      inflationRate: calculation.inputs.inflationRate,
      retirementDuration: calculation.retirementDuration,
      retirementAge: calculation.inputs.retirementAge,
      withdrawalTiming: calculation.inputs.withdrawalTiming
    };
    setWithdrawalInputs(nextInputs);
    runWithdrawalSimulation(nextInputs);
    toast.info('Synced withdrawal simulator with your target retirement corpus');
  };

  const handleSavePlan = async ({ planName, notes, linkedSipPlanIds }) => {
    if (calcError || !calculation) {
      toast.error(calcError || 'Fix validation errors before saving');
      return false;
    }
    setSavingPlan(true);
    try {
      const res = await retirementApi.createPlan({
        ...buildSanitizedProfilePayload(profile),
        planName,
        notes,
        linkedSipPlanIds
      });
      if (res.success) {
        toast.success(`Saved retirement plan "${planName}"`);
        await fetchUserGoalData();
        return true;
      }
      return false;
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not save retirement plan');
      return false;
    } finally {
      setSavingPlan(false);
    }
  };

  const handleLoadPlan = (plan) => {
    const loadedProfile = {
      currentAge: plan.currentAge,
      retirementAge: plan.retirementAge,
      lifeExpectancy: plan.lifeExpectancy,
      currentMonthlyIncome: plan.currentMonthlyIncome ?? '',
      currentMonthlyExpenses: plan.currentMonthlyExpenses,
      lifestylePreset: plan.lifestylePreset || 'comfortable',
      expenseBreakdown: plan.expenseBreakdown || {
        housing: '',
        healthcare: '',
        food: '',
        transportation: '',
        travel: '',
        familyResponsibilities: '',
        insurance: ''
      },
      inflationRate: plan.inflationRate,
      healthcareInflationRate: plan.healthcareInflationRate ?? 8,
      preRetirementReturn: plan.preRetirementReturn,
      postRetirementReturn: plan.postRetirementReturn,
      contributionTiming: plan.contributionTiming || 'beginning',
      withdrawalTiming: plan.withdrawalTiming || 'beginning',
      stepUpEnabled: Boolean(plan.stepUpEnabled),
      stepUpType: plan.stepUpType || 'percentage',
      stepUpValue: plan.stepUpValue ?? 10,
      currentMonthlySIPContribution: plan.currentMonthlySIPContribution ?? '',
      existingAssets: plan.existingAssets || []
    };
    setProfile(loadedProfile);
    setSelectedLinkedSipIds(
      (plan.linkedSipPlanIds || []).map((id) => String(id))
    );
    setActiveTab('profile');
    runCalculation(loadedProfile);
    toast.info(`Loaded plan "${plan.planName}"`);
  };

  const handleDeletePlan = async (planId) => {
    try {
      await retirementApi.deletePlan(planId);
      setSavedPlans((prev) => prev.filter((p) => p._id !== planId));
      toast.success('Deleted retirement plan');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to delete retirement plan');
    }
  };

  const handleGenerateAiInsights = async (question = '') => {
    if (calcError || !calculation) {
      toast.error(calcError || 'Fix validation errors before asking Gemini AI');
      return;
    }
    setAiLoading(true);
    setAiError('');
    try {
      const res = await retirementApi.getAiInsights({
        profileInputs: {
          ...buildSanitizedProfilePayload(profile),
          ...(withdrawalInputs.startingCorpus !== ''
            ? { withdrawalStartingCorpus: Number(withdrawalInputs.startingCorpus) }
            : {}),
          ...(withdrawalInputs.monthlyWithdrawal !== ''
            ? { withdrawalMonthlyAmount: Number(withdrawalInputs.monthlyWithdrawal) }
            : {})
        },
        question
      });
      if (res.success && res.data) {
        setAiInsights(res.data.insights);
        setAiVerifiedContext(res.data.verifiedContext);
      }
    } catch (err) {
      setAiError(err.response?.data?.error || 'Unable to generate AI retirement insights right now');
    } finally {
      setAiLoading(false);
    }
  };

  const fundingPieData = calculation
    ? [
        { name: 'Existing Assets (FV)', value: calculation.futureValueOfExistingAssets },
        {
          name: 'SIP Contributions Required',
          value: calculation.totalSipInvestmentRequired
        },
        {
          name: 'Estimated SIP Compounding',
          value: Math.max(
            0,
            calculation.projectedCorpusAtRequiredSip -
              calculation.futureValueOfExistingAssets -
              calculation.totalSipInvestmentRequired
          )
        }
      ].filter((d) => d.value > 0)
    : [];

  return (
    <>
      {!embedded && (
        <NavBar
          language={language}
          toggleLanguage={() => setLanguage(language === 'en' ? 'hi' : 'en')}
        />
      )}

      <div
        className={
          embedded
            ? FINADVISE_TOKENS.surfaces.pageCanvasEmbedded
            : FINADVISE_TOKENS.surfaces.pageCanvas
        }
      >
        <div className={FINADVISE_TOKENS.surfaces.mainContainer}>
          <FinancialPageHeader
            title="FinAdvise Retirement Planner"
            subtitle="Plan your inflation-adjusted retirement corpus, required SIP roadmap, retirement age trade-offs, and post-retirement withdrawal longevity."
            tooltipText="Calculates present value of inflation-adjusted retirement withdrawals using deterministic annuity math. Market returns and inflation are planning assumptions."
            activePlanner="retirement"
            badgeLabel={calculation ? `${calculation.yearsToRetirement} Yrs to Retire` : 'Enter Profile'}
            actions={
              calculation && !calcError ? (
                <button
                  type="button"
                  onClick={handleCreateRetirementSipPlan}
                  className="inline-flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition-colors shrink-0"
                >
                  <ArrowRightCircle className="w-4 h-4" />
                  Create Retirement SIP Plan
                </button>
              ) : null
            }
          />

          {/* Global Validation Banner */}
          {calcError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm font-medium"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{calcError}</span>
            </div>
          )}

          {/* Overview KPI Grid: Concise Entered Profile Strip + 4 Hero Outputs */}
          {calculation && !calcError && (
            <div className="space-y-3">
              {/* Compact User Profile Snapshot Strip (Inputs) */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200/90 rounded-xl px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <strong>Profile:</strong> Age {calculation.inputs.currentAge} →{' '}
                    {calculation.inputs.retirementAge} ({calculation.yearsToRetirement} yrs left)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <strong>Post-Retirement:</strong> {calculation.retirementDuration} yrs (to age{' '}
                    {calculation.inputs.lifeExpectancy})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <strong>Existing Assets:</strong>{' '}
                    <span className="tabular-nums font-semibold">
                      {formatINRCompact(calculation.totalExistingAssets)}
                    </span>{' '}
                    (FV {formatINRCompact(calculation.futureValueOfExistingAssets)})
                  </span>
                </div>
                <FinancialStatusBadge
                  status={
                    withdrawalResult
                      ? withdrawalResult.lastsThroughDuration
                        ? 'success'
                        : 'warning'
                      : 'neutral'
                  }
                  label={
                    withdrawalResult
                      ? withdrawalResult.lastsThroughDuration
                        ? `Sustains Age ${withdrawalResult.lifeExpectancyAge}+ (${calculation.realPostRetirementReturn}% real)`
                        : `Depletes Age ${withdrawalResult.estimatedExhaustionAge}`
                      : `Real Return: ${calculation.realPostRetirementReturn}% p.a.`
                  }
                />
              </div>

              {/* 4 Hero Calculated Outputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                <FinancialMetricCard
                  label="Target Corpus"
                  value={formatINRCompact(calculation.requiredCorpus)}
                  testId="retirement-target-corpus"
                  badge="Calculated"
                  tone="warning"
                  hero
                  tooltipText="Total corpus needed at retirement age to fund inflation-escalated withdrawals through life expectancy."
                  subtext={formatINR(calculation.requiredCorpus)}
                />
                <FinancialMetricCard
                  label="Required Monthly SIP"
                  value={formatINR(calculation.requiredMonthlySIP)}
                  testId="retirement-required-sip"
                  badge="Calculated"
                  tone="primary"
                  hero
                  subtext={
                    calculation.inputs.stepUpEnabled
                      ? `With ${calculation.stepUpBenchmarkRate}% step-up`
                      : 'Flat monthly SIP needed'
                  }
                />
                <FinancialMetricCard
                  label="Projected (Current Plan)"
                  value={formatINRCompact(calculation.currentProjectedCorpus)}
                  badge="Projected"
                  tone={calculation.corpusSurplusOrShortfall >= 0 ? 'info' : 'danger'}
                  subtext={`${
                    calculation.corpusSurplusOrShortfall >= 0 ? 'Surplus ' : 'Shortfall '
                  }${formatINRCompact(Math.abs(calculation.corpusSurplusOrShortfall))}`}
                />
                <FinancialMetricCard
                  label="Retirement Income / mo"
                  value={formatINR(calculation.futureMonthlyExpense)}
                  badge="Inflated Need"
                  tone="accent"
                  subtext={`At age ${calculation.inputs.retirementAge} (${calculation.inputs.inflationRate}% inf)`}
                />
              </div>
            </div>
          )}

          {/* Segmented Navigation Tabs */}
          <div className={FINADVISE_TOKENS.surfaces.tabBar} role="tablist" aria-label="Retirement planner sections">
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

          {loadingCalc && !calculation && <FinancialLoadingSkeleton variant="cards" count={4} />}

          {/* TAB 1: Profile & Corpus Calculator */}
          {activeTab === 'profile' && (
            <RetirementProfileSection
              profile={profile}
              setProfile={setProfile}
              calculation={calculation}
              calcError={calcError}
              loadingCalc={loadingCalc}
              onCalculate={() => runCalculation(profile)}
            />
          )}

          {/* TAB 2: Required Monthly Investment & SIP Planner Integration */}
          {activeTab === 'requiredSip' && !calculation && (
            <FinancialEmptyState
              icon={TrendingUp}
              title="Calculate Your Profile First"
              description="Enter your profile details on the Overview & Profile tab and click Calculate Retirement Plan to view your Required Monthly SIP."
              actionLabel="Go to Profile"
              onAction={() => setActiveTab('profile')}
            />
          )}
          {activeTab === 'requiredSip' && calculation && !calcError && (
            <div className="space-y-6">
              <div className="bg-gradient-to-r from-blue-50 via-white to-emerald-50 border border-blue-200 rounded-xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">
                      Monthly Investment Roadmap (Powered by FinAdvise SIP Engine)
                    </h3>
                    <p className="text-xs sm:text-sm text-gray-600 mt-1">
                      Target Corpus: <strong>{formatINR(calculation.requiredCorpus)}</strong> · Less Existing Assets FV:{' '}
                      <strong>{formatINR(calculation.futureValueOfExistingAssets)}</strong> = Remaining Gap:{' '}
                      <strong className="text-orange-700">{formatINR(calculation.remainingCorpusGap)}</strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleCreateRetirementSipPlan}
                    className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-sm transition-colors shrink-0"
                  >
                    <ArrowRightCircle className="w-4 h-4" />
                    Create Retirement SIP Plan
                  </button>
                </div>

                {/* Toggle Step-Up inside Required SIP */}
                <div className="flex flex-wrap items-center gap-4 bg-white p-3.5 rounded-xl border border-gray-200 text-xs sm:text-sm">
                  <label className="inline-flex items-center gap-2 font-semibold text-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(profile.stepUpEnabled)}
                      onChange={(e) =>
                        setProfile((prev) => ({ ...prev, stepUpEnabled: e.target.checked }))
                      }
                      className="accent-orange-600 w-4 h-4"
                    />
                    <span>Use Annual Step-Up SIP</span>
                  </label>

                  {profile.stepUpEnabled && (
                    <div className="flex items-center gap-2">
                      <select
                        value={profile.stepUpType}
                        onChange={(e) =>
                          setProfile((prev) => ({ ...prev, stepUpType: e.target.value }))
                        }
                        className="px-2.5 py-1 border rounded-lg text-xs bg-white font-semibold"
                      >
                        <option value="percentage">Annual % Increase</option>
                        <option value="fixed">Fixed ₹ Increase / yr</option>
                      </select>
                      <input
                        type="number"
                        value={profile.stepUpValue}
                        onChange={(e) =>
                          setProfile((prev) => ({ ...prev, stepUpValue: e.target.value }))
                        }
                        className="w-24 px-2.5 py-1 border rounded-lg text-xs font-semibold text-orange-700"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <FinancialMetricCard
                    label="Required Flat SIP / mo"
                    value={formatINR(calculation.requiredRegularMonthlySIP)}
                    tone="info"
                    badge="Flat"
                  />
                  <FinancialMetricCard
                    label={`Step-Up Initial SIP (${calculation.stepUpBenchmarkRate}${calculation.stepUpBenchmarkType === 'fixed' ? ' ₹' : '%'} / yr)`}
                    value={formatINR(calculation.requiredStepUpInitialSIP)}
                    tone="primary"
                    badge="Step-Up"
                  />
                  <FinancialMetricCard
                    label="Total SIP Contributions"
                    value={formatINRCompact(calculation.totalSipInvestmentRequired)}
                    tone="neutral"
                    subtext={formatINR(calculation.totalSipInvestmentRequired)}
                  />
                  <FinancialMetricCard
                    label="Estimated Investment Growth"
                    value={formatINRCompact(calculation.estimatedInvestmentGrowth)}
                    tone="accent"
                    subtext={formatINR(calculation.estimatedInvestmentGrowth)}
                  />
                </div>
              </div>

              {calculation.isAlreadyCoveredByExistingAssets && (
                <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-4 text-sm font-semibold">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>
                    Your existing retirement assets alone are projected to grow to{' '}
                    {formatINR(calculation.futureValueOfExistingAssets)}, exceeding your target corpus!
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <FinancialChartContainer
                  title="Investment vs. Estimated Growth Composition"
                  subtitle="Share of retirement corpus funded by existing assets, SIP principal, and returns"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={fundingPieData}
                        dataKey="value"
                        innerRadius="45%"
                        outerRadius="72%"
                        paddingAngle={4}
                      >
                        {fundingPieData.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => formatINR(val)}
                        contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                      />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </FinancialChartContainer>

                <FinancialChartContainer
                  title="Year-by-Year Invested Capital vs Corpus Growth"
                  subtitle="Cumulative invested principal compared against projected accumulation value"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={calculation.accumulationSchedule}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={FINADVISE_TOKENS.charts.gridStroke}
                      />
                      <XAxis dataKey="ageLabel" tick={FINADVISE_TOKENS.charts.axisTick} minTickGap={24} />
                      <YAxis
                        width={78}
                        tickFormatter={formatINRCompact}
                        tick={FINADVISE_TOKENS.charts.axisTick}
                      />
                      <Tooltip
                        formatter={(val) => formatINR(val)}
                        contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                      />
                      <Legend />
                      <Bar
                        dataKey="totalInvestedOnRequiredPlan"
                        fill={FINADVISE_TOKENS.charts.invested}
                        name="Total Invested"
                      />
                      <Bar
                        dataKey="projectedCorpusOnRequiredPlan"
                        fill={FINADVISE_TOKENS.charts.returns}
                        name="Projected Value"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </FinancialChartContainer>
              </div>
            </div>
          )}

          {/* TABS 3, 4, 5 */}
          {(activeTab === 'ages' || activeTab === 'income' || activeTab === 'scenarios') && (
            <RetirementIncomeAndScenariosSection
              mode={activeTab}
              ageComparison={ageComparison}
              withdrawalInputs={withdrawalInputs}
              setWithdrawalInputs={setWithdrawalInputs}
              withdrawalResult={withdrawalResult}
              withdrawalError={withdrawalError}
              onSimulateWithdrawal={() => runWithdrawalSimulation(withdrawalInputs)}
              scenarios={scenarios}
              setScenarios={setScenarios}
              scenarioResult={scenarioResult}
              onCompareScenarios={() => runScenarioSimulation(scenarios)}
              hasCalculatedProfile={Boolean(calculation)}
              onSyncWithdrawalCorpusFromTarget={handleSyncWithdrawalFromTarget}
            />
          )}

          {/* TAB 6: Goals & Mutual Funds */}
          {activeTab === 'goals' && (
            <RetirementGoalsAndFundsSection
              isAuthenticated={isAuthenticated}
              savedPlans={savedPlans}
              savedSipPlans={savedSipPlans}
              savingPlan={savingPlan}
              selectedLinkedSipIds={selectedLinkedSipIds}
              setSelectedLinkedSipIds={setSelectedLinkedSipIds}
              onSavePlan={handleSavePlan}
              onLoadPlan={handleLoadPlan}
              onDeletePlan={handleDeletePlan}
              onNavigateFunds={() => navigate('/mutual-funds')}
            />
          )}

          {/* TAB 7: Gemini AI Retirement Advisor */}
          {activeTab === 'ai' && (
            <GeminiRetirementInsightsPanel
              insights={aiInsights}
              verifiedContext={aiVerifiedContext}
              loading={aiLoading}
              error={aiError}
              canGenerate={!calcError && Boolean(calculation)}
              validationError={calcError}
              onGenerateInsights={handleGenerateAiInsights}
            />
          )}

          {/* Bottom Compliance & Assumptions Notice */}
          <FinancialInsightCard icon={ShieldCheck} tone="neutral">
            <strong>Educational Planning Notice:</strong> All retirement corpus, required SIP, withdrawal, and scenario calculations are deterministic projections using your selected assumptions and entered asset balances. Returns and inflation rates are not guaranteed.
          </FinancialInsightCard>
        </div>
      </div>
    </>
  );
};

export default RetirementCalculator;
