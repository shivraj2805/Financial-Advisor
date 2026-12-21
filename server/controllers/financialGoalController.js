const {
  calculateGoalPlan,
  compareGoalScenarios
} = require('../services/financialGoalCalculationService');
const defaultPersistenceService = require('../services/financialGoalPersistenceService');
const defaultAiService = require('../services/financialGoalAIService');

function handleGoalError(res, error, fallbackMessage) {
  const status = error.statusCode || 500;
  const payload = {
    success: false,
    error: status === 500 ? fallbackMessage : error.message || fallbackMessage
  };
  if (error.fieldErrors) {
    payload.fieldErrors = error.fieldErrors;
  }
  return res.status(status).json(payload);
}

function createFinancialGoalController({
  persistenceService = defaultPersistenceService,
  aiService = defaultAiService
} = {}) {
  const calculate = async (req, res) => {
    try {
      const result = calculateGoalPlan(req.body || {});
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to calculate financial goal');
    }
  };

  const calculateScenariosStateless = async (req, res) => {
    try {
      const goalInputs = req.body?.goalInputs || req.body || {};
      const scenarios = req.body?.scenarios;
      const result = compareGoalScenarios(goalInputs, scenarios);
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to compare goal scenarios');
    }
  };

  const getAiInsightsStateless = async (req, res) => {
    try {
      const goalInputs = req.body?.goalInputs || req.body || {};
      const question = req.body?.question ?? '';
      const result = await aiService.generateGoalInsights({
        goalInputs,
        question
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to generate AI financial goal insights');
    }
  };

  const createGoal = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const created = await persistenceService.createGoal(userId, req.body || {});
      return res.status(201).json({ success: true, data: created });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to create financial goal');
    }
  };

  const getGoals = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const result = await persistenceService.listGoals(userId, {
        status: req.query?.status,
        category: req.query?.category
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to fetch financial goals');
    }
  };

  const getGoalById = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const goal = await persistenceService.getGoalById(userId, req.params.id);
      return res.json({ success: true, data: goal });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to fetch financial goal details');
    }
  };

  const updateGoal = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const updated = await persistenceService.updateGoal(userId, req.params.id, req.body || {});
      return res.json({ success: true, data: updated });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to update financial goal');
    }
  };

  const deleteGoal = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const deleted = await persistenceService.deleteGoal(userId, req.params.id);
      return res.json({
        success: true,
        message: 'Financial goal deleted successfully',
        data: deleted
      });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to delete financial goal');
    }
  };

  const calculateSavedGoal = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const goal = await persistenceService.getGoalById(userId, req.params.id);
      const rawBody = req.body && typeof req.body === 'object' ? req.body : {};

      // Whitelist allowed simulation overrides only (never spread internal DB fields)
      const ALLOWED_OVERRIDE_KEYS = [
        'goalName',
        'category',
        'description',
        'currentCost',
        'currentSavings',
        'existingInvestmentAmount',
        'expectedInflation',
        'expectedReturn',
        'monthlyBudget',
        'strategy',
        'stepUpPercentage',
        'contributionTiming'
      ];

      const baseInputs = { ...(goal.evaluation?.inputs || {}) };
      delete baseInputs.totalMonths;
      delete baseInputs.isExpired;

      const overrides = {};
      for (const k of ALLOWED_OVERRIDE_KEYS) {
        if (rawBody[k] !== undefined) {
          overrides[k] = rawBody[k];
        }
      }

      const hasOverrideTargetDate =
        rawBody.targetDate !== undefined &&
        rawBody.targetDate !== null &&
        String(rawBody.targetDate).trim() !== '';
      const hasOverrideDuration =
        rawBody.durationYears !== undefined || rawBody.investmentDuration !== undefined;

      let allowExpired = true;
      if (hasOverrideTargetDate) {
        overrides.targetDate = rawBody.targetDate;
        delete baseInputs.durationYears;
        allowExpired = false;
      } else if (hasOverrideDuration) {
        overrides.durationYears = rawBody.durationYears ?? rawBody.investmentDuration;
        delete baseInputs.targetDate;
        allowExpired = false;
      } else {
        overrides.targetDate = goal.targetDate;
        overrides.durationYears = goal.durationYears;
      }

      const evaluated = calculateGoalPlan(
        { ...baseInputs, ...overrides },
        {
          allowExpired,
          linkedSipPlans: goal.linkedSipPlans || []
        }
      );
      return res.json({ success: true, data: evaluated });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to recalculate saved financial goal');
    }
  };

  const scenariosForSavedGoal = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const scenarios = req.body?.scenarios;
      const result = await persistenceService.calculateSavedGoalScenarios(
        userId,
        req.params.id,
        scenarios
      );
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to compare scenarios for goal');
    }
  };

  const updateProgress = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const updated = await persistenceService.updateGoalProgress(
        userId,
        req.params.id,
        req.body || {}
      );
      return res.json({ success: true, data: updated });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to update financial goal progress');
    }
  };

  const linkSipPlan = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const updated = await persistenceService.linkSipPlan(
        userId,
        req.params.id,
        req.body?.sipPlanId
      );
      return res.json({ success: true, data: updated });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to link SIP plan to financial goal');
    }
  };

  const unlinkSipPlan = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const updated = await persistenceService.unlinkSipPlan(
        userId,
        req.params.id,
        req.params.sipId
      );
      return res.json({ success: true, data: updated });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to unlink SIP plan from financial goal');
    }
  };

  const getAiInsightsForSavedGoal = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const goal = await persistenceService.getGoalById(userId, req.params.id);
      const question = req.body?.question ?? '';
      const result = await aiService.generateGoalInsights({
        goalInputs: goal,
        question,
        allowExpired: true,
        linkedSipPlans: goal.linkedSipPlans || []
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleGoalError(res, error, 'Failed to generate AI insights for saved goal');
    }
  };

  return {
    calculate,
    calculateScenariosStateless,
    getAiInsightsStateless,
    createGoal,
    getGoals,
    getGoalById,
    updateGoal,
    deleteGoal,
    calculateSavedGoal,
    scenariosForSavedGoal,
    updateProgress,
    linkSipPlan,
    unlinkSipPlan,
    getAiInsightsForSavedGoal
  };
}

const defaultController = createFinancialGoalController();

module.exports = {
  ...defaultController,
  createFinancialGoalController
};
