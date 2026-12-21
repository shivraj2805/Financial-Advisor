/**
 * Financial Goal Persistence, Ownership Enforcement & Live SIP Plan Resolution Service.
 */

const mongoose = require('mongoose');
const FinancialGoal = require('../models/FinancialGoal');
const SipPlan = require('../models/SipPlan');
const {
  calculateGoalPlan,
  compareGoalScenarios
} = require('./financialGoalCalculationService');
const {
  createValidationError,
  validateFinancialGoalInputs,
  validateProgressUpdateInput,
  GOAL_CATEGORIES,
  GOAL_STATUSES
} = require('./financialGoalValidationService');

function assertValidObjectId(id, label = 'Goal ID') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw createValidationError(`Invalid ${label}`);
  }
}

function createNotFoundError(message = 'Financial goal not found') {
  const err = new Error(message);
  err.statusCode = 404;
  return err;
}

function extractMonthlyContributionFromSip(sipDoc) {
  if (!sipDoc) return 0;
  const inputs = sipDoc.inputs || {};
  if (sipDoc.planType === 'stepup') {
    return Number(inputs.initialMonthlyInvestment ?? inputs.monthlyInvestment ?? 0) || 0;
  }
  if (sipDoc.planType === 'target' || sipDoc.planType === 'inflation') {
    return Number(sipDoc.calculatedSummary?.requiredMonthlySip ?? inputs.monthlyInvestment ?? 0) || 0;
  }
  return Number(inputs.monthlyInvestment ?? sipDoc.calculatedSummary?.requiredMonthlySip ?? 0) || 0;
}

function buildSnapshotFromEvaluation(evaluation) {
  return {
    futureTargetAmount: evaluation.targets.futureTargetAmount,
    requiredMonthlySip: evaluation.requiredSipPlan.requiredMonthlySip,
    projectedCorpusWithBudget: evaluation.budgetFeasibility.projectedCorpusWithBudget,
    shortfallWithBudget: evaluation.budgetFeasibility.shortfallWithBudget,
    isFeasible: evaluation.budgetFeasibility.isFeasible,
    goalCompletionPct: evaluation.actualProgress.goalCompletionPct,
    lastCalculatedAt: new Date()
  };
}

function toGoalPlainObject(doc) {
  return doc && typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
}

function createFinancialGoalPersistenceService({
  GoalModel = FinancialGoal,
  SipPlanModel = SipPlan
} = {}) {
  function formatSipPlan(plan) {
    return {
      _id: plan._id,
      name: plan.name,
      planType: plan.planType,
      monthlyContribution: Math.round(extractMonthlyContributionFromSip(plan)),
      years: plan.inputs?.years || 0,
      annualReturn: plan.inputs?.annualReturn ?? plan.inputs?.expectedReturn ?? 0,
      contributionTiming: plan.inputs?.contributionTiming || 'beginning',
      stepUpEnabled: plan.planType === 'stepup',
      stepUpType: plan.inputs?.stepUpType || 'percentage',
      stepUpValue: plan.inputs?.stepUpValue || 0,
      maturityValue: plan.calculatedSummary?.maturityValue || 0,
      updatedAt: plan.updatedAt
    };
  }

  function resolveLinkedSipsFromLookup(sipIds = [], sipMap) {
    const stringIds = Array.from(
      new Set((sipIds || []).map((id) => String(id)).filter((id) => mongoose.Types.ObjectId.isValid(id)))
    );
    const ownedPlans = stringIds
      .map((id) => sipMap.get(id))
      .filter(Boolean);
    const foundSet = new Set(ownedPlans.map((p) => String(p._id)));
    const disconnectedSipIds = stringIds.filter((id) => !foundSet.has(id));
    const totalMonthlyContribution = ownedPlans.reduce(
      (sum, plan) => sum + extractMonthlyContributionFromSip(plan),
      0
    );
    return {
      linkedSipPlans: ownedPlans.map(formatSipPlan),
      validSipIds: ownedPlans.map((p) => p._id),
      disconnectedSipIds,
      totalMonthlyContribution
    };
  }

  async function resolveLinkedSipsForGoalsBatch(userId, goals = []) {
    const allStringIds = Array.from(
      new Set(
        goals.flatMap((g) => (g.linkedSipPlanIds || []).map((id) => String(id)))
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
      )
    );
    if (allStringIds.length === 0) {
      return new Map();
    }
    const objectIds = allStringIds.map((id) => new mongoose.Types.ObjectId(id));
    const ownedPlans = await SipPlanModel.find({
      _id: { $in: objectIds },
      userId
    }).lean();
    return new Map(ownedPlans.map((p) => [String(p._id), p]));
  }

  async function resolveLinkedSipsForGoal(userId, sipIds = []) {
    const stringIds = Array.from(
      new Set((sipIds || []).map((id) => String(id)).filter(Boolean))
    );

    if (stringIds.length === 0) {
      return {
        linkedSipPlans: [],
        validSipIds: [],
        disconnectedSipIds: [],
        totalMonthlyContribution: 0
      };
    }

    const objectIds = stringIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (objectIds.length === 0) {
      return {
        linkedSipPlans: [],
        validSipIds: [],
        disconnectedSipIds: stringIds,
        totalMonthlyContribution: 0
      };
    }

    const ownedPlans = await SipPlanModel.find({
      _id: { $in: objectIds },
      userId
    }).lean();

    const foundSet = new Set(ownedPlans.map((p) => String(p._id)));
    const disconnectedSipIds = stringIds.filter((id) => !foundSet.has(id));
    const totalMonthlyContribution = ownedPlans.reduce(
      (sum, plan) => sum + extractMonthlyContributionFromSip(plan),
      0
    );

    return {
      linkedSipPlans: ownedPlans.map(formatSipPlan),
      validSipIds: ownedPlans.map((p) => p._id),
      disconnectedSipIds,
      totalMonthlyContribution
    };
  }

  async function syncSipLinkedGoalIds({ userId, goalId, addIds = [], removeIds = [] }) {
    if (addIds.length > 0 && typeof SipPlanModel.updateMany === 'function') {
      await SipPlanModel.updateMany(
        { _id: { $in: addIds }, userId },
        { $set: { linkedGoalId: goalId } }
      );
    }
    if (removeIds.length > 0 && typeof SipPlanModel.updateMany === 'function') {
      await SipPlanModel.updateMany(
        { _id: { $in: removeIds }, userId, linkedGoalId: goalId },
        { $set: { linkedGoalId: null } }
      );
    }
  }

  function evaluateStoredGoal(goalObj, linkedResolution, referenceDate) {
    const evaluation = calculateGoalPlan(goalObj, {
      referenceDate,
      allowExpired: true,
      linkedSipPlans: linkedResolution.linkedSipPlans
    });
    return {
      ...goalObj,
      linkedSipPlans: linkedResolution.linkedSipPlans,
      disconnectedSipCount: linkedResolution.disconnectedSipIds.length,
      evaluation,
      calculatedSnapshot: buildSnapshotFromEvaluation(evaluation)
    };
  }

  async function createGoal(userId, payload = {}, { referenceDate } = {}) {
    const validation = validateFinancialGoalInputs(payload, {
      requireMeta: true,
      referenceDate,
      allowExpired: false
    });
    if (!validation.valid) {
      throw createValidationError(validation.message, validation.errors);
    }

    const s = validation.sanitized;
    const requestedSipIds = Array.isArray(payload.linkedSipPlanIds) ? payload.linkedSipPlanIds : [];
    const linkedResolution = await resolveLinkedSipsForGoal(userId, requestedSipIds);

    const evaluation = calculateGoalPlan(
      { ...s },
      {
        referenceDate,
        linkedSipPlans: linkedResolution.linkedSipPlans
      }
    );

    const initialTotal = Math.round(s.currentSavings + s.existingInvestmentAmount);
    const initialLog =
      initialTotal > 0
        ? [
            {
              amountAdded: initialTotal,
              netChange: initialTotal,
              resultingCurrentSavings: Math.round(s.currentSavings),
              resultingExistingInvestment: Math.round(s.existingInvestmentAmount),
              resultingTotalAllocated: initialTotal,
              note: 'Initial allocated savings on goal creation',
              recordedAt: new Date()
            }
          ]
        : [];

    const created = await GoalModel.create({
      userId,
      goalName: s.goalName,
      category: s.category,
      description: s.description,
      currentCost: s.currentCost,
      currentSavings: s.currentSavings,
      existingInvestmentAmount: s.existingInvestmentAmount,
      targetDate: s.targetDate,
      durationYears: s.durationYears,
      expectedInflation: s.expectedInflation,
      expectedReturn: s.expectedReturn,
      monthlyBudget: s.monthlyBudget,
      strategy: s.strategy,
      stepUpPercentage: s.stepUpPercentage,
      contributionTiming: s.contributionTiming,
      status: s.status,
      progressLogs: initialLog,
      linkedSipPlanIds: linkedResolution.validSipIds,
      calculatedSnapshot: buildSnapshotFromEvaluation(evaluation)
    });

    await syncSipLinkedGoalIds({
      userId,
      goalId: created._id,
      addIds: linkedResolution.validSipIds
    });

    return evaluateStoredGoal(toGoalPlainObject(created), linkedResolution, referenceDate);
  }

  async function listGoals(userId, { status = 'all', category = '' } = {}, { referenceDate } = {}) {
    const query = { userId };
    if (status && status !== 'all' && GOAL_STATUSES.includes(status)) {
      query.status = status;
    }
    if (category && GOAL_CATEGORIES.includes(category)) {
      query.category = category;
    }

    const goals = await GoalModel.find(query).sort({ updatedAt: -1 }).lean();
    const sipMap = await resolveLinkedSipsForGoalsBatch(userId, goals);
    const enriched = goals.map((goal) => {
      const linked = resolveLinkedSipsFromLookup(goal.linkedSipPlanIds || [], sipMap);
      return evaluateStoredGoal(goal, linked, referenceDate);
    });

    const activeGoals = enriched.filter((g) => g.status === 'active');
    const summarySource = activeGoals.length > 0 ? activeGoals : [];
    const totalTargetAmount = summarySource.reduce(
      (sum, g) => sum + g.evaluation.targets.futureTargetAmount,
      0
    );
    const totalTodaysCost = summarySource.reduce(
      (sum, g) => sum + g.evaluation.targets.todaysCost,
      0
    );
    const totalCurrentSavings = summarySource.reduce(
      (sum, g) => sum + g.evaluation.actualProgress.totalActualSavedAndInvested,
      0
    );
    const totalRemainingAmount = summarySource.reduce(
      (sum, g) => sum + g.evaluation.actualProgress.remainingAmountAgainstFutureTarget,
      0
    );
    const overallCompletionPct =
      totalTargetAmount > 0
        ? Number(Math.min(100, (totalCurrentSavings / totalTargetAmount) * 100).toFixed(1))
        : 0;

    return {
      goals: enriched,
      dashboardSummary: {
        totalGoals: enriched.length,
        activeGoalsCount: activeGoals.length,
        completedGoalsCount: enriched.filter((g) => g.status === 'completed').length,
        archivedGoalsCount: enriched.filter((g) => g.status === 'archived').length,
        totalTodaysCost,
        totalTargetAmount,
        totalCurrentSavings,
        totalRemainingAmount,
        overallCompletionPct
      }
    };
  }

  async function getOwnedGoalDoc(userId, goalId) {
    assertValidObjectId(goalId, 'financial goal ID');
    const doc = await GoalModel.findOne({ _id: goalId, userId });
    if (!doc) {
      throw createNotFoundError('Financial goal not found');
    }
    return doc;
  }

  async function getGoalById(userId, goalId, { referenceDate } = {}) {
    const doc = await getOwnedGoalDoc(userId, goalId);
    const plain = toGoalPlainObject(doc);
    const linked = await resolveLinkedSipsForGoal(userId, plain.linkedSipPlanIds || []);
    return evaluateStoredGoal(plain, linked, referenceDate);
  }

  async function updateGoal(userId, goalId, payload = {}, { referenceDate } = {}) {
    const existing = await getOwnedGoalDoc(userId, goalId);
    const existingObj = toGoalPlainObject(existing);

    const hasExplicitNewTargetDate =
      payload.targetDate !== undefined &&
      payload.targetDate !== null &&
      String(payload.targetDate).trim() !== '' &&
      new Date(payload.targetDate).getTime() !== new Date(existingObj.targetDate).getTime();
    const hasExplicitDuration =
      payload.durationYears !== undefined || payload.investmentDuration !== undefined;

    let horizonField;
    let allowExpired = true;
    if (hasExplicitNewTargetDate) {
      horizonField = { targetDate: payload.targetDate };
      allowExpired = false;
    } else if (hasExplicitDuration) {
      horizonField = { durationYears: payload.durationYears ?? payload.investmentDuration };
      allowExpired = false;
    } else {
      // Preserve exact stored targetDate when editing unrelated fields
      horizonField = { targetDate: existingObj.targetDate };
      allowExpired = true;
    }

    const merged = {
      goalName: payload.goalName !== undefined ? payload.goalName : existingObj.goalName,
      category: payload.category !== undefined ? payload.category : existingObj.category,
      description: payload.description !== undefined ? payload.description : existingObj.description,
      currentCost: payload.currentCost !== undefined ? payload.currentCost : existingObj.currentCost,
      currentSavings:
        payload.currentSavings !== undefined ? payload.currentSavings : existingObj.currentSavings,
      existingInvestmentAmount:
        payload.existingInvestmentAmount !== undefined
          ? payload.existingInvestmentAmount
          : existingObj.existingInvestmentAmount,
      ...horizonField,
      expectedInflation:
        payload.expectedInflation !== undefined
          ? payload.expectedInflation
          : existingObj.expectedInflation,
      expectedReturn:
        payload.expectedReturn !== undefined ? payload.expectedReturn : existingObj.expectedReturn,
      monthlyBudget:
        payload.monthlyBudget !== undefined ? payload.monthlyBudget : existingObj.monthlyBudget,
      strategy: payload.strategy !== undefined ? payload.strategy : existingObj.strategy,
      stepUpPercentage:
        payload.stepUpPercentage !== undefined
          ? payload.stepUpPercentage
          : existingObj.stepUpPercentage,
      contributionTiming:
        payload.contributionTiming !== undefined
          ? payload.contributionTiming
          : existingObj.contributionTiming,
      status: payload.status !== undefined ? payload.status : existingObj.status
    };

    const validation = validateFinancialGoalInputs(merged, {
      requireMeta: true,
      referenceDate,
      allowExpired
    });
    if (!validation.valid) {
      throw createValidationError(validation.message, validation.errors);
    }

    const s = validation.sanitized;
    const prevLinkedSet = new Set((existingObj.linkedSipPlanIds || []).map(String));
    const nextLinkedIds =
      payload.linkedSipPlanIds !== undefined
        ? payload.linkedSipPlanIds
        : existingObj.linkedSipPlanIds || [];
    const linked = await resolveLinkedSipsForGoal(userId, nextLinkedIds);
    const nextLinkedSet = new Set(linked.validSipIds.map(String));

    const addedSipIds = linked.validSipIds.filter((id) => !prevLinkedSet.has(String(id)));
    const removedSipIds = (existingObj.linkedSipPlanIds || []).filter(
      (id) => !nextLinkedSet.has(String(id))
    );

    const effectiveDurationYears =
      s.isExpired && existingObj.durationYears > 0 ? existingObj.durationYears : s.durationYears;

    const evaluation = calculateGoalPlan(
      { ...s, durationYears: effectiveDurationYears },
      {
        referenceDate,
        allowExpired,
        linkedSipPlans: linked.linkedSipPlans
      }
    );

    const prevTotal =
      Number(existingObj.currentSavings || 0) + Number(existingObj.existingInvestmentAmount || 0);
    const nextTotal = s.currentSavings + s.existingInvestmentAmount;
    const netChange = Math.round(nextTotal - prevTotal);

    if (netChange !== 0) {
      const logs = Array.isArray(existing.progressLogs) ? [...existing.progressLogs] : [];
      logs.push({
        amountAdded: netChange > 0 ? netChange : 0,
        netChange,
        resultingCurrentSavings: Math.round(s.currentSavings),
        resultingExistingInvestment: Math.round(s.existingInvestmentAmount),
        resultingTotalAllocated: Math.round(nextTotal),
        note: 'Savings balance updated via goal edit',
        recordedAt: new Date()
      });
      existing.progressLogs = logs.slice(-50);
    }

    existing.goalName = s.goalName;
    existing.category = s.category;
    existing.description = s.description;
    existing.currentCost = s.currentCost;
    existing.currentSavings = s.currentSavings;
    existing.existingInvestmentAmount = s.existingInvestmentAmount;
    existing.targetDate = s.targetDate;
    existing.durationYears = effectiveDurationYears;
    existing.expectedInflation = s.expectedInflation;
    existing.expectedReturn = s.expectedReturn;
    existing.monthlyBudget = s.monthlyBudget;
    existing.strategy = s.strategy;
    existing.stepUpPercentage = s.stepUpPercentage;
    existing.contributionTiming = s.contributionTiming;
    existing.status = s.status;
    existing.linkedSipPlanIds = linked.validSipIds;
    existing.calculatedSnapshot = buildSnapshotFromEvaluation(evaluation);

    await existing.save();
    await syncSipLinkedGoalIds({
      userId,
      goalId: existing._id,
      addIds: addedSipIds,
      removeIds: removedSipIds
    });

    return evaluateStoredGoal(toGoalPlainObject(existing), linked, referenceDate);
  }

  async function deleteGoal(userId, goalId) {
    assertValidObjectId(goalId, 'financial goal ID');
    const deleted = await GoalModel.findOneAndDelete({ _id: goalId, userId });
    if (!deleted) {
      throw createNotFoundError('Financial goal not found');
    }

    if (typeof SipPlanModel.updateMany === 'function') {
      await SipPlanModel.updateMany(
        { userId, linkedGoalId: deleted._id },
        { $set: { linkedGoalId: null } }
      );
    }

    return { deletedId: String(deleted._id) };
  }

  async function updateGoalProgress(userId, goalId, payload = {}, { referenceDate } = {}) {
    const validation = validateProgressUpdateInput(payload);
    if (!validation.valid) {
      throw createValidationError(validation.error, validation.errors);
    }

    const existing = await getOwnedGoalDoc(userId, goalId);
    const s = validation.sanitized;

    // Idempotent duplicate submission guard using clientRequestId
    if (
      s.clientRequestId &&
      Array.isArray(existing.progressLogs) &&
      existing.progressLogs.some((log) => log.clientRequestId === s.clientRequestId)
    ) {
      const existingPlain = toGoalPlainObject(existing);
      const linked = await resolveLinkedSipsForGoal(userId, existingPlain.linkedSipPlanIds || []);
      return evaluateStoredGoal(existingPlain, linked, referenceDate);
    }

    const prevSavings = Number(existing.currentSavings || 0);
    const prevInv = Number(existing.existingInvestmentAmount || 0);
    const prevTotal = prevSavings + prevInv;

    if (s.addedContribution !== undefined) {
      existing.currentSavings = prevSavings + s.addedContribution;
    } else if (s.currentSavings !== undefined) {
      existing.currentSavings = s.currentSavings;
    }
    if (s.existingInvestmentAmount !== undefined) {
      existing.existingInvestmentAmount = s.existingInvestmentAmount;
    }
    if (s.status !== undefined) {
      existing.status = s.status;
    }

    const nextTotal =
      Number(existing.currentSavings || 0) + Number(existing.existingInvestmentAmount || 0);
    const netChange = Math.round(nextTotal - prevTotal);

    if (
      s.addedContribution !== undefined ||
      s.currentSavings !== undefined ||
      s.existingInvestmentAmount !== undefined
    ) {
      const logs = Array.isArray(existing.progressLogs) ? [...existing.progressLogs] : [];
      logs.push({
        amountAdded: netChange > 0 ? netChange : 0,
        netChange,
        resultingCurrentSavings: Math.round(existing.currentSavings || 0),
        resultingExistingInvestment: Math.round(existing.existingInvestmentAmount || 0),
        resultingTotalAllocated: Math.round(nextTotal),
        clientRequestId: s.clientRequestId,
        note: s.note || (netChange < 0 ? 'Balance correction / withdrawal' : 'Progress updated'),
        recordedAt: new Date()
      });
      existing.progressLogs = logs.slice(-50);
    }

    const plain = toGoalPlainObject(existing);
    const linked = await resolveLinkedSipsForGoal(userId, plain.linkedSipPlanIds || []);
    const evaluation = calculateGoalPlan(plain, {
      referenceDate,
      allowExpired: true,
      linkedSipPlans: linked.linkedSipPlans
    });
    existing.calculatedSnapshot = buildSnapshotFromEvaluation(evaluation);

    await existing.save();
    return evaluateStoredGoal(toGoalPlainObject(existing), linked, referenceDate);
  }

  async function linkSipPlan(userId, goalId, sipPlanId, { referenceDate } = {}) {
    assertValidObjectId(sipPlanId, 'SIP plan ID');
    const goal = await getOwnedGoalDoc(userId, goalId);
    const ownedSip = await SipPlanModel.findOne({ _id: sipPlanId, userId }).lean();
    if (!ownedSip) {
      throw createNotFoundError('SIP plan not found or you do not own it');
    }

    const currentIds = (goal.linkedSipPlanIds || []).map((id) => String(id));
    if (!currentIds.includes(String(sipPlanId))) {
      goal.linkedSipPlanIds = [...(goal.linkedSipPlanIds || []), ownedSip._id];
    }

    const linked = await resolveLinkedSipsForGoal(userId, goal.linkedSipPlanIds);
    const evaluation = calculateGoalPlan(toGoalPlainObject(goal), {
      referenceDate,
      allowExpired: true,
      linkedSipPlans: linked.linkedSipPlans
    });
    goal.calculatedSnapshot = buildSnapshotFromEvaluation(evaluation);
    await goal.save();

    if (typeof SipPlanModel.updateOne === 'function') {
      await SipPlanModel.updateOne(
        { _id: ownedSip._id, userId },
        { $set: { linkedGoalId: goal._id } }
      );
    }

    return evaluateStoredGoal(toGoalPlainObject(goal), linked, referenceDate);
  }

  async function unlinkSipPlan(userId, goalId, sipPlanId, { referenceDate } = {}) {
    assertValidObjectId(sipPlanId, 'SIP plan ID');
    const goal = await getOwnedGoalDoc(userId, goalId);
    goal.linkedSipPlanIds = (goal.linkedSipPlanIds || []).filter(
      (id) => String(id) !== String(sipPlanId)
    );

    const linked = await resolveLinkedSipsForGoal(userId, goal.linkedSipPlanIds);
    const evaluation = calculateGoalPlan(toGoalPlainObject(goal), {
      referenceDate,
      allowExpired: true,
      linkedSipPlans: linked.linkedSipPlans
    });
    goal.calculatedSnapshot = buildSnapshotFromEvaluation(evaluation);
    await goal.save();

    if (typeof SipPlanModel.updateOne === 'function') {
      await SipPlanModel.updateOne(
        { _id: sipPlanId, userId, linkedGoalId: goal._id },
        { $set: { linkedGoalId: null } }
      );
    }

    return evaluateStoredGoal(toGoalPlainObject(goal), linked, referenceDate);
  }

  async function calculateSavedGoalScenarios(userId, goalId, customScenarios, { referenceDate } = {}) {
    const goal = await getGoalById(userId, goalId, { referenceDate });
    return compareGoalScenarios(goal, customScenarios, {
      referenceDate,
      allowExpired: true,
      linkedSipPlans: goal.linkedSipPlans || []
    });
  }

  return {
    createGoal,
    listGoals,
    getGoalById,
    updateGoal,
    deleteGoal,
    updateGoalProgress,
    linkSipPlan,
    unlinkSipPlan,
    calculateSavedGoalScenarios,
    resolveLinkedSipsForGoal
  };
}

const defaultPersistenceService = createFinancialGoalPersistenceService();

module.exports = {
  ...defaultPersistenceService,
  createFinancialGoalPersistenceService,
  extractMonthlyContributionFromSip
};
