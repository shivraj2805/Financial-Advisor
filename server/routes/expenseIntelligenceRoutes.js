const express = require('express');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const expenseIntelligenceController = require('../controllers/expenseIntelligenceController');

const router = express.Router();
const authenticateUser = passport.authenticate('jwt', { session: false });

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many expense intelligence requests. Please try again shortly.' }
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many Gemini AI requests. Please wait a minute before retrying.' }
});

router.use(generalLimiter);
router.use(authenticateUser);

// Single-pass consolidated dashboard endpoint + individual resource endpoints
router.get('/dashboard', expenseIntelligenceController.getDashboardBundle);
router.get('/overview', expenseIntelligenceController.getOverview);
router.get('/insights', expenseIntelligenceController.getSpendingAnalysis);
router.get('/spending-analysis', expenseIntelligenceController.getSpendingAnalysis);
router.get('/forecast', expenseIntelligenceController.getForecast);
router.get('/budgets', expenseIntelligenceController.getBudgetRecommendations);
router.get('/budget-recommendations', expenseIntelligenceController.getBudgetRecommendations);
router.put('/budgets/:category', expenseIntelligenceController.updateBudgetDecision);
router.put('/budget-recommendations/:category', expenseIntelligenceController.updateBudgetDecision);
router.get('/anomalies', expenseIntelligenceController.getAnomalies);
router.put('/anomalies/:transactionId', expenseIntelligenceController.updateAnomalyDecision);
router.get('/recurring-expenses', expenseIntelligenceController.getRecurringExpenses);
router.put('/recurring-expenses/:signatureKey', expenseIntelligenceController.updateRecurringDecision);
router.post('/ai-insights', aiLimiter, expenseIntelligenceController.generateAiInsights);
router.post('/chat', aiLimiter, expenseIntelligenceController.askAiQuestion);
router.post('/ask', aiLimiter, expenseIntelligenceController.askAiQuestion);

module.exports = router;
