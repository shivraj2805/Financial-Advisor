const express = require("express");
const rateLimit = require("express-rate-limit");
const router = express.Router();
const { getSchemes } = require("../controllers/schemeController");

const schemeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many scheme requests. Please try again later." }
});

router.post("/", schemeLimiter, getSchemes);

module.exports = router;
