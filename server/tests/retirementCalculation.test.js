const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateRetirementCorpus,
  calculateRequiredRetirementSIP,
  compareRetirementAges
} = require('../services/retirementCalculationService');
const { simulateRetirementWithdrawals } = require('../services/retirementWithdrawalService');
const { compareRetirementScenarios } = require('../services/retirementScenarioService');

test('1 & 2. Future retirement expenses and inflation-adjusted retirement corpus match exact annuity PV', () => {
  // Canonical prompt example: Age 25 -> 60, Life expectancy 85, ₹40,000/mo, 6% inf, 8% post-ret
  const res = calculateRetirementCorpus({
    currentAge: 25,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    inflationRate: 6,
    healthcareInflationRate: 6,
    preRetirementReturn: 12,
    postRetirementReturn: 8,
    withdrawalTiming: 'beginning'
  });

  assert.equal(res.yearsToRetirement, 35);
  assert.equal(res.retirementDuration, 25);

  const expectedFutureMonthly = 40000 * Math.pow(1.06, 35);
  assert.ok(Math.abs(res.exactFutureMonthlyExpense - expectedFutureMonthly) < 0.1);
  assert.equal(res.futureAnnualExpense, Math.round(expectedFutureMonthly * 12));

  // Feeding exact requiredCorpus back into withdrawal simulator must deplete cleanly to ~₹0 at age 85
  const depletionCheck = simulateRetirementWithdrawals({
    startingCorpus: res.requiredCorpus,
    monthlyWithdrawal: res.exactFutureMonthlyExpense,
    expectedReturn: 8,
    annualWithdrawalIncrease: 6,
    inflationRate: 6,
    retirementDuration: 25,
    retirementAge: 60,
    withdrawalTiming: 'beginning'
  });

  assert.ok(
    Math.abs(depletionCheck.endingCorpusBalance) <= 5000,
    `Expected near-zero ending balance at life expectancy, got ${depletionCheck.endingCorpusBalance}`
  );
});

test('3, 4 & 5. Existing multi-asset growth and integrated Regular & Step-Up Required SIP', () => {
  const res = calculateRequiredRetirementSIP({
    currentAge: 30,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 50000,
    inflationRate: 6,
    preRetirementReturn: 12,
    postRetirementReturn: 8,
    stepUpEnabled: true,
    stepUpType: 'percentage',
    stepUpValue: 10,
    existingAssets: [
      { assetType: 'mutual_funds', label: 'Nifty 50', currentValue: 500000 },
      { assetType: 'epf', label: 'EPF', currentValue: 500000 }
    ]
  });

  assert.equal(res.totalExistingAssets, 1000000);
  // FV of 10L @ 12% monthly compounding over 30 years
  const expectedFvAssets = Math.round(1000000 * Math.pow(1.01, 360));
  assert.equal(res.futureValueOfExistingAssets, expectedFvAssets);
  assert.ok(
    Math.abs(res.remainingCorpusGap - Math.max(0, res.requiredCorpus - expectedFvAssets)) <= 1
  );
  // 10% step-up initial SIP must be strictly lower than flat regular SIP while projected corpus reaches target
  assert.ok(res.requiredStepUpInitialSIP < res.requiredRegularMonthlySIP);
  assert.ok(
    Math.abs(res.projectedCorpusAtRequiredSip - res.requiredCorpus) <= 50000
  );
});

test('6. Retirement age comparison (45, 50, 55, 60, 65) reflects lower SIP and higher surplus for later retirement', () => {
  const cmp = compareRetirementAges({
    currentAge: 28,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    inflationRate: 6,
    preRetirementReturn: 12,
    postRetirementReturn: 8,
    currentMonthlySIPContribution: 20000,
    existingSavings: 300000
  });

  const ages = cmp.comparisons.map((c) => c.retirementAge);
  assert.deepEqual(ages, [45, 50, 55, 60, 65]);

  const at45 = cmp.comparisons.find((c) => c.retirementAge === 45);
  const at65 = cmp.comparisons.find((c) => c.retirementAge === 65);
  assert.ok(at45.requiredMonthlySIP > at65.requiredMonthlySIP);
  assert.ok(at65.estimatedCorpusWithCurrentPlan > at45.estimatedCorpusWithCurrentPlan);
});

test('7 & 8. Zero-return and zero-inflation edge cases behave deterministically without NaN or divide-by-zero', () => {
  const zeroBoth = calculateRequiredRetirementSIP({
    currentAge: 40,
    retirementAge: 60,
    lifeExpectancy: 80,
    currentMonthlyExpenses: 25000,
    inflationRate: 0,
    healthcareInflationRate: 0,
    preRetirementReturn: 0,
    postRetirementReturn: 0,
    existingSavings: 1200000
  });

  assert.equal(zeroBoth.futureMonthlyExpense, 25000);
  // 20 yrs * 12 mos * 25,000 = 60,00,000 exact corpus with 0% return & 0% inf
  assert.equal(zeroBoth.requiredCorpus, 6000000);
  assert.equal(zeroBoth.futureValueOfExistingAssets, 1200000);
  assert.equal(zeroBoth.remainingCorpusGap, 4800000);
  // 48,00,000 / 240 months = ₹20,000 exact monthly SIP
  assert.equal(zeroBoth.requiredRegularMonthlySIP, 20000);
});

test('9, 10, 11 & 12. Withdrawal planning supports beginning/end timing, inflation escalation, and exhaustion detection', () => {
  // Too high withdrawal -> exhausts before 25 years
  const exhausts = simulateRetirementWithdrawals({
    startingCorpus: 5000000,
    monthlyWithdrawal: 60000,
    expectedReturn: 6,
    annualWithdrawalIncrease: 6,
    inflationRate: 6,
    retirementDuration: 25,
    retirementAge: 60,
    withdrawalTiming: 'beginning'
  });

  assert.equal(exhausts.lastsThroughDuration, false);
  assert.ok(exhausts.estimatedExhaustionAge > 60 && exhausts.estimatedExhaustionAge < 75);
  assert.equal(exhausts.endingCorpusBalance, 0);

  // Conservative withdrawal -> lasts full duration (and end-of-month earns slightly more than beginning)
  const begSafe = simulateRetirementWithdrawals({
    startingCorpus: 30000000,
    monthlyWithdrawal: 80000,
    expectedReturn: 8,
    annualWithdrawalIncrease: 5,
    inflationRate: 5,
    retirementDuration: 25,
    retirementAge: 60,
    withdrawalTiming: 'beginning'
  });
  const endSafe = simulateRetirementWithdrawals({
    startingCorpus: 30000000,
    monthlyWithdrawal: 80000,
    expectedReturn: 8,
    annualWithdrawalIncrease: 5,
    inflationRate: 5,
    retirementDuration: 25,
    retirementAge: 60,
    withdrawalTiming: 'end'
  });

  assert.equal(begSafe.lastsThroughDuration, true);
  assert.equal(begSafe.estimatedExhaustionAge, null);
  assert.ok(endSafe.endingCorpusBalance > begSafe.endingCorpusBalance);
});

test('13. Scenario comparison and invalid inputs rejection', () => {
  assert.throws(
    () =>
      calculateRetirementCorpus({
        currentAge: 50,
        retirementAge: 45,
        lifeExpectancy: 85,
        currentMonthlyExpenses: 40000
      }),
    (err) => err.statusCode === 400 && /Retirement age must be greater/i.test(err.message)
  );

  assert.throws(
    () =>
      calculateRetirementCorpus({
        currentAge: 30,
        retirementAge: 60,
        lifeExpectancy: 55,
        currentMonthlyExpenses: 40000
      }),
    (err) => err.statusCode === 400 && /Life expectancy must be greater/i.test(err.message)
  );

  const cmp = compareRetirementScenarios({
    baseProfile: { currentAge: 30, lifeExpectancy: 85, currentMonthlyExpenses: 40000 },
    scenarios: [
      { scenarioName: 'Retire 55', retirementAge: 55, inflationRate: 6, preRetirementReturn: 10 },
      { scenarioName: 'Retire 60', retirementAge: 60, inflationRate: 7, preRetirementReturn: 8 }
    ]
  });

  assert.equal(cmp.scenarios.length, 2);
  assert.equal(cmp.scenarios[0].retirementAge, 55);
  assert.equal(cmp.scenarios[1].inflationRate, 7);
});

test('14. Edge math checks: returns == inflation, returns < inflation, very high inflation, early & 65 retirement, max life expectancy, lifestyle isolation', () => {
  // Returns equal to inflation vs returns lower than inflation -> lower real return requires larger corpus
  const equalReal = calculateRetirementCorpus({
    currentAge: 30,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    inflationRate: 6,
    healthcareInflationRate: 6,
    preRetirementReturn: 10,
    postRetirementReturn: 6
  });
  const negativeReal = calculateRetirementCorpus({
    currentAge: 30,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    inflationRate: 8,
    healthcareInflationRate: 8,
    preRetirementReturn: 10,
    postRetirementReturn: 5
  });
  assert.equal(equalReal.realPostRetirementReturn, 0);
  assert.ok(negativeReal.realPostRetirementReturn < 0);
  assert.ok(negativeReal.requiredCorpus > equalReal.requiredCorpus);

  // Very high inflation + early retirement + max life expectancy (110) must compute cleanly without NaN/Infinity
  const highInfMaxLife = calculateRequiredRetirementSIP({
    currentAge: 25,
    retirementAge: 45,
    lifeExpectancy: 110,
    currentMonthlyExpenses: 30000,
    inflationRate: 15,
    healthcareInflationRate: 15,
    preRetirementReturn: 18,
    postRetirementReturn: 10
  });
  assert.ok(Number.isFinite(highInfMaxLife.requiredCorpus));
  assert.ok(Number.isFinite(highInfMaxLife.requiredRegularMonthlySIP));

  // Retirement at age 65 cleanly
  const retire65 = calculateRequiredRetirementSIP({
    currentAge: 35,
    retirementAge: 65,
    lifeExpectancy: 90,
    currentMonthlyExpenses: 50000,
    inflationRate: 6,
    preRetirementReturn: 12,
    postRetirementReturn: 8
  });
  assert.equal(retire65.yearsToRetirement, 30);
  assert.equal(retire65.retirementDuration, 25);

  // Stale itemized breakdown must NOT override basic/comfortable/premium presets
  const premiumRes = calculateRetirementCorpus({
    currentAge: 30,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    lifestylePreset: 'premium',
    expenseBreakdown: { housing: 10000 }
  });
  assert.equal(premiumRes.effectiveExpensesToday.totalMonthly, Math.round(40000 * 1.35));
});
