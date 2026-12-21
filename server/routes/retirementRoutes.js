const express = require('express');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const retirementController = require('../controllers/retirementController');

const router = express.Router();
const authenticateUser = passport.authenticate('jwt', { session: false });

const generalRetirementLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many retirement planner requests. Please try again shortly.' }
});

const aiRetirementLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many AI retirement insight requests. Please wait a minute.' }
});

router.use(generalRetirementLimiter);

// Public deterministic calculation endpoints (no persistent user data exposed)
router.post('/calculate', retirementController.calculate);
router.post('/corpus', retirementController.calculateCorpusOnly);
router.post('/required-sip', retirementController.requiredSip);
router.post('/age-comparison', retirementController.ageComparison);
router.post('/compare-scenarios', retirementController.compareScenarios);
router.post('/withdrawal-plan', retirementController.withdrawalPlan);
router.post('/ai-insights', aiRetirementLimiter, retirementController.getAiInsights);

// Authenticated user-owned retirement plans, scenarios, and withdrawal plans
router.post('/plans', authenticateUser, retirementController.createPlan);
router.get('/plans', authenticateUser, retirementController.getPlans);
router.get('/plans/:id', authenticateUser, retirementController.getPlanById);
router.put('/plans/:id', authenticateUser, retirementController.updatePlan);
router.delete('/plans/:id', authenticateUser, retirementController.deletePlan);
router.post('/plans/:id/scenarios', authenticateUser, retirementController.savePlanScenario);
router.delete('/scenarios/:scenarioId', authenticateUser, retirementController.deleteScenario);
router.post('/plans/:id/withdrawal-plan', authenticateUser, retirementController.savePlanWithdrawal);

module.exports = router;
