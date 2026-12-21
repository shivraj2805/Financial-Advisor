const express = require('express');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const mutualFundController = require('../controllers/mutualFundController');

const router = express.Router();
const authenticateUser = passport.authenticate('jwt', { session: false });

const generalMfLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many mutual fund requests. Please try again shortly.' }
});

const aiExplanationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many AI explanation requests. Please wait a minute.' }
});

/**
 * Authorization middleware for sync/backfill endpoints.
 * Requires valid JWT authentication; if MF_ADMIN_EMAILS is configured,
 * additionally restricts access to listed admin emails.
 */
function requireSyncAuthorization(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required'
    });
  }

  const configuredAdmins = (process.env.MF_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (configuredAdmins.length === 0) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: administrator allowlist (MF_ADMIN_EMAILS) is not configured'
    });
  }

  if (!configuredAdmins.includes((req.user.email || '').toLowerCase())) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: administrator access required for NAV synchronization'
    });
  }

  return next();
}

router.use(generalMfLimiter);

// Static discovery, matching, comparison, historical SIP, AI & watchlist routes (MUST precede /:schemeCode)
router.get('/', mutualFundController.listMutualFunds);
router.get('/search', mutualFundController.searchMutualFunds);
router.get('/sync-status', mutualFundController.getSyncStatus);
router.get('/coverage', mutualFundController.getCoverageReport);
router.get('/backfill-status', mutualFundController.getBackfillStatus);
router.get('/amcs', mutualFundController.getAmcs);
router.get('/amc-audit', mutualFundController.getAmcAudit);
router.get('/sub-categories', mutualFundController.getSubCategories);

router.post('/recommendations', mutualFundController.getRecommendations);
router.post('/historical-sip', mutualFundController.simulateSchemeHistoricalSip);
router.post('/compare', mutualFundController.compareSchemes);
router.post('/ai-explanation', aiExplanationLimiter, mutualFundController.getAiFundExplanation);

// Authenticated user-owned Watchlist routes
router.get('/watchlist', authenticateUser, mutualFundController.getWatchlist);
router.post('/watchlist', authenticateUser, mutualFundController.addToWatchlist);
router.delete('/watchlist/:schemeCode', authenticateUser, mutualFundController.removeFromWatchlist);

// Protected synchronization & verification operations
router.post(
  '/sync',
  authenticateUser,
  requireSyncAuthorization,
  mutualFundController.triggerDailySync
);
router.post(
  '/sync/backfill',
  authenticateUser,
  requireSyncAuthorization,
  mutualFundController.triggerBackfill
);
router.post(
  '/sync/verify-amfi',
  authenticateUser,
  requireSyncAuthorization,
  mutualFundController.triggerAmfiVerification
);
router.post(
  '/sync/metadata',
  authenticateUser,
  requireSyncAuthorization,
  mutualFundController.triggerMetadataSync
);

// Dynamic schemeCode routes (MUST be last)
router.get('/:schemeCode', mutualFundController.getMutualFundByCode);
router.get('/:schemeCode/nav-history', mutualFundController.getSchemeNavHistory);
router.get('/:schemeCode/performance', mutualFundController.getSchemePerformance);

router.requireSyncAuthorization = requireSyncAuthorization;

module.exports = router;
