import React, { useState, useEffect, useMemo, useContext } from "react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid
} from "recharts";
import {
  Calculator,
  TrendingUp,
  Target,
  Flame,
  GitCompare,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Info,
  BookmarkPlus,
  AlertCircle,
  Compass,
  IndianRupee,
  CalendarClock,
  Percent,
  X
} from "lucide-react";
import {
  FinancialPageHeader,
  FinancialMetricCard,
  FinancialChartContainer,
  FinancialTooltip,
  FinancialStatusBadge
} from "../components/ui";
import { FINADVISE_TOKENS } from "../theme/designTokens";
import { toast } from "react-toastify";
import NavBar from "../components/NavBar";
import AuthContext from "../Authorisation/AuthProvider";
import { sipApi } from "../services/sipApi";
import {
  calculateRegularSIP,
  calculateStepUpSIP,
  calculateTargetSIP,
  calculateInflationAdjustedGoal,
  formatINR,
  formatINRCompact
} from "../utils/sipCalculations";
import {
  validateRegularInputs,
  validateStepUpInputs,
  validateTargetInputs,
  validateInflationInputs
} from "../utils/sipValidation";
import ScenarioComparisonSection from "../components/sip/ScenarioComparisonSection";
import GoalPlannerSection from "../components/sip/GoalPlannerSection";
import SavedSipPlansSection from "../components/sip/SavedSipPlansSection";
import GeminiSipInsightsPanel from "../components/sip/GeminiSipInsightsPanel";
import MutualFundDiscovery from "./MutualFundDiscovery";

const TABS = [
  { id: "calculator", label: "SIP Calculator", icon: Calculator },
  { id: "stepup", label: "Step-Up SIP", icon: TrendingUp },
  { id: "target", label: "Target SIP", icon: Target },
  { id: "inflation", label: "Inflation Goal", icon: Flame },
  { id: "compare", label: "Compare Scenarios", icon: GitCompare },
  { id: "saved", label: "Saved Plans", icon: Bookmark },
  { id: "discover", label: "Discover Funds", icon: Compass }
];

const SIPCalculator = ({
  initialFundContext = null,
  initialMonthlyInvestment = null,
  initialDurationYears = null,
  initialReturnRate = null,
  initialStepUpEnabled = false,
  initialStepUpType = "percentage",
  initialStepUpValue = 10,
  initialGoalContext = null
}) => {
  const auth = useContext(AuthContext) || {};
  const isAuthenticated = Boolean(auth.isAuthenticated);

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState("calculator");
  const [lastPlannerMode, setLastPlannerMode] = useState(
    initialStepUpEnabled ? "stepup" : "regular"
  );
  const [language, setLanguage] = useState("en");
  const [growthChartType, setGrowthChartType] = useState("line");
  const [showStepUpSchedule, setShowStepUpSchedule] = useState(false);
  const [attachedFundContext, setAttachedFundContext] = useState(initialFundContext);
  const [linkedGoalContext, setLinkedGoalContext] = useState(initialGoalContext);

  // Core SIP inputs (preserving exact defaults: ₹5,000, 10 yrs, 12% => ₹11,61,695)
  const [monthlyInvestment, setMonthlyInvestment] = useState(
    initialMonthlyInvestment ?? 5000
  );
  const [timePeriod, setTimePeriod] = useState(initialDurationYears || 10);
  const [expectedReturn, setExpectedReturn] = useState(initialReturnRate ?? 12);
  const [contributionTiming, setContributionTiming] = useState(
    initialGoalContext?.contributionTiming || "beginning"
  );

  // Step-up SIP controls
  const [stepUpEnabled, setStepUpEnabled] = useState(Boolean(initialStepUpEnabled));
  const [stepUpType, setStepUpType] = useState(initialStepUpType || "percentage");
  const [stepUpValue, setStepUpValue] = useState(initialStepUpValue ?? 10);

  // Target-based SIP inputs
  const [targetInputs, setTargetInputs] = useState({
    targetCorpus: initialGoalContext?.targetCorpus || 2500000,
    years: initialDurationYears || 10,
    annualReturn: initialReturnRate ?? 12,
    existingSavings: initialGoalContext?.existingSavings || 0
  });

  // Inflation-adjusted Goal inputs
  const [inflationInputs, setInflationInputs] = useState({
    currentGoalCost: 1500000,
    expectedInflation: 6,
    years: 10,
    expectedReturn: 12,
    existingSavings: 0
  });

  // Scenario Comparison state
  const [comparisonScenarios, setComparisonScenarios] = useState([]);

  // Saved Plans state (MongoDB)
  const [savedPlans, setSavedPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [comparingPlans, setComparingPlans] = useState(false);
  const [comparedPlansData, setComparedPlansData] = useState(null);

  // Gemini AI Insights state
  const [aiInsights, setAiInsights] = useState("");
  const [aiValidatedMetrics, setAiValidatedMetrics] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");

  // Effective step-up mode (active either on Step-Up tab or when Step-Up toggle is enabled)
  const isStepUpActive = activeTab === "stepup" || stepUpEnabled;

  // Shared validation before any calculation runs
  const sipValidation = useMemo(() => {
    if (isStepUpActive) {
      return validateStepUpInputs({
        initialMonthlyInvestment: monthlyInvestment,
        annualReturn: expectedReturn,
        years: timePeriod,
        stepUpType,
        stepUpValue,
        contributionTiming
      });
    }
    return validateRegularInputs({
      monthlyInvestment,
      annualReturn: expectedReturn,
      years: timePeriod,
      contributionTiming
    });
  }, [
    isStepUpActive,
    monthlyInvestment,
    expectedReturn,
    timePeriod,
    stepUpType,
    stepUpValue,
    contributionTiming
  ]);

  const sipCalculationState = useMemo(() => {
    if (!sipValidation.valid) {
      return { result: null, error: sipValidation.message };
    }
    try {
      const result = isStepUpActive
        ? calculateStepUpSIP(sipValidation.sanitized)
        : calculateRegularSIP(sipValidation.sanitized);
      return { result, error: "" };
    } catch (err) {
      return { result: null, error: err.message };
    }
  }, [sipValidation, isStepUpActive]);

  const activeSipResult = sipCalculationState.result;
  const activeSipError = sipCalculationState.error;
  const isSipValid = Boolean(activeSipResult) && !activeSipError;

  const targetValidation = useMemo(
    () => validateTargetInputs({ ...targetInputs, contributionTiming }),
    [targetInputs, contributionTiming]
  );

  const targetCalculationState = useMemo(() => {
    if (!targetValidation.valid) {
      return { result: null, error: targetValidation.message };
    }
    try {
      return { result: calculateTargetSIP(targetValidation.sanitized), error: "" };
    } catch (err) {
      return { result: null, error: err.message };
    }
  }, [targetValidation]);

  const inflationValidation = useMemo(
    () => validateInflationInputs({ ...inflationInputs, contributionTiming }),
    [inflationInputs, contributionTiming]
  );

  const inflationCalculationState = useMemo(() => {
    if (!inflationValidation.valid) {
      return { result: null, error: inflationValidation.message };
    }
    try {
      return {
        result: calculateInflationAdjustedGoal(inflationValidation.sanitized),
        error: ""
      };
    } catch (err) {
      return { result: null, error: err.message };
    }
  }, [inflationValidation]);

  // Determine the active planner mode & validation status even when on Saved/Compare tab
  const currentPlannerMode =
    activeTab === "target"
      ? "target"
      : activeTab === "inflation"
        ? "inflation"
        : activeTab === "stepup" || (activeTab === "calculator" && stepUpEnabled)
          ? "stepup"
          : activeTab === "calculator"
            ? "regular"
            : lastPlannerMode;

  const currentModeValidation = useMemo(() => {
    if (currentPlannerMode === "target") {
      return {
        valid: !targetCalculationState.error && Boolean(targetCalculationState.result),
        message: targetCalculationState.error || targetValidation.message
      };
    }
    if (currentPlannerMode === "inflation") {
      return {
        valid: !inflationCalculationState.error && Boolean(inflationCalculationState.result),
        message: inflationCalculationState.error || inflationValidation.message
      };
    }
    return {
      valid: isSipValid,
      message: activeSipError
    };
  }, [
    currentPlannerMode,
    targetCalculationState,
    targetValidation.message,
    inflationCalculationState,
    inflationValidation.message,
    isSipValid,
    activeSipError
  ]);

  // Load saved plans only when authenticated (never fire 401 for guest visitors)
  useEffect(() => {
    if (!isAuthenticated) {
      setSavedPlans([]);
      setComparedPlansData(null);
      return;
    }

    let isMounted = true;
    const fetchPlans = async () => {
      setLoadingPlans(true);
      try {
        const res = await sipApi.getPlans();
        if (isMounted && res.success) {
          setSavedPlans(res.plans || []);
        }
      } catch (err) {
        if (isMounted) {
          toast.error(err.response?.data?.error || "Could not load saved SIP plans");
        }
      } finally {
        if (isMounted) setLoadingPlans(false);
      }
    };

    fetchPlans();
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  // Scenario Comparison Handlers
  const addComparisonScenario = () => {
    if (!isSipValid) {
      toast.error(activeSipError || "Fix invalid SIP inputs before adding scenario");
      return;
    }
    const sanitized = sipValidation.sanitized;
    const monthly = isStepUpActive
      ? sanitized.initialMonthlyInvestment
      : sanitized.monthlyInvestment;

    const labelBase = isStepUpActive
      ? `Step-Up (${stepUpType === "fixed" ? `+${formatINR(sanitized.stepUpValue)}` : `+${sanitized.stepUpValue}%`})`
      : `Scenario ${comparisonScenarios.length + 1}`;

    const newScenario = {
      id: Date.now(),
      label: labelBase,
      monthlyInvestment: monthly,
      period: sanitized.years,
      expectedReturn: sanitized.annualReturn,
      contributionTiming: sanitized.contributionTiming,
      stepUpType: isStepUpActive ? sanitized.stepUpType : "percentage",
      stepUpValue: isStepUpActive ? sanitized.stepUpValue : 0,
      maturityValue: activeSipResult.maturityValue,
      totalInterest: activeSipResult.totalInterest
    };
    setComparisonScenarios((prev) => [...prev, newScenario]);
  };

  const addCustomScenario = (scenario) => {
    setComparisonScenarios((prev) => [
      ...prev,
      { ...scenario, id: Date.now() + Math.random() }
    ]);
  };

  const updateComparisonScenario = (id, updatedFields) => {
    setComparisonScenarios((prev) =>
      prev.map((sc) => (sc.id === id ? { ...sc, ...updatedFields } : sc))
    );
  };

  const removeComparisonScenario = (id) => {
    setComparisonScenarios((prev) => prev.filter((sc) => sc.id !== id));
  };

  const applyScenarioToCalculator = (scenario) => {
    setMonthlyInvestment(scenario.monthlyInvestment);
    setTimePeriod(scenario.period);
    setExpectedReturn(scenario.expectedReturn);
    setContributionTiming(scenario.contributionTiming || "beginning");
    if (scenario.stepUpValue > 0) {
      setStepUpEnabled(true);
      setStepUpType(scenario.stepUpType === "fixed" ? "fixed" : "percentage");
      setStepUpValue(scenario.stepUpValue);
      setLastPlannerMode("stepup");
    } else {
      setStepUpEnabled(false);
      setLastPlannerMode("regular");
    }
    setActiveTab("calculator");
    toast.info(`Loaded "${scenario.label}" into calculator`);
  };

  // Active mode & payload builder for Saved Plans & Gemini AI
  const getActivePlanPayload = () => {
    if (currentPlannerMode === "target") {
      return {
        planType: "target",
        inputs: {
          ...targetValidation.sanitized,
          contributionTiming
        }
      };
    }
    if (currentPlannerMode === "inflation") {
      return {
        planType: "inflation",
        inputs: {
          ...inflationValidation.sanitized,
          contributionTiming
        }
      };
    }
    if (currentPlannerMode === "stepup") {
      return {
        planType: "stepup",
        inputs: {
          ...sipValidation.sanitized,
          monthlyInvestment: sipValidation.sanitized?.initialMonthlyInvestment
        }
      };
    }
    return {
      planType: "regular",
      inputs: {
        ...sipValidation.sanitized
      }
    };
  };

  // Saved Plans Handlers
  const handleSavePlan = async ({ name, notes }) => {
    if (!isAuthenticated) {
      toast.info("Please login to save SIP plans");
      setActiveTab("saved");
      return false;
    }
    if (!currentModeValidation.valid) {
      toast.error(currentModeValidation.message || "Fix invalid inputs before saving");
      return false;
    }
    setSavingPlan(true);
    try {
      const payload = getActivePlanPayload();
      const res = await sipApi.createPlan({
        name,
        notes,
        ...payload,
        ...(linkedGoalContext?.goalId ? { linkedGoalId: linkedGoalContext.goalId } : {})
      });
      if (res.success && res.plan) {
        setSavedPlans((prev) => [res.plan, ...prev]);
        toast.success(`Saved plan "${res.plan.name}"`);
        return true;
      }
      return false;
    } catch (err) {
      toast.error(err.response?.data?.error || "Failed to save SIP plan");
      return false;
    } finally {
      setSavingPlan(false);
    }
  };

  const handleUpdateSavedPlan = async (planId, updates) => {
    try {
      const res = await sipApi.updatePlan(planId, updates);
      if (res.success && res.plan) {
        setSavedPlans((prev) =>
          prev.map((p) => (p._id === planId ? res.plan : p))
        );
        toast.success("Plan updated");
      }
    } catch (err) {
      toast.error(err.response?.data?.error || "Failed to update SIP plan");
    }
  };

  const handleDeleteSavedPlan = async (planId) => {
    try {
      const res = await sipApi.deletePlan(planId);
      if (res.success) {
        setSavedPlans((prev) => prev.filter((p) => p._id !== planId));
        setComparedPlansData(null);
        toast.success("Plan deleted");
      }
    } catch (err) {
      toast.error(err.response?.data?.error || "Failed to delete SIP plan");
    }
  };

  const handleLoadSavedPlan = (plan) => {
    const inputs = plan.inputs || {};
    setContributionTiming(inputs.contributionTiming || "beginning");
    setAiInsights("");
    setAiValidatedMetrics(null);

    if (plan.planType === "target") {
      setTargetInputs({
        targetCorpus: inputs.targetCorpus || 2500000,
        years: inputs.years || 10,
        annualReturn: inputs.annualReturn ?? 12,
        existingSavings: inputs.existingSavings || 0
      });
      setLastPlannerMode("target");
      setActiveTab("target");
    } else if (plan.planType === "inflation") {
      setInflationInputs({
        currentGoalCost: inputs.currentGoalCost || 1500000,
        expectedInflation: inputs.expectedInflation ?? 6,
        years: inputs.years || 10,
        expectedReturn: inputs.expectedReturn ?? inputs.annualReturn ?? 12,
        existingSavings: inputs.existingSavings || 0
      });
      setLastPlannerMode("inflation");
      setActiveTab("inflation");
    } else if (plan.planType === "stepup") {
      setMonthlyInvestment(
        inputs.initialMonthlyInvestment ?? inputs.monthlyInvestment ?? 5000
      );
      setTimePeriod(inputs.years || 10);
      setExpectedReturn(inputs.annualReturn ?? 12);
      setStepUpEnabled(true);
      setStepUpType(inputs.stepUpType || "percentage");
      setStepUpValue(inputs.stepUpValue ?? 10);
      setLastPlannerMode("stepup");
      setActiveTab("stepup");
    } else {
      setMonthlyInvestment(inputs.monthlyInvestment ?? 5000);
      setTimePeriod(inputs.years || 10);
      setExpectedReturn(inputs.annualReturn ?? 12);
      setStepUpEnabled(false);
      setLastPlannerMode("regular");
      setActiveTab("calculator");
    }
    toast.info(`Loaded "${plan.name}"`);
  };

  const handleCompareSavedPlans = async (planIds) => {
    setComparingPlans(true);
    try {
      const res = await sipApi.comparePlans(planIds);
      if (res.success) {
        setComparedPlansData(res.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.error || "Failed to compare saved plans");
    } finally {
      setComparingPlans(false);
    }
  };

  // Gemini AI Insights Handler (strictly blocks invalid inputs on frontend & validates on backend)
  const handleGenerateInsights = async () => {
    if (!currentModeValidation.valid) {
      setAiError(currentModeValidation.message || "Fix invalid inputs before requesting AI insights.");
      return;
    }

    setAiLoading(true);
    setAiError("");
    try {
      const payload = getActivePlanPayload();
      const validComparisonScenarios = comparisonScenarios
        .filter((sc) => sc && Number(sc.period) >= 1)
        .map((sc) => ({
          id: sc.id,
          label: sc.label,
          monthlyInvestment: sc.monthlyInvestment,
          years: sc.period,
          annualReturn: sc.expectedReturn,
          contributionTiming: sc.contributionTiming || "beginning",
          stepUpType: sc.stepUpType || "percentage",
          stepUpValue: sc.stepUpValue || 0
        }));

      const res = await sipApi.getInsights({
        ...payload,
        comparisonScenarios: validComparisonScenarios
      });

      if (res.success) {
        setAiInsights(res.insights);
        setAiValidatedMetrics(res.validatedMetrics);
      } else {
        setAiError(res.error || "Unable to generate AI insights");
      }
    } catch (err) {
      setAiError(
        err.response?.data?.error ||
          "Could not reach Gemini AI service. Please check GEMINI_API_KEY and try again."
      );
    } finally {
      setAiLoading(false);
    }
  };

  const chartData = activeSipResult
    ? [
        { name: "Total Investment", value: activeSipResult.totalInvested },
        { name: "Total Interest", value: activeSipResult.totalInterest }
      ]
    : [];

  const COLORS = [FINADVISE_TOKENS.charts.invested, FINADVISE_TOKENS.charts.returns];

  const handleTabSwitch = (tabId) => {
    setActiveTab(tabId);
    if (tabId === "stepup") {
      setStepUpEnabled(true);
      setLastPlannerMode("stepup");
    } else if (tabId === "calculator") {
      setLastPlannerMode(stepUpEnabled ? "stepup" : "regular");
    } else if (tabId === "target") {
      setLastPlannerMode("target");
    } else if (tabId === "inflation") {
      setLastPlannerMode("inflation");
    }
  };

  return (
    <>
      <NavBar
        language={language}
        toggleLanguage={() => setLanguage(language === "en" ? "hi" : "en")}
      />

      <div className={FINADVISE_TOKENS.surfaces.pageCanvas}>
        <div className={FINADVISE_TOKENS.surfaces.mainContainer}>
          <FinancialPageHeader
            title="SIP Calculator & Investment Planner"
            subtitle="Project wealth compounding, model annual step-ups, plan inflation-adjusted targets, and compare scenarios side by side."
            tooltipText="Beginning-of-month (annuity due) invests at the start of each month so every installment earns that month's growth. End-of-month invests at month end."
            activePlanner="sip"
            badgeLabel={
              activeTab === "stepup"
                ? "Step-Up Mode"
                : activeTab === "target"
                  ? "Target SIP"
                  : activeTab === "inflation"
                    ? "Inflation Goal"
                    : activeTab === "compare"
                      ? "Scenario Matrix"
                      : activeTab === "saved"
                        ? "Saved Plans"
                        : activeTab === "discover"
                          ? "Fund Discovery"
                          : isStepUpActive
                            ? "Step-Up Active"
                            : "Standard Mode"
            }
            actions={
              <>
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
                  <span className="px-2 text-slate-600 font-semibold hidden sm:inline">
                    Timing:
                  </span>
                  <button
                    type="button"
                    onClick={() => setContributionTiming("beginning")}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      contributionTiming === "beginning"
                        ? "bg-emerald-700 text-white shadow-sm"
                        : "text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    Beginning of Month
                  </button>
                  <button
                    type="button"
                    onClick={() => setContributionTiming("end")}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      contributionTiming === "end"
                        ? "bg-emerald-700 text-white shadow-sm"
                        : "text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    End of Month
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab("saved")}
                  className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold shadow-sm transition-colors"
                >
                  <BookmarkPlus className="w-4 h-4" />
                  Save Plan
                </button>
              </>
            }
          />

          {/* Segmented Navigation Tabs */}
          <div className={FINADVISE_TOKENS.surfaces.tabBar} role="tablist" aria-label="SIP planner views">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleTabSwitch(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all ${
                    isActive
                      ? "bg-white text-emerald-800 shadow-sm border border-emerald-200"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.id === "compare" && comparisonScenarios.length > 0 && (
                    <span className="ml-1 bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full text-[10px]">
                      {comparisonScenarios.length}
                    </span>
                  )}
                  {tab.id === "saved" && savedPlans.length > 0 && (
                    <span className="ml-1 bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full text-[10px]">
                      {savedPlans.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1 & TAB 2: Existing SIP Calculator + Step-up SIP */}
          {(activeTab === "calculator" || activeTab === "stepup") && (
            <div className="space-y-6">
              {/* Linked Retirement / Financial Goal Banner */}
              {linkedGoalContext && (
                <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-orange-700">
                        Linked Financial Goal
                      </span>
                      <h4 className="text-sm sm:text-base font-bold text-gray-900">
                        {linkedGoalContext.goalLabel || "Retirement Goal"}
                      </h4>
                      <p className="text-xs text-gray-600">
                        Target Corpus Gap: <strong>{formatINR(linkedGoalContext.targetCorpus)}</strong>
                        {linkedGoalContext.existingSavings > 0
                          ? ` · Existing Assets Considered: ${formatINR(linkedGoalContext.existingSavings)}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab("saved")}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
                      >
                        Save &amp; Link SIP Plan
                      </button>
                      <button
                        type="button"
                        onClick={() => setLinkedGoalContext(null)}
                        className="p-1 text-gray-500 hover:text-red-600"
                        title="Clear goal link"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {linkedGoalContext.isAlreadyCovered && (
                    <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 font-medium">
                      Existing savings already cover this goal&apos;s projected target — ₹0/mo required SIP was preserved.
                    </p>
                  )}
                  {linkedGoalContext.durationWarning && (
                    <p
                      role="note"
                      data-testid="sip-duration-warning"
                      className="text-xs text-amber-900 bg-amber-100/80 border border-amber-300 rounded-lg px-3 py-1.5 font-medium"
                    >
                      Duration notice: {linkedGoalContext.durationWarning}
                    </p>
                  )}
                </div>
              )}

              {/* Attached Mutual Fund Context (when launched from Mutual Fund Discovery) */}
              {attachedFundContext && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                        Selected Mutual Fund Context (#{attachedFundContext.schemeCode})
                      </span>
                      <h4 className="text-sm sm:text-base font-bold text-gray-900">
                        {attachedFundContext.schemeName}
                      </h4>
                      <p className="text-xs text-gray-600">
                        Latest NAV:{' '}
                        <strong>
                          {attachedFundContext.latestNAV !== null &&
                          attachedFundContext.latestNAV !== undefined
                            ? `₹${attachedFundContext.latestNAV}`
                            : 'Unavailable'}
                        </strong>
                        {attachedFundContext.latestNAVDate
                          ? ` (${new Date(attachedFundContext.latestNAVDate).toISOString().slice(0, 10)})`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedFundContext(null)}
                      className="p-1 text-gray-500 hover:text-red-600"
                      title="Clear fund context"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {attachedFundContext.historicalSip?.available && (
                    <div className="bg-white border border-emerald-200 rounded-lg p-3 text-xs flex flex-wrap gap-4">
                      <span>
                        <strong>Historical SIP ({attachedFundContext.historicalSip.period || 'Past Window'}):</strong>{' '}
                        Invested {formatINR(attachedFundContext.historicalSip.totalInvested)}
                      </span>
                      <span>
                        Final Corpus: <strong className="text-emerald-700">{formatINR(attachedFundContext.historicalSip.finalCorpus)}</strong>
                      </span>
                      <span>
                        Historical SIP XIRR:{' '}
                        <strong className="text-purple-700">
                          {attachedFundContext.historicalSip.xirrPct !== null
                            ? `${attachedFundContext.historicalSip.xirrPct}%`
                            : 'Unavailable'}
                        </strong>
                      </span>
                    </div>
                  )}

                  <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                    <strong>Important:</strong> Historical SIP performance is shown separately for reference only and is <strong>not</strong> guaranteed future performance. The SIP projection below uses your chosen expected return assumption ({expectedReturn}% p.a.).
                  </p>
                </div>
              )}

              {/* Two-Column Structured Calculator: Inputs (Left) + Hero Results (Right) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* LEFT COLUMN: Structured SIP Inputs */}
                <div className="lg:col-span-5 space-y-4">
                  {/* Monthly Investment Slider */}
                  <div className="space-y-2.5 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="p-1.5 rounded-lg bg-blue-50 text-blue-700 shrink-0">
                          <IndianRupee className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <label
                          htmlFor="sip-monthly-input"
                          className="text-slate-800 font-semibold text-sm leading-snug"
                        >
                          {isStepUpActive ? "Initial Monthly Investment" : "Monthly Investment"}
                        </label>
                        <FinancialTooltip text="Fixed amount invested every month (up to ₹1 Cr). For Step-Up SIP, this is your starting Year 1 installment." />
                      </div>
                      <span className="text-[11px] font-medium text-slate-400 shrink-0">
                        Min ₹500
                      </span>
                    </div>
                    <div className="flex items-center space-x-3">
                      <input
                        aria-label="Monthly Investment Slider"
                        type="range"
                        min="500"
                        max="50000"
                        step="500"
                        value={Math.min(50000, Math.max(500, Number(monthlyInvestment) || 500))}
                        onChange={(e) => setMonthlyInvestment(Number(e.target.value))}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-700"
                      />
                      <div
                        className={`flex items-center px-2.5 py-1.5 rounded-lg min-w-[122px] border ${
                          sipValidation.errors.monthlyInvestment ||
                          sipValidation.errors.initialMonthlyInvestment
                            ? "bg-red-50 border-red-400 text-red-700"
                            : "bg-slate-50 border-slate-200 text-slate-900"
                        }`}
                      >
                        <span className="text-sm font-semibold mr-1 text-slate-500">₹</span>
                        <input
                          id="sip-monthly-input"
                          type="number"
                          step="any"
                          value={monthlyInvestment}
                          onChange={(e) => setMonthlyInvestment(e.target.value)}
                          className="w-full bg-transparent text-sm font-bold text-right focus:outline-none tabular-nums"
                        />
                      </div>
                    </div>
                    {(sipValidation.errors.monthlyInvestment ||
                      sipValidation.errors.initialMonthlyInvestment) && (
                      <p className="text-xs text-red-600 font-medium">
                        {sipValidation.errors.monthlyInvestment ||
                          sipValidation.errors.initialMonthlyInvestment}
                      </p>
                    )}
                  </div>

                  {/* Time Period Slider */}
                  <div className="space-y-2.5 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
                          <CalendarClock className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <label
                          htmlFor="sip-period-input"
                          className="text-slate-800 font-semibold text-sm leading-snug"
                        >
                          Investment Period (Years)
                        </label>
                        <FinancialTooltip text="Total compounding horizon (1 to 50 years)." />
                      </div>
                      <span className="text-[11px] font-medium text-slate-400 shrink-0">
                        1–50 Yrs
                      </span>
                    </div>
                    <div className="flex items-center space-x-3">
                      <input
                        aria-label="Investment Period Slider"
                        type="range"
                        min="1"
                        max="30"
                        step="1"
                        value={Math.min(30, Math.max(1, Number(timePeriod) || 1))}
                        onChange={(e) => setTimePeriod(Number(e.target.value))}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-700"
                      />
                      <div
                        className={`flex items-center px-2.5 py-1.5 rounded-lg min-w-[96px] border ${
                          sipValidation.errors.years
                            ? "bg-red-50 border-red-400 text-red-700"
                            : "bg-slate-50 border-slate-200 text-slate-900"
                        }`}
                      >
                        <input
                          id="sip-period-input"
                          type="number"
                          step="1"
                          value={timePeriod}
                          onChange={(e) => setTimePeriod(e.target.value)}
                          className="w-full bg-transparent text-sm font-bold text-right focus:outline-none tabular-nums"
                        />
                        <span className="text-xs font-semibold ml-1 text-slate-500">Yr</span>
                      </div>
                    </div>
                    {sipValidation.errors.years && (
                      <p className="text-xs text-red-600 font-medium">
                        {sipValidation.errors.years}
                      </p>
                    )}
                  </div>

                  {/* Expected Return Slider */}
                  <div className="space-y-2.5 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 shrink-0">
                          <Percent className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <label
                          htmlFor="sip-return-input"
                          className="text-slate-800 font-semibold text-sm leading-snug"
                        >
                          Expected Return
                        </label>
                        <FinancialTooltip text="Illustrative expected annualized return rate (0–50%). Not guaranteed." />
                      </div>
                      <span className="text-[11px] font-medium text-slate-400 shrink-0">
                        0–50% p.a.
                      </span>
                    </div>
                    <div className="flex items-center space-x-3">
                      <input
                        aria-label="Expected Return Slider"
                        type="range"
                        min="0"
                        max="25"
                        step="0.5"
                        value={Math.min(25, Math.max(0, Number(expectedReturn) || 0))}
                        onChange={(e) => setExpectedReturn(Number(e.target.value))}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-700"
                      />
                      <div
                        className={`flex items-center px-2.5 py-1.5 rounded-lg min-w-[96px] border ${
                          sipValidation.errors.annualReturn
                            ? "bg-red-50 border-red-400 text-red-700"
                            : "bg-slate-50 border-slate-200 text-slate-900"
                        }`}
                      >
                        <input
                          id="sip-return-input"
                          type="number"
                          step="any"
                          value={expectedReturn}
                          onChange={(e) => setExpectedReturn(e.target.value)}
                          className="w-full bg-transparent text-sm font-bold text-right focus:outline-none tabular-nums"
                        />
                        <span className="text-xs font-semibold ml-1 text-slate-500">%</span>
                      </div>
                    </div>
                    {sipValidation.errors.annualReturn && (
                      <p className="text-xs text-red-600 font-medium">
                        {sipValidation.errors.annualReturn}
                      </p>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN: Prominent Hero Maturity + 3 KPI Metric Cards */}
                <div className="lg:col-span-7 space-y-4">
                  {!isSipValid ? (
                    <div
                      role="alert"
                      data-testid="sip-validation-error"
                      className="bg-red-50 border border-red-200 rounded-xl p-6 text-center space-y-2"
                    >
                      <div className="inline-flex items-center gap-2 text-red-700 font-semibold text-base">
                        <AlertCircle className="w-5 h-5" />
                        <span>Invalid Calculator Input</span>
                      </div>
                      <p className="text-sm font-medium text-red-700">{activeSipError}</p>
                      <p className="text-xs text-red-600">
                        Calculations, saving, and AI insights are paused until inputs are within valid limits.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="bg-gradient-to-br from-emerald-50 via-white to-blue-50 border border-emerald-200 rounded-2xl p-6 space-y-3 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                            Projected Maturity Value
                          </h3>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <FinancialStatusBadge
                              status="info"
                              label={`${timePeriod} Yrs Horizon`}
                            />
                            <FinancialStatusBadge
                              status={isStepUpActive && Number(stepUpValue) > 0 ? "success" : "neutral"}
                              label={
                                isStepUpActive && Number(stepUpValue) > 0
                                  ? `Step-Up: ${
                                      stepUpType === "fixed"
                                        ? `${formatINR(stepUpValue)}/yr`
                                        : `${stepUpValue}%/yr`
                                    }`
                                  : "Flat SIP (0% Step-Up)"
                              }
                            />
                          </div>
                        </div>

                        <p
                          data-testid="projected-maturity-value"
                          className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight tabular-nums"
                        >
                          {formatINR(activeSipResult.maturityValue)}
                        </p>

                        <p className="text-xs sm:text-sm text-slate-600">
                          {formatINR(monthlyInvestment)}/month
                          {isStepUpActive && Number(stepUpValue) > 0
                            ? ` stepping up ${
                                stepUpType === "fixed"
                                  ? formatINR(stepUpValue)
                                  : `${stepUpValue}%`
                              } annually`
                            : ""}{" "}
                          at <strong>{expectedReturn}% p.a.</strong> for <strong>{timePeriod} years</strong>
                        </p>

                        <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 bg-white/90 px-3 py-1 rounded-full border border-slate-200">
                          <Info className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          {contributionTiming === "beginning"
                            ? "Beginning-of-month (annuity due): each installment earns that month's growth"
                            : "End-of-month (ordinary annuity): installments do not earn their contribution month's growth"}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <FinancialMetricCard
                          label="Total Investment"
                          value={formatINR(activeSipResult.totalInvested)}
                          testId="total-investment-value"
                          tone="info"
                          badge="Principal"
                          subtext={
                            activeSipResult.exactTotalInvested !== activeSipResult.totalInvested
                              ? `Exact: ${formatINR(activeSipResult.exactTotalInvested, { decimals: 2 })}`
                              : "Out-of-pocket contributions"
                          }
                        />
                        <FinancialMetricCard
                          label="Total Interest"
                          value={formatINR(activeSipResult.totalInterest)}
                          testId="total-interest-value"
                          tone="primary"
                          badge="Estimated"
                          subtext={
                            activeSipResult.exactTotalInterest !== activeSipResult.totalInterest
                              ? `Exact: ${formatINR(activeSipResult.exactTotalInterest, { decimals: 2 })}`
                              : "Compounding wealth gain"
                          }
                        />
                        <FinancialMetricCard
                          label="Returns Multiple"
                          value={`${activeSipResult.returnsMultiple.toFixed(2)}x`}
                          testId="returns-multiple-value"
                          tone="accent"
                          badge="Multiplier"
                          subtext="Corpus / Total Invested"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Expandable Step-Up SIP Controls */}
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h4 className="font-semibold text-emerald-900 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-600" />
                      Step-Up SIP Options (Annual Contribution Increase)
                    </h4>
                    <p className="text-xs text-emerald-800">
                      Automatically raises your monthly SIP after each completed 12-month investment period (0–100% or fixed ₹ increase).
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isStepUpActive}
                      onChange={(e) => {
                        setStepUpEnabled(e.target.checked);
                        if (e.target.checked) {
                          setLastPlannerMode("stepup");
                        } else {
                          setLastPlannerMode("regular");
                          if (activeTab === "stepup") {
                            setActiveTab("calculator");
                          }
                        }
                      }}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    <span className="text-sm font-semibold text-emerald-900">
                      Enable Step-Up SIP
                    </span>
                  </label>
                </div>

                {isStepUpActive && (
                  <div className="space-y-4 pt-2 border-t border-emerald-200">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          Increase Type
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setStepUpType("percentage");
                              if (Number(stepUpValue) > 100) setStepUpValue(10);
                            }}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold border ${
                              stepUpType === "percentage"
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-gray-700 border-gray-300"
                            }`}
                          >
                            Percentage (%)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStepUpType("fixed");
                              if (Number(stepUpValue) <= 100) setStepUpValue(1000);
                            }}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold border ${
                              stepUpType === "fixed"
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-gray-700 border-gray-300"
                            }`}
                          >
                            Fixed Amount (₹)
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="stepup-value-input"
                          className="block text-xs font-semibold text-gray-700 mb-1"
                        >
                          {stepUpType === "percentage"
                            ? "Annual Step-Up (%: 0–100)"
                            : "Annual Step-Up (₹ / month)"}
                        </label>
                        <input
                          id="stepup-value-input"
                          type="number"
                          step={stepUpType === "percentage" ? 1 : 500}
                          value={stepUpValue}
                          onChange={(e) => setStepUpValue(e.target.value)}
                          className={`w-full px-3 py-2 border rounded-lg bg-white text-sm font-semibold ${
                            sipValidation.errors.stepUpValue
                              ? "border-red-500 bg-red-50 text-red-700"
                              : "border-emerald-300"
                          }`}
                        />
                        {sipValidation.errors.stepUpValue && (
                          <p className="text-xs text-red-600 font-medium mt-1">
                            {sipValidation.errors.stepUpValue}
                          </p>
                        )}
                      </div>

                      {isSipValid && activeSipResult?.flatBaseline && (
                        <div className="bg-white border border-emerald-200 rounded-lg p-3 text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="text-gray-600">Final Year Monthly SIP:</span>
                            <strong className="text-emerald-800">
                              {formatINR(activeSipResult.finalMonthlySip)}
                            </strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">Flat SIP Maturity:</span>
                            <strong className="text-gray-800">
                              {formatINR(activeSipResult.flatBaseline.maturityValue)}
                            </strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">Extra Wealth vs Flat SIP:</span>
                            <strong className="text-blue-700">
                              +{formatINR(activeSipResult.flatBaseline.extraWealthFromStepUp)}
                            </strong>
                          </div>
                        </div>
                      )}
                    </div>

                    {isSipValid && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowStepUpSchedule((prev) => !prev)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                        >
                          {showStepUpSchedule ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                          {showStepUpSchedule
                            ? "Hide Year-Wise Step-Up Schedule"
                            : "View Year-Wise Step-Up SIP Schedule"}
                        </button>

                        {showStepUpSchedule && (
                          <div className="mt-3 overflow-x-auto bg-white border border-emerald-200 rounded-lg max-h-64">
                            <table className="w-full text-xs sm:text-sm">
                              <thead className="bg-emerald-100/70 sticky top-0">
                                <tr>
                                  <th className="p-2 text-center">Year</th>
                                  <th className="p-2 text-right">Monthly SIP</th>
                                  <th className="p-2 text-right">Yearly Invested</th>
                                  <th className="p-2 text-right">Cumulative Invested</th>
                                  <th className="p-2 text-right">Estimated Returns</th>
                                  <th className="p-2 text-right">Year-End Corpus</th>
                                </tr>
                              </thead>
                              <tbody>
                                {activeSipResult.yearlyBreakdown.map((row) => (
                                  <tr key={row.year} className="border-t">
                                    <td className="p-2 text-center font-medium">Year {row.year}</td>
                                    <td className="p-2 text-right">{formatINR(row.monthlySip)}</td>
                                    <td className="p-2 text-right">{formatINR(row.yearlyInvested)}</td>
                                    <td className="p-2 text-right text-blue-700">
                                      {formatINR(row.cumulativeInvested)}
                                    </td>
                                    <td className="p-2 text-right text-green-700">
                                      {formatINR(row.estimatedReturns)}
                                    </td>
                                    <td className="p-2 text-right font-semibold text-gray-900">
                                      {formatINR(row.corpusValue)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Charts (only rendered when inputs pass validation) */}
              {isSipValid && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <FinancialChartContainer
                    title="Investment Distribution"
                    subtitle="Out-of-pocket contributions vs. estimated compounding growth"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={chartData}
                          innerRadius="46%"
                          outerRadius="74%"
                          paddingAngle={4}
                          dataKey="value"
                          label={({ percent }) => `${((percent || 0) * 100).toFixed(0)}%`}
                        >
                          {chartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index]} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value) => formatINR(value)}
                          contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                        />
                        <Legend
                          verticalAlign="bottom"
                          align="center"
                          iconType="circle"
                          formatter={(value) => (
                            <span className="text-xs font-medium text-slate-600">{value}</span>
                          )}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </FinancialChartContainer>

                  <FinancialChartContainer
                    title="Investment Growth Over Time"
                    subtitle="Cumulative invested capital vs. projected corpus progression"
                    actions={
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                        {[
                          { id: "line", label: "Line" },
                          { id: "bar", label: "Bar" },
                          { id: "area", label: "Area" }
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setGrowthChartType(opt.id)}
                            className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                              growthChartType === opt.id
                                ? "bg-emerald-700 text-white shadow-sm"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    }
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      {growthChartType === "line" ? (
                        <LineChart data={activeSipResult.yearlyBreakdown}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={FINADVISE_TOKENS.charts.gridStroke}
                          />
                          <XAxis
                            dataKey="yearLabel"
                            tick={FINADVISE_TOKENS.charts.axisTick}
                            minTickGap={20}
                          />
                          <YAxis
                            width={78}
                            tickFormatter={formatINRCompact}
                            tick={FINADVISE_TOKENS.charts.axisTick}
                          />
                          <Tooltip
                            formatter={(value) => formatINR(value)}
                            contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                          />
                          <Legend />
                          <Line
                            type="monotone"
                            dataKey="cumulativeInvested"
                            stroke={FINADVISE_TOKENS.charts.invested}
                            strokeWidth={2.5}
                            dot={{ r: 3 }}
                            name="Cumulative Invested"
                          />
                          <Line
                            type="monotone"
                            dataKey="corpusValue"
                            stroke={FINADVISE_TOKENS.charts.returns}
                            strokeWidth={3}
                            dot={{ r: 3 }}
                            name="Projected Value"
                          />
                        </LineChart>
                      ) : growthChartType === "bar" ? (
                        <BarChart data={activeSipResult.yearlyBreakdown}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={FINADVISE_TOKENS.charts.gridStroke}
                          />
                          <XAxis
                            dataKey="yearLabel"
                            tick={FINADVISE_TOKENS.charts.axisTick}
                            minTickGap={20}
                          />
                          <YAxis
                            width={78}
                            tickFormatter={formatINRCompact}
                            tick={FINADVISE_TOKENS.charts.axisTick}
                          />
                          <Tooltip
                            formatter={(value) => formatINR(value)}
                            contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                          />
                          <Legend />
                          <Bar
                            dataKey="cumulativeInvested"
                            stackId="a"
                            fill={FINADVISE_TOKENS.charts.invested}
                            name="Cumulative Invested"
                          />
                          <Bar
                            dataKey="estimatedReturns"
                            stackId="a"
                            fill={FINADVISE_TOKENS.charts.returns}
                            name="Estimated Returns"
                          />
                        </BarChart>
                      ) : (
                        <AreaChart data={activeSipResult.yearlyBreakdown}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={FINADVISE_TOKENS.charts.gridStroke}
                          />
                          <XAxis
                            dataKey="yearLabel"
                            tick={FINADVISE_TOKENS.charts.axisTick}
                            minTickGap={20}
                          />
                          <YAxis
                            width={78}
                            tickFormatter={formatINRCompact}
                            tick={FINADVISE_TOKENS.charts.axisTick}
                          />
                          <Tooltip
                            formatter={(value) => formatINR(value)}
                            contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                          />
                          <Legend />
                          <Area
                            type="monotone"
                            dataKey="cumulativeInvested"
                            stackId="a"
                            stroke={FINADVISE_TOKENS.charts.invested}
                            fill={FINADVISE_TOKENS.charts.investedLight}
                            name="Cumulative Invested"
                          />
                          <Area
                            type="monotone"
                            dataKey="estimatedReturns"
                            stackId="a"
                            stroke={FINADVISE_TOKENS.charts.returns}
                            fill={FINADVISE_TOKENS.charts.returnsLight}
                            name="Estimated Returns"
                          />
                        </AreaChart>
                      )}
                    </ResponsiveContainer>
                  </FinancialChartContainer>
                </div>
              )}

              {/* Inline Scenario Comparison Section */}
              <ScenarioComparisonSection
                scenarios={comparisonScenarios}
                canAddCurrent={isSipValid}
                currentValidationError={activeSipError}
                onAddCurrentScenario={addComparisonScenario}
                onAddCustomScenario={addCustomScenario}
                onUpdateScenario={updateComparisonScenario}
                onRemoveScenario={removeComparisonScenario}
                onApplyScenarioToCalculator={applyScenarioToCalculator}
              />
            </div>
          )}

          {/* TAB 3 & TAB 4: Target-based SIP & Inflation-adjusted Goal Planning */}
          {(activeTab === "target" || activeTab === "inflation") && (
            <GoalPlannerSection
              mode={activeTab}
              targetInputs={targetInputs}
              setTargetInputs={setTargetInputs}
              targetResult={targetCalculationState.result}
              targetValidation={{
                ...targetValidation,
                valid: !targetCalculationState.error && targetValidation.valid,
                message: targetCalculationState.error || targetValidation.message
              }}
              inflationInputs={inflationInputs}
              setInflationInputs={setInflationInputs}
              inflationResult={inflationCalculationState.result}
              inflationValidation={{
                ...inflationValidation,
                valid: !inflationCalculationState.error && inflationValidation.valid,
                message: inflationCalculationState.error || inflationValidation.message
              }}
              contributionTiming={contributionTiming}
              onSaveGoalPlan={() => setActiveTab("saved")}
              onAskInsights={handleGenerateInsights}
            />
          )}

          {/* TAB 5: Dedicated Scenario Comparison View */}
          {activeTab === "compare" && (
            <ScenarioComparisonSection
              scenarios={comparisonScenarios}
              canAddCurrent={isSipValid}
              currentValidationError={activeSipError}
              onAddCurrentScenario={addComparisonScenario}
              onAddCustomScenario={addCustomScenario}
              onUpdateScenario={updateComparisonScenario}
              onRemoveScenario={removeComparisonScenario}
              onApplyScenarioToCalculator={applyScenarioToCalculator}
            />
          )}

          {/* TAB 6: Saved SIP Plans */}
          {activeTab === "saved" && (
            <SavedSipPlansSection
              isAuthenticated={isAuthenticated}
              plans={savedPlans}
              loading={loadingPlans}
              saving={savingPlan}
              activePlanType={currentPlannerMode}
              canSaveActivePlan={currentModeValidation.valid}
              activeValidationError={currentModeValidation.message}
              onSaveCurrentPlan={handleSavePlan}
              onLoadPlan={handleLoadSavedPlan}
              onUpdatePlan={handleUpdateSavedPlan}
              onDeletePlan={handleDeleteSavedPlan}
              onComparePlans={handleCompareSavedPlans}
              comparedPlansData={comparedPlansData}
              comparing={comparingPlans}
            />
          )}

          {/* TAB 7: Integrated Mutual Fund Discovery */}
          {activeTab === "discover" && (
            <MutualFundDiscovery
              embedded
              initialMonthlySip={Number(monthlyInvestment) || 5000}
              onSelectFundForSip={({ scheme, monthlyInvestment: amt, durationYears }) => {
                setAttachedFundContext(scheme);
                if (amt) setMonthlyInvestment(amt);
                if (durationYears) setTimePeriod(durationYears);
                setActiveTab("calculator");
                toast.info(
                  `Populated SIP Calculator for ${scheme.schemeName.slice(0, 35)}. Set your expected return assumption.`
                );
              }}
            />
          )}

          {/* Gemini AI Financial Insights Panel */}
          <GeminiSipInsightsPanel
            insights={aiInsights}
            validatedMetrics={aiValidatedMetrics}
            loading={aiLoading}
            error={aiError}
            canGenerate={currentModeValidation.valid}
            validationError={currentModeValidation.message}
            onGenerateInsights={handleGenerateInsights}
          />
        </div>
      </div>
    </>
  );
};

export default SIPCalculator;
