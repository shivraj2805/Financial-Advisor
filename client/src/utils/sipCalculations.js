/**
 * Client-side deterministic SIP calculation utilities mirroring server/services/sipCalculationService.js.
 *
 * Uses the identical canonical validation schema (sipValidation.js) so invalid inputs
 * are rejected before any calculation or chart rendering occurs.
 */

import {
  validateRegularInputs,
  validateStepUpInputs,
  validateTargetInputs,
  validateInflationInputs,
  validateScenarioInputs
} from './sipValidation';

function roundRupees(value) {
  return Math.round(Number(value) || 0);
}

function roundPaise(value) {
  return Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;
}

function isOverflow(value) {
  return !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER;
}

export function formatINR(value, { decimals = 0 } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  if (Math.abs(num) >= 1e15) {
    return formatINRCompact(num);
  }
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  const rounded = decimals > 0 ? roundPaise(abs) : Math.round(abs);
  return `${sign}₹${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
}

export function formatINRCompact(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);

  if (abs >= 1e7) {
    const crores = abs / 1e7;
    if (crores >= 1e12) {
      return `${sign}₹${(crores / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr Cr`;
    }
    return `${sign}₹${crores.toLocaleString('en-IN', {
      maximumFractionDigits: crores >= 100 ? 0 : 2
    })} Cr`;
  }
  if (abs >= 1e5) {
    return `${sign}₹${(abs / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 1 })} L`;
  }
  if (abs >= 1e3) {
    return `${sign}₹${(abs / 1e3).toLocaleString('en-IN', { maximumFractionDigits: 0 })} K`;
  }
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

export function getAnnuityFactor(monthlyRate, months, contributionTiming = 'beginning') {
  if (months <= 0) return 0;
  if (monthlyRate === 0) return months;
  const baseFactor = (Math.pow(1 + monthlyRate, months) - 1) / monthlyRate;
  return contributionTiming === 'beginning' ? baseFactor * (1 + monthlyRate) : baseFactor;
}

export function calculateRegularSIP(rawInputs = {}) {
  const validation = validateRegularInputs(rawInputs);
  if (!validation.valid) {
    const err = new Error(validation.message);
    err.fieldErrors = validation.errors;
    throw err;
  }

  const {
    monthlyInvestment: P,
    annualReturn: annualRate,
    years: durationYears,
    contributionTiming: timing
  } = validation.sanitized;

  const monthlyRate = annualRate / 100 / 12;
  const totalMonths = durationYears * 12;

  const rawMaturityValue = P * getAnnuityFactor(monthlyRate, totalMonths, timing);
  const rawTotalInvested = P * totalMonths;

  if (isOverflow(rawMaturityValue)) {
    throw new Error(
      'Projected corpus exceeds safe calculation precision limits. Please lower duration or monthly investment.'
    );
  }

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
      corpusValue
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
    yearlyBreakdown
  };
}

export function calculateStepUpSIP(rawInputs = {}) {
  const validation = validateStepUpInputs(rawInputs);
  if (!validation.valid) {
    const err = new Error(validation.message);
    err.fieldErrors = validation.errors;
    throw err;
  }

  const {
    initialMonthlyInvestment: P0,
    annualReturn: annualRate,
    years: durationYears,
    stepUpType: type,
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
      type === 'fixed'
        ? P0 + yearIdx * stepVal
        : P0 * Math.pow(1 + stepVal / 100, yearIdx);

    if (isOverflow(monthlySip)) {
      throw new Error(
        'Annual stepped-up SIP exceeds safe calculation precision limits. Please reduce step-up rate or duration.'
      );
    }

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
      if (isOverflow(runningCorpus)) {
        throw new Error(
          'Projected corpus exceeds safe calculation precision limits. Please reduce duration, step-up rate, or monthly amount.'
        );
      }
    }

    const cumulativeInvested = roundRupees(runningInvested);
    const corpusValue = roundRupees(runningCorpus);

    yearlyBreakdown.push({
      year: yearIdx + 1,
      yearLabel: `Yr ${yearIdx + 1}`,
      monthlySip: roundRupees(monthlySip),
      exactMonthlySip: roundPaise(monthlySip),
      yearlyInvested: roundRupees(yearlyInvested),
      cumulativeInvested,
      estimatedReturns: corpusValue - cumulativeInvested,
      corpusValue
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

export function calculateTargetSIP(rawInputs = {}) {
  const validation = validateTargetInputs(rawInputs);
  if (!validation.valid) {
    const err = new Error(validation.message);
    err.fieldErrors = validation.errors;
    throw err;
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
  if (isOverflow(rawFvExisting)) {
    throw new Error('Future value of existing savings exceeds safe calculation limits.');
  }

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

export function calculateInflationAdjustedGoal(rawInputs = {}) {
  const validation = validateInflationInputs(rawInputs);
  if (!validation.valid) {
    const err = new Error(validation.message);
    err.fieldErrors = validation.errors;
    throw err;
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
  if (isOverflow(rawFutureCost)) {
    throw new Error('Future inflated goal cost exceeds safe calculation limits.');
  }

  const futureGoalCost = roundRupees(rawFutureCost);
  const inflationImpactAmount = futureGoalCost - roundRupees(todayCost);

  const realAnnualReturn = Number(
    ((((1 + returnRate / 100) / (1 + inflationRate / 100)) - 1) * 100).toFixed(2)
  );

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

export function evaluateScenario(scenario, index = 0) {
  const validation = validateScenarioInputs(scenario);
  if (!validation.valid) {
    return {
      id: scenario.id || `scenario-${index + 1}`,
      label: scenario.label?.trim() || `Scenario ${index + 1}`,
      isValid: false,
      validationError: validation.message,
      monthlyInvestment: 0,
      period: 0,
      years: 0,
      expectedReturn: 0,
      annualReturn: 0,
      contributionTiming: scenario.contributionTiming === 'end' ? 'end' : 'beginning',
      stepUpType: 'none',
      stepUpValue: 0,
      totalInvested: 0,
      totalInterest: 0,
      maturityValue: 0,
      returnsMultiple: 0,
      extraWealthVsFlat: 0,
      yearlyBreakdown: []
    };
  }

  const sanitized = validation.sanitized;
  const hasStepUp =
    sanitized.stepUpValue !== undefined && Number(sanitized.stepUpValue) > 0;

  try {
    const calc = hasStepUp
      ? calculateStepUpSIP(sanitized)
      : calculateRegularSIP(sanitized);

    const monthlyInvestment = hasStepUp
      ? sanitized.initialMonthlyInvestment
      : sanitized.monthlyInvestment;

    return {
      id: scenario.id || `scenario-${index + 1}`,
      label: scenario.label?.trim() || `Scenario ${index + 1}`,
      isValid: true,
      validationError: '',
      monthlyInvestment: roundRupees(monthlyInvestment),
      period: calc.inputs.years,
      years: calc.inputs.years,
      expectedReturn: calc.inputs.annualReturn,
      annualReturn: calc.inputs.annualReturn,
      contributionTiming: calc.inputs.contributionTiming,
      stepUpType: hasStepUp ? calc.inputs.stepUpType : 'none',
      stepUpValue: hasStepUp ? calc.inputs.stepUpValue : 0,
      totalInvested: calc.totalInvested,
      totalInterest: calc.totalInterest,
      maturityValue: calc.maturityValue,
      returnsMultiple: calc.returnsMultiple,
      extraWealthVsFlat: hasStepUp ? calc.flatBaseline.extraWealthFromStepUp : 0,
      yearlyBreakdown: calc.yearlyBreakdown
    };
  } catch (err) {
    return {
      id: scenario.id || `scenario-${index + 1}`,
      label: scenario.label?.trim() || `Scenario ${index + 1}`,
      isValid: false,
      validationError: err.message,
      monthlyInvestment: 0,
      period: 0,
      years: 0,
      expectedReturn: 0,
      annualReturn: 0,
      contributionTiming: 'beginning',
      stepUpType: 'none',
      stepUpValue: 0,
      totalInvested: 0,
      totalInterest: 0,
      maturityValue: 0,
      returnsMultiple: 0,
      extraWealthVsFlat: 0,
      yearlyBreakdown: []
    };
  }
}

export function buildComparisonTimeline(evaluatedScenarios = []) {
  const validScenarios = evaluatedScenarios.filter((s) => s.isValid !== false && s.years > 0);
  if (!validScenarios.length) return [];
  const maxYears = Math.max(...validScenarios.map((s) => s.years));
  return Array.from({ length: maxYears }, (_, index) => {
    const year = index + 1;
    const row = { year, yearLabel: `Yr ${year}` };
    evaluatedScenarios.forEach((scenario, idx) => {
      if (scenario.isValid === false) return;
      const match = scenario.yearlyBreakdown?.find((y) => y.year === year);
      row[`scenario_${idx}`] = match ? match.corpusValue : null;
    });
    return row;
  });
}
