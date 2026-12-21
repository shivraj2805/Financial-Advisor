/**
 * Pure, deterministic SIP financial calculation service.
 *
 * Timing convention:
 * - "beginning" (annuity due, default): contributions happen at the start of each month
 *   and earn that month's growth: runningCorpus = (runningCorpus + P) * (1 + r).
 *   For ₹5,000/month at 12% p.a. for 10 years, FV = ₹11,61,695.
 * - "end" (ordinary annuity): contributions happen at the end of each month and do NOT
 *   earn that month's growth: runningCorpus = runningCorpus * (1 + r) + P.
 */

const {
  validateRegularInputs,
  validateStepUpInputs,
  validateTargetInputs,
  validateInflationInputs,
  validateScenarioInputs,
  validatePlanPayload
} = require('./sipValidation');

function roundRupees(value) {
  return Math.round(Number(value) || 0);
}

function roundPaise(value) {
  return Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;
}

function createValidationError(message, fieldErrors = {}) {
  const err = new Error(message);
  err.statusCode = 400;
  err.fieldErrors = fieldErrors;
  return err;
}

function assertSafeFinancialNumber(value, context = 'Projected corpus') {
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
    throw createValidationError(
      `${context} exceeds safe calculation precision limits. Please lower duration, step-up rate, or monthly investment.`
    );
  }
}

function getAnnuityFactor(monthlyRate, months, contributionTiming = 'beginning') {
  if (months <= 0) return 0;
  if (monthlyRate === 0) return months;
  const baseFactor = (Math.pow(1 + monthlyRate, months) - 1) / monthlyRate;
  return contributionTiming === 'beginning' ? baseFactor * (1 + monthlyRate) : baseFactor;
}

/**
 * Calculate standard (fixed monthly) SIP returns and accurate year-by-year breakdown.
 */
function calculateRegularSIP(rawInputs = {}) {
  const validation = validateRegularInputs(rawInputs);
  if (!validation.valid) {
    throw createValidationError(validation.message, validation.errors);
  }

  const { monthlyInvestment: P, annualReturn: annualRate, years: durationYears, contributionTiming: timing } =
    validation.sanitized;

  const monthlyRate = annualRate / 100 / 12;
  const totalMonths = durationYears * 12;

  const factor = getAnnuityFactor(monthlyRate, totalMonths, timing);
  const rawMaturityValue = P * factor;
  const rawTotalInvested = P * totalMonths;

  assertSafeFinancialNumber(rawMaturityValue);

  const exactTotalInvested = roundPaise(rawTotalInvested);
  const exactMaturityValue = roundPaise(rawMaturityValue);
  const exactTotalInterest = roundPaise(exactMaturityValue - exactTotalInvested);

  const maturityValue = roundRupees(rawMaturityValue);
  const totalInvested = roundRupees(rawTotalInvested);
  const totalInterest = maturityValue - totalInvested;
  const returnsMultiple =
    rawTotalInvested > 0 ? Number((rawMaturityValue / rawTotalInvested).toFixed(2)) : 0;

  const yearlyBreakdown = Array.from({ length: durationYears }, (_, index) => {
    const year = index + 1;
    const monthsElapsed = year * 12;
    const cumulativeInvested = roundRupees(P * monthsElapsed);
    const corpusValue = roundRupees(P * getAnnuityFactor(monthlyRate, monthsElapsed, timing));
    const estimatedReturns = corpusValue - cumulativeInvested;

    return {
      year,
      yearLabel: `Yr ${year}`,
      monthlySip: roundRupees(P),
      yearlyInvested: roundRupees(P * 12),
      cumulativeInvested,
      estimatedReturns,
      corpusValue,
      invested: roundRupees(P * 12),
      totalInvested: cumulativeInvested,
      currentValue: corpusValue
    };
  });

  const sensitivityRates = Array.from(
    new Set([Math.max(0, annualRate - 2), annualRate, Math.min(50, annualRate + 2)])
  );
  const returnSensitivity = sensitivityRates.map((rate) => {
    const r = rate / 100 / 12;
    const mv = roundRupees(P * getAnnuityFactor(r, totalMonths, timing));
    return {
      annualReturn: rate,
      maturityValue: mv,
      totalInterest: mv - totalInvested
    };
  });

  return {
    mode: 'regular',
    inputs: validation.sanitized,
    totalInvested,
    totalInterest,
    maturityValue,
    exactTotalInvested,
    exactTotalInterest,
    exactMaturityValue,
    returnsMultiple,
    yearlyBreakdown,
    returnSensitivity
  };
}

/**
 * Calculate Step-up SIP (annual increase by percentage or fixed rupee amount).
 * Monthly SIP increases after each completed 12-month investment period.
 */
function calculateStepUpSIP(rawInputs = {}) {
  const validation = validateStepUpInputs(rawInputs);
  if (!validation.valid) {
    throw createValidationError(validation.message, validation.errors);
  }

  const {
    initialMonthlyInvestment: P0,
    annualReturn: annualRate,
    years: durationYears,
    stepUpType,
    stepUpValue: stepVal,
    contributionTiming: timing
  } = validation.sanitized;

  const monthlyRate = annualRate / 100 / 12;
  let runningCorpus = 0;
  let runningInvested = 0;
  let finalMonthlySip = P0;
  const yearlyBreakdown = [];

  for (let yearIdx = 0; yearIdx < durationYears; yearIdx++) {
    const monthlySip =
      stepUpType === 'fixed'
        ? P0 + yearIdx * stepVal
        : P0 * Math.pow(1 + stepVal / 100, yearIdx);

    assertSafeFinancialNumber(monthlySip, 'Annual stepped-up SIP');
    finalMonthlySip = monthlySip;
    let yearlyInvested = 0;

    for (let m = 0; m < 12; m++) {
      runningInvested += monthlySip;
      yearlyInvested += monthlySip;
      if (timing === 'beginning') {
        runningCorpus = (runningCorpus + monthlySip) * (1 + monthlyRate);
      } else {
        runningCorpus = runningCorpus * (1 + monthlyRate) + monthlySip;
      }
      assertSafeFinancialNumber(runningCorpus);
    }

    const cumulativeInvestedRounded = roundRupees(runningInvested);
    const corpusValueRounded = roundRupees(runningCorpus);

    yearlyBreakdown.push({
      year: yearIdx + 1,
      yearLabel: `Yr ${yearIdx + 1}`,
      monthlySip: roundRupees(monthlySip),
      exactMonthlySip: roundPaise(monthlySip),
      yearlyInvested: roundRupees(yearlyInvested),
      cumulativeInvested: cumulativeInvestedRounded,
      estimatedReturns: corpusValueRounded - cumulativeInvestedRounded,
      corpusValue: corpusValueRounded
    });
  }

  const exactTotalInvested = roundPaise(runningInvested);
  const exactMaturityValue = roundPaise(runningCorpus);
  const exactTotalInterest = roundPaise(exactMaturityValue - exactTotalInvested);

  const totalInvested = roundRupees(runningInvested);
  const maturityValue = roundRupees(runningCorpus);
  const totalInterest = maturityValue - totalInvested;
  const returnsMultiple =
    runningInvested > 0 ? Number((runningCorpus / runningInvested).toFixed(2)) : 0;

  // Baseline flat SIP uses identical assumptions except step-up = 0
  const flatBaseline = calculateRegularSIP({
    monthlyInvestment: P0,
    annualReturn: annualRate,
    years: durationYears,
    contributionTiming: timing
  });

  return {
    mode: 'stepup',
    inputs: validation.sanitized,
    totalInvested,
    totalInterest,
    maturityValue,
    exactTotalInvested,
    exactTotalInterest,
    exactMaturityValue,
    returnsMultiple,
    finalMonthlySip: roundRupees(finalMonthlySip),
    flatBaseline: {
      totalInvested: flatBaseline.totalInvested,
      totalInterest: flatBaseline.totalInterest,
      maturityValue: flatBaseline.maturityValue,
      returnsMultiple: flatBaseline.returnsMultiple,
      extraWealthFromStepUp: maturityValue - flatBaseline.maturityValue,
      exactExtraWealthFromStepUp: roundPaise(
        exactMaturityValue - flatBaseline.exactMaturityValue
      ),
      extraInvestedFromStepUp: totalInvested - flatBaseline.totalInvested
    },
    yearlyBreakdown
  };
}

/**
 * Calculate required monthly SIP to reach a target corpus, accounting for optional existing savings.
 */
function calculateTargetSIP(rawInputs = {}) {
  const validation = validateTargetInputs(rawInputs);
  if (!validation.valid) {
    throw createValidationError(validation.message, validation.errors);
  }

  const {
    targetCorpus: target,
    years: durationYears,
    annualReturn: annualRate,
    existingSavings: savings,
    contributionTiming: timing
  } = validation.sanitized;

  const monthlyRate = annualRate / 100 / 12;
  const totalMonths = durationYears * 12;

  const rawFvExisting = savings * Math.pow(1 + monthlyRate, totalMonths);
  assertSafeFinancialNumber(rawFvExisting, 'Future value of existing savings');

  const remainingTargetRaw = Math.max(0, target - rawFvExisting);
  const factor = getAnnuityFactor(monthlyRate, totalMonths, timing);
  const rawRequiredMonthlySip = remainingTargetRaw === 0 ? 0 : remainingTargetRaw / factor;

  const requiredMonthlySip = roundRupees(rawRequiredMonthlySip);
  const futureValueOfExistingSavings = roundRupees(rawFvExisting);
  const totalSipInvested = roundRupees(rawRequiredMonthlySip * totalMonths);
  const totalInvested = roundRupees(savings + rawRequiredMonthlySip * totalMonths);
  const projectedCorpus = roundRupees(rawFvExisting + rawRequiredMonthlySip * factor);
  const estimatedReturns = projectedCorpus - totalInvested;

  const yearlyBreakdown = Array.from({ length: durationYears }, (_, index) => {
    const year = index + 1;
    const monthsElapsed = year * 12;
    const existingValue = savings * Math.pow(1 + monthlyRate, monthsElapsed);
    const sipValue = rawRequiredMonthlySip * getAnnuityFactor(monthlyRate, monthsElapsed, timing);
    const cumulativeInvested = roundRupees(savings + rawRequiredMonthlySip * monthsElapsed);
    const corpusValue = roundRupees(existingValue + sipValue);

    return {
      year,
      yearLabel: `Yr ${year}`,
      cumulativeInvested,
      existingSavingsValue: roundRupees(existingValue),
      sipValue: roundRupees(sipValue),
      estimatedReturns: corpusValue - cumulativeInvested,
      corpusValue
    };
  });

  return {
    mode: 'target',
    inputs: validation.sanitized,
    requiredMonthlySip,
    exactRequiredMonthlySip: roundPaise(rawRequiredMonthlySip),
    futureValueOfExistingSavings,
    remainingTargetFromSip: roundRupees(remainingTargetRaw),
    totalSipInvested,
    totalInvested,
    estimatedReturns,
    projectedCorpus,
    isAlreadyCovered: remainingTargetRaw === 0,
    yearlyBreakdown
  };
}

/**
 * Calculate inflation-adjusted goal cost and required monthly SIP.
 * Clearly separates today's purchasing power (real terms) from future nominal amounts.
 */
function calculateInflationAdjustedGoal(rawInputs = {}) {
  const validation = validateInflationInputs(rawInputs);
  if (!validation.valid) {
    throw createValidationError(validation.message, validation.errors);
  }

  const {
    currentGoalCost: todayCost,
    expectedInflation: inflationRate,
    years: durationYears,
    expectedReturn: returnRate,
    existingSavings: savings,
    contributionTiming: timing
  } = validation.sanitized;

  const inflationFactor = Math.pow(1 + inflationRate / 100, durationYears);
  const rawFutureCost = todayCost * inflationFactor;
  assertSafeFinancialNumber(rawFutureCost, 'Future nominal goal cost');

  const futureGoalCost = roundRupees(rawFutureCost);
  const inflationImpactAmount = futureGoalCost - roundRupees(todayCost);

  const realAnnualReturn = Number(
    ((((1 + returnRate / 100) / (1 + inflationRate / 100)) - 1) * 100).toFixed(2)
  );

  // Target calculation allows up to 10B, guard if inflated cost exceeds 10B gracefully
  const monthlyRate = returnRate / 100 / 12;
  const totalMonths = durationYears * 12;
  const rawFvExisting = savings * Math.pow(1 + monthlyRate, totalMonths);
  const remainingFutureRaw = Math.max(0, rawFutureCost - rawFvExisting);
  const factor = getAnnuityFactor(monthlyRate, totalMonths, timing);
  const rawRequiredSip = remainingFutureRaw === 0 ? 0 : remainingFutureRaw / factor;

  const totalInvested = roundRupees(savings + rawRequiredSip * totalMonths);
  const projectedCorpus = roundRupees(rawFvExisting + rawRequiredSip * factor);
  const estimatedReturns = projectedCorpus - totalInvested;

  const yearlyBreakdown = Array.from({ length: durationYears }, (_, index) => {
    const year = index + 1;
    const monthsElapsed = year * 12;
    const existingValue = savings * Math.pow(1 + monthlyRate, monthsElapsed);
    const sipValue = rawRequiredSip * getAnnuityFactor(monthlyRate, monthsElapsed, timing);
    const cumulativeInvested = roundRupees(savings + rawRequiredSip * monthsElapsed);
    const corpusValue = roundRupees(existingValue + sipValue);
    const deflator = Math.pow(1 + inflationRate / 100, year);

    return {
      year,
      yearLabel: `Yr ${year}`,
      cumulativeInvested,
      existingSavingsValue: roundRupees(existingValue),
      sipValue: roundRupees(sipValue),
      estimatedReturns: corpusValue - cumulativeInvested,
      corpusValue,
      nominalGoalAtYear: roundRupees(todayCost * deflator),
      realPurchasingPower: roundRupees(corpusValue / deflator)
    };
  });

  const unadjustedPlan = calculateTargetSIP({
    targetCorpus: todayCost,
    years: durationYears,
    annualReturn: returnRate,
    existingSavings: savings,
    contributionTiming: timing
  });

  const requiredMonthlySip = roundRupees(rawRequiredSip);

  return {
    mode: 'inflation',
    inputs: validation.sanitized,
    todaysPurchasingPower: roundRupees(todayCost),
    futureGoalCost,
    inflationImpactAmount,
    inflationMultiplier: Number(inflationFactor.toFixed(2)),
    realAnnualReturn,
    requiredMonthlySip,
    requiredMonthlySipWithoutInflation: unadjustedPlan.requiredMonthlySip,
    extraMonthlySipDueToInflation: Math.max(
      0,
      requiredMonthlySip - unadjustedPlan.requiredMonthlySip
    ),
    futureValueOfExistingSavings: roundRupees(rawFvExisting),
    totalInvested,
    estimatedReturns,
    projectedCorpus,
    isAlreadyCovered: remainingFutureRaw === 0,
    yearlyBreakdown
  };
}

/**
 * Evaluate and compare multiple SIP scenarios side by side.
 */
function compareScenarios(scenarios = []) {
  if (!Array.isArray(scenarios) || scenarios.length === 0) {
    throw createValidationError('At least one scenario is required for comparison');
  }
  if (scenarios.length > 10) {
    throw createValidationError('You can compare at most 10 scenarios at once');
  }

  const evaluated = scenarios.map((item, idx) => {
    const validation = validateScenarioInputs(item);
    if (!validation.valid) {
      throw createValidationError(
        `Scenario "${item.label || idx + 1}": ${validation.message}`,
        validation.errors
      );
    }

    const label =
      typeof item.label === 'string' && item.label.trim()
        ? item.label.trim().slice(0, 60)
        : `Scenario ${idx + 1}`;

    const sanitized = validation.sanitized;
    const hasStepUp =
      sanitized.stepUpValue !== undefined && Number(sanitized.stepUpValue) > 0;

    const calc = hasStepUp
      ? calculateStepUpSIP(sanitized)
      : calculateRegularSIP(sanitized);

    const monthlyInvestment = hasStepUp
      ? sanitized.initialMonthlyInvestment
      : sanitized.monthlyInvestment;

    return {
      id: item.id || `scenario-${idx + 1}`,
      label,
      monthlyInvestment: roundRupees(monthlyInvestment),
      years: calc.inputs.years,
      annualReturn: calc.inputs.annualReturn,
      contributionTiming: calc.inputs.contributionTiming,
      stepUpType: hasStepUp ? calc.inputs.stepUpType : 'none',
      stepUpValue: hasStepUp ? calc.inputs.stepUpValue : 0,
      totalInvested: calc.totalInvested,
      totalInterest: calc.totalInterest,
      maturityValue: calc.maturityValue,
      exactTotalInvested: calc.exactTotalInvested,
      exactTotalInterest: calc.exactTotalInterest,
      exactMaturityValue: calc.exactMaturityValue,
      returnsMultiple: calc.returnsMultiple,
      extraWealthVsFlat: hasStepUp ? calc.flatBaseline.extraWealthFromStepUp : 0,
      yearlyBreakdown: calc.yearlyBreakdown
    };
  });

  const maxYears = Math.max(...evaluated.map((s) => s.years));
  const timelineChartData = Array.from({ length: maxYears }, (_, index) => {
    const year = index + 1;
    const point = { year, yearLabel: `Yr ${year}` };
    evaluated.forEach((scenario, idx) => {
      const key = `scenario_${idx}`;
      const match = scenario.yearlyBreakdown.find((y) => y.year === year);
      point[key] = match ? match.corpusValue : null;
    });
    return point;
  });

  const bestCorpusScenario = evaluated.reduce((best, cur) =>
    cur.maturityValue > best.maturityValue ? cur : best
  );

  return {
    scenarios: evaluated,
    timelineChartData,
    summary: {
      count: evaluated.length,
      highestMaturityLabel: bestCorpusScenario.label,
      highestMaturityValue: bestCorpusScenario.maturityValue
    }
  };
}

/**
 * Dispatcher for calculating any supported SIP plan mode from a unified payload.
 */
function calculatePlanByMode(planType = 'regular', inputs = {}) {
  const validation = validatePlanPayload(planType, inputs);
  if (!validation.valid) {
    throw createValidationError(validation.message, validation.errors);
  }

  switch (planType) {
    case 'regular':
      return calculateRegularSIP(validation.sanitized);
    case 'stepup':
      return calculateStepUpSIP(validation.sanitized);
    case 'target':
      return calculateTargetSIP(validation.sanitized);
    case 'inflation':
      return calculateInflationAdjustedGoal(validation.sanitized);
    default:
      throw createValidationError(`Unsupported planType: ${planType}`);
  }
}

module.exports = {
  calculateRegularSIP,
  calculateStepUpSIP,
  calculateTargetSIP,
  calculateInflationAdjustedGoal,
  compareScenarios,
  calculatePlanByMode,
  getAnnuityFactor
};
