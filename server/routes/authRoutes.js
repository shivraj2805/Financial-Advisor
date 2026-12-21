const router = require('express').Router();
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/AuthController');

const authStrictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication attempts. Please try again shortly.' }
});

const authReadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication requests. Please slow down.' }
});

const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');

// Google OAuth routes
router.get(
  '/google',
  authStrictLimiter,
  passport.authenticate('google', { scope: ['profile', 'email'] })
);

router.get(
  '/google/callback',
  authStrictLimiter,
  passport.authenticate('google', {
    session: false,
    failureRedirect: `${frontendUrl}/login?error=oauth_failed`
  }),
  authController.googleCallback
);

router.post('/oauth/exchange', authStrictLimiter, authController.exchangeOAuthCode);

// Email/Password authentication routes
router.post(
  '/login',
  authStrictLimiter,
  passport.authenticate('local', { session: false }),
  authController.login
);

router.post('/register', authStrictLimiter, authController.register);

// User management routes
router.get(
  '/user',
  authReadLimiter,
  passport.authenticate('jwt', { session: false }),
  authController.getUser
);

router.post('/logout', authReadLimiter, authController.logout);

router.get('/verify', authReadLimiter, authController.verifyToken);

// Profile update route
router.put(
  '/profile',
  authStrictLimiter,
  passport.authenticate('jwt', { session: false }),
  authController.updateProfile
);

module.exports = router;
