const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateRetirementCorpus,
  calculateRequiredRetirementSIP,
  computeRetirementAnnuityPvFactor
} = require('../services/retirementCalculationService');
const { simulateRetirementWithdrawals } = require('../services/retirementWithdrawalService');
const { buildGoalProgressSummary } = require('../services/retirementGoalService');

const RECONCILIATION_SCENARIOS = [
  {
    name: '1. Young Professional (25->60->85, 6% inf, 8% post, Beginning)',
    currentAge: 25,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    inflationRate: 6,
    postRetirementReturn: 8,
    preRetirementReturn: 12,
    withdrawalTiming: 'beginning'
  },
  {
    name: '2. Young Professional (25->60->85, 6% inf, 8% post, End-of-Month)',
    currentAge: 25,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    inflationRate: 6,
    postRetirementReturn: 8,
    preRetirementReturn: 12,
    withdrawalTiming: 'end'
  },
  {
    name: '3. Early FIRE (32->45->90, 6% inf, 9% post, Beginning)',
    currentAge: 32,
    retirementAge: 45,
    lifeExpectancy: 90,
    currentMonthlyExpenses: 75000,
    inflationRate: 6,
    postRetirementReturn: 9,
    preRetirementReturn: 12,
    withdrawalTiming: 'beginning'
  },
  {
    name: '4. Early FIRE (32->45->90, 6% inf, 9% post, End-of-Month)',
    currentAge: 32,
    retirementAge: 45,
    lifeExpectancy: 90,
    currentMonthlyExpenses: 75000,
    inflationRate: 6,
    postRetirementReturn: 9,
    preRetirementReturn: 12,
    withdrawalTiming: 'end'
  },
  {
    name: '5. Late Retirement at 65 (45->65->90, 5.5% inf, 7% post, Beginning)',
    currentAge: 45,
    retirementAge: 65,
    lifeExpectancy: 90,
    currentMonthlyExpenses: 60000,
    inflationRate: 5.5,
    postRetirementReturn: 7,
    preRetirementReturn: 10,
    withdrawalTiming: 'beginning'
  },
  {
    name: '6. Zero Post-Retirement Return (30->60->80, 6% inf, 0% return, Beginning)',
    currentAge: 30,
    retirementAge: 60,
    lifeExpectancy: 80,
    currentMonthlyExpenses: 35000,
    inflationRate: 6,
    postRetirementReturn: 0,
    preRetirementReturn: 0,
    withdrawalTiming: 'beginning'
  },
  {
    name: '7. Zero Inflation (35->60->85, 0% inf, 8% post, End-of-Month)',
    currentAge: 35,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 50000,
    inflationRate: 0,
    postRetirementReturn: 8,
    preRetirementReturn: 10,
    withdrawalTiming: 'end'
  },
  {
    name: '8. Returns Equal Inflation (30->60->85, 6% inf, 6% post, Beginning)',
    currentAge: 30,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 45000,
    inflationRate: 6,
    postRetirementReturn: 6,
    preRetirementReturn: 11,
    withdrawalTiming: 'beginning'
  },
  {
    name: '9. Returns Below Inflation / Negative Real (30->60->85, 8% inf, 5% post, Beginning)',
    currentAge: 30,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    inflationRate: 8,
    postRetirementReturn: 5,
    preRetirementReturn: 10,
    withdrawalTiming: 'beginning'
  },
  {
    name: '10. High Inflation Stress (28->58->88, 10% inf, 8% post, End-of-Month)',
    currentAge: 28,
    retirementAge: 58,
    lifeExpectancy: 88,
    currentMonthlyExpenses: 30000,
    inflationRate: 10,
    postRetirementReturn: 8,
    preRetirementReturn: 13,
    withdrawalTiming: 'end'
  },
  {
    name: '11. Both Return=0% and Inflation=0% (40->60->80, ₹25,000/mo)',
    currentAge: 40,
    retirementAge: 60,
    lifeExpectancy: 80,
    currentMonthlyExpenses: 25000,
    inflationRate: 0,
    postRetirementReturn: 0,
    preRetirementReturn: 0,
    withdrawalTiming: 'beginning'
  },
  {
    name: '12. Max Life Expectancy 110 (30->60->110, 6% inf, 8% post, Beginning)',
    currentAge: 30,
    retirementAge: 60,
    lifeExpectancy: 110,
    currentMonthlyExpenses: 40000,
    inflationRate: 6,
    postRetirementReturn: 8,
    preRetirementReturn: 12,
    withdrawalTiming: 'beginning'
  }
];

test('Reconciles exact retirement corpus from retirementCalculationService with retirementWithdrawalService across all 12 scenarios', () => {
  for (const sc of RECONCILIATION_SCENARIOS) {
    const corpusCalc = calculateRetirementCorpus({
      ...sc,
      healthcareInflationRate: sc.inflationRate
    });

    const withdrawalSim = simulateRetirementWithdrawals({
      startingCorpus: corpusCalc.exactRequiredCorpus,
      monthlyWithdrawal: corpusCalc.exactFutureMonthlyExpense,
      expectedReturn: sc.postRetirementReturn,
      annualWithdrawalIncrease: sc.inflationRate,
      inflationRate: sc.inflationRate,
      retirementDuration: corpusCalc.retirementDuration,
      retirementAge: sc.retirementAge,
      withdrawalTiming: sc.withdrawalTiming
    });

    const relativeEndingResidual =
      corpusCalc.exactRequiredCorpus > 0
        ? Math.abs(withdrawalSim.endingCorpusBalance) / corpusCalc.exactRequiredCorpus
        : 0;

    // Exact corpus depleted cleanly at target life expectancy (<= 0.001% rounding dust)
    assert.ok(
      relativeEndingResidual < 0.00001,
      `${sc.name}: residual balance ${withdrawalSim.endingCorpusBalance} vs corpus ${corpusCalc.exactRequiredCorpus}`
    );

    if (withdrawalSim.estimatedExhaustionAge !== null) {
      assert.ok(
        Math.abs(withdrawalSim.estimatedExhaustionAge - sc.lifeExpectancy) <= 0.1,
        `${sc.name}: expected exhaustion at lifeExpectancy ${sc.lifeExpectancy}, got ${withdrawalSim.estimatedExhaustionAge}`
      );
    }

    // Real vs Nominal return must match identically in both services
    assert.equal(withdrawalSim.realReturnPct, corpusCalc.realPostRetirementReturn, sc.name);
  }
});

test('Zero return (0%) gives identical corpus for beginning-of-month vs end-of-month, whereas positive return makes beginning > end', () => {
  const baseZero = {
    currentAge: 35,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    inflationRate: 5,
    healthcareInflationRate: 5,
    postRetirementReturn: 0
  };
  const zeroBeg = calculateRetirementCorpus({ ...baseZero, withdrawalTiming: 'beginning' });
  const zeroEnd = calculateRetirementCorpus({ ...baseZero, withdrawalTiming: 'end' });
  assert.equal(zeroBeg.exactRequiredCorpus, zeroEnd.exactRequiredCorpus);

  const posBeg = calculateRetirementCorpus({
    ...baseZero,
    postRetirementReturn: 8,
    withdrawalTiming: 'beginning'
  });
  const posEnd = calculateRetirementCorpus({
    ...baseZero,
    postRetirementReturn: 8,
    withdrawalTiming: 'end'
  });
  // Beginning withdrawal cannot earn the first month's return, so requires 1 + monthlyRate times End corpus
  const ratio = posBeg.exactRequiredCorpus / posEnd.exactRequiredCorpus;
  const expectedRatio = 1 + 0.08 / 12;
  assert.ok(Math.abs(ratio - expectedRatio) < 1e-6);

  const pvBeg = computeRetirementAnnuityPvFactor({
    postReturnPct: 8,
    annualInflationPct: 5,
    retirementYears: 25,
    withdrawalTiming: 'beginning'
  });
  const pvEnd = computeRetirementAnnuityPvFactor({
    postReturnPct: 8,
    annualInflationPct: 5,
    retirementYears: 25,
    withdrawalTiming: 'end'
  });
  assert.ok(Math.abs(pvBeg / pvEnd - expectedRatio) < 1e-9);
});

test('Existing assets are counted strictly once across corpus gap, required SIP, and linked SIP goal progress', () => {
  const assets = [
    { assetType: 'epf', label: 'EPF', currentValue: 400000 },
    { assetType: 'mutual_funds', label: 'MF', currentValue: 600000 }
  ];
  const sipCalc = calculateRequiredRetirementSIP({
    currentAge: 30,
    retirementAge: 60,
    lifeExpectancy: 85,
    currentMonthlyExpenses: 40000,
    inflationRate: 6,
    healthcareInflationRate: 6,
    preRetirementReturn: 12,
    postRetirementReturn: 8,
    existingAssets: assets,
    currentMonthlySIPContribution: 5000
  });

  // Total existing assets = 10,00,000 (not 20,00,000)
  assert.equal(sipCalc.totalExistingAssets, 1000000);
  const expectedFvAssets = Math.round(1000000 * Math.pow(1.01, 360));
  assert.equal(sipCalc.futureValueOfExistingAssets, expectedFvAssets);
  assert.equal(sipCalc.remainingCorpusGap, Math.max(0, sipCalc.requiredCorpus - expectedFvAssets));

  // Linked SipPlan with existingSavings on the SIP doc itself must NOT double count retirement plan existingAssets
  const progress = buildGoalProgressSummary(
    {
      currentAge: 30,
      retirementAge: 60,
      lifeExpectancy: 85,
      currentMonthlyExpenses: 40000,
      inflationRate: 6,
      healthcareInflationRate: 6,
      preRetirementReturn: 12,
      postRetirementReturn: 8,
      existingAssets: assets,
      currentMonthlySIPContribution: 5000
    },
    [
      {
        _id: '507f1f77bcf86cd799439011',
        inputs: { monthlyInvestment: 10000, existingSavings: 999999 },
        calculatedSummary: { requiredMonthlySip: 10000 }
      }
    ]
  );

  assert.equal(progress.totalExistingAssets, 1000000);
  assert.equal(progress.combinedMonthlySip, 15000);
});
