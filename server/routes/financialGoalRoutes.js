const express = require('express');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const financialGoalController = require('../controllers/financialGoalController');

const router = express.Router();
const authenticateUser = passport.authenticate('jwt', { session: false });

const generalGoalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many financial goal requests. Please try again shortly.' }
});

const aiGoalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many AI goal advisor requests. Please wait a minute.' }
});

router.use(generalGoalLimiter);

// Stateless calculation endpoints (for pre-save simulation / guest planning)
router.post('/calculate', financialGoalController.calculate);
router.post('/scenarios', financialGoalController.calculateScenariosStateless);
router.post('/ai-insights', aiGoalLimiter, financialGoalController.getAiInsightsStateless);

// Authenticated user-owned Financial Goals CRUD, tracking, scenarios, SIP links, and AI
router.post('/', authenticateUser, financialGoalController.createGoal);
router.get('/', authenticateUser, financialGoalController.getGoals);
router.get('/:id', authenticateUser, financialGoalController.getGoalById);
router.put('/:id', authenticateUser, financialGoalController.updateGoal);
router.delete('/:id', authenticateUser, financialGoalController.deleteGoal);

router.post('/:id/calculate', authenticateUser, financialGoalController.calculateSavedGoal);
router.post('/:id/scenarios', authenticateUser, financialGoalController.scenariosForSavedGoal);
router.patch('/:id/progress', authenticateUser, financialGoalController.updateProgress);
router.patch('/:id/link-sip', authenticateUser, financialGoalController.linkSipPlan);
router.delete('/:id/link-sip/:sipId', authenticateUser, financialGoalController.unlinkSipPlan);
router.post(
  '/:id/ai-insights',
  authenticateUser,
  aiGoalLimiter,
  financialGoalController.getAiInsightsForSavedGoal
);

module.exports = router;
