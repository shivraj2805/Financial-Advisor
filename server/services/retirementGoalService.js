/**
 * Retirement Goal Tracker & User-Owned Persistence Service.
 * Strictly enforces user ownership (`userId`) on RetirementPlan, RetirementScenario,
 * RetirementWithdrawalPlan, and linked SipPlan documents.
 */

const mongoose = require('mongoose');
const RetirementPlan = require('../models/RetirementPlan');
const RetirementScenario = require('../models/RetirementScenario');
const RetirementWithdrawalPlan = require('../models/RetirementWithdrawalPlan');
const SipPlan = require('../models/SipPlan');
const { calculateRequiredRetirementSIP } = require('./retirementCalculationService');
const { simulateRetirementWithdrawals } = require('./retirementWithdrawalService');
const { createValidationError } = require('./retirementValidationService');

function assertValidObjectId(id, label = 'Resource ID') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw createValidationError(`Invalid ${label}`);
  }
}

async function resolveVerifiedLinkedSipPlans(userId, rawIds = []) {
  if (!Array.isArray(rawIds) || rawIds.length === 0) return [];
  const validIds = rawIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (validIds.length === 0) return [];
  const ownedPlans = await SipPlan.find({
    _id: { $in: validIds },
    userId
  }).lean();
  return ownedPlans;
}

function buildGoalProgressSummary(planObj, linkedSipPlans = []) {
  const linkedMonthlySipSum = linkedSipPlans.reduce((sum, p) => {
    const monthly =
      p.calculatedSummary?.requiredMonthlySip ||
      p.inputs?.monthlyInvestment ||
      p.inputs?.initialMonthlyInvestment ||
      0;
    return sum + Number(monthly || 0);
  }, 0);

  const manualSip = Number(planObj.currentMonthlySIPContribution || 0);
  const combinedMonthlySip = manualSip + linkedMonthlySipSum;

  const evalResult = calculateRequiredRetirementSIP({
    currentAge: planObj.currentAge,
    retirementAge: planObj.retirementAge,
    lifeExpectancy: planObj.lifeExpectancy,
    currentMonthlyIncome: planObj.currentMonthlyIncome,
    currentMonthlyExpenses: planObj.currentMonthlyExpenses,
    lifestylePreset: planObj.lifestylePreset,
    expenseBreakdown: planObj.expenseBreakdown,
    inflationRate: planObj.inflationRate,
    healthcareInflationRate: planObj.healthcareInflationRate,
    preRetirementReturn: planObj.preRetirementReturn,
    postRetirementReturn: planObj.postRetirementReturn,
    contributionTiming: planObj.contributionTiming,
    withdrawalTiming: planObj.withdrawalTiming,
    stepUpEnabled: planObj.stepUpEnabled,
    stepUpType: planObj.stepUpType,
    stepUpValue: planObj.stepUpValue,
    existingAssets: planObj.existingAssets,
    currentMonthlySIPContribution: combinedMonthlySip
  });

  const targetCorpus = evalResult.requiredCorpus;
  const projectedCorpus = evalResult.currentProjectedCorpus;
  const completionPct =
    targetCorpus > 0
      ? Number(Math.min(100, (projectedCorpus / targetCorpus) * 100).toFixed(1))
      : 100;
  const remainingGap = targetCorpus - projectedCorpus;
  const additionalMonthlySipNeeded = Math.max(
    0,
    evalResult.requiredMonthlySIP - combinedMonthlySip
  );

  return {
    targetCorpus,
    projectedCorpus,
    totalExistingAssets: evalResult.totalExistingAssets,
    futureValueOfExistingAssets: evalResult.futureValueOfExistingAssets,
    combinedMonthlySip,
    linkedSipMonthlyContribution: linkedMonthlySipSum,
    manualMonthlyContribution: manualSip,
    requiredMonthlySIP: evalResult.requiredMonthlySIP,
    additionalMonthlySipNeeded,
    remainingGap,
    goalCompletionPct: completionPct,
    status: remainingGap <= 0 ? 'ahead_or_on_track' : 'behind_target',
    dataOriginDisclosure:
      'All balances and SIP contributions reflect user-entered data and saved FinAdvise SIP plans only.'
  };
}

function createRetirementGoalService({
  PlanModel = RetirementPlan,
  ScenarioModel = RetirementScenario,
  WithdrawalModel = RetirementWithdrawalPlan,
  SipPlanModel = SipPlan
} = {}) {
  async function createPlan(userId, payload = {}) {
    const planName = typeof payload.planName === 'string' ? payload.planName.trim() : '';
    if (!planName) {
      throw createValidationError('planName is required');
    }

    const computed = calculateRequiredRetirementSIP(payload);
    const s = computed.inputs;

    const validLinkedIds = Array.isArray(payload.linkedSipPlanIds)
      ? payload.linkedSipPlanIds.filter((id) => mongoose.Types.ObjectId.isValid(id))
      : [];

    const ownedSips =
      validLinkedIds.length > 0
        ? await SipPlanModel.find({ _id: { $in: validLinkedIds }, userId }).lean()
        : [];
    const verifiedSipIds = ownedSips.map((p) => p._id);

    const created = await PlanModel.create({
      userId,
      planName: planName.slice(0, 120),
      notes: typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 500) : '',
      currentAge: s.currentAge,
      retirementAge: s.retirementAge,
      lifeExpectancy: s.lifeExpectancy,
      currentMonthlyIncome: s.currentMonthlyIncome,
      currentMonthlyExpenses: s.currentMonthlyExpenses,
      lifestylePreset: s.lifestylePreset,
      expenseBreakdown: s.expenseBreakdown,
      inflationRate: s.inflationRate,
      healthcareInflationRate: s.healthcareInflationRate,
      preRetirementReturn: s.preRetirementReturn,
      postRetirementReturn: s.postRetirementReturn,
      contributionTiming: s.contributionTiming,
      withdrawalTiming: s.withdrawalTiming,
      stepUpEnabled: s.stepUpEnabled,
      stepUpType: s.stepUpType,
      stepUpValue: s.stepUpValue,
      currentMonthlySIPContribution: s.currentMonthlySIPContribution,
      existingAssets: s.existingAssets,
      linkedSipPlanIds: verifiedSipIds,
      targetCorpus: computed.requiredCorpus,
      requiredMonthlySIP: computed.requiredMonthlySIP,
      projectedCorpus: computed.currentProjectedCorpus,
      corpusGap: computed.corpusSurplusOrShortfall,
      futureMonthlyExpense: computed.futureMonthlyExpense
    });

    const obj = created.toObject ? created.toObject() : created;
    return {
      plan: obj,
      goalProgress: buildGoalProgressSummary(obj, ownedSips)
    };
  }

  async function listPlans(userId) {
    const plans = await PlanModel.find({ userId }).sort({ updatedAt: -1 }).lean();
    const allSipIds = Array.from(
      new Set(plans.flatMap((p) => (p.linkedSipPlanIds || []).map((id) => String(id))))
    );
    const ownedSips =
      allSipIds.length > 0
        ? await SipPlanModel.find({ _id: { $in: allSipIds }, userId }).lean()
        : [];
    const sipMap = new Map(ownedSips.map((s) => [String(s._id), s]));

    return plans.map((plan) => {
      const linkedSips = (plan.linkedSipPlanIds || [])
        .map((id) => sipMap.get(String(id)))
        .filter(Boolean);
      return {
        ...plan,
        linkedSipPlans: linkedSips,
        goalProgress: buildGoalProgressSummary(plan, linkedSips)
      };
    });
  }

  async function getPlanById(userId, planId) {
    assertValidObjectId(planId, 'retirement plan ID');
    const plan = await PlanModel.findOne({ _id: planId, userId }).lean();
    if (!plan) {
      const err = new Error('Retirement plan not found');
      err.statusCode = 404;
      throw err;
    }

    const [linkedSips, scenarios, withdrawalPlan] = await Promise.all([
      plan.linkedSipPlanIds?.length
        ? SipPlanModel.find({ _id: { $in: plan.linkedSipPlanIds }, userId }).lean()
        : [],
      ScenarioModel.find({ userId, retirementPlanId: plan._id }).sort({ createdAt: -1 }).lean(),
      WithdrawalModel.findOne({ userId, retirementPlanId: plan._id }).sort({ updatedAt: -1 }).lean()
    ]);

    return {
      plan: {
        ...plan,
        linkedSipPlans: linkedSips
      },
      goalProgress: buildGoalProgressSummary(plan, linkedSips),
      scenarios,
      withdrawalPlan
    };
  }

  async function updatePlan(userId, planId, payload = {}) {
    assertValidObjectId(planId, 'retirement plan ID');
    const existing = await PlanModel.findOne({ _id: planId, userId });
    if (!existing) {
      const err = new Error('Retirement plan not found');
      err.statusCode = 404;
      throw err;
    }

    const mergedInputs = {
      currentAge: payload.currentAge ?? existing.currentAge,
      retirementAge: payload.retirementAge ?? existing.retirementAge,
      lifeExpectancy: payload.lifeExpectancy ?? existing.lifeExpectancy,
      currentMonthlyIncome: payload.currentMonthlyIncome ?? existing.currentMonthlyIncome,
      currentMonthlyExpenses: payload.currentMonthlyExpenses ?? existing.currentMonthlyExpenses,
      lifestylePreset: payload.lifestylePreset ?? existing.lifestylePreset,
      expenseBreakdown: payload.expenseBreakdown ?? existing.expenseBreakdown,
      inflationRate: payload.inflationRate ?? existing.inflationRate,
      healthcareInflationRate: payload.healthcareInflationRate ?? existing.healthcareInflationRate,
      preRetirementReturn: payload.preRetirementReturn ?? existing.preRetirementReturn,
      postRetirementReturn: payload.postRetirementReturn ?? existing.postRetirementReturn,
      contributionTiming: payload.contributionTiming ?? existing.contributionTiming,
      withdrawalTiming: payload.withdrawalTiming ?? existing.withdrawalTiming,
      stepUpEnabled: payload.stepUpEnabled ?? existing.stepUpEnabled,
      stepUpType: payload.stepUpType ?? existing.stepUpType,
      stepUpValue: payload.stepUpValue ?? existing.stepUpValue,
      currentMonthlySIPContribution:
        payload.currentMonthlySIPContribution ?? existing.currentMonthlySIPContribution,
      existingAssets: payload.existingAssets ?? existing.existingAssets
    };

    const computed = calculateRequiredRetirementSIP(mergedInputs);
    const s = computed.inputs;

    let verifiedSipIds = existing.linkedSipPlanIds || [];
    if (Array.isArray(payload.linkedSipPlanIds)) {
      const validIds = payload.linkedSipPlanIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
      const owned =
        validIds.length > 0
          ? await SipPlanModel.find({ _id: { $in: validIds }, userId }).lean()
          : [];
      verifiedSipIds = owned.map((p) => p._id);
    }

    if (payload.planName !== undefined) {
      if (typeof payload.planName !== 'string' || !payload.planName.trim()) {
        throw createValidationError('planName cannot be empty');
      }
      existing.planName = payload.planName.trim().slice(0, 120);
    }
    if (typeof payload.notes === 'string') {
      existing.notes = payload.notes.trim().slice(0, 500);
    }

    Object.assign(existing, {
      currentAge: s.currentAge,
      retirementAge: s.retirementAge,
      lifeExpectancy: s.lifeExpectancy,
      currentMonthlyIncome: s.currentMonthlyIncome,
      currentMonthlyExpenses: s.currentMonthlyExpenses,
      lifestylePreset: s.lifestylePreset,
      expenseBreakdown: s.expenseBreakdown,
      inflationRate: s.inflationRate,
      healthcareInflationRate: s.healthcareInflationRate,
      preRetirementReturn: s.preRetirementReturn,
      postRetirementReturn: s.postRetirementReturn,
      contributionTiming: s.contributionTiming,
      withdrawalTiming: s.withdrawalTiming,
      stepUpEnabled: s.stepUpEnabled,
      stepUpType: s.stepUpType,
      stepUpValue: s.stepUpValue,
      currentMonthlySIPContribution: s.currentMonthlySIPContribution,
      existingAssets: s.existingAssets,
      linkedSipPlanIds: verifiedSipIds,
      targetCorpus: computed.requiredCorpus,
      requiredMonthlySIP: computed.requiredMonthlySIP,
      projectedCorpus: computed.currentProjectedCorpus,
      corpusGap: computed.corpusSurplusOrShortfall,
      futureMonthlyExpense: computed.futureMonthlyExpense
    });

    await existing.save();
    const savedObj = existing.toObject ? existing.toObject() : existing;
    const ownedSips =
      verifiedSipIds.length > 0
        ? await SipPlanModel.find({ _id: { $in: verifiedSipIds }, userId }).lean()
        : [];

    return {
      plan: { ...savedObj, linkedSipPlans: ownedSips },
      goalProgress: buildGoalProgressSummary(savedObj, ownedSips)
    };
  }

  async function deletePlan(userId, planId) {
    assertValidObjectId(planId, 'retirement plan ID');
    const deleted = await PlanModel.findOneAndDelete({ _id: planId, userId });
    if (!deleted) {
      const err = new Error('Retirement plan not found');
      err.statusCode = 404;
      throw err;
    }
    await Promise.all([
      ScenarioModel.deleteMany({ userId, retirementPlanId: deleted._id }),
      WithdrawalModel.deleteMany({ userId, retirementPlanId: deleted._id })
    ]);
    return { deletedId: String(deleted._id) };
  }

  async function saveScenario(userId, planId, payload = {}) {
    if (planId) {
      assertValidObjectId(planId, 'retirement plan ID');
      const parent = await PlanModel.findOne({ _id: planId, userId }).lean();
      if (!parent) {
        const err = new Error('Parent retirement plan not found');
        err.statusCode = 404;
        throw err;
      }
    }

    const scenarioName =
      typeof payload.scenarioName === 'string' && payload.scenarioName.trim()
        ? payload.scenarioName.trim().slice(0, 100)
        : 'Custom Scenario';

    const computed = calculateRequiredRetirementSIP(payload);
    const projectedCorpus =
      computed.currentMonthlySIPContribution > 0
        ? computed.currentProjectedCorpus
        : computed.futureValueOfExistingAssets;

    const saved = await ScenarioModel.create({
      userId,
      retirementPlanId: planId || null,
      scenarioName,
      retirementAge: computed.inputs.retirementAge,
      lifeExpectancy: computed.inputs.lifeExpectancy,
      inflationRate: computed.inputs.inflationRate,
      preRetirementReturn: computed.inputs.preRetirementReturn,
      postRetirementReturn: computed.inputs.postRetirementReturn,
      existingSavings: computed.totalExistingAssets,
      monthlyInvestment: computed.currentMonthlySIPContribution,
      projectedCorpus,
      requiredCorpus: computed.requiredCorpus,
      corpusGap: projectedCorpus - computed.requiredCorpus
    });

    return saved.toObject ? saved.toObject() : saved;
  }

  async function deleteScenario(userId, scenarioId) {
    assertValidObjectId(scenarioId, 'scenario ID');
    const deleted = await ScenarioModel.findOneAndDelete({ _id: scenarioId, userId });
    if (!deleted) {
      const err = new Error('Retirement scenario not found');
      err.statusCode = 404;
      throw err;
    }
    return { deletedId: String(deleted._id) };
  }

  async function saveWithdrawalPlan(userId, planId, payload = {}) {
    if (planId) {
      assertValidObjectId(planId, 'retirement plan ID');
      const parent = await PlanModel.findOne({ _id: planId, userId }).lean();
      if (!parent) {
        const err = new Error('Parent retirement plan not found');
        err.statusCode = 404;
        throw err;
      }
    }

    const sim = simulateRetirementWithdrawals(payload);
    const saved = await WithdrawalModel.create({
      userId,
      retirementPlanId: planId || null,
      startingCorpus: sim.inputs.startingCorpus,
      monthlyWithdrawal: sim.inputs.monthlyWithdrawal,
      annualWithdrawalIncrease: sim.inputs.annualWithdrawalIncrease,
      expectedReturn: sim.inputs.expectedReturn,
      inflationRate: sim.inputs.inflationRate,
      retirementDuration: sim.inputs.retirementDuration,
      withdrawalTiming: sim.inputs.withdrawalTiming,
      estimatedExhaustionAge: sim.estimatedExhaustionAge,
      lastsThroughDuration: sim.lastsThroughDuration
    });

    return {
      savedPlan: saved.toObject ? saved.toObject() : saved,
      simulation: sim
    };
  }

  return {
    createPlan,
    listPlans,
    getPlanById,
    updatePlan,
    deletePlan,
    saveScenario,
    deleteScenario,
    saveWithdrawalPlan,
    resolveVerifiedLinkedSipPlans,
    buildGoalProgressSummary
  };
}

const defaultGoalService = createRetirementGoalService();

module.exports = {
  ...defaultGoalService,
  createRetirementGoalService,
  buildGoalProgressSummary
};
