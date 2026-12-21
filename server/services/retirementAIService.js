/**
 * Gemini AI Retirement Advisor Service.
 * Reuses `server/config/gemini.js`.
 * Receives strictly backend-verified calculation outputs — NEVER lets Gemini
 * calculate or fabricate corpus, SIP, inflation, return, or withdrawal numbers.
 */

const defaultGeminiClient = require('../config/gemini');
const {
  calculateRequiredRetirementSIP,
  compareRetirementAges
} = require('./retirementCalculationService');
const { simulateRetirementWithdrawals } = require('./retirementWithdrawalService');
const { createValidationError } = require('./retirementValidationService');

function formatINR(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const sign = num < 0 ? '-' : '';
  return `${sign}₹${Math.round(Math.abs(num)).toLocaleString('en-IN')}`;
}

function buildVerifiedRetirementContext(rawInputs = {}) {
  const profileResult = calculateRequiredRetirementSIP(rawInputs);
  const ageComparison = compareRetirementAges(rawInputs);
  const p = profileResult.inputs;

  // Deterministic post-retirement withdrawal check starting from requiredCorpus
  const withdrawalCheck = simulateRetirementWithdrawals({
    startingCorpus:
      rawInputs.withdrawalStartingCorpus ??
      profileResult.currentProjectedCorpus ??
      profileResult.requiredCorpus,
    monthlyWithdrawal:
      rawInputs.withdrawalMonthlyAmount ?? profileResult.futureMonthlyExpense,
    expectedReturn: p.postRetirementReturn,
    annualWithdrawalIncrease: p.inflationRate,
    inflationRate: p.inflationRate,
    retirementDuration: profileResult.retirementDuration,
    retirementAge: p.retirementAge,
    withdrawalTiming: p.withdrawalTiming
  });

  // Deterministic conservative / moderate / optimistic stress scenarios
  const scenarioPresets = [
    {
      label: 'Conservative (-2% return, +1% inflation)',
      pre: Math.max(0, p.preRetirementReturn - 2),
      post: Math.max(0, p.postRetirementReturn - 1.5),
      inf: Math.min(20, p.inflationRate + 1)
    },
    {
      label: 'Base Assumptions',
      pre: p.preRetirementReturn,
      post: p.postRetirementReturn,
      inf: p.inflationRate
    },
    {
      label: 'Optimistic (+2% return, same inflation)',
      pre: Math.min(30, p.preRetirementReturn + 2),
      post: Math.min(25, p.postRetirementReturn + 1),
      inf: p.inflationRate
    }
  ].map((s) => {
    const r = calculateRequiredRetirementSIP({
      ...rawInputs,
      preRetirementReturn: s.pre,
      postRetirementReturn: s.post,
      inflationRate: s.inf
    });
    return {
      label: s.label,
      preReturnPct: s.pre,
      postReturnPct: s.post,
      inflationPct: s.inf,
      requiredCorpus: r.requiredCorpus,
      requiredMonthlySIP: r.requiredMonthlySIP,
      currentProjectedCorpus: r.currentProjectedCorpus
    };
  });

  // Deterministic 10% step-up SIP comparison vs flat SIP
  const stepUpCheck = calculateRequiredRetirementSIP({
    ...rawInputs,
    stepUpEnabled: true,
    stepUpType: 'percentage',
    stepUpValue: 10
  });

  // Deterministic earlier vs later age contrast
  const earlyAge = ageComparison.comparisons.find((c) => c.retirementAge < p.retirementAge);
  const laterAge = ageComparison.comparisons.find((c) => c.retirementAge > p.retirementAge);

  return {
    profile: {
      currentAge: p.currentAge,
      retirementAge: p.retirementAge,
      lifeExpectancy: p.lifeExpectancy,
      yearsToRetirement: profileResult.yearsToRetirement,
      retirementDuration: profileResult.retirementDuration,
      currentMonthlyExpenses: profileResult.effectiveExpensesToday.totalMonthly,
      totalExistingAssets: profileResult.totalExistingAssets,
      currentMonthlySIPContribution: profileResult.currentMonthlySIPContribution,
      preRetirementReturn: p.preRetirementReturn,
      postRetirementReturn: p.postRetirementReturn,
      inflationRate: p.inflationRate,
      healthcareInflationRate: p.healthcareInflationRate
    },
    corpusSummary: {
      futureMonthlyExpense: profileResult.futureMonthlyExpense,
      futureAnnualExpense: profileResult.futureAnnualExpense,
      requiredCorpus: profileResult.requiredCorpus,
      futureValueOfExistingAssets: profileResult.futureValueOfExistingAssets,
      remainingCorpusGap: profileResult.remainingCorpusGap,
      requiredRegularMonthlySIP: profileResult.requiredRegularMonthlySIP,
      requiredStepUpInitialSIP: stepUpCheck.requiredStepUpInitialSIP,
      currentProjectedCorpus: profileResult.currentProjectedCorpus,
      corpusSurplusOrShortfall: profileResult.corpusSurplusOrShortfall,
      isGoalOnTrack: profileResult.isGoalOnTrack
    },
    ageComparison: ageComparison.comparisons.map((c) => ({
      retirementAge: c.retirementAge,
      requiredCorpus: c.requiredCorpus,
      requiredMonthlySIP: c.requiredMonthlySIP,
      estimatedCorpusWithCurrentPlan: c.estimatedCorpusWithCurrentPlan,
      corpusSurplusOrShortfall: c.corpusSurplusOrShortfall
    })),
    earlyVsLaterHighlight: {
      early: earlyAge || null,
      later: laterAge || null
    },
    withdrawalSummary: {
      startingCorpus: withdrawalCheck.startingCorpus,
      initialMonthlyWithdrawal: withdrawalCheck.initialMonthlyWithdrawal,
      realReturnPct: withdrawalCheck.realReturnPct,
      endingCorpusBalance: withdrawalCheck.endingCorpusBalance,
      lastsThroughDuration: withdrawalCheck.lastsThroughDuration,
      estimatedExhaustionAge: withdrawalCheck.estimatedExhaustionAge
    },
    sensitivityScenarios: scenarioPresets
  };
}

function buildRetirementPrompt(ctx, question = '') {
  const { profile, corpusSummary, ageComparison, withdrawalSummary, sensitivityScenarios } = ctx;

  const ageLines = ageComparison
    .map(
      (a) =>
        `  - Retire at ${a.retirementAge}: Required Corpus = ${formatINR(a.requiredCorpus)}, Required Monthly SIP = ${formatINR(a.requiredMonthlySIP)}, Current Plan Projected = ${formatINR(a.estimatedCorpusWithCurrentPlan)}`
    )
    .join('\n');

  const scenarioLines = sensitivityScenarios
    .map(
      (s) =>
        `  - ${s.label}: Required Corpus = ${formatINR(s.requiredCorpus)}, Required Monthly SIP = ${formatINR(s.requiredMonthlySIP)}, Projected = ${formatINR(s.currentProjectedCorpus)}`
    )
    .join('\n');

  const questionSection = question.trim()
    ? `\nUSER QUESTION TO ANSWER DIRECTLY FIRST:\n"${question.trim()}"\n`
    : '';

  return `You are a certified Indian FinTech Retirement Educator for FinAdvise.

STRICT ACCURACY & COMPLIANCE RULES:
1. EVERY rupee amount, age, percentage, and duration below was deterministically calculated by our verified backend financial engine.
2. NEVER recalculate, alter, estimate, or invent any retirement corpus, SIP, inflation, return, withdrawal amount, or mutual fund figure.
3. Explicitly state that projections are planning estimates under user-selected assumptions and are NOT guaranteed returns or guaranteed safe withdrawal rates.
4. Do not recommend specific securities or promise future mutual fund performance.

VERIFIED RETIREMENT PROFILE & PROJECTIONS:
- Ages: Current ${profile.currentAge} yrs → Target Retirement ${profile.retirementAge} yrs (${profile.yearsToRetirement} yrs to accumulate) → Life Expectancy ${profile.lifeExpectancy} yrs (${profile.retirementDuration} yrs in retirement).
- Current Monthly Expenses: ${formatINR(profile.currentMonthlyExpenses)}/mo → Future Monthly Expenses at Age ${profile.retirementAge} (@ ${profile.inflationRate}% inflation, healthcare ${profile.healthcareInflationRate}%): ${formatINR(corpusSummary.futureMonthlyExpense)}/mo (${formatINR(corpusSummary.futureAnnualExpense)}/yr).
- Assumptions: Pre-retirement return ${profile.preRetirementReturn}% p.a., Post-retirement return ${profile.postRetirementReturn}% p.a., Inflation ${profile.inflationRate}% p.a. (Real post-retirement return: ${withdrawalSummary.realReturnPct}% p.a.).
- Target Required Retirement Corpus: ${formatINR(corpusSummary.requiredCorpus)}.
- Existing Entered Assets: ${formatINR(profile.totalExistingAssets)} (grows to ${formatINR(corpusSummary.futureValueOfExistingAssets)}).
- Remaining Corpus Gap from Existing Assets: ${formatINR(corpusSummary.remainingCorpusGap)}.
- Required Monthly SIP (Flat Regular): ${formatINR(corpusSummary.requiredRegularMonthlySIP)}/mo.
- Required Initial SIP (with 10% Annual Step-Up): ${formatINR(corpusSummary.requiredStepUpInitialSIP)}/mo.
- Current Entered Monthly SIP: ${formatINR(profile.currentMonthlySIPContribution)}/mo → Projected Corpus: ${formatINR(corpusSummary.currentProjectedCorpus)} (${corpusSummary.corpusSurplusOrShortfall >= 0 ? 'Surplus' : 'Shortfall'}: ${formatINR(Math.abs(corpusSummary.corpusSurplusOrShortfall))}).

RETIREMENT AGE COMPARISON:
${ageLines}

POST-RETIREMENT WITHDRAWAL SIMULATION:
- Starting Corpus: ${formatINR(withdrawalSummary.startingCorpus)}, Initial Monthly Withdrawal: ${formatINR(withdrawalSummary.initialMonthlyWithdrawal)}/mo (escalated annually @ ${profile.inflationRate}%).
- Status at Age ${profile.lifeExpectancy}: ${withdrawalSummary.lastsThroughDuration ? `Corpus lasts with ${formatINR(withdrawalSummary.endingCorpusBalance)} balance remaining.` : `Corpus exhausts around age ${withdrawalSummary.estimatedExhaustionAge}.`}

SCENARIO SENSITIVITY (Conservative / Base / Optimistic):
${scenarioLines}
${questionSection}
Provide a clear, practical, structured markdown explanation covering:
- Feasibility of the retirement goal & sufficiency of current savings/SIP
- Corpus required & how inflation shapes future expenses
- Impact of retiring earlier vs delaying retirement, and adding annual SIP step-ups
- Post-retirement withdrawal longevity & real vs nominal return check
- Conservative vs moderate vs optimistic scenario takeaways
- Clear reminder that these projections are non-guaranteed estimates.`;
}

function createRetirementAIService({ gemini = defaultGeminiClient } = {}) {
  async function generateRetirementInsights({ profileInputs = {}, question = '' } = {}) {
    if (question !== undefined && typeof question !== 'string') {
      throw createValidationError('question must be a text string');
    }
    if (typeof question === 'string' && question.trim().length > 500) {
      throw createValidationError('question cannot exceed 500 characters');
    }

    const verifiedContext = buildVerifiedRetirementContext(profileInputs);
    const prompt = buildRetirementPrompt(verifiedContext, question || '');
    const insights = await gemini(prompt);

    if (typeof insights !== 'string' || !insights.trim()) {
      const err = new Error(
        'Gemini AI returned an empty response. Your backend-calculated retirement figures above remain valid.'
      );
      err.statusCode = 502;
      throw err;
    }

    return {
      insights: insights.trim(),
      verifiedContext
    };
  }

  return {
    buildVerifiedRetirementContext,
    buildRetirementPrompt,
    generateRetirementInsights
  };
}

const defaultRetirementAiService = createRetirementAIService();

module.exports = {
  ...defaultRetirementAiService,
  createRetirementAIService
};
