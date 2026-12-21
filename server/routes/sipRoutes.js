const express = require('express');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const sipController = require('../controllers/sipController');

const router = express.Router();
const authenticateUser = passport.authenticate('jwt', { session: false });

const sipCalcLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many SIP requests. Please slow down.' }
});

const sipInsightsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many AI insight requests. Please wait a moment.' }
});

router.use(sipCalcLimiter);

// Public / calculator endpoints (validated & computed on backend)
router.post('/calculate', sipController.calculate);
router.post('/insights', sipInsightsLimiter, sipController.getInsights);

// Authenticated user-owned saved SIP plans
router.get('/plans', authenticateUser, sipController.getSavedPlans);
router.post('/plans', authenticateUser, sipController.createSavedPlan);
router.post('/plans/compare', authenticateUser, sipController.compareSavedPlans);
router.put('/plans/:id', authenticateUser, sipController.updateSavedPlan);
router.delete('/plans/:id', authenticateUser, sipController.deleteSavedPlan);

module.exports = router;
