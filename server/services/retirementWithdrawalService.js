/**
 * Post-Retirement Monthly Income & Corpus Depletion Service.
 *
 * Deterministic month-by-month simulation supporting:
 * - Zero return (0%) and zero inflation (0%) cases cleanly.
 * - Beginning-of-month or end-of-month withdrawal timing.
 * - Annual inflation-adjusted withdrawal increases.
 * - Exact exhaustion age calculation & nominal vs real return disclosure.
 * - Never promises that any withdrawal rate is guaranteed safe.
 */

const {
  validateWithdrawalInputs,
  createValidationError
} = require('./retirementValidationService');

function roundRupees(value) {
  return Math.round(Number(value) || 0);
}

function simulateRetirementWithdrawals(rawInputs = {}) {
  const validation = validateWithdrawalInputs(rawInputs);
  if (!validation.valid) {
    throw createValidationError(validation.message, validation.errors);
  }

  const {
    startingCorpus,
    monthlyWithdrawal,
    expectedReturn,
    annualWithdrawalIncrease,
    inflationRate,
    retirementDuration,
    retirementAge,
    withdrawalTiming
  } = validation.sanitized;

  const monthlyRate = expectedReturn / 100 / 12;
  const escalationRate = annualWithdrawalIncrease / 100;
  const totalMonths = retirementDuration * 12;

  let balance = startingCorpus;
  let totalWithdrawn = 0;
  let totalInvestmentEarned = 0;
  let exhaustedAtMonth = null;

  const yearlyDepletion = [];

  for (let yearIdx = 0; yearIdx < retirementDuration; yearIdx += 1) {
    const startBalance = balance;
    const annualFactor = Math.pow(1 + escalationRate, yearIdx);
    const currentMonthlyWithdrawal = monthlyWithdrawal * annualFactor;
    let withdrawnThisYear = 0;
    let earnedThisYear = 0;

    for (let m = 0; m < 12; m += 1) {
      const monthIndex = yearIdx * 12 + m + 1;
      if (balance <= 0) {
        if (exhaustedAtMonth === null && currentMonthlyWithdrawal > 0) {
          exhaustedAtMonth = monthIndex - 1;
        }
        continue;
      }

      if (withdrawalTiming === 'beginning') {
        const actualWithdrawal = Math.min(balance, currentMonthlyWithdrawal);
        balance -= actualWithdrawal;
        withdrawnThisYear += actualWithdrawal;
        if (actualWithdrawal < currentMonthlyWithdrawal && exhaustedAtMonth === null) {
          exhaustedAtMonth = monthIndex;
        }
        const interest = balance * monthlyRate;
        balance += interest;
        earnedThisYear += interest;
      } else {
        const interest = balance * monthlyRate;
        balance += interest;
        earnedThisYear += interest;
        const actualWithdrawal = Math.min(balance, currentMonthlyWithdrawal);
        balance -= actualWithdrawal;
        withdrawnThisYear += actualWithdrawal;
        if (actualWithdrawal < currentMonthlyWithdrawal && exhaustedAtMonth === null) {
          exhaustedAtMonth = monthIndex;
        }
      }

      if (balance <= 0.5) {
        balance = 0;
        if (exhaustedAtMonth === null && currentMonthlyWithdrawal > 0) {
          exhaustedAtMonth = monthIndex;
        }
      }
    }

    totalWithdrawn += withdrawnThisYear;
    totalInvestmentEarned += earnedThisYear;

    const currentAge = retirementAge + yearIdx + 1;
    const deflator = Math.pow(1 + inflationRate / 100, yearIdx + 1);

    yearlyDepletion.push({
      year: yearIdx + 1,
      age: currentAge,
      ageLabel: `Age ${currentAge}`,
      startingBalance: roundRupees(startBalance),
      monthlyWithdrawal: roundRupees(currentMonthlyWithdrawal),
      annualWithdrawal: roundRupees(currentMonthlyWithdrawal * 12),
      actualWithdrawn: roundRupees(withdrawnThisYear),
      investmentReturnEarned: roundRupees(earnedThisYear),
      endingBalance: roundRupees(balance),
      realEndingBalance: roundRupees(balance / deflator)
    });
  }

  const realPostRetirementReturn = Number(
    ((((1 + expectedReturn / 100) / (1 + inflationRate / 100)) - 1) * 100).toFixed(2)
  );
  const initialAnnualWithdrawalRatePct =
    startingCorpus > 0
      ? Number((((monthlyWithdrawal * 12) / startingCorpus) * 100).toFixed(2))
      : 0;

  const lastsThroughDuration = balance > 0 || (monthlyWithdrawal === 0 && startingCorpus >= 0);
  const estimatedExhaustionAge =
    exhaustedAtMonth !== null
      ? Number((retirementAge + exhaustedAtMonth / 12).toFixed(1))
      : null;

  return {
    inputs: validation.sanitized,
    startingCorpus: roundRupees(startingCorpus),
    initialMonthlyWithdrawal: roundRupees(monthlyWithdrawal),
    initialAnnualWithdrawal: roundRupees(monthlyWithdrawal * 12),
    finalYearMonthlyWithdrawal:
      yearlyDepletion.length > 0
        ? yearlyDepletion[yearlyDepletion.length - 1].monthlyWithdrawal
        : roundRupees(monthlyWithdrawal),
    endingCorpusBalance: roundRupees(balance),
    totalWithdrawn: roundRupees(totalWithdrawn),
    totalInvestmentEarned: roundRupees(totalInvestmentEarned),
    lastsThroughDuration,
    estimatedExhaustionAge,
    lifeExpectancyAge: retirementAge + retirementDuration,
    nominalReturnPct: expectedReturn,
    inflationPct: inflationRate,
    realReturnPct: realPostRetirementReturn,
    initialAnnualWithdrawalRatePct,
    sustainabilityNote: lastsThroughDuration
      ? `Under ${expectedReturn}% nominal (${realPostRetirementReturn}% real) return assumptions, the corpus remains positive through age ${retirementAge + retirementDuration} (${roundRupees(balance).toLocaleString('en-IN')} remaining).`
      : `Under ${expectedReturn}% return and ${annualWithdrawalIncrease}% annual withdrawal step-up, the corpus is projected to exhaust around age ${estimatedExhaustionAge}.`,
    complianceDisclaimer:
      'Withdrawal projections are deterministic illustrations based on constant return/inflation inputs and do not guarantee portfolio longevity or a "safe" withdrawal rate.',
    yearlyDepletion
  };
}

module.exports = {
  simulateRetirementWithdrawals
};
