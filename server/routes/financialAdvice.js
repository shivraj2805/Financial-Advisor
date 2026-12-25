const express = require("express");
const passport = require("passport");
const rateLimit = require("express-rate-limit");
const { generateFinancialAdvice, chatWithBot } = require("../controllers/financialAdviceController");

const router = express.Router();
const authenticateUser = passport.authenticate("jwt", { session: false });

const adviceGenerateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many financial advice generation requests. Please try again later." }
});

const adviceChatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many chat requests. Please wait a moment before sending more messages." }
});

router.use(authenticateUser);

router.post("/generate", adviceGenerateLimiter, generateFinancialAdvice);
router.post("/chat", adviceChatLimiter, chatWithBot);

module.exports = router;
