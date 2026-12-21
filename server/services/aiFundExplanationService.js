/**
 * Phase 6 Gemini AI Mutual Fund Intelligence Service.
 *
 * Reuses the single existing Gemini configuration (server/config/gemini.js).
 * Passes strictly backend-verified data to Gemini and enforces compliance &
 * anti-hallucination rules.
 */

const defaultGeminiClient = require('../config/gemini');

const STALE_NAV_THRESHOLD_DAYS = 5;

function formatVal(val, suffix = '') {
  if (val === null || val === undefined) return 'Unavailable';
  return `${val}${suffix}`;
}

function checkDataFreshness(latestNAVDate) {
  if (!latestNAVDate) {
    return { isStale: true, ageDays: null, label: 'Unknown / Not synced' };
  }
  const dt = new Date(latestNAVDate);
  if (Number.isNaN(dt.getTime())) {
    return { isStale: true, ageDays: null, label: 'Invalid date' };
  }
  const ageDays = Math.floor((Date.now() - dt.getTime()) / (24 * 60 * 60 * 1000));
  return {
    isStale: ageDays > STALE_NAV_THRESHOLD_DAYS,
    ageDays,
    isoDate: dt.toISOString().slice(0, 10)
  };
}

function buildSchemeFactBlock(label, { scheme, performance, historicalSip, matchingResult }) {
  const freshness = checkDataFreshness(scheme.latestNAVDate);
  const returns = performance?.returns || {};
  const risk = performance?.riskMetrics || {};
  const bench = performance?.benchmarkComparison || {};

  return `${label}:
- Scheme Name & Code: ${scheme.schemeName} (Code: ${scheme.schemeCode})
- AMC / Fund House: ${scheme.fundHouse || 'Unavailable'}
- Category / Sub-category: ${scheme.category || 'Unavailable'} / ${scheme.subCategory || 'Unavailable'}
- Plan & Option: ${scheme.planType || 'Unavailable'} | ${scheme.optionType || 'Unavailable'}
- Latest NAV & Date: ${scheme.latestNAV !== null && scheme.latestNAV !== undefined ? `₹${scheme.latestNAV}` : 'Unavailable'} (Date: ${freshness.isoDate || 'Unavailable'}${freshness.isStale ? ` — WARNING: STALE DATA (${freshness.ageDays ?? 'unknown'} days old)` : ''})
- Data Source: ${scheme.dataSource || 'mfnav.in / AMFI'}
- Historical Returns (self-computed from stored NAV history, ${performance?.observationsCount || 0} observations):
  * 1-Month: ${formatVal(returns.oneMonth, '%')}
  * 3-Month: ${formatVal(returns.threeMonths, '%')}
  * 6-Month: ${formatVal(returns.sixMonths, '%')}
  * 1-Year CAGR: ${formatVal(returns.oneYearCAGR, '%')}
  * 3-Year CAGR: ${formatVal(returns.threeYearsCAGR, '%')}
  * 5-Year CAGR: ${formatVal(returns.fiveYearsCAGR, '%')}
  * Since First Stored NAV: ${formatVal(returns.sinceFirstStoredNAV, '%')}
- Historical SIP Performance (simulated from actual stored NAVs):
  * ${historicalSip?.available ? `${historicalSip.period || 'Selected Window'}: Invested ₹${historicalSip.totalInvested?.toLocaleString('en-IN')}, Final Corpus ₹${historicalSip.finalCorpus?.toLocaleString('en-IN')}, SIP XIRR: ${formatVal(historicalSip.xirrPct, '%')}` : 'Unavailable / Insufficient NAV history'}
- Risk & Disclosures:
  * SEBI Riskometer: ${scheme.riskometer || 'Unavailable (not disclosed in NAV feed)'}
  * Expense Ratio: ${scheme.expenseRatio !== null && scheme.expenseRatio !== undefined ? `${scheme.expenseRatio}%` : 'Unavailable (not disclosed in NAV feed)'}
  * AUM: ${scheme.aumCrores !== null && scheme.aumCrores !== undefined ? `₹${scheme.aumCrores} Cr` : 'Unavailable'}
  * Benchmark: ${scheme.benchmark || 'Unavailable'} | Benchmark Comparison: ${bench.available ? `Excess 1Y: ${formatVal(bench.excessReturns?.oneYear, '%')}, 3Y: ${formatVal(bench.excessReturns?.threeYearsCAGR, '%')}` : 'Unavailable'}
  * Annualized Volatility: ${formatVal(risk.annualizedVolatilityPct, '%')}
  * Maximum Drawdown: ${formatVal(risk.maxDrawdownPct, '%')}
  * Consistency Score: ${risk.historicalConsistencyScore !== null && risk.historicalConsistencyScore !== undefined ? `${risk.historicalConsistencyScore}/100` : 'Unavailable'}
${
  matchingResult
    ? `- Profile Matching Breakdown (Total ${matchingResult.matchingScore}/100):
  * Risk (${matchingResult.scoreBreakdown.riskCompatibility.score}/${matchingResult.scoreBreakdown.riskCompatibility.max}), Horizon (${matchingResult.scoreBreakdown.horizonCompatibility.score}/${matchingResult.scoreBreakdown.horizonCompatibility.max}), Category (${matchingResult.scoreBreakdown.categoryCompatibility.score}/${matchingResult.scoreBreakdown.categoryCompatibility.max}), Consistency (${matchingResult.scoreBreakdown.historicalConsistency.score}/${matchingResult.scoreBreakdown.historicalConsistency.max}), Expense (${matchingResult.scoreBreakdown.expenseRatio.score}/${matchingResult.scoreBreakdown.expenseRatio.max}), Historical SIP (${matchingResult.scoreBreakdown.historicalSipPerformance.score}/${matchingResult.scoreBreakdown.historicalSipPerformance.max})`
    : ''
}`;
}

function buildFundExplanationPrompt({
  question,
  primaryContext,
  secondaryContext = null,
  userPreferences = null
}) {
  const primaryBlock = buildSchemeFactBlock('PRIMARY MUTUAL FUND', primaryContext);
  const secondaryBlock = secondaryContext
    ? `\n\n${buildSchemeFactBlock('COMPARISON MUTUAL FUND', secondaryContext)}`
    : '';

  const prefBlock = userPreferences
    ? `\n\nUSER PREFERENCES:
- Monthly Budget: ₹${userPreferences.monthlyInvestment}
- Investment Horizon: ${userPreferences.horizonYears} years
- Risk Appetite: ${userPreferences.riskAppetite}
- Desired Return Range (educational target, not guaranteed): ${userPreferences.expectedReturnMin}% - ${userPreferences.expectedReturnMax}%
- Preferred Category: ${userPreferences.category || 'All'}`
    : '';

  return `You are an educational Indian Mutual Fund Explainer inside the FinAdvise platform.

STRICT COMPLIANCE & ANTI-HALLUCINATION RULES:
1. Use ONLY the verified backend data provided below. NEVER invent, estimate, or alter any NAV, return %, XIRR, expense ratio, AUM, Riskometer, or benchmark figure.
2. If any field is marked "Unavailable" or "STALE DATA", explicitly disclose that limitation to the user.
3. NEVER guarantee future returns or equate historical returns/XIRR with future expectations.
4. NEVER claim any mutual fund is risk-free.
5. NEVER claim SEBI registration or give regulated personalized buy/sell directives. Frame explanations as objective educational analysis of verified disclosures and user preferences.

${primaryBlock}${secondaryBlock}${prefBlock}

USER QUESTION:
"${question}"

Provide a clear, structured, honest markdown answer directly addressing the user's question while highlighting key risks, missing/stale disclosures (if any), and an educational reminder that mutual fund investments are subject to market risks.`;
}

function createAiFundExplanationService({ gemini = defaultGeminiClient } = {}) {
  async function explainFund({
    question,
    primaryContext,
    secondaryContext = null,
    userPreferences = null
  }) {
    if (typeof question !== 'string' || !question.trim()) {
      const err = new Error('question is required');
      err.statusCode = 400;
      throw err;
    }
    if (question.trim().length > 500) {
      const err = new Error('question cannot exceed 500 characters');
      err.statusCode = 400;
      throw err;
    }
    if (!primaryContext || !primaryContext.scheme) {
      const err = new Error('Verified primary mutual fund context is required');
      err.statusCode = 400;
      throw err;
    }

    const freshness = checkDataFreshness(primaryContext.scheme.latestNAVDate);
    const prompt = buildFundExplanationPrompt({
      question: question.trim(),
      primaryContext,
      secondaryContext,
      userPreferences
    });

    const explanation = await gemini(prompt);

    return {
      explanation,
      dataFreshness: freshness,
      verifiedContext: {
        schemeCode: primaryContext.scheme.schemeCode,
        schemeName: primaryContext.scheme.schemeName,
        latestNAV: primaryContext.scheme.latestNAV ?? null,
        latestNAVDate: freshness.isoDate || null,
        observationsCount: primaryContext.performance?.observationsCount || 0,
        comparedSchemeCode: secondaryContext?.scheme?.schemeCode || null
      },
      complianceNotice:
        'Educational analysis only based on verified historical NAV data. Mutual fund investments are subject to market risks; past performance does not guarantee future returns.',
      generatedAt: new Date().toISOString()
    };
  }

  return {
    explainFund,
    buildFundExplanationPrompt,
    checkDataFreshness
  };
}

const defaultAiService = createAiFundExplanationService();

module.exports = {
  ...defaultAiService,
  createAiFundExplanationService,
  checkDataFreshness
};
