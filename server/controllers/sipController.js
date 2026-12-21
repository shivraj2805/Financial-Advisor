const mongoose = require('mongoose');
const SipPlan = require('../models/SipPlan');
const FinancialGoal = require('../models/FinancialGoal');
const geminiClient = require('../config/gemini');
const {
  calculateRegularSIP,
  calculateStepUpSIP,
  calculateTargetSIP,
  calculateInflationAdjustedGoal,
  compareScenarios,
  calculatePlanByMode
} = require('../services/sipCalculationService');

function formatINR(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return '—';
  const sign = n < 0 ? '-' : '';
  return `${sign}₹${Math.round(Math.abs(n)).toLocaleString('en-IN')}`;
}

function buildCalculatedSummary(planType, result) {
  switch (planType) {
    case 'regular':
      return {
        totalInvested: result.totalInvested,
        totalInterest: result.totalInterest,
        maturityValue: result.maturityValue,
        returnsMultiple: result.returnsMultiple,
        requiredMonthlySip: result.inputs.monthlyInvestment,
        futureGoalCost: 0,
        todaysPurchasingPower: 0,
        finalMonthlySip: result.inputs.monthlyInvestment
      };
    case 'stepup':
      return {
        totalInvested: result.totalInvested,
        totalInterest: result.totalInterest,
        maturityValue: result.maturityValue,
        returnsMultiple: result.returnsMultiple,
        requiredMonthlySip: result.inputs.initialMonthlyInvestment,
        futureGoalCost: 0,
        todaysPurchasingPower: 0,
        finalMonthlySip: result.finalMonthlySip
      };
    case 'target':
      return {
        totalInvested: result.totalInvested,
        totalInterest: result.estimatedReturns,
        maturityValue: result.projectedCorpus,
        returnsMultiple:
          result.totalInvested > 0
            ? Number((result.projectedCorpus / result.totalInvested).toFixed(2))
            : 0,
        requiredMonthlySip: result.requiredMonthlySip,
        futureGoalCost: result.inputs.targetCorpus,
        todaysPurchasingPower: 0,
        finalMonthlySip: result.requiredMonthlySip
      };
    case 'inflation':
      return {
        totalInvested: result.totalInvested,
        totalInterest: result.estimatedReturns,
        maturityValue: result.projectedCorpus,
        returnsMultiple:
          result.totalInvested > 0
            ? Number((result.projectedCorpus / result.totalInvested).toFixed(2))
            : 0,
        requiredMonthlySip: result.requiredMonthlySip,
        futureGoalCost: result.futureGoalCost,
        todaysPurchasingPower: result.todaysPurchasingPower,
        finalMonthlySip: result.requiredMonthlySip
      };
    default:
      return {};
  }
}

function buildInsightsContext(planType, inputs, primaryResult) {
  const years = primaryResult.inputs.years;
  const timing = primaryResult.inputs.contributionTiming || 'beginning';
  const annualReturn =
    primaryResult.inputs.annualReturn ?? primaryResult.inputs.expectedReturn ?? 12;

  const baseMonthlySip =
    planType === 'regular'
      ? primaryResult.inputs.monthlyInvestment
      : planType === 'stepup'
        ? primaryResult.inputs.initialMonthlyInvestment
        : primaryResult.requiredMonthlySip;

  const stepUpComparison =
    planType === 'stepup'
      ? {
          stepUpType: primaryResult.inputs.stepUpType,
          stepUpValue: primaryResult.inputs.stepUpValue,
          flatMaturityValue: primaryResult.flatBaseline.maturityValue,
          stepUpMaturityValue: primaryResult.maturityValue,
          extraWealthFromStepUp: primaryResult.flatBaseline.extraWealthFromStepUp,
          finalMonthlySip: primaryResult.finalMonthlySip
        }
      : (() => {
          const sampleStepUp = calculateStepUpSIP({
            initialMonthlyInvestment: baseMonthlySip,
            annualReturn,
            years,
            stepUpType: 'percentage',
            stepUpValue: 10,
            contributionTiming: timing
          });
          return {
            stepUpType: 'percentage',
            stepUpValue: 10,
            flatMaturityValue: sampleStepUp.flatBaseline.maturityValue,
            stepUpMaturityValue: sampleStepUp.maturityValue,
            extraWealthFromStepUp: sampleStepUp.flatBaseline.extraWealthFromStepUp,
            finalMonthlySip: sampleStepUp.finalMonthlySip
          };
        })();

  const nominalCorpus =
    planType === 'target' || planType === 'inflation'
      ? primaryResult.projectedCorpus
      : primaryResult.maturityValue;

  const inflationRate =
    planType === 'inflation' ? primaryResult.inputs.expectedInflation : 6;
  const purchasingPowerAtSixPct = Math.round(
    nominalCorpus / Math.pow(1 + inflationRate / 100, years)
  );

  const returnSensitivity =
    primaryResult.returnSensitivity ||
    calculateRegularSIP({
      monthlyInvestment: baseMonthlySip,
      annualReturn,
      years,
      contributionTiming: timing
    }).returnSensitivity;

  return {
    planType,
    primaryResult: {
      totalInvested: primaryResult.totalInvested,
      totalInterest:
        primaryResult.totalInterest ?? primaryResult.estimatedReturns ?? 0,
      maturityValue: nominalCorpus,
      returnsMultiple:
        primaryResult.returnsMultiple ??
        (primaryResult.totalInvested > 0
          ? Number((nominalCorpus / primaryResult.totalInvested).toFixed(2))
          : 0),
      years,
      annualReturn,
      contributionTiming: timing,
      monthlySip: baseMonthlySip,
      ...(planType === 'target'
        ? {
            targetCorpus: primaryResult.inputs.targetCorpus,
            existingSavings: primaryResult.inputs.existingSavings,
            futureValueOfExistingSavings: primaryResult.futureValueOfExistingSavings
          }
        : {}),
      ...(planType === 'inflation'
        ? {
            todaysPurchasingPower: primaryResult.todaysPurchasingPower,
            futureGoalCost: primaryResult.futureGoalCost,
            expectedInflation: primaryResult.inputs.expectedInflation,
            inflationImpactAmount: primaryResult.inflationImpactAmount,
            realAnnualReturn: primaryResult.realAnnualReturn,
            requiredMonthlySipWithoutInflation:
              primaryResult.requiredMonthlySipWithoutInflation,
            extraMonthlySipDueToInflation:
              primaryResult.extraMonthlySipDueToInflation
          }
        : {})
    },
    stepUpBenchmark: stepUpComparison,
    inflationContext: {
      assumedInflationRate: inflationRate,
      nominalCorpus,
      purchasingPowerToday: purchasingPowerAtSixPct,
      purchasingPowerLoss: Math.max(0, nominalCorpus - purchasingPowerAtSixPct)
    },
    returnSensitivity
  };
}

function buildInsightsPrompt(validatedContext, comparisonScenarios = []) {
  const { primaryResult, stepUpBenchmark, inflationContext, returnSensitivity } =
    validatedContext;

  const sensitivityLines = returnSensitivity
    .map(
      (row) =>
        `  - At ${row.annualReturn}% p.a.: Maturity = ${formatINR(row.maturityValue)}, Estimated Growth = ${formatINR(row.totalInterest)}`
    )
    .join('\n');

  const scenarioLines =
    Array.isArray(comparisonScenarios) && comparisonScenarios.length > 0
      ? comparisonScenarios
          .map(
            (s) =>
              `  - ${s.label}: ${formatINR(s.monthlyInvestment)}/mo for ${s.years} yrs @ ${s.annualReturn}% -> Maturity ${formatINR(s.maturityValue)}`
          )
          .join('\n')
      : '  - None provided';

  return `You are a certified Indian FinTech Financial Educator writing for the FinAdvise SIP Investment Planner.

CRITICAL INTEGRITY RULE:
- ALL financial figures below were computed and verified by our backend financial engine.
- Use ONLY these exact figures. NEVER recalculate, alter, estimate, or invent any rupee amounts, percentages, or multiples.

Verified Plan Summary (${validatedContext.planType.toUpperCase()} mode):
- Monthly SIP: ${formatINR(primaryResult.monthlySip)}
- Investment Horizon: ${primaryResult.years} years
- Expected Annual Return: ${primaryResult.annualReturn}% p.a.
- Contribution Timing: ${primaryResult.contributionTiming === 'beginning' ? 'Beginning of month (annuity due)' : 'End of month (ordinary annuity)'}
- Total Amount Invested: ${formatINR(primaryResult.totalInvested)}
- Estimated Wealth Gain (Interest/Returns): ${formatINR(primaryResult.totalInterest)}
- Projected Maturity Corpus: ${formatINR(primaryResult.maturityValue)}
- Returns Multiple: ${primaryResult.returnsMultiple}x
${
  primaryResult.targetCorpus
    ? `- Target Corpus: ${formatINR(primaryResult.targetCorpus)} | Existing Savings: ${formatINR(primaryResult.existingSavings)} (grows to ${formatINR(primaryResult.futureValueOfExistingSavings)})`
    : ''
}
${
  primaryResult.futureGoalCost
    ? `- Today's Goal Cost (Purchasing Power): ${formatINR(primaryResult.todaysPurchasingPower)} | Future Nominal Goal Cost (@ ${primaryResult.expectedInflation}% inflation): ${formatINR(primaryResult.futureGoalCost)} | Inflation Impact: ${formatINR(primaryResult.inflationImpactAmount)} | Real Return: ${primaryResult.realAnnualReturn}% | SIP Without Inflation: ${formatINR(primaryResult.requiredMonthlySipWithoutInflation)}/mo vs With Inflation: ${formatINR(primaryResult.monthlySip)}/mo`
    : ''
}

Step-up SIP Benchmark (${stepUpBenchmark.stepUpType === 'fixed' ? formatINR(stepUpBenchmark.stepUpValue) + '/mo' : stepUpBenchmark.stepUpValue + '%'} annual step-up):
- Flat SIP Corpus: ${formatINR(stepUpBenchmark.flatMaturityValue)}
- Step-up SIP Corpus: ${formatINR(stepUpBenchmark.stepUpMaturityValue)} (final monthly SIP reaches ${formatINR(stepUpBenchmark.finalMonthlySip)})
- Additional Wealth Created by Step-up: ${formatINR(stepUpBenchmark.extraWealthFromStepUp)}

Inflation Purchasing Power Check (@ ${inflationContext.assumedInflationRate}% annual inflation over ${primaryResult.years} years):
- Future Nominal Corpus: ${formatINR(inflationContext.nominalCorpus)}
- Equivalent Purchasing Power in Today's Rupees: ${formatINR(inflationContext.purchasingPowerToday)}

Return Sensitivity Analysis:
${sensitivityLines}

User Comparison Scenarios:
${scenarioLines}

Write a clear, structured, encouraging explanation using markdown headings covering these 6 points concisely (bullet points, 2-3 sentences per section, Indian rupee formatting):
1. **What Your Calculated Corpus Means**
2. **Your Investment vs. Estimated Compounding Growth**
3. **How Annual Step-Up SIP Accelerates Wealth**
4. **How Inflation Impacts Your Goal & Purchasing Power**
5. **How Different Return Assumptions Affect Your Outcome**
6. **Practical Next Steps** (without giving unregulated stock tips).`;
}

function createSipController({
  SipPlanModel = SipPlan,
  FinancialGoalModel = FinancialGoal,
  gemini = geminiClient
} = {}) {
  const calculate = (req, res) => {
    try {
      const { mode = 'regular', ...payload } = req.body || {};

      let data;
      if (mode === 'compare') {
        data = compareScenarios(payload.scenarios);
      } else {
        data = calculatePlanByMode(mode, payload);
      }

      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 400;
      return res.status(status).json({
        success: false,
        error: error.message || 'Invalid SIP calculation input',
        ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {})
      });
    }
  };

  const getInsights = async (req, res) => {
    try {
      const {
        planType = 'regular',
        inputs = {},
        comparisonScenarios = []
      } = req.body || {};

      const primaryResult = calculatePlanByMode(planType, inputs);
      let validatedScenarios = [];
      if (Array.isArray(comparisonScenarios) && comparisonScenarios.length > 0) {
        validatedScenarios = compareScenarios(comparisonScenarios).scenarios;
      }

      const validatedContext = buildInsightsContext(
        planType,
        inputs,
        primaryResult
      );
      const prompt = buildInsightsPrompt(validatedContext, validatedScenarios);

      const insightsText = await gemini(prompt);

      return res.json({
        success: true,
        insights: insightsText,
        validatedMetrics: validatedContext,
        generatedAt: new Date().toISOString()
      });
    } catch (error) {
      const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
      return res.status(status).json({
        success: false,
        error: status < 500 ? error.message : 'Failed to generate SIP insights',
        ...(status < 500 && error.fieldErrors ? { fieldErrors: error.fieldErrors } : {})
      });
    }
  };

  const getSavedPlans = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required'
        });
      }

      const plans = await SipPlanModel.find({ userId }).sort({ updatedAt: -1 });
      return res.json({ success: true, plans });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to fetch saved SIP plans'
      });
    }
  };

  const createSavedPlan = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required'
        });
      }

      const {
        name,
        notes = '',
        planType = 'regular',
        inputs = {},
        isFavorite = false,
        linkedGoalId = null
      } = req.body || {};

      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({
          success: false,
          error: 'Plan name is required'
        });
      }
      if (name.trim().length > 100) {
        return res.status(400).json({
          success: false,
          error: 'Plan name cannot exceed 100 characters'
        });
      }

      // Always calculate & validate on the backend; never trust client totals.
      const result = calculatePlanByMode(planType, inputs);
      const calculatedSummary = buildCalculatedSummary(planType, result);

      let verifiedGoalId = null;
      const canQueryGoals =
        FinancialGoalModel !== FinancialGoal || mongoose.connection?.readyState === 1;
      if (linkedGoalId && mongoose.Types.ObjectId.isValid(linkedGoalId) && canQueryGoals) {
        const ownedGoal = await FinancialGoalModel.findOne({ _id: linkedGoalId, userId }).lean();
        if (ownedGoal) {
          verifiedGoalId = ownedGoal._id;
        }
      }

      const plan = await SipPlanModel.create({
        userId,
        name: name.trim(),
        notes: typeof notes === 'string' ? notes.trim().slice(0, 500) : '',
        planType,
        inputs: {
          ...result.inputs,
          monthlyInvestment:
            result.inputs.monthlyInvestment ??
            result.inputs.initialMonthlyInvestment ??
            result.requiredMonthlySip ??
            0,
          annualReturn:
            result.inputs.annualReturn ?? result.inputs.expectedReturn ?? 12
        },
        calculatedSummary,
        isFavorite: Boolean(isFavorite),
        linkedGoalId: verifiedGoalId
      });

      if (verifiedGoalId && typeof FinancialGoalModel.updateOne === 'function') {
        await FinancialGoalModel.updateOne(
          { _id: verifiedGoalId, userId },
          { $addToSet: { linkedSipPlanIds: plan._id } }
        );
      }

      return res.status(201).json({ success: true, plan });
    } catch (error) {
      const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
      return res.status(status).json({
        success: false,
        error: status < 500 ? error.message : 'Failed to save SIP plan'
      });
    }
  };

  const updateSavedPlan = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required'
        });
      }

      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid plan ID'
        });
      }

      const existingPlan = await SipPlanModel.findById(id);
      if (!existingPlan) {
        return res.status(404).json({
          success: false,
          error: 'SIP plan not found'
        });
      }

      if (existingPlan.userId.toString() !== userId.toString()) {
        return res.status(403).json({
          success: false,
          error: 'Access denied: you do not own this SIP plan'
        });
      }

      const { name, notes, planType, inputs, isFavorite } = req.body || {};

      if (name !== undefined) {
        if (typeof name !== 'string' || !name.trim()) {
          return res.status(400).json({
            success: false,
            error: 'Plan name cannot be empty'
          });
        }
        if (name.trim().length > 100) {
          return res.status(400).json({
            success: false,
            error: 'Plan name cannot exceed 100 characters'
          });
        }
        existingPlan.name = name.trim();
      }

      if (notes !== undefined) {
        existingPlan.notes =
          typeof notes === 'string' ? notes.trim().slice(0, 500) : '';
      }

      if (isFavorite !== undefined) {
        existingPlan.isFavorite = Boolean(isFavorite);
      }

      const nextPlanType = planType || existingPlan.planType;
      const nextInputs = inputs
        ? { ...(existingPlan.inputs?.toObject ? existingPlan.inputs.toObject() : existingPlan.inputs), ...inputs }
        : existingPlan.inputs?.toObject
          ? existingPlan.inputs.toObject()
          : existingPlan.inputs;

      const result = calculatePlanByMode(nextPlanType, nextInputs);
      existingPlan.planType = nextPlanType;
      existingPlan.inputs = {
        ...result.inputs,
        monthlyInvestment:
          result.inputs.monthlyInvestment ??
          result.inputs.initialMonthlyInvestment ??
          result.requiredMonthlySip ??
          0,
        annualReturn:
          result.inputs.annualReturn ?? result.inputs.expectedReturn ?? 12
      };
      existingPlan.calculatedSummary = buildCalculatedSummary(nextPlanType, result);

      await existingPlan.save();
      return res.json({ success: true, plan: existingPlan });
    } catch (error) {
      const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
      return res.status(status).json({
        success: false,
        error: status < 500 ? error.message : 'Failed to update SIP plan'
      });
    }
  };

  const deleteSavedPlan = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required'
        });
      }

      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid plan ID'
        });
      }

      const existingPlan = await SipPlanModel.findById(id);
      if (!existingPlan) {
        return res.status(404).json({
          success: false,
          error: 'SIP plan not found'
        });
      }

      if (existingPlan.userId.toString() !== userId.toString()) {
        return res.status(403).json({
          success: false,
          error: 'Access denied: you do not own this SIP plan'
        });
      }

      await SipPlanModel.deleteOne({ _id: id, userId });

      const canCleanGoalLinks =
        (FinancialGoalModel !== FinancialGoal || mongoose.connection?.readyState === 1) &&
        typeof FinancialGoalModel.updateMany === 'function';
      if (canCleanGoalLinks) {
        await FinancialGoalModel.updateMany(
          { userId, linkedSipPlanIds: id },
          { $pull: { linkedSipPlanIds: id } }
        );
      }

      return res.json({
        success: true,
        message: 'SIP plan deleted successfully',
        id
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to delete SIP plan'
      });
    }
  };

  const compareSavedPlans = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required'
        });
      }

      const { planIds } = req.body || {};
      if (!Array.isArray(planIds) || planIds.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'Select at least 2 saved plans to compare'
        });
      }

      const invalidId = planIds.find((id) => !mongoose.Types.ObjectId.isValid(id));
      if (invalidId) {
        return res.status(400).json({
          success: false,
          error: 'One or more plan IDs are invalid'
        });
      }

      const plans = await SipPlanModel.find({
        _id: { $in: planIds },
        userId
      });

      if (plans.length !== planIds.length) {
        return res.status(403).json({
          success: false,
          error: 'Access denied or one or more plans were not found'
        });
      }

      const scenariosPayload = plans.map((plan) => {
        const inputs = plan.inputs?.toObject ? plan.inputs.toObject() : plan.inputs;
        const monthly =
          plan.planType === 'stepup'
            ? inputs.initialMonthlyInvestment ?? inputs.monthlyInvestment
            : plan.planType === 'target' || plan.planType === 'inflation'
              ? plan.calculatedSummary?.requiredMonthlySip ?? inputs.monthlyInvestment
              : inputs.monthlyInvestment;

        return {
          id: plan._id.toString(),
          label: plan.name,
          monthlyInvestment: monthly,
          years: inputs.years,
          annualReturn: inputs.annualReturn ?? inputs.expectedReturn ?? 12,
          contributionTiming: inputs.contributionTiming || 'beginning',
          stepUpType: plan.planType === 'stepup' ? inputs.stepUpType || 'percentage' : 'percentage',
          stepUpValue: plan.planType === 'stepup' ? inputs.stepUpValue || 0 : 0
        };
      });

      const comparison = compareScenarios(scenariosPayload);
      return res.json({ success: true, data: comparison });
    } catch (error) {
      const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
      return res.status(status).json({
        success: false,
        error: status < 500 ? error.message : 'Failed to compare saved plans'
      });
    }
  };

  return {
    calculate,
    getInsights,
    getSavedPlans,
    createSavedPlan,
    updateSavedPlan,
    deleteSavedPlan,
    compareSavedPlans
  };
}

const defaultController = createSipController();

module.exports = {
  ...defaultController,
  createSipController,
  buildCalculatedSummary,
  buildInsightsContext,
  buildInsightsPrompt
};
