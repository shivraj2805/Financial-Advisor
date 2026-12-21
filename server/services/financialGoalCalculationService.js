/**
 * Pure, Deterministic Financial Goal Calculation Engine.
 *
 * Reuses `getAnnuityFactor`, `calculateRegularSIP`, and `calculateStepUpSIP`
 * from `sipCalculationService.js` so all FinAdvise SIP math, timing conventions
 * (beginning vs end of month), and rounding rules remain 100% unified.
 */

const {
  getAnnuityFactor,
  calculateRegularSIP,
  calculateStepUpSIP
} = require('./sipCalculationService');
const {
  createValidationError,
  validateFinancialGoalInputs,
  validateGoalScenariosInput
} = require('./financialGoalValidationService');

function roundRupees(val) {
  return Math.round(Number(val) || 0);
}

function roundPaise(val) {
  return Math.round(((Number(val) || 0) + Number.EPSILON) * 100) / 100;
}

function assertSafeNumber(val, label = 'Calculated goal value') {
  if (!Number.isFinite(val) || Math.abs(val) > Number.MAX_SAFE_INTEGER) {
    throw createValidationError(
      `${label} exceeds safe calculation precision limits. Please adjust goal cost, inflation, return, or horizon.`
    );
  }
}

/**
 * Computes the unit accumulation factor for a ₹1 initial monthly SIP with an annual step-up percentage
 * across `totalMonths` months (stepping up after each completed 12-month block).
 * When `throwOnOverflow` is false (exploratory feasibility checks), overflow safely returns `Infinity`.
 */
function getStepUpUnitFactor(
  monthlyRate,
  totalMonths,
  stepUpPct = 0,
  timing = 'beginning',
  { throwOnOverflow = true } = {}
) {
  if (totalMonths <= 0) return 0;
  if (!stepUpPct || stepUpPct === 0 || totalMonths <= 12) {
    return getAnnuityFactor(monthlyRate, totalMonths, timing);
  }

  let running = 0;
  for (let m = 0; m < totalMonths; m += 1) {
    const yearIdx = Math.floor(m / 12);
    const unitContribution = Math.pow(1 + stepUpPct / 100, yearIdx);
    if (timing === 'beginning') {
      running = (running + unitContribution) * (1 + monthlyRate);
    } else {
      running = running * (1 + monthlyRate) + unitContribution;
    }
    if (!Number.isFinite(running) || Math.abs(running) > Number.MAX_SAFE_INTEGER) {
      if (throwOnOverflow) {
        assertSafeNumber(running, 'Step-up SIP accumulation factor');
      }
      return Infinity;
    }
  }
  return running;
}

/**
 * Simulates SIP future value & total invested for an arbitrary monthly amount across `totalMonths`.
 * Reuses `calculateRegularSIP` / `calculateStepUpSIP` directly for exact integer-year horizons.
 */
function simulateSipProjection({
  monthlyInvestment,
  annualReturn,
  totalMonths,
  strategy = 'regular',
  stepUpPercentage = 0,
  contributionTiming = 'beginning'
}) {
  if (totalMonths <= 0 || monthlyInvestment <= 0) {
    return {
      totalInvested: 0,
      exactTotalInvested: 0,
      maturityValue: 0,
      exactMaturityValue: 0,
      totalInterest: 0,
      finalMonthlySip: roundRupees(monthlyInvestment)
    };
  }

  const isWholeYears = totalMonths >= 12 && totalMonths % 12 === 0;
  if (isWholeYears) {
    const years = totalMonths / 12;
    if (strategy === 'stepup' && stepUpPercentage > 0) {
      const res = calculateStepUpSIP({
        initialMonthlyInvestment: monthlyInvestment,
        annualReturn,
        years,
        stepUpType: 'percentage',
        stepUpValue: stepUpPercentage,
        contributionTiming
      });
      return {
        totalInvested: res.totalInvested,
        exactTotalInvested: res.exactTotalInvested,
        maturityValue: res.maturityValue,
        exactMaturityValue: res.exactMaturityValue,
        totalInterest: res.totalInterest,
        finalMonthlySip: res.finalMonthlySip
      };
    }

    const res = calculateRegularSIP({
      monthlyInvestment,
      annualReturn,
      years,
      contributionTiming
    });
    return {
      totalInvested: res.totalInvested,
      exactTotalInvested: res.exactTotalInvested,
      maturityValue: res.maturityValue,
      exactMaturityValue: res.exactMaturityValue,
      totalInterest: res.totalInterest,
      finalMonthlySip: roundRupees(monthlyInvestment)
    };
  }

  const monthlyRate = annualReturn / 100 / 12;
  let runningCorpus = 0;
  let runningInvested = 0;
  let lastMonthly = monthlyInvestment;

  for (let m = 0; m < totalMonths; m += 1) {
    const yearIdx = Math.floor(m / 12);
    const monthlySip =
      strategy === 'stepup' && stepUpPercentage > 0
        ? monthlyInvestment * Math.pow(1 + stepUpPercentage / 100, yearIdx)
        : monthlyInvestment;
    lastMonthly = monthlySip;
    runningInvested += monthlySip;
    if (contributionTiming === 'beginning') {
      runningCorpus = (runningCorpus + monthlySip) * (1 + monthlyRate);
    } else {
      runningCorpus = runningCorpus * (1 + monthlyRate) + monthlySip;
    }
    assertSafeNumber(runningCorpus, 'SIP maturity projection');
  }

  const totalInvested = roundRupees(runningInvested);
  const maturityValue = roundRupees(runningCorpus);
  return {
    totalInvested,
    exactTotalInvested: roundPaise(runningInvested),
    maturityValue,
    exactMaturityValue: roundPaise(runningCorpus),
    totalInterest: maturityValue - totalInvested,
    finalMonthlySip: roundRupees(lastMonthly)
  };
}

/**
 * Projects each linked SipPlan over `horizonMonths` using its OWN planType (`regular` vs `stepup`),
 * stepUpValue, contributionTiming, SIP duration, and stored annualReturn (falling back to goalReturnPct if unset).
 * If a linked SIP ends earlier than the goal horizon, its accumulated balance continues compounding
 * for the remaining months at its annualReturn assumption.
 */
function projectLinkedSipPlans(linkedSipPlans = [], { horizonMonths, goalReturnPct }) {
  if (!Array.isArray(linkedSipPlans) || linkedSipPlans.length === 0 || horizonMonths <= 0) {
    return {
      totalMonthlyContribution: 0,
      exactProjectedCorpus: 0,
      projectedCorpus: 0,
      exactTotalInvested: 0,
      totalInvested: 0,
      breakdown: []
    };
  }

  let totalMonthly = 0;
  let totalExactCorpus = 0;
  let totalExactInvested = 0;
  const breakdown = [];

  for (const sip of linkedSipPlans) {
    const monthly = Math.max(0, Number(sip.monthlyContribution ?? sip.monthlyInvestment ?? 0) || 0);
    const sipYears = Number(sip.years || 0);
    const sipTotalMonths = sipYears > 0 ? Math.max(1, Math.round(sipYears * 12)) : horizonMonths;
    const activeContributionMonths = Math.min(horizonMonths, sipTotalMonths);
    const remainingCompoundingMonths = Math.max(0, horizonMonths - activeContributionMonths);

    const isStepUp = sip.planType === 'stepup' && Number(sip.stepUpValue || 0) > 0;
    const stepUpType = sip.stepUpType || 'percentage';
    const stepUpValue = isStepUp ? Number(sip.stepUpValue || 0) : 0;
    const annualReturnUsed = Number.isFinite(Number(sip.annualReturn))
      ? Number(sip.annualReturn)
      : goalReturnPct;
    const timing = sip.contributionTiming === 'end' ? 'end' : 'beginning';

    let sim;
    if (isStepUp && stepUpType === 'fixed' && activeContributionMonths >= 12 && activeContributionMonths % 12 === 0) {
      sim = calculateStepUpSIP({
        initialMonthlyInvestment: monthly,
        annualReturn: annualReturnUsed,
        years: activeContributionMonths / 12,
        stepUpType: 'fixed',
        stepUpValue,
        contributionTiming: timing
      });
    } else if (isStepUp && stepUpType === 'fixed') {
      // Fractional-year fixed-amount step-up SIP
      const r = annualReturnUsed / 100 / 12;
      let corpus = 0;
      let invested = 0;
      for (let m = 0; m < activeContributionMonths; m += 1) {
        const yr = Math.floor(m / 12);
        const amt = monthly + yr * stepUpValue;
        invested += amt;
        corpus = timing === 'beginning' ? (corpus + amt) * (1 + r) : corpus * (1 + r) + amt;
        assertSafeNumber(corpus, 'Linked SIP projection');
      }
      sim = {
        exactTotalInvested: roundPaise(invested),
        exactMaturityValue: roundPaise(corpus)
      };
    } else {
      sim = simulateSipProjection({
        monthlyInvestment: monthly,
        annualReturn: annualReturnUsed,
        totalMonths: activeContributionMonths,
        strategy: isStepUp ? 'stepup' : 'regular',
        stepUpPercentage: isStepUp ? stepUpValue : 0,
        contributionTiming: timing
      });
    }

    const monthlySipRate = annualReturnUsed / 100 / 12;
    const postContributionCompoundFactor = Math.pow(1 + monthlySipRate, remainingCompoundingMonths);
    const finalExactCorpus = sim.exactMaturityValue * postContributionCompoundFactor;
    assertSafeNumber(finalExactCorpus, 'Linked SIP horizon projection');

    totalMonthly += monthly;
    totalExactCorpus += finalExactCorpus;
    totalExactInvested += sim.exactTotalInvested;

    breakdown.push({
      _id: sip._id,
      name: sip.name,
      planType: sip.planType || 'regular',
      monthlyContribution: roundRupees(monthly),
      stepUpValue: isStepUp ? stepUpValue : 0,
      contributionTiming: timing,
      annualReturnUsed,
      activeContributionMonths,
      totalInvested: roundRupees(sim.exactTotalInvested),
      projectedCorpus: roundRupees(finalExactCorpus)
    });
  }

  return {
    totalMonthlyContribution: roundRupees(totalMonthly),
    exactProjectedCorpus: totalExactCorpus,
    projectedCorpus: roundRupees(totalExactCorpus),
    exactTotalInvested: totalExactInvested,
    totalInvested: roundRupees(totalExactInvested),
    breakdown
  };
}

/**
 * Core deterministic Goal calculation:
 * 1. Future inflation-adjusted target
 * 2. Future value of total starting capital (currentSavings + existingInvestmentAmount, counted once)
 * 3. Required monthly SIP (regular & step-up)
 * 4. Linked SIPs + unallocated monthly budget feasibility & overflow-safe alternatives
 * 5. Period-by-period growth trajectory
 */
function calculateGoalPlan(
  rawInputs = {},
  {
    referenceDate,
    allowExpired = false,
    linkedSipPlans = [],
    linkedSipMonthlyContribution = 0
  } = {}
) {
  const validation = validateFinancialGoalInputs(rawInputs, {
    requireMeta: false,
    referenceDate,
    allowExpired
  });
  if (!validation.valid) {
    throw createValidationError(validation.message, validation.errors);
  }

  const s = validation.sanitized;
  const isExpired = Boolean(s.isExpired || s.totalMonths === 0);
  const totalMonths = s.totalMonths;
  const exactYears = totalMonths / 12;
  const monthlyRate = s.expectedReturn / 100 / 12;

  // For stored matured goals (`totalMonths === 0`), preserve original target horizon's inflation target
  const targetHorizonYears =
    isExpired && Number(rawInputs.durationYears) > 0 ? Number(rawInputs.durationYears) : exactYears;

  // A. Inflation-adjusted future cost
  const inflationFactor = Math.pow(1 + s.expectedInflation / 100, targetHorizonYears);
  const rawFutureTarget = s.currentCost * inflationFactor;
  assertSafeNumber(rawFutureTarget, 'Inflation-adjusted future goal amount');

  const todaysCost = roundRupees(s.currentCost);
  const futureTargetAmount = roundRupees(rawFutureTarget);
  const inflationImpactAmount = futureTargetAmount - todaysCost;

  // Fisher equation for real annual return
  const realAnnualReturn = Number(
    ((((1 + s.expectedReturn / 100) / (1 + s.expectedInflation / 100)) - 1) * 100).toFixed(2)
  );

  // B. Starting capital growth (strictly counted once: currentSavings + existingInvestmentAmount)
  const totalStartingCapitalRaw = s.currentSavings + s.existingInvestmentAmount;
  const rawFvExisting = totalStartingCapitalRaw * Math.pow(1 + monthlyRate, totalMonths);
  assertSafeNumber(rawFvExisting, 'Future value of existing savings');

  const totalStartingCapital = roundRupees(totalStartingCapitalRaw);
  const futureValueOfExistingSavings = roundRupees(rawFvExisting);

  // C. Remaining gap after existing savings growth
  const remainingTargetRaw = Math.max(0, rawFutureTarget - rawFvExisting);
  const isAlreadyCovered = remainingTargetRaw <= 1;

  // D. Required monthly SIP (Flat Regular + Step-Up option)
  const regularAnnuityFactor = getAnnuityFactor(monthlyRate, totalMonths, s.contributionTiming);
  const rawRequiredRegularSip =
    totalMonths === 0 || remainingTargetRaw <= 0 || regularAnnuityFactor === 0
      ? 0
      : remainingTargetRaw / regularAnnuityFactor;

  const activeStepUpPct = s.strategy === 'stepup' ? s.stepUpPercentage : 0;
  const stepUpFactor = getStepUpUnitFactor(
    monthlyRate,
    totalMonths,
    activeStepUpPct,
    s.contributionTiming
  );
  const rawRequiredActiveSip =
    totalMonths === 0 || remainingTargetRaw <= 0 || stepUpFactor === 0
      ? 0
      : remainingTargetRaw / stepUpFactor;

  const benchmarkStepUpPct = s.strategy === 'stepup' && s.stepUpPercentage > 0 ? s.stepUpPercentage : 10;
  const benchmarkStepUpFactor = getStepUpUnitFactor(
    monthlyRate,
    totalMonths,
    benchmarkStepUpPct,
    s.contributionTiming
  );
  const rawRequiredStepUpBenchmarkSip =
    totalMonths === 0 || remainingTargetRaw <= 0 || benchmarkStepUpFactor === 0
      ? 0
      : remainingTargetRaw / benchmarkStepUpFactor;

  const requiredMonthlySip = roundRupees(rawRequiredActiveSip);
  const requiredRegularMonthlySip = roundRupees(rawRequiredRegularSip);
  const requiredStepUpInitialSip = roundRupees(rawRequiredStepUpBenchmarkSip);

  const requiredPlanSim = simulateSipProjection({
    monthlyInvestment: rawRequiredActiveSip,
    annualReturn: s.expectedReturn,
    totalMonths,
    strategy: s.strategy,
    stepUpPercentage: activeStepUpPct,
    contributionTiming: s.contributionTiming
  });

  const requiredPlanTotalInvested = roundRupees(
    totalStartingCapitalRaw + requiredPlanSim.exactTotalInvested
  );
  const requiredPlanMaturity = roundRupees(rawFvExisting + requiredPlanSim.exactMaturityValue);
  const requiredPlanEstimatedReturns = requiredPlanMaturity - requiredPlanTotalInvested;

  // E. Goal Feasibility: evaluate linked SIPs using their OWN strategies + unallocated monthly budget separately
  const hasExplicitLinkedSips = Array.isArray(linkedSipPlans) && linkedSipPlans.length > 0;
  const effectiveLinkedSips = hasExplicitLinkedSips
    ? linkedSipPlans
    : linkedSipMonthlyContribution > 0
      ? [
          {
            _id: null,
            name: 'Linked SIP Commitment',
            planType: 'regular',
            monthlyContribution: Number(linkedSipMonthlyContribution),
            stepUpValue: 0,
            annualReturn: s.expectedReturn,
            years: exactYears,
            contributionTiming: s.contributionTiming
          }
        ]
      : [];

  const linkedProjection = projectLinkedSipPlans(effectiveLinkedSips, {
    horizonMonths: totalMonths,
    goalReturnPct: s.expectedReturn
  });

  const linkedSipMonthly = linkedProjection.totalMonthlyContribution;
  const unallocatedMonthlyBudget = Math.max(0, s.monthlyBudget - linkedSipMonthly);
  const effectiveMonthlyCommitment = linkedSipMonthly + unallocatedMonthlyBudget;

  const unallocatedBudgetSim = simulateSipProjection({
    monthlyInvestment: unallocatedMonthlyBudget,
    annualReturn: s.expectedReturn,
    totalMonths,
    strategy: s.strategy,
    stepUpPercentage: activeStepUpPct,
    contributionTiming: s.contributionTiming
  });

  const rawProjectedWithBudget =
    rawFvExisting +
    linkedProjection.exactProjectedCorpus +
    unallocatedBudgetSim.exactMaturityValue;
  const projectedCorpusWithBudget = roundRupees(rawProjectedWithBudget);
  const budgetTotalInvested = roundRupees(
    totalStartingCapitalRaw +
      linkedProjection.exactTotalInvested +
      unallocatedBudgetSim.exactTotalInvested
  );
  const budgetEstimatedReturns = projectedCorpusWithBudget - budgetTotalInvested;

  const rawGap = rawFutureTarget - rawProjectedWithBudget;
  const shortfallWithBudget = rawGap > 1 ? roundRupees(rawGap) : 0;
  const surplusWithBudget = rawGap < -1 ? roundRupees(Math.abs(rawGap)) : 0;
  const isFeasible = rawGap <= 1;

  // Alternatives when goal is NOT feasible and horizon > 0 (overflow-safe)
  let feasibilityAlternatives = null;
  if (!isFeasible && totalMonths > 0) {
    // 1. Increase monthly investment (rounded difference on unrounded active SIP vs commitment)
    const additionalMonthlySipNeeded = Math.max(
      0,
      roundRupees(rawRequiredActiveSip - effectiveMonthlyCommitment)
    );

    // 2. Increase duration (overflow-safe search up to 600 months)
    let extendedMonthsNeeded = null;
    if (effectiveMonthlyCommitment > 0 || s.expectedReturn > 0) {
      for (let m = totalMonths + 1; m <= 600; m += 1) {
        const y = m / 12;
        const targetAtM = s.currentCost * Math.pow(1 + s.expectedInflation / 100, y);
        const fvExistAtM = totalStartingCapitalRaw * Math.pow(1 + monthlyRate, m);
        const unitF = getStepUpUnitFactor(
          monthlyRate,
          m,
          activeStepUpPct,
          s.contributionTiming,
          { throwOnOverflow: false }
        );
        if (!Number.isFinite(targetAtM) || !Number.isFinite(fvExistAtM)) {
          break;
        }
        if (unitF === Infinity && effectiveMonthlyCommitment > 0) {
          extendedMonthsNeeded = m;
          break;
        }
        const linkedAtM = hasExplicitLinkedSips
          ? projectLinkedSipPlans(effectiveLinkedSips, {
              horizonMonths: m,
              goalReturnPct: s.expectedReturn
            }).exactProjectedCorpus
          : linkedSipMonthly * getAnnuityFactor(monthlyRate, m, s.contributionTiming);
        const unallocAtM = unallocatedMonthlyBudget * unitF;
        const corpusAtM = fvExistAtM + linkedAtM + unallocAtM;
        if (corpusAtM >= targetAtM) {
          extendedMonthsNeeded = m;
          break;
        }
      }
    }

    // 3. Increase annual step-up % (overflow-safe bisection 0..100%)
    let requiredStepUpPctWithBudget = null;
    if (effectiveMonthlyCommitment > 0 && totalMonths > 12) {
      const unitAt100 = getStepUpUnitFactor(
        monthlyRate,
        totalMonths,
        100,
        s.contributionTiming,
        { throwOnOverflow: false }
      );
      const maxCorpusAt100 =
        unitAt100 === Infinity
          ? Infinity
          : rawFvExisting + effectiveMonthlyCommitment * unitAt100;

      if (maxCorpusAt100 >= rawFutureTarget) {
        let low = 0;
        let high = 100;
        for (let iter = 0; iter < 40; iter += 1) {
          const mid = (low + high) / 2;
          const unitMid = getStepUpUnitFactor(
            monthlyRate,
            totalMonths,
            mid,
            s.contributionTiming,
            { throwOnOverflow: false }
          );
          const corpusMid =
            unitMid === Infinity
              ? Infinity
              : rawFvExisting + effectiveMonthlyCommitment * unitMid;
          if (corpusMid >= rawFutureTarget) {
            high = mid;
          } else {
            low = mid;
          }
        }
        const candidatePct = Number(Math.ceil(high * 10) / 10);
        const verifyUnit = getStepUpUnitFactor(
          monthlyRate,
          totalMonths,
          candidatePct,
          s.contributionTiming,
          { throwOnOverflow: false }
        );
        if (Number.isFinite(verifyUnit) && Number.isFinite(effectiveMonthlyCommitment * verifyUnit)) {
          requiredStepUpPctWithBudget = candidatePct;
        }
      }
    }

    // 4. Reduce current target amount
    const maxAffordableTodayCost = roundRupees(rawProjectedWithBudget / inflationFactor);
    const targetReductionToday = Math.max(0, todaysCost - maxAffordableTodayCost);

    // 5. Increase initial lump-sum savings today
    const lumpSumGrowthFactor = Math.pow(1 + monthlyRate, totalMonths);
    const additionalInitialSavingsNeeded =
      lumpSumGrowthFactor > 0 ? roundRupees(rawGap / lumpSumGrowthFactor) : roundRupees(rawGap);

    feasibilityAlternatives = {
      requiredMonthlySipTotal: requiredMonthlySip,
      additionalMonthlySipNeeded,
      extendedTotalMonths: extendedMonthsNeeded,
      extendedTotalYears:
        extendedMonthsNeeded !== null ? Number((extendedMonthsNeeded / 12).toFixed(1)) : null,
      extraMonthsNeeded:
        extendedMonthsNeeded !== null ? extendedMonthsNeeded - totalMonths : null,
      requiredStepUpPctWithBudget,
      maxAffordableTodayCost,
      targetReductionToday,
      additionalInitialSavingsNeeded
    };
  }

  // F. Period-by-period timeline
  const yearlyBreakdown = [];
  if (totalMonths === 0) {
    yearlyBreakdown.push({
      periodLabel: 'Matured',
      monthsElapsed: 0,
      inflatedTargetAtPeriod: futureTargetAmount,
      requiredPlanInvested: totalStartingCapital,
      requiredPlanCorpus: totalStartingCapital,
      requiredPlanRealValue: roundRupees(totalStartingCapital / inflationFactor),
      budgetPlanCorpus: projectedCorpusWithBudget,
      existingSavingsValue: totalStartingCapital,
      monthlySipAtPeriod: 0
    });
  } else {
    const fullYears = Math.floor(totalMonths / 12);
    const checkpoints = [];
    for (let y = 1; y <= fullYears; y += 1) {
      checkpoints.push({ label: `Yr ${y}`, months: y * 12, years: y });
    }
    if (totalMonths % 12 !== 0 || checkpoints.length === 0) {
      checkpoints.push({
        label: totalMonths < 12 ? `${totalMonths}M` : `${Number((totalMonths / 12).toFixed(1))}Y`,
        months: totalMonths,
        years: totalMonths / 12
      });
    }

    for (const cp of checkpoints) {
      const mCount = cp.months;
      const deflator = Math.pow(1 + s.expectedInflation / 100, cp.years);
      const existingValAtM = totalStartingCapitalRaw * Math.pow(1 + monthlyRate, mCount);

      const reqSimAtM = simulateSipProjection({
        monthlyInvestment: rawRequiredActiveSip,
        annualReturn: s.expectedReturn,
        totalMonths: mCount,
        strategy: s.strategy,
        stepUpPercentage: activeStepUpPct,
        contributionTiming: s.contributionTiming
      });

      const linkedAtM = projectLinkedSipPlans(effectiveLinkedSips, {
        horizonMonths: mCount,
        goalReturnPct: s.expectedReturn
      });
      const unallocatedAtM = simulateSipProjection({
        monthlyInvestment: unallocatedMonthlyBudget,
        annualReturn: s.expectedReturn,
        totalMonths: mCount,
        strategy: s.strategy,
        stepUpPercentage: activeStepUpPct,
        contributionTiming: s.contributionTiming
      });

      const reqCorpusAtM = roundRupees(existingValAtM + reqSimAtM.exactMaturityValue);
      const reqInvestedAtM = roundRupees(totalStartingCapitalRaw + reqSimAtM.exactTotalInvested);
      const budgetCorpusAtM = roundRupees(
        existingValAtM + linkedAtM.exactProjectedCorpus + unallocatedAtM.exactMaturityValue
      );

      yearlyBreakdown.push({
        periodLabel: cp.label,
        monthsElapsed: mCount,
        inflatedTargetAtPeriod: roundRupees(s.currentCost * deflator),
        requiredPlanInvested: reqInvestedAtM,
        requiredPlanCorpus: reqCorpusAtM,
        requiredPlanRealValue: roundRupees(reqCorpusAtM / deflator),
        budgetPlanCorpus: budgetCorpusAtM,
        existingSavingsValue: roundRupees(existingValAtM),
        monthlySipAtPeriod: reqSimAtM.finalMonthlySip
      });
    }
  }

  // Actual savings progress (explicitly separated from projected future returns)
  const remainingAmountToSaveRaw = Math.max(0, rawFutureTarget - totalStartingCapitalRaw);
  const goalCompletionPct =
    rawFutureTarget > 0
      ? Number(Math.min(100, (totalStartingCapitalRaw / rawFutureTarget) * 100).toFixed(1))
      : 100;
  const todaysGoalProgressPct =
    s.currentCost > 0
      ? Number(Math.min(100, (totalStartingCapitalRaw / s.currentCost) * 100).toFixed(1))
      : 100;

  const isDurationAdjustedForSip = totalMonths > 0 && (totalMonths < 12 || totalMonths % 12 !== 0);
  const sipTransferYears = Math.max(1, Math.min(50, Math.round(exactYears || 1)));

  return {
    inputs: s,
    horizon: {
      totalMonths,
      durationYears: s.durationYears,
      targetDate: s.targetDate,
      isExpired,
      maturityStatus: isExpired
        ? totalStartingCapitalRaw >= rawFutureTarget
          ? 'matured_achieved'
          : 'matured_shortfall'
        : 'active'
    },
    targets: {
      todaysCost,
      futureTargetAmount,
      inflationImpactAmount,
      inflationMultiplier: Number(inflationFactor.toFixed(2)),
      expectedInflation: s.expectedInflation,
      realAnnualReturn
    },
    existingCapital: {
      currentSavings: roundRupees(s.currentSavings),
      existingInvestmentAmount: roundRupees(s.existingInvestmentAmount),
      totalStartingCapital,
      futureValueOfExistingSavings,
      remainingCorpusGap: roundRupees(remainingTargetRaw),
      isAlreadyCovered
    },
    requiredSipPlan: {
      strategy: s.strategy,
      stepUpPercentage: activeStepUpPct,
      contributionTiming: s.contributionTiming,
      requiredMonthlySip,
      exactRequiredMonthlySip: roundPaise(rawRequiredActiveSip),
      requiredRegularMonthlySip,
      requiredStepUpInitialSip,
      benchmarkStepUpPct,
      totalSipContributions: requiredPlanSim.totalInvested,
      totalCapitalInvested: requiredPlanTotalInvested,
      estimatedReturns: requiredPlanEstimatedReturns,
      projectedMaturityAmount: requiredPlanMaturity,
      finalMonthlySip: requiredPlanSim.finalMonthlySip
    },
    budgetFeasibility: {
      monthlyBudget: roundRupees(s.monthlyBudget),
      linkedSipMonthlyContribution: linkedSipMonthly,
      unallocatedMonthlyBudget: roundRupees(unallocatedMonthlyBudget),
      effectiveMonthlyCommitment: roundRupees(effectiveMonthlyCommitment),
      linkedSipProjectedCorpus: linkedProjection.projectedCorpus,
      unallocatedBudgetProjectedCorpus: roundRupees(unallocatedBudgetSim.exactMaturityValue),
      linkedSipBreakdown: linkedProjection.breakdown,
      linkedSipReturnDisclosure:
        'Each linked SIP plan uses its own stored plan type (regular vs step-up), timing, SIP duration, and stored annual return assumption.',
      totalCapitalInvested: budgetTotalInvested,
      estimatedReturns: budgetEstimatedReturns,
      projectedCorpusWithBudget,
      shortfallWithBudget,
      surplusWithBudget,
      isFeasible,
      alternatives: feasibilityAlternatives
    },
    actualProgress: {
      totalActualSavedAndInvested: totalStartingCapital,
      remainingAmountAgainstFutureTarget: roundRupees(remainingAmountToSaveRaw),
      goalCompletionPct,
      todaysGoalProgressPct,
      separationDisclosure:
        'Actual savings progress reflects currently allocated savings and existing investments only, kept strictly separate from projected compounding returns.'
    },
    sipPlannerTransferPayload: {
      goalId: rawInputs._id ? String(rawInputs._id) : null,
      goalName: s.goalName,
      category: s.category,
      targetCorpus: futureTargetAmount,
      todaysCost,
      inflationAdjustedTarget: futureTargetAmount,
      requiredMonthlySip: isAlreadyCovered ? 0 : requiredMonthlySip,
      years: sipTransferYears,
      durationMonths: totalMonths,
      exactDurationYears: Number(exactYears.toFixed(4)),
      isDurationAdjustedForSip,
      durationWarning: isDurationAdjustedForSip
        ? `Original goal horizon is ${totalMonths} months (${Number(exactYears.toFixed(2))} yrs), whereas SIP Planner calculates in whole-year periods (${sipTransferYears} yr pre-filled).`
        : null,
      isAlreadyCovered,
      annualReturn: s.expectedReturn,
      contributionTiming: s.contributionTiming,
      stepUpEnabled: s.strategy === 'stepup' && activeStepUpPct > 0,
      stepUpType: 'percentage',
      stepUpValue: activeStepUpPct > 0 ? activeStepUpPct : 10,
      existingSavings: totalStartingCapital
    },
    yearlyBreakdown
  };
}

/**
 * Compares Conservative / Moderate / Aggressive or custom return/inflation scenarios
 * using identical target date, cost, and savings assumptions.
 */
function compareGoalScenarios(
  goalInputs = {},
  customScenarios,
  {
    referenceDate,
    allowExpired = false,
    linkedSipPlans = [],
    linkedSipMonthlyContribution = 0
  } = {}
) {
  const defaultScenarios = [
    { id: 'conservative', label: 'Conservative (8% p.a.)', expectedReturn: 8 },
    { id: 'moderate', label: 'Moderate (10% p.a.)', expectedReturn: 10 },
    { id: 'aggressive', label: 'Aggressive (12% p.a.)', expectedReturn: 12 }
  ];

  const scenarioSource =
    Array.isArray(customScenarios) && customScenarios.length > 0
      ? customScenarios
      : defaultScenarios;

  const scenarioValidation = validateGoalScenariosInput(scenarioSource);
  if (!scenarioValidation.valid) {
    throw createValidationError(scenarioValidation.error);
  }

  const basePlan = calculateGoalPlan(goalInputs, {
    referenceDate,
    allowExpired,
    linkedSipPlans,
    linkedSipMonthlyContribution
  });

  const evaluated = scenarioValidation.sanitized.map((sc) => {
    const mergedInputs = {
      ...basePlan.inputs,
      ...(allowExpired && goalInputs.durationYears ? { durationYears: goalInputs.durationYears } : {}),
      expectedReturn: sc.expectedReturn,
      ...(sc.expectedInflation !== undefined ? { expectedInflation: sc.expectedInflation } : {}),
      ...(sc.stepUpPercentage !== undefined
        ? {
            strategy: sc.stepUpPercentage > 0 ? 'stepup' : 'regular',
            stepUpPercentage: sc.stepUpPercentage
          }
        : {}),
      ...(sc.monthlyBudget !== undefined ? { monthlyBudget: sc.monthlyBudget } : {})
    };

    const res = calculateGoalPlan(mergedInputs, {
      referenceDate,
      allowExpired,
      linkedSipPlans,
      linkedSipMonthlyContribution
    });

    return {
      id: sc.id,
      label: sc.label,
      expectedReturn: res.inputs.expectedReturn,
      expectedInflation: res.inputs.expectedInflation,
      strategy: res.inputs.strategy,
      stepUpPercentage: res.requiredSipPlan.stepUpPercentage,
      monthlyBudget: res.budgetFeasibility.effectiveMonthlyCommitment,
      futureGoalAmount: res.targets.futureTargetAmount,
      requiredMonthlySip: res.requiredSipPlan.requiredMonthlySip,
      totalInvestment: res.requiredSipPlan.totalCapitalInvested,
      estimatedInvestmentReturns: res.requiredSipPlan.estimatedReturns,
      expectedMaturityAmount: res.requiredSipPlan.projectedMaturityAmount,
      projectedCorpusWithBudget: res.budgetFeasibility.projectedCorpusWithBudget,
      shortfallWithBudget: res.budgetFeasibility.shortfallWithBudget,
      isFeasible: res.budgetFeasibility.isFeasible
    };
  });

  return {
    baseGoalName: basePlan.inputs.goalName,
    assumptionDisclaimer:
      'Scenario return rates (such as 8%, 10%, 12%) are user-editable illustrative assumptions and NOT guaranteed future returns.',
    scenarios: evaluated
  };
}

module.exports = {
  getStepUpUnitFactor,
  simulateSipProjection,
  projectLinkedSipPlans,
  calculateGoalPlan,
  compareGoalScenarios
};
