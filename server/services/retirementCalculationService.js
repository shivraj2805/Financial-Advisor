/**
 * Deterministic Retirement Corpus, Required SIP, and Multi-Age Comparison Service.
 *
 * Strictly reuses `sipCalculationService.js` (`calculateRegularSIP`, `calculateStepUpSIP`,
 * `getAnnuityFactor`) for all SIP projections — never duplicates SIP math.
 *
 * Documented Mathematical Conventions:
 * - Pre-retirement compounding: monthly compounding (`r_pre = preRetirementReturn / 100 / 12`).
 * - Future Expense at retirement: `Current Expense * (1 + inflation/100)^yearsToRetirement`
 *   (healthcare category, when itemized, escalates separately at `healthcareInflationRate`).
 * - Post-retirement corpus required: Exact present value at retirement of monthly inflation-escalated
 *   withdrawals over `retirementDuration * 12` months discounted at `r_post = postRetirementReturn / 100 / 12`,
 *   supporting both beginning-of-month and end-of-month withdrawal timing and 0%-return/0%-inflation cases.
 */

const {
  calculateRegularSIP,
  calculateStepUpSIP,
  getAnnuityFactor
} = require('./sipCalculationService');
const {
  validateRetirementProfile,
  createValidationError
} = require('./retirementValidationService');

const LIFESTYLE_MULTIPLIERS = Object.freeze({
  basic: 0.85,
  comfortable: 1.0,
  premium: 1.35,
  custom: 1.0
});

function roundRupees(value) {
  return Math.round(Number(value) || 0);
}

function roundPaise(value) {
  return Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;
}

function resolveEffectiveMonthlyExpenses(sanitizedProfile) {
  const {
    currentMonthlyExpenses,
    lifestylePreset,
    expenseBreakdown,
    itemizedExpenseTotal
  } = sanitizedProfile;

  // Itemized categories apply ONLY in 'custom' mode so switching back to basic/comfortable/premium
  // never gets silently overridden by stale itemized values.
  if (lifestylePreset === 'custom' && itemizedExpenseTotal > 0) {
    const healthcareToday = Number(expenseBreakdown.healthcare || 0);
    const generalToday = Math.max(0, itemizedExpenseTotal - healthcareToday);
    return {
      source: 'itemized_breakdown',
      generalToday,
      healthcareToday,
      totalToday: itemizedExpenseTotal,
      multiplierApplied: 1
    };
  }

  const multiplier = LIFESTYLE_MULTIPLIERS[lifestylePreset] ?? 1.0;
  const adjustedTotal = currentMonthlyExpenses * multiplier;
  return {
    source: 'base_expense_with_lifestyle',
    generalToday: adjustedTotal,
    healthcareToday: 0,
    totalToday: adjustedTotal,
    multiplierApplied: multiplier
  };
}

/**
 * Computes exact present value factor at retirement for an annuity of withdrawals
 * that start at ₹1/month and step up annually by `annualInflationPct` for `retirementYears`.
 */
function computeRetirementAnnuityPvFactor({
  postReturnPct,
  annualInflationPct,
  retirementYears,
  withdrawalTiming = 'beginning'
}) {
  const totalMonths = retirementYears * 12;
  const monthlyRate = postReturnPct / 100 / 12;
  const infRate = annualInflationPct / 100;
  const timingOffset = withdrawalTiming === 'end' ? 1 : 0;

  let pvFactor = 0;
  for (let m = 0; m < totalMonths; m += 1) {
    const completedYears = Math.floor(m / 12);
    const escalatedUnit = Math.pow(1 + infRate, completedYears);
    const discountFactor =
      monthlyRate === 0 ? 1 : Math.pow(1 + monthlyRate, m + timingOffset);
    pvFactor += escalatedUnit / discountFactor;
  }

  return pvFactor;
}

/**
 * Computes full deterministic Retirement Corpus breakdown & future expense trajectory.
 */
function calculateRetirementCorpus(rawInputs = {}) {
  const validation = validateRetirementProfile(rawInputs);
  if (!validation.valid) {
    throw createValidationError(validation.message, validation.errors);
  }

  const p = validation.sanitized;
  const yearsToRetirement = p.retirementAge - p.currentAge;
  const retirementDuration = p.lifeExpectancy - p.retirementAge;
  const expSummary = resolveEffectiveMonthlyExpenses(p);

  const generalFactor = Math.pow(1 + p.inflationRate / 100, yearsToRetirement);
  const healthFactor = Math.pow(1 + p.healthcareInflationRate / 100, yearsToRetirement);

  const futureGeneralMonthlyExpense = expSummary.generalToday * generalFactor;
  const futureHealthcareMonthlyExpense = expSummary.healthcareToday * healthFactor;
  const futureMonthlyExpenseRaw = futureGeneralMonthlyExpense + futureHealthcareMonthlyExpense;
  const futureAnnualExpenseRaw = futureMonthlyExpenseRaw * 12;

  const pvGeneralFactor = computeRetirementAnnuityPvFactor({
    postReturnPct: p.postRetirementReturn,
    annualInflationPct: p.inflationRate,
    retirementYears: retirementDuration,
    withdrawalTiming: p.withdrawalTiming
  });
  const pvHealthFactor = computeRetirementAnnuityPvFactor({
    postReturnPct: p.postRetirementReturn,
    annualInflationPct: p.healthcareInflationRate,
    retirementYears: retirementDuration,
    withdrawalTiming: p.withdrawalTiming
  });

  const requiredCorpusRaw =
    futureGeneralMonthlyExpense * pvGeneralFactor +
    futureHealthcareMonthlyExpense * pvHealthFactor;

  if (!Number.isFinite(requiredCorpusRaw) || requiredCorpusRaw > Number.MAX_SAFE_INTEGER) {
    throw createValidationError(
      'Required retirement corpus exceeds safe numerical bounds. Please review age or inflation inputs.'
    );
  }

  const realPostRetirementReturn = Number(
    ((((1 + p.postRetirementReturn / 100) / (1 + p.inflationRate / 100)) - 1) * 100).toFixed(2)
  );
  const realPreRetirementReturn = Number(
    ((((1 + p.preRetirementReturn / 100) / (1 + p.inflationRate / 100)) - 1) * 100).toFixed(2)
  );

  // Expense inflation growth schedule from currentAge to retirementAge
  const expenseProjectionSeries = Array.from({ length: yearsToRetirement + 1 }, (_, yearIdx) => {
    const genExp = expSummary.generalToday * Math.pow(1 + p.inflationRate / 100, yearIdx);
    const hlthExp =
      expSummary.healthcareToday * Math.pow(1 + p.healthcareInflationRate / 100, yearIdx);
    return {
      year: yearIdx,
      age: p.currentAge + yearIdx,
      ageLabel: `Age ${p.currentAge + yearIdx}`,
      monthlyExpense: roundRupees(genExp + hlthExp),
      annualExpense: roundRupees((genExp + hlthExp) * 12)
    };
  });

  return {
    inputs: p,
    yearsToRetirement,
    retirementDuration,
    effectiveExpensesToday: {
      source: expSummary.source,
      multiplierApplied: expSummary.multiplierApplied,
      generalMonthly: roundRupees(expSummary.generalToday),
      healthcareMonthly: roundRupees(expSummary.healthcareToday),
      totalMonthly: roundRupees(expSummary.totalToday),
      totalAnnual: roundRupees(expSummary.totalToday * 12)
    },
    futureMonthlyExpense: roundRupees(futureMonthlyExpenseRaw),
    exactFutureMonthlyExpense: roundPaise(futureMonthlyExpenseRaw),
    futureGeneralMonthlyExpense: roundRupees(futureGeneralMonthlyExpense),
    futureHealthcareMonthlyExpense: roundRupees(futureHealthcareMonthlyExpense),
    futureAnnualExpense: roundRupees(futureAnnualExpenseRaw),
    requiredCorpus: roundRupees(requiredCorpusRaw),
    exactRequiredCorpus: roundPaise(requiredCorpusRaw),
    realPostRetirementReturn,
    realPreRetirementReturn,
    assumptionsSummary: {
      preRetirementReturnPct: p.preRetirementReturn,
      postRetirementReturnPct: p.postRetirementReturn,
      inflationPct: p.inflationRate,
      healthcareInflationPct: p.healthcareInflationRate,
      withdrawalTiming: p.withdrawalTiming,
      contributionTiming: p.contributionTiming,
      notice:
        'All return and inflation rates are user-adjustable planning assumptions, not guaranteed outcomes.'
    },
    expenseProjectionSeries
  };
}

/**
 * Helper computing future value for either regular or step-up SIP by reusing
 * `sipCalculationService` when horizon <= 50 (or consistent monthly formula up to 67 yrs).
 */
function runIntegratedSipProjection({
  monthlyInvestment,
  annualReturn,
  years,
  contributionTiming,
  stepUpEnabled = false,
  stepUpType = 'percentage',
  stepUpValue = 0
}) {
  if (years <= 50) {
    if (stepUpEnabled && stepUpValue > 0) {
      return calculateStepUpSIP({
        initialMonthlyInvestment: monthlyInvestment,
        annualReturn,
        years,
        stepUpType,
        stepUpValue,
        contributionTiming
      });
    }
    return calculateRegularSIP({
      monthlyInvestment,
      annualReturn,
      years,
      contributionTiming
    });
  }

  // Fallback preserving identical monthly compounding for spans > 50 yrs (beyond SipPlan schema limit)
  const monthlyRate = annualReturn / 100 / 12;
  let runningCorpus = 0;
  let runningInvested = 0;
  const yearlyBreakdown = [];
  for (let yr = 0; yr < years; yr += 1) {
    const monthlySip =
      stepUpEnabled && stepUpValue > 0
        ? stepUpType === 'fixed'
          ? monthlyInvestment + yr * stepUpValue
          : monthlyInvestment * Math.pow(1 + stepUpValue / 100, yr)
        : monthlyInvestment;
    for (let m = 0; m < 12; m += 1) {
      runningInvested += monthlySip;
      runningCorpus =
        contributionTiming === 'beginning'
          ? (runningCorpus + monthlySip) * (1 + monthlyRate)
          : runningCorpus * (1 + monthlyRate) + monthlySip;
      if (!Number.isFinite(runningCorpus) || Math.abs(runningCorpus) > Number.MAX_SAFE_INTEGER) {
        throw createValidationError(
          'Projected SIP corpus exceeds safe precision limits. Please reduce step-up rate or horizon.'
        );
      }
    }
    yearlyBreakdown.push({
      year: yr + 1,
      yearLabel: `Yr ${yr + 1}`,
      monthlySip: roundRupees(monthlySip),
      cumulativeInvested: roundRupees(runningInvested),
      corpusValue: roundRupees(runningCorpus),
      estimatedReturns: roundRupees(runningCorpus - runningInvested)
    });
  }

  return {
    mode: stepUpEnabled && stepUpValue > 0 ? 'stepup' : 'regular',
    totalInvested: roundRupees(runningInvested),
    maturityValue: roundRupees(runningCorpus),
    exactMaturityValue: roundPaise(runningCorpus),
    totalInterest: roundRupees(runningCorpus - runningInvested),
    yearlyBreakdown
  };
}

/**
 * Computes future value of existing retirement assets, remaining corpus gap,
 * required monthly SIP (regular & step-up via `sipCalculationService`), and full accumulation trajectory.
 */
function calculateRequiredRetirementSIP(rawInputs = {}) {
  const corpusResult = calculateRetirementCorpus(rawInputs);
  const p = corpusResult.inputs;
  const years = corpusResult.yearsToRetirement;
  const months = years * 12;
  const monthlyRatePre = p.preRetirementReturn / 100 / 12;

  const fvExistingRaw = p.totalExistingAssets * Math.pow(1 + monthlyRatePre, months);
  const gapRaw = Math.max(0, corpusResult.exactRequiredCorpus - fvExistingRaw);

  // Regular required monthly SIP using exact same annuity factor convention
  const regularAnnuityFactor = getAnnuityFactor(monthlyRatePre, months, p.contributionTiming);
  const rawRequiredRegularSip =
    gapRaw === 0 || regularAnnuityFactor === 0 ? 0 : gapRaw / regularAnnuityFactor;
  const requiredRegularMonthlySip = roundRupees(rawRequiredRegularSip);

  const regularSipPlan = runIntegratedSipProjection({
    monthlyInvestment: requiredRegularMonthlySip,
    annualReturn: p.preRetirementReturn,
    years,
    contributionTiming: p.contributionTiming,
    stepUpEnabled: false
  });

  // Step-Up required initial monthly SIP (integrated with SIP calculation engine)
  let rawRequiredStepUpSip = rawRequiredRegularSip;
  const effectiveStepUpPct = p.stepUpEnabled && p.stepUpValue > 0 ? p.stepUpValue : 10;
  const effectiveStepUpType = p.stepUpEnabled ? p.stepUpType : 'percentage';

  if (gapRaw === 0) {
    rawRequiredStepUpSip = 0;
  } else if (effectiveStepUpType === 'percentage') {
    const unitStepUp = runIntegratedSipProjection({
      monthlyInvestment: 1000,
      annualReturn: p.preRetirementReturn,
      years,
      contributionTiming: p.contributionTiming,
      stepUpEnabled: true,
      stepUpType: 'percentage',
      stepUpValue: effectiveStepUpPct
    });
    const perRupeeFactor = unitStepUp.exactMaturityValue / 1000;
    rawRequiredStepUpSip = perRupeeFactor > 0 ? gapRaw / perRupeeFactor : rawRequiredRegularSip;
  } else {
    // Fixed annual step-up C: FV(P0, C) = P0 * regularAnnuityFactor + FV(0, C)
    const zeroBaseStepUp = runIntegratedSipProjection({
      monthlyInvestment: 0,
      annualReturn: p.preRetirementReturn,
      years,
      contributionTiming: p.contributionTiming,
      stepUpEnabled: true,
      stepUpType: 'fixed',
      stepUpValue: p.stepUpValue
    });
    const remainingAfterFixedSteps = Math.max(0, gapRaw - zeroBaseStepUp.exactMaturityValue);
    rawRequiredStepUpSip =
      regularAnnuityFactor > 0 ? remainingAfterFixedSteps / regularAnnuityFactor : 0;
  }

  const requiredStepUpInitialSip = roundRupees(rawRequiredStepUpSip);
  const stepUpSipPlan = runIntegratedSipProjection({
    monthlyInvestment: requiredStepUpInitialSip,
    annualReturn: p.preRetirementReturn,
    years,
    contributionTiming: p.contributionTiming,
    stepUpEnabled: true,
    stepUpType: effectiveStepUpType,
    stepUpValue: effectiveStepUpPct
  });

  const activeRequiredMonthlySip =
    p.stepUpEnabled && p.stepUpValue > 0
      ? requiredStepUpInitialSip
      : requiredRegularMonthlySip;

  const chosenPlan = p.stepUpEnabled && p.stepUpValue > 0 ? stepUpSipPlan : regularSipPlan;
  const totalSipInvested = chosenPlan.totalInvested;
  const totalInvestedIncludingExisting = roundRupees(p.totalExistingAssets + totalSipInvested);
  const projectedTotalCorpusAtRequiredSip = roundRupees(
    fvExistingRaw + (chosenPlan.exactMaturityValue ?? chosenPlan.maturityValue)
  );
  const estimatedGrowthAtRequiredSip =
    projectedTotalCorpusAtRequiredSip - totalInvestedIncludingExisting;

  // Also project what the user's CURRENT monthly SIP contribution produces (for surplus / shortfall)
  const currentContributionSip = p.currentMonthlySIPContribution || 0;
  const currentSipPlan = runIntegratedSipProjection({
    monthlyInvestment: currentContributionSip,
    annualReturn: p.preRetirementReturn,
    years,
    contributionTiming: p.contributionTiming,
    stepUpEnabled: p.stepUpEnabled,
    stepUpType: p.stepUpType,
    stepUpValue: p.stepUpValue
  });
  const currentProjectedCorpus = roundRupees(
    fvExistingRaw + (currentSipPlan.exactMaturityValue ?? currentSipPlan.maturityValue)
  );
  const currentPlanGap = currentProjectedCorpus - corpusResult.requiredCorpus;

  // Build unified accumulation timeline chart
  const accumulationSchedule = Array.from({ length: years }, (_, idx) => {
    const year = idx + 1;
    const monthsElapsed = year * 12;
    const existingValue = p.totalExistingAssets * Math.pow(1 + monthlyRatePre, monthsElapsed);
    const chosenYearRow = chosenPlan.yearlyBreakdown[idx] || {
      corpusValue: 0,
      cumulativeInvested: 0
    };
    const currentYearRow = currentSipPlan.yearlyBreakdown[idx] || {
      corpusValue: 0,
      cumulativeInvested: 0
    };
    const combinedRequiredBalance = roundRupees(existingValue + chosenYearRow.corpusValue);
    const combinedCurrentBalance = roundRupees(existingValue + currentYearRow.corpusValue);
    const deflator = Math.pow(1 + p.inflationRate / 100, year);

    return {
      year,
      age: p.currentAge + year,
      ageLabel: `Age ${p.currentAge + year}`,
      existingAssetsValue: roundRupees(existingValue),
      requiredSipValue: chosenYearRow.corpusValue,
      projectedCorpusOnRequiredPlan: combinedRequiredBalance,
      projectedCorpusOnCurrentPlan: combinedCurrentBalance,
      totalInvestedOnRequiredPlan: roundRupees(
        p.totalExistingAssets + chosenYearRow.cumulativeInvested
      ),
      realPurchasingPowerOnRequiredPlan: roundRupees(combinedRequiredBalance / deflator)
    };
  });

  return {
    ...corpusResult,
    existingAssetsBreakdown: p.existingAssets,
    totalExistingAssets: roundRupees(p.totalExistingAssets),
    futureValueOfExistingAssets: roundRupees(fvExistingRaw),
    remainingCorpusGap: roundRupees(gapRaw),
    isAlreadyCoveredByExistingAssets: gapRaw === 0,
    requiredMonthlySIP: activeRequiredMonthlySip,
    requiredRegularMonthlySIP: requiredRegularMonthlySip,
    requiredStepUpInitialSIP: requiredStepUpInitialSip,
    stepUpBenchmarkRate: effectiveStepUpType === 'percentage' ? effectiveStepUpPct : p.stepUpValue,
    stepUpBenchmarkType: effectiveStepUpType,
    totalSipInvestmentRequired: totalSipInvested,
    totalInvestmentRequired: totalInvestedIncludingExisting,
    estimatedInvestmentGrowth: estimatedGrowthAtRequiredSip,
    projectedCorpusAtRequiredSip: projectedTotalCorpusAtRequiredSip,
    currentMonthlySIPContribution: roundRupees(currentContributionSip),
    currentProjectedCorpus,
    corpusSurplusOrShortfall: currentPlanGap,
    isGoalOnTrack: currentContributionSip > 0 ? currentPlanGap >= 0 : gapRaw === 0,
    accumulationSchedule,
    sipPlannerTransferPayload: {
      monthlyInvestment: activeRequiredMonthlySip,
      years: Math.min(50, years),
      annualReturn: p.preRetirementReturn,
      contributionTiming: p.contributionTiming,
      stepUpEnabled: Boolean(p.stepUpEnabled && p.stepUpValue > 0),
      stepUpType: p.stepUpType,
      stepUpValue: p.stepUpValue,
      targetCorpus: roundRupees(gapRaw) || corpusResult.requiredCorpus,
      existingSavings: roundRupees(p.totalExistingAssets),
      goalLabel: `Retirement Goal (Age ${p.retirementAge})`
    }
  };
}

/**
 * Compares retiring at standard milestone ages (45, 50, 55, 60, 65) plus user's target age.
 */
function compareRetirementAges(rawInputs = {}, candidateAges = [45, 50, 55, 60, 65]) {
  const baseCheck = validateRetirementProfile(rawInputs);
  if (!baseCheck.valid) {
    throw createValidationError(baseCheck.message, baseCheck.errors);
  }
  const p = baseCheck.sanitized;

  const validAges = Array.from(
    new Set([...candidateAges, p.retirementAge])
  )
    .filter((age) => age > p.currentAge && age < p.lifeExpectancy)
    .sort((a, b) => a - b);

  const comparisons = validAges.map((age) => {
    const res = calculateRequiredRetirementSIP({
      ...rawInputs,
      retirementAge: age
    });
    const projectedOnCurrentPlan =
      res.currentMonthlySIPContribution > 0
        ? res.currentProjectedCorpus
        : res.futureValueOfExistingAssets;
    const surplusOrShortfall = projectedOnCurrentPlan - res.requiredCorpus;

    return {
      retirementAge: age,
      isSelectedTargetAge: age === p.retirementAge,
      yearsAvailableToInvest: res.yearsToRetirement,
      retirementDurationYears: res.retirementDuration,
      futureMonthlyExpense: res.futureMonthlyExpense,
      requiredCorpus: res.requiredCorpus,
      futureValueOfExistingAssets: res.futureValueOfExistingAssets,
      estimatedCorpusWithCurrentPlan: projectedOnCurrentPlan,
      corpusSurplusOrShortfall: surplusOrShortfall,
      requiredMonthlySIP: res.requiredMonthlySIP,
      requiredRegularMonthlySIP: res.requiredRegularMonthlySIP,
      requiredStepUpInitialSIP: res.requiredStepUpInitialSIP
    };
  });

  return {
    currentAge: p.currentAge,
    lifeExpectancy: p.lifeExpectancy,
    selectedRetirementAge: p.retirementAge,
    comparisons
  };
}

module.exports = {
  LIFESTYLE_MULTIPLIERS,
  computeRetirementAnnuityPvFactor,
  calculateRetirementCorpus,
  calculateRequiredRetirementSIP,
  compareRetirementAges,
  runIntegratedSipProjection
};
