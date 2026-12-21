const {
  calculateRetirementCorpus,
  calculateRequiredRetirementSIP,
  compareRetirementAges
} = require('../services/retirementCalculationService');
const { simulateRetirementWithdrawals } = require('../services/retirementWithdrawalService');
const { compareRetirementScenarios } = require('../services/retirementScenarioService');
const defaultGoalService = require('../services/retirementGoalService');
const defaultAiService = require('../services/retirementAIService');

function handleControllerError(res, error, fallbackMessage) {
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

function createRetirementController({
  goalService = defaultGoalService,
  aiService = defaultAiService
} = {}) {
  const calculate = async (req, res) => {
    try {
      const result = calculateRequiredRetirementSIP(req.body || {});
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to calculate retirement corpus');
    }
  };

  const calculateCorpusOnly = async (req, res) => {
    try {
      const result = calculateRetirementCorpus(req.body || {});
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to calculate retirement corpus');
    }
  };

  const requiredSip = async (req, res) => {
    try {
      const result = calculateRequiredRetirementSIP(req.body || {});
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to calculate required retirement SIP');
    }
  };

  const ageComparison = async (req, res) => {
    try {
      const candidateAges = Array.isArray(req.body?.candidateAges)
        ? req.body.candidateAges.map(Number).filter(Number.isInteger)
        : undefined;
      const result = compareRetirementAges(req.body || {}, candidateAges);
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to compare retirement ages');
    }
  };

  const compareScenarios = async (req, res) => {
    try {
      const result = compareRetirementScenarios({
        baseProfile: req.body?.baseProfile || req.body || {},
        scenarios: req.body?.scenarios || []
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to compare retirement scenarios');
    }
  };

  const withdrawalPlan = async (req, res) => {
    try {
      const result = simulateRetirementWithdrawals(req.body || {});
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to simulate retirement withdrawals');
    }
  };

  const createPlan = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const created = await goalService.createPlan(userId, req.body || {});
      return res.status(201).json({ success: true, data: created });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to save retirement plan');
    }
  };

  const getPlans = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const plans = await goalService.listPlans(userId);
      return res.json({ success: true, data: plans });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to load retirement plans');
    }
  };

  const getPlanById = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const detail = await goalService.getPlanById(userId, req.params.id);
      return res.json({ success: true, data: detail });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to load retirement plan');
    }
  };

  const updatePlan = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const updated = await goalService.updatePlan(userId, req.params.id, req.body || {});
      return res.json({ success: true, data: updated });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to update retirement plan');
    }
  };

  const deletePlan = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const result = await goalService.deletePlan(userId, req.params.id);
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to delete retirement plan');
    }
  };

  const savePlanScenario = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const scenario = await goalService.saveScenario(
        userId,
        req.params.id || null,
        req.body || {}
      );
      return res.status(201).json({ success: true, data: scenario });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to save retirement scenario');
    }
  };

  const deleteScenario = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const result = await goalService.deleteScenario(userId, req.params.scenarioId);
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to delete retirement scenario');
    }
  };

  const savePlanWithdrawal = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      const saved = await goalService.saveWithdrawalPlan(
        userId,
        req.params.id || null,
        req.body || {}
      );
      return res.status(201).json({ success: true, data: saved });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to save withdrawal plan');
    }
  };

  const getAiInsights = async (req, res) => {
    try {
      const { profileInputs, question = '' } = req.body || {};
      const result = await aiService.generateRetirementInsights({
        profileInputs: profileInputs || req.body || {},
        question
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      return handleControllerError(res, error, 'Failed to generate AI retirement insights');
    }
  };

  return {
    calculate,
    calculateCorpusOnly,
    requiredSip,
    ageComparison,
    compareScenarios,
    withdrawalPlan,
    createPlan,
    getPlans,
    getPlanById,
    updatePlan,
    deletePlan,
    savePlanScenario,
    deleteScenario,
    savePlanWithdrawal,
    getAiInsights
  };
}

const defaultController = createRetirementController();

module.exports = {
  ...defaultController,
  createRetirementController
};
