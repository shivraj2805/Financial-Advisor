const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const {
  calculateRegularSIP,
  calculateStepUpSIP,
  calculateTargetSIP,
  calculateInflationAdjustedGoal,
  compareScenarios
} = require('../services/sipCalculationService');

const {
  SIP_VALIDATION_RULES,
  validateStepUpInputs
} = require('../services/sipValidation');

const { createSipController } = require('../controllers/sipController');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

test('Existing SIP calculation matches ₹11,61,695 for ₹5,000/mo at 12% for 10 years (beginning of month)', () => {
  const result = calculateRegularSIP({
    monthlyInvestment: 5000,
    annualReturn: 12,
    years: 10,
    contributionTiming: 'beginning'
  });

  assert.equal(result.totalInvested, 600000);
  assert.equal(result.maturityValue, 1161695);
  assert.equal(result.totalInterest, 561695);
  assert.equal(result.returnsMultiple, 1.94);
  assert.equal(result.yearlyBreakdown.length, 10);
  assert.equal(result.yearlyBreakdown[9].corpusValue, 1161695);
});

test('Expected Verification Case: ₹10,000/mo, 12% return, 20 years, 10% annual step-up, beginning of month', () => {
  const result = calculateStepUpSIP({
    initialMonthlyInvestment: 10000,
    annualReturn: 12,
    years: 20,
    stepUpType: 'percentage',
    stepUpValue: 10,
    contributionTiming: 'beginning'
  });

  assert.equal(result.exactTotalInvested, 6872999.94);
  assert.equal(result.exactMaturityValue, 19888715.49);
  assert.equal(result.exactTotalInterest, 13015715.55);
  assert.equal(result.maturityValue, 19888715);
  assert.equal(result.totalInvested, 6873000);
  assert.equal(result.yearlyBreakdown.length, 20);
  assert.equal(result.yearlyBreakdown[0].monthlySip, 10000);
  assert.equal(result.yearlyBreakdown[1].monthlySip, 11000);
});

test('Beginning-of-month vs End-of-month timing across regular and step-up SIP', () => {
  const beginning = calculateRegularSIP({
    monthlyInvestment: 5000,
    annualReturn: 12,
    years: 10,
    contributionTiming: 'beginning'
  });

  const end = calculateRegularSIP({
    monthlyInvestment: 5000,
    annualReturn: 12,
    years: 10,
    contributionTiming: 'end'
  });

  assert.equal(beginning.maturityValue, 1161695);
  assert.equal(end.maturityValue, 1150193);
  assert.ok(beginning.maturityValue > end.maturityValue);

  // One-year exact check: 12 deposits of 1000 @ 12% (1%/mo)
  const oneYearBeg = calculateRegularSIP({
    monthlyInvestment: 1000,
    annualReturn: 12,
    years: 1,
    contributionTiming: 'beginning'
  });
  const oneYearEnd = calculateRegularSIP({
    monthlyInvestment: 1000,
    annualReturn: 12,
    years: 1,
    contributionTiming: 'end'
  });
  assert.equal(oneYearBeg.totalInvested, 12000);
  assert.equal(oneYearEnd.totalInvested, 12000);
  assert.ok(oneYearBeg.maturityValue > oneYearEnd.maturityValue);
  // End-of-month 12th deposit receives 0 months growth: ratio is exactly 1.01
  assert.equal(
    Math.round(oneYearEnd.exactMaturityValue * 1.01 * 100) / 100,
    oneYearBeg.exactMaturityValue
  );
});

test('Step-up percentage boundary cases: 0%, 5%, 10%, 25%, 100% accepted; 101% and 1000% rejected', () => {
  // 0% step-up matches flat SIP identically
  const zeroStep = calculateStepUpSIP({
    initialMonthlyInvestment: 10000,
    annualReturn: 12,
    years: 20,
    stepUpType: 'percentage',
    stepUpValue: 0,
    contributionTiming: 'beginning'
  });
  assert.equal(zeroStep.maturityValue, zeroStep.flatBaseline.maturityValue);
  assert.equal(zeroStep.flatBaseline.extraWealthFromStepUp, 0);

  for (const pct of [5, 10, 25, 100]) {
    const res = calculateStepUpSIP({
      initialMonthlyInvestment: 5000,
      annualReturn: 12,
      years: 10,
      stepUpType: 'percentage',
      stepUpValue: pct,
      contributionTiming: 'beginning'
    });
    assert.ok(res.maturityValue > res.flatBaseline.maturityValue);
    assert.equal(
      res.flatBaseline.extraWealthFromStepUp,
      res.maturityValue - res.flatBaseline.maturityValue
    );
  }

  for (const invalidPct of [101, 1000, -1]) {
    const validation = validateStepUpInputs({
      initialMonthlyInvestment: 5000,
      annualReturn: 12,
      years: 10,
      stepUpType: 'percentage',
      stepUpValue: invalidPct
    });
    assert.equal(validation.valid, false);
    assert.equal(
      validation.message,
      `Annual step-up (%) must be between ${SIP_VALIDATION_RULES.stepUpPercentage.min} and ${SIP_VALIDATION_RULES.stepUpPercentage.max}`
    );

    assert.throws(
      () =>
        calculateStepUpSIP({
          initialMonthlyInvestment: 5000,
          annualReturn: 12,
          years: 10,
          stepUpType: 'percentage',
          stepUpValue: invalidPct
        }),
      /Annual step-up \(%\) must be between 0 and 100/
    );
  }
});

test('Zero-return scenarios calculate cleanly without NaN across all modes', () => {
  const regularZero = calculateRegularSIP({
    monthlyInvestment: 5000,
    annualReturn: 0,
    years: 10
  });
  assert.equal(regularZero.maturityValue, 600000);
  assert.equal(regularZero.totalInvested, 600000);
  assert.equal(regularZero.totalInterest, 0);
  assert.equal(regularZero.returnsMultiple, 1);

  const stepUpZero = calculateStepUpSIP({
    initialMonthlyInvestment: 5000,
    annualReturn: 0,
    years: 3,
    stepUpType: 'fixed',
    stepUpValue: 1000
  });
  assert.equal(stepUpZero.totalInvested, 216000);
  assert.equal(stepUpZero.maturityValue, 216000);
  assert.equal(stepUpZero.totalInterest, 0);

  const targetZero = calculateTargetSIP({
    targetCorpus: 120000,
    years: 2,
    annualReturn: 0,
    existingSavings: 0
  });
  assert.equal(targetZero.requiredMonthlySip, 5000);

  const inflationZero = calculateInflationAdjustedGoal({
    currentGoalCost: 120000,
    expectedInflation: 0,
    years: 2,
    expectedReturn: 0
  });
  assert.equal(inflationZero.futureGoalCost, 120000);
  assert.equal(inflationZero.requiredMonthlySip, 5000);
});

test('Step-up fixed annual increase shifts monthly SIP only after each 12-month period', () => {
  const fixedStepUp = calculateStepUpSIP({
    initialMonthlyInvestment: 5000,
    annualReturn: 12,
    years: 5,
    stepUpType: 'fixed',
    stepUpValue: 1000,
    contributionTiming: 'beginning'
  });

  assert.equal(fixedStepUp.yearlyBreakdown[0].monthlySip, 5000);
  assert.equal(fixedStepUp.yearlyBreakdown[0].yearlyInvested, 60000);
  assert.equal(fixedStepUp.yearlyBreakdown[1].monthlySip, 6000);
  assert.equal(fixedStepUp.yearlyBreakdown[4].monthlySip, 9000);
  assert.equal(fixedStepUp.finalMonthlySip, 9000);
});

test('Target-based SIP calculates required monthly SIP and accounts for existing savings', () => {
  const noSavings = calculateTargetSIP({
    targetCorpus: 1161695,
    years: 10,
    annualReturn: 12,
    existingSavings: 0,
    contributionTiming: 'beginning'
  });
  assert.equal(noSavings.requiredMonthlySip, 5000);
  assert.equal(noSavings.isAlreadyCovered, false);

  const withSavings = calculateTargetSIP({
    targetCorpus: 2000000,
    years: 10,
    annualReturn: 12,
    existingSavings: 500000,
    contributionTiming: 'beginning'
  });
  assert.ok(withSavings.futureValueOfExistingSavings > 500000);
  assert.ok(withSavings.requiredMonthlySip < noSavings.requiredMonthlySip * 2);

  const fullyCovered = calculateTargetSIP({
    targetCorpus: 500000,
    years: 10,
    annualReturn: 12,
    existingSavings: 500000
  });
  assert.equal(fullyCovered.requiredMonthlySip, 0);
  assert.equal(fullyCovered.isAlreadyCovered, true);
});

test('Inflation-adjusted goal separates today purchasing power from future nominal cost', () => {
  const result = calculateInflationAdjustedGoal({
    currentGoalCost: 1000000,
    expectedInflation: 6,
    years: 10,
    expectedReturn: 12,
    existingSavings: 0,
    contributionTiming: 'beginning'
  });

  assert.equal(result.todaysPurchasingPower, 1000000);
  assert.equal(result.futureGoalCost, Math.round(1000000 * Math.pow(1.06, 10)));
  assert.equal(result.inflationImpactAmount, result.futureGoalCost - 1000000);
  assert.ok(result.requiredMonthlySip > result.requiredMonthlySipWithoutInflation);
  assert.equal(result.realAnnualReturn, 5.66);
});

test('Scenario comparison compares flat vs step-up with identical assumptions and rejects invalid step-up', () => {
  const comparison = compareScenarios([
    { label: 'Flat', monthlyInvestment: 10000, years: 20, annualReturn: 12 },
    {
      label: 'Step-Up 10%',
      monthlyInvestment: 10000,
      years: 20,
      annualReturn: 12,
      stepUpType: 'percentage',
      stepUpValue: 10
    }
  ]);

  assert.equal(comparison.scenarios.length, 2);
  assert.equal(
    comparison.scenarios[1].extraWealthVsFlat,
    comparison.scenarios[1].maturityValue - comparison.scenarios[0].maturityValue
  );
  assert.equal(comparison.timelineChartData.length, 20);

  assert.throws(
    () =>
      compareScenarios([
        { label: 'Bad', monthlyInvestment: 5000, years: 10, annualReturn: 12, stepUpValue: 1000 }
      ]),
    /Annual step-up \(%\) must be between 0 and 100/
  );
});

test('Saved plan endpoints enforce authentication, ownership, validation, and server-side recalculation', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const attackerId = new mongoose.Types.ObjectId();
  const planId = new mongoose.Types.ObjectId();

  const storedPlan = {
    _id: planId,
    userId: ownerId,
    name: 'My Retirement Plan',
    notes: 'Original notes',
    planType: 'regular',
    inputs: {
      monthlyInvestment: 5000,
      years: 10,
      annualReturn: 12,
      contributionTiming: 'beginning'
    },
    calculatedSummary: {
      maturityValue: 1161695
    },
    async save() {
      return this;
    }
  };

  let createdPayload = null;
  const mockModel = {
    async find(query) {
      return query.userId.toString() === ownerId.toString() ? [storedPlan] : [];
    },
    async create(doc) {
      createdPayload = doc;
      return { _id: new mongoose.Types.ObjectId(), ...doc };
    },
    async findById(id) {
      return id.toString() === planId.toString() ? storedPlan : null;
    },
    async deleteOne() {
      return { deletedCount: 1 };
    }
  };

  const controller = createSipController({
    SipPlanModel: mockModel,
    gemini: async () => 'Mocked Gemini explanation'
  });

  // Unauthenticated request rejected with 401
  const unauthRes = createMockRes();
  await controller.getSavedPlans({ user: null }, unauthRes);
  assert.equal(unauthRes.statusCode, 401);

  // Invalid stepUpValue 1000 rejected before DB write
  const invalidSaveRes = createMockRes();
  await controller.createSavedPlan(
    {
      user: { _id: ownerId },
      body: {
        name: 'Bad StepUp',
        planType: 'stepup',
        inputs: { initialMonthlyInvestment: 5000, years: 10, annualReturn: 12, stepUpValue: 1000 }
      }
    },
    invalidSaveRes
  );
  assert.equal(invalidSaveRes.statusCode, 400);

  // Spoofed client totals ignored; server recomputes ₹11,61,695
  const createRes = createMockRes();
  await controller.createSavedPlan(
    {
      user: { _id: ownerId },
      body: {
        name: 'Verified Plan',
        planType: 'regular',
        inputs: { monthlyInvestment: 5000, years: 10, annualReturn: 12 },
        calculatedSummary: { maturityValue: 999999999 }
      }
    },
    createRes
  );
  assert.equal(createRes.statusCode, 201);
  assert.equal(createdPayload.calculatedSummary.maturityValue, 1161695);

  // Unauthorized user cannot update, delete, or compare another user's plan (403)
  const updateAttackRes = createMockRes();
  await controller.updateSavedPlan(
    { user: { _id: attackerId }, params: { id: planId.toString() }, body: { name: 'Hacked' } },
    updateAttackRes
  );
  assert.equal(updateAttackRes.statusCode, 403);

  const deleteAttackRes = createMockRes();
  await controller.deleteSavedPlan(
    { user: { _id: attackerId }, params: { id: planId.toString() } },
    deleteAttackRes
  );
  assert.equal(deleteAttackRes.statusCode, 403);

  const compareAttackRes = createMockRes();
  await controller.compareSavedPlans(
    {
      user: { _id: attackerId },
      body: { planIds: [planId.toString(), new mongoose.Types.ObjectId().toString()] }
    },
    compareAttackRes
  );
  assert.equal(compareAttackRes.statusCode, 403);
});

test('Gemini AI insights rejects invalid inputs before calling Gemini and only passes validated backend numbers', async () => {
  let geminiCalls = 0;
  let capturedPrompt = '';

  const controller = createSipController({
    gemini: async (prompt) => {
      geminiCalls += 1;
      capturedPrompt = prompt;
      return 'Verified explanation';
    }
  });

  // Invalid 101% and 1000% step-up must never invoke Gemini
  for (const badStepUp of [101, 1000]) {
    const badRes = createMockRes();
    await controller.getInsights(
      {
        body: {
          planType: 'stepup',
          inputs: {
            initialMonthlyInvestment: 10000,
            years: 20,
            annualReturn: 12,
            stepUpType: 'percentage',
            stepUpValue: badStepUp
          }
        }
      },
      badRes
    );
    assert.equal(badRes.statusCode, 400);
    assert.equal(geminiCalls, 0);
  }

  // Valid request passes backend-computed figures
  const res = createMockRes();
  await controller.getInsights(
    {
      body: {
        planType: 'regular',
        inputs: { monthlyInvestment: 5000, years: 10, annualReturn: 12 }
      }
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(geminiCalls, 1);
  assert.equal(res.body.validatedMetrics.primaryResult.maturityValue, 1161695);
  assert.ok(capturedPrompt.includes('11,61,695'));
  assert.ok(capturedPrompt.includes('NEVER recalculate'));
});
