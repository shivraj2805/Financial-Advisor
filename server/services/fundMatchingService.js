/**
 * Explainable Personalized Fund Matching Engine (AMC-Diversified & Risk-First).
 *
 * Components (summing to 100 max):
 * - Risk Compatibility: 25%
 * - Horizon Compatibility: 20%
 * - Category Compatibility: 15%
 * - Historical Performance (only when sufficient NAV history exists): 15%
 * - Data Quality & Historical Coverage: 10%
 * - Scheme Metadata Completeness: 10%
 * - Diversification & Plan Efficiency: 5%
 *
 * Strict guarantees:
 * - Preserves input validation (Expected Return 1-100%, min <= max, Monthly SIP >= ₹500).
 * - Never treats missing historical performance as positive credit (awards 0/15).
 * - Explicitly separates Verified Riskometer vs Estimated Risk.
 * - Filters strictly by category, planType, optionType, AMC, and excludes retail-unsuitable schemes
 *   (ULIPs, close-ended/FMPs, institutional/segregated plans).
 * - Reports both supporting reasons and factorsReducingScore for full explainability.
 */

const { calculatePerformanceFromHistory } = require('./mutualFundPerformanceService');
const { computePresetHistoricalSIPs } = require('./historicalSIPService');
const { resolveCanonicalAmc } = require('./amcNormalizationService');

const DEFAULT_MATCHING_WEIGHTS = Object.freeze({
  riskCompatibility: 25,
  horizonCompatibility: 20,
  categoryCompatibility: 15,
  historicalPerformance: 15,
  dataQualityCoverage: 10,
  metadataCompleteness: 10,
  diversificationEfficiency: 5
});

const USER_RISK_MAX_LEVEL = {
  conservative: 2,
  low: 2,
  moderate: 3,
  moderately_high: 4,
  balanced: 4,
  aggressive: 6,
  high: 6
};

/**
 * Classifies mutual fund scheme structure, category nuance (Arbitrage, FoF, ULIP, Children's,
 * Close-Ended, Hybrid, Debt, Equity, Index, ELSS), and retail SIP suitability.
 */
function classifySchemeType(scheme) {
  const cat = String(scheme?.category || '').toLowerCase();
  const sub = String(scheme?.subCategory || '').toLowerCase();
  const name = String(scheme?.schemeName || '').toLowerCase();
  const combined = `${cat} ${sub} ${name}`;

  if (/\bulip\b|unit\s*linked/i.test(combined)) {
    return {
      broadCategory: 'ulip',
      subType: 'ulip',
      unsuitableForRetailSip: true,
      unsuitableReason: 'ULIP / insurance-linked product excluded from mutual fund SIP matching'
    };
  }

  if (
    /\bclose ended\b|\bclosed ended\b|\bfmp\b|\bfixed maturity\b|\bfixed term\b|\binterval\b|\bsegregated portfolio\b|\binstitutional\b|\bseries\s+[ivx0-9]+\b/i.test(
      combined
    )
  ) {
    return {
      broadCategory: 'close_ended',
      subType: 'close_ended_or_restricted',
      unsuitableForRetailSip: true,
      unsuitableReason: 'Close-ended / FMP / Segregated / Institutional plan unsuitable for open-ended retail SIP'
    };
  }

  if (/\barbitrage\b/i.test(combined)) {
    return {
      broadCategory: 'arbitrage',
      subType: 'arbitrage',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  if (/\bchildren/i.test(combined)) {
    return {
      broadCategory: 'childrens',
      subType: 'solution_oriented_childrens',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  if (/\bretirement\b|\bpension\b/i.test(combined)) {
    return {
      broadCategory: 'retirement',
      subType: 'solution_oriented_retirement',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  if (/\bfund of funds\b|\bfof\b/i.test(combined)) {
    return {
      broadCategory: 'fof',
      subType: /overseas|global|international|us |nasdaq/i.test(combined)
        ? 'overseas_fof'
        : /gold|silver/i.test(combined)
          ? 'commodity_fof'
          : 'domestic_fof',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  if (/\bgold\b|\bsilver\b|\bcommodity\b/i.test(combined)) {
    return {
      broadCategory: 'commodity',
      subType: 'commodity',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  if (/\belss\b|tax\s*saver/i.test(combined)) {
    return {
      broadCategory: 'elss',
      subType: 'elss',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  if (/\bindex\b|\bnifty\b|\bsensex\b|\betf\b/i.test(combined)) {
    return {
      broadCategory: 'index',
      subType: /\betf\b/i.test(combined) ? 'etf' : 'index',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  if (/hybrid|balanced|multi asset|equity savings|dynamic asset|conservative hybrid|aggressive hybrid/i.test(combined)) {
    return {
      broadCategory: 'hybrid',
      subType: 'hybrid',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  if (/debt|liquid|overnight|gilt|bond|duration|money market|credit risk|floater|corporate|banking & psu|treasury/i.test(combined)) {
    return {
      broadCategory: 'debt',
      subType: /liquid|overnight|money market/i.test(combined) ? 'liquid_debt' : 'debt',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  if (/equity|cap\b|flexi|sectoral|thematic|value|contra|focused|dividend yield|small cap|mid cap|large cap|multi cap/i.test(combined)) {
    return {
      broadCategory: 'equity',
      subType: 'equity',
      unsuitableForRetailSip: false,
      unsuitableReason: null
    };
  }

  return {
    broadCategory: 'other',
    subType: 'other',
    unsuitableForRetailSip: false,
    unsuitableReason: null
  };
}

function classifyBroadCategory(scheme) {
  return classifySchemeType(scheme).broadCategory;
}

/**
 * Separates verified SEBI Riskometer values cleanly from category-estimated risk.
 */
function normalizeRiskLabelToLevel(scheme) {
  if (scheme?.riskometer) {
    const map = {
      Low: 1,
      'Low to Moderate': 2,
      Moderate: 3,
      'Moderately High': 4,
      High: 5,
      'Very High': 6
    };
    if (map[scheme.riskometer]) {
      return {
        level: map[scheme.riskometer],
        label: scheme.riskometer,
        verified: true,
        riskBadgeLabel: 'Verified Riskometer',
        source: 'SEBI Riskometer Disclosure'
      };
    }
  }

  const classification = classifySchemeType(scheme);
  const text = `${scheme?.category || ''} ${scheme?.subCategory || ''} ${scheme?.schemeName || ''}`.toLowerCase();

  if (classification.broadCategory === 'arbitrage') {
    return {
      level: 2,
      label: 'Estimated Risk: Low to Moderate (Arbitrage hedge category)',
      verified: false,
      riskBadgeLabel: 'Estimated Risk',
      source: 'Estimated Risk (Category Structure)'
    };
  }

  if (/liquid|overnight|money market|ultra short|low duration|gilt|treasury/i.test(text)) {
    return {
      level: 2,
      label: 'Estimated Risk: Low to Moderate (Liquid / Short-Duration Debt)',
      verified: false,
      riskBadgeLabel: 'Estimated Risk',
      source: 'Estimated Risk (Category Structure)'
    };
  }

  if (classification.broadCategory === 'debt') {
    return {
      level: 3,
      label: 'Estimated Risk: Moderate (Debt category)',
      verified: false,
      riskBadgeLabel: 'Estimated Risk',
      source: 'Estimated Risk (Category Structure)'
    };
  }

  if (classification.broadCategory === 'hybrid') {
    const isAggressiveHybrid = /aggressive|dynamic|multi asset/i.test(text);
    const isConservativeHybrid = /conservative|equity savings/i.test(text);
    const lvl = isAggressiveHybrid ? 4 : isConservativeHybrid ? 2 : 3;
    const desc = isAggressiveHybrid ? 'Moderately High' : isConservativeHybrid ? 'Low to Moderate' : 'Moderate';
    return {
      level: lvl,
      label: `Estimated Risk: ${desc} (Hybrid category)`,
      verified: false,
      riskBadgeLabel: 'Estimated Risk',
      source: 'Estimated Risk (Category Structure)'
    };
  }

  if (classification.broadCategory === 'childrens' || classification.broadCategory === 'retirement') {
    const hasDebtBias = /debt|conservative/i.test(text);
    return {
      level: hasDebtBias ? 3 : 4,
      label: `Estimated Risk: ${hasDebtBias ? 'Moderate' : 'Moderately High'} (Solution-Oriented lock-in category)`,
      verified: false,
      riskBadgeLabel: 'Estimated Risk',
      source: 'Estimated Risk (Category Structure)'
    };
  }

  if (classification.broadCategory === 'fof') {
    const isOverseas = classification.subType === 'overseas_fof';
    return {
      level: isOverseas ? 6 : 4,
      label: `Estimated Risk: ${isOverseas ? 'Very High' : 'Moderately High'} (Fund of Funds structure)`,
      verified: false,
      riskBadgeLabel: 'Estimated Risk',
      source: 'Estimated Risk (Category Structure)'
    };
  }

  if (classification.broadCategory === 'commodity') {
    return {
      level: 5,
      label: 'Estimated Risk: High (Commodity / Gold / Silver)',
      verified: false,
      riskBadgeLabel: 'Estimated Risk',
      source: 'Estimated Risk (Category Structure)'
    };
  }

  if (/small cap|mid cap|sectoral|thematic|pharma|banking|infra|technology|microcap|smallcap|midcap/i.test(text)) {
    return {
      level: 6,
      label: 'Estimated Risk: Very High (Mid/Small/Thematic Equity)',
      verified: false,
      riskBadgeLabel: 'Estimated Risk',
      source: 'Estimated Risk (Category Structure)'
    };
  }

  if (
    classification.broadCategory === 'equity' ||
    classification.broadCategory === 'elss' ||
    classification.broadCategory === 'index'
  ) {
    return {
      level: 5,
      label: 'Estimated Risk: High (Equity / Index / ELSS)',
      verified: false,
      riskBadgeLabel: 'Estimated Risk',
      source: 'Estimated Risk (Category Structure)'
    };
  }

  return {
    level: 4,
    label: 'Estimated Risk: Unverified (Category & Riskometer unavailable)',
    verified: false,
    riskBadgeLabel: 'Estimated Risk',
    source: 'Unverified Structure'
  };
}

function parseStrictFiniteNumber(rawValue) {
  if (rawValue === null || rawValue === undefined || typeof rawValue === 'boolean' || typeof rawValue === 'object') {
    return null;
  }
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) ? rawValue : null;
  }
  return null;
}

function validateRecommendationPreferences(prefs = {}) {
  const errors = {};

  const monthlyRaw = prefs.monthlyInvestment === undefined ? 5000 : prefs.monthlyInvestment;
  const monthlyInvestment = parseStrictFiniteNumber(monthlyRaw);
  if (monthlyInvestment === null || monthlyInvestment < 500) {
    errors.monthlyInvestment = 'Monthly SIP budget must be at least ₹500.';
  } else if (monthlyInvestment > 10000000) {
    errors.monthlyInvestment = 'Monthly SIP budget must not exceed ₹1,00,00,000.';
  }

  const horizonYears = parseStrictFiniteNumber(
    prefs.horizonYears === undefined ? (prefs.durationYears === undefined ? 5 : prefs.durationYears) : prefs.horizonYears
  );
  if (horizonYears === null || horizonYears < 1 || horizonYears > 50) {
    errors.horizonYears = 'horizonYears must be between 1 and 50';
  }

  const expectedReturnMinRaw = prefs.expectedReturnMin === undefined ? 8 : prefs.expectedReturnMin;
  const expectedReturnMaxRaw = prefs.expectedReturnMax === undefined ? 15 : prefs.expectedReturnMax;
  const expectedReturnMin = parseStrictFiniteNumber(expectedReturnMinRaw);
  const expectedReturnMax = parseStrictFiniteNumber(expectedReturnMaxRaw);

  if (expectedReturnMin === null || expectedReturnMin < 1 || expectedReturnMin > 100) {
    errors.expectedReturnMin = 'Minimum expected return must be between 1% and 100%.';
  }
  if (expectedReturnMax === null || expectedReturnMax < 1 || expectedReturnMax > 100) {
    errors.expectedReturnMax = 'Maximum expected return must be between 1% and 100%.';
  }
  if (
    expectedReturnMin !== null &&
    expectedReturnMax !== null &&
    expectedReturnMin >= 1 &&
    expectedReturnMin <= 100 &&
    expectedReturnMax >= 1 &&
    expectedReturnMax <= 100 &&
    expectedReturnMin > expectedReturnMax
  ) {
    errors.expectedReturnRange = 'Minimum expected return cannot exceed maximum expected return.';
  }

  const riskAppetite = String(prefs.riskAppetite || 'moderate').toLowerCase();
  if (!USER_RISK_MAX_LEVEL[riskAppetite]) {
    errors.riskAppetite = 'riskAppetite must be conservative, moderate, balanced, or aggressive';
  }

  const errorMessages = Object.values(errors);
  if (errorMessages.length > 0) {
    const err = new Error(errorMessages[0]);
    err.statusCode = 400;
    err.errors = errors;
    throw err;
  }

  const amcs = Array.isArray(prefs.amcs)
    ? prefs.amcs.map((a) => String(a).trim()).filter(Boolean)
    : typeof prefs.amcs === 'string' && prefs.amcs.trim() && prefs.amcs !== 'all'
      ? prefs.amcs.split(',').map((a) => a.trim()).filter(Boolean)
      : [];

  const maxPerAmcRaw = prefs.maxPerAmc;
  const maxPerAmc =
    maxPerAmcRaw === null || maxPerAmcRaw === 'unlimited'
      ? null
      : Math.max(1, Math.min(20, Math.round(Number(maxPerAmcRaw) || 2)));

  return {
    monthlyInvestment,
    horizonYears,
    expectedReturnMin,
    expectedReturnMax,
    riskAppetite,
    category: String(prefs.category || 'all').toLowerCase(),
    planType: prefs.planType || 'all',
    optionType: prefs.optionType || 'all',
    amcs,
    maxPerAmc: amcs.length > 0 && maxPerAmcRaw === undefined ? null : maxPerAmc,
    experience: prefs.experience || null,
    financialGoal: prefs.financialGoal || null
  };
}

function matchesRequestedCategory(scheme, requestedCategory) {
  if (!requestedCategory || requestedCategory === 'all') return true;
  const { broadCategory } = classifySchemeType(scheme);
  const rawCat = String(scheme?.category || '').toLowerCase();
  const rawSub = String(scheme?.subCategory || '').toLowerCase();

  if (requestedCategory === 'equity') {
    return ['equity', 'index', 'elss'].includes(broadCategory);
  }
  if (requestedCategory === 'debt') {
    return broadCategory === 'debt';
  }
  if (requestedCategory === 'hybrid') {
    return broadCategory === 'hybrid';
  }
  if (requestedCategory === 'arbitrage') {
    return broadCategory === 'arbitrage';
  }
  if (requestedCategory === 'index') {
    return broadCategory === 'index';
  }
  if (requestedCategory === 'elss') {
    return broadCategory === 'elss';
  }
  return (
    broadCategory === requestedCategory ||
    rawCat.includes(requestedCategory) ||
    rawSub.includes(requestedCategory)
  );
}

function scoreSingleScheme({
  scheme,
  historyAsc = [],
  preferences,
  weights = DEFAULT_MATCHING_WEIGHTS
}) {
  const performance = calculatePerformanceFromHistory(historyAsc, scheme);
  const presetSips = computePresetHistoricalSIPs({
    historyAsc,
    schemeCode: scheme.schemeCode,
    monthlyAmount: preferences.monthlyInvestment,
    contributionTiming: 'beginning'
  });

  const preferredSip =
    presetSips.find((p) => p.period === '5Y' && p.available) ||
    presetSips.find((p) => p.period === '3Y' && p.available) ||
    presetSips.find((p) => p.period === '1Y' && p.available) ||
    null;

  const classification = classifySchemeType(scheme);
  const broadCat = classification.broadCategory;
  const userMaxRisk = USER_RISK_MAX_LEVEL[preferences.riskAppetite];
  const schemeRisk = normalizeRiskLabelToLevel(scheme);
  const riskDiff = schemeRisk.level - userMaxRisk;

  const matchReasons = [];
  const factorsReducingScore = [];

  // 1. Risk Compatibility (25%)
  let riskFactor = 1.0;
  let riskRelation = 'compatible';
  if (riskDiff > 0) {
    riskRelation = 'higher_risk';
    riskFactor = Math.max(0.05, 1 - riskDiff * 0.35);
    factorsReducingScore.push(
      `Exceeds your ${preferences.riskAppetite} risk appetite (${schemeRisk.label})`
    );
  } else if (riskDiff <= -2) {
    riskRelation = 'lower_risk';
    riskFactor = 0.8;
    factorsReducingScore.push(
      `Significantly more conservative than your ${preferences.riskAppetite} appetite`
    );
  } else if (riskDiff === -1) {
    // One tier below ceiling (e.g. Low risk for Conservative appetite) remains fully compatible
    riskRelation = 'compatible';
    riskFactor = 0.96;
  }

  if (!schemeRisk.verified) {
    riskFactor = Math.max(0.1, riskFactor - 0.1);
    factorsReducingScore.push(
      'SEBI Riskometer unavailable — risk profile is estimated from category structure'
    );
  } else {
    matchReasons.push(`Verified Riskometer (${schemeRisk.label}) matches risk profile`);
  }
  const riskScore = Number((weights.riskCompatibility * riskFactor).toFixed(2));

  // 2. Horizon Compatibility (20%)
  let horizonFactor = 0.7;
  if (preferences.horizonYears < 3) {
    if (broadCat === 'debt' || broadCat === 'arbitrage') horizonFactor = 1.0;
    else if (broadCat === 'hybrid') horizonFactor = 0.65;
    else if (broadCat === 'childrens' || broadCat === 'retirement' || broadCat === 'elss') {
      horizonFactor = 0.15;
      factorsReducingScore.push('Lock-in or long-term structure unsuitable for <3Y horizon');
    } else {
      horizonFactor = 0.2;
      factorsReducingScore.push(`${broadCat} volatility unsuitable for <3Y horizon`);
    }
  } else if (preferences.horizonYears < 5) {
    if (broadCat === 'hybrid' || broadCat === 'arbitrage' || broadCat === 'debt') {
      horizonFactor = 0.95;
    } else if (broadCat === 'index' || broadCat === 'equity' || broadCat === 'elss') {
      horizonFactor = 0.72;
    } else {
      horizonFactor = 0.6;
    }
  } else {
    if (broadCat === 'equity' || broadCat === 'index' || broadCat === 'elss') {
      horizonFactor = 1.0;
    } else if (broadCat === 'hybrid' || broadCat === 'fof' || broadCat === 'childrens' || broadCat === 'retirement') {
      horizonFactor = 0.85;
    } else if (broadCat === 'arbitrage' || broadCat === 'debt') {
      horizonFactor = 0.55;
      factorsReducingScore.push('Lower long-term equity compounding potential for 5Y+ horizon');
    } else {
      horizonFactor = 0.5;
    }
  }
  const horizonScore = Number((weights.horizonCompatibility * horizonFactor).toFixed(2));
  if (horizonFactor >= 0.85) {
    matchReasons.push(
      `${preferences.horizonYears}Y horizon aligns well with ${broadCat} structure`
    );
  }

  // 3. Category & Structure Compatibility (15%)
  let categoryFactor = 0.75;
  if (classification.unsuitableForRetailSip) {
    categoryFactor = 0.1;
    factorsReducingScore.push(classification.unsuitableReason);
  } else if (broadCat === 'other') {
    categoryFactor = 0.4;
    factorsReducingScore.push('Scheme category metadata unclear/other');
  } else if (preferences.category && preferences.category !== 'all') {
    categoryFactor = matchesRequestedCategory(scheme, preferences.category) ? 1.0 : 0.1;
    if (categoryFactor === 1.0) {
      matchReasons.push(`Matches selected category (${scheme.subCategory || scheme.category || broadCat})`);
    }
  } else {
    categoryFactor = classification.subType === 'overseas_fof' || broadCat === 'fof' ? 0.75 : 0.95;
    if (broadCat === 'fof') {
      factorsReducingScore.push('Fund of Funds structure may carry underlying + feeder expenses');
    }
  }
  const categoryScore = Number((weights.categoryCompatibility * categoryFactor).toFixed(2));

  // 4. Historical Performance (15% ONLY when sufficient real history exists — NEVER positive if missing)
  let perfScore = 0;
  const cagrCandidate =
    performance.returns.threeYearsCAGR ??
    performance.returns.oneYearCAGR ??
    null;

  if (performance.observationsCount < 31 || (cagrCandidate === null && !preferredSip)) {
    perfScore = 0;
    factorsReducingScore.push(
      `Insufficient NAV history (${performance.observationsCount} stored observation(s)) — performance component scored 0/${weights.historicalPerformance}`
    );
  } else {
    let perfFactor = 0.4;
    const referenceReturn = preferredSip?.xirrPct ?? cagrCandidate;
    if (referenceReturn !== null) {
      if (referenceReturn >= preferences.expectedReturnMin && referenceReturn <= preferences.expectedReturnMax + 8) {
        perfFactor = 0.85;
      } else if (referenceReturn >= preferences.expectedReturnMin - 2) {
        perfFactor = 0.65;
      } else if (referenceReturn > 0) {
        perfFactor = 0.45;
      } else {
        perfFactor = 0.15;
        factorsReducingScore.push(`Negative/low historical return (${referenceReturn}%)`);
      }
    }

    if (performance.riskMetrics.historicalConsistencyScore !== null) {
      const cBonus = (performance.riskMetrics.historicalConsistencyScore / 100) * 0.2;
      perfFactor = Math.min(1.0, perfFactor + cBonus - 0.1);
    }

    if (
      performance.riskMetrics.maxDrawdownPct !== null &&
      performance.riskMetrics.maxDrawdownPct < -35
    ) {
      perfFactor = Math.max(0.1, perfFactor - 0.15);
      factorsReducingScore.push(
        `Deep historical drawdown (${performance.riskMetrics.maxDrawdownPct}%)`
      );
    }

    perfScore = Number((weights.historicalPerformance * perfFactor).toFixed(2));
    matchReasons.push(
      preferredSip
        ? `${preferredSip.period} SIP XIRR ${preferredSip.xirrPct}% computed from stored NAV history`
        : `Historical CAGR ${cagrCandidate}% computed from ${performance.observationsCount} NAV records`
    );
  }

  // 5. Data Quality & Historical Coverage (10%)
  const obsCount = performance.observationsCount;
  const spanDays =
    obsCount >= 2 && performance.firstStoredNAVDate && performance.latestNAVDate
      ? (new Date(performance.latestNAVDate).getTime() -
          new Date(performance.firstStoredNAVDate).getTime()) /
        (24 * 60 * 60 * 1000)
      : 0;

  let coverageScore = 0;
  if (obsCount >= 2 && spanDays >= 5 * 365 - 15) coverageScore = weights.dataQualityCoverage;
  else if (obsCount >= 2 && spanDays >= 3 * 365 - 15) coverageScore = weights.dataQualityCoverage * 0.85;
  else if (obsCount >= 2 && spanDays >= 355) coverageScore = weights.dataQualityCoverage * 0.65;
  else if (obsCount >= 31) coverageScore = weights.dataQualityCoverage * 0.4;
  else if (obsCount >= 2) coverageScore = weights.dataQualityCoverage * 0.2;
  else {
    coverageScore = 0;
    factorsReducingScore.push('Only single NAV snapshot stored (historical backfill pending)');
  }
  coverageScore = Number(coverageScore.toFixed(2));

  // 6. Scheme Metadata Completeness & Disclosures (10%)
  let metadataScore = 0;
  const missingMetaFields = [];

  if (scheme.riskometer) metadataScore += 2.5;
  else missingMetaFields.push('Riskometer');

  if (scheme.expenseRatio !== null && scheme.expenseRatio !== undefined) {
    const er = Number(scheme.expenseRatio);
    metadataScore += er <= 0.6 ? 3 : er <= 1.25 ? 2.2 : 1.2;
    if (er > 1.5) factorsReducingScore.push(`Higher disclosed expense ratio (${er}%)`);
  } else {
    missingMetaFields.push('Expense Ratio');
  }

  if (scheme.minimumSip !== null && scheme.minimumSip !== undefined) {
    if (Number(scheme.minimumSip) <= preferences.monthlyInvestment) {
      metadataScore += 2;
    } else {
      metadataScore += 0.5;
      factorsReducingScore.push(
        `Minimum SIP (${scheme.minimumSip}) exceeds budget (${preferences.monthlyInvestment})`
      );
    }
  } else {
    missingMetaFields.push('Min SIP');
  }

  if (scheme.benchmark) metadataScore += 1.5;
  else missingMetaFields.push('Benchmark');

  if (scheme.aumCrores !== null && scheme.aumCrores !== undefined) metadataScore += 1;
  else missingMetaFields.push('AUM');

  if (missingMetaFields.length > 0) {
    factorsReducingScore.push(
      `Missing verified disclosures (${missingMetaFields.join(', ')})`
    );
  }
  metadataScore = Number(Math.min(weights.metadataCompleteness, metadataScore).toFixed(2));

  // 7. Diversification & Plan Efficiency (5%)
  let effScore = 0.5;
  if (scheme.planType === 'Direct') {
    effScore += 2.5;
    matchReasons.push('Direct Plan avoids distributor trail commissions');
  } else if (scheme.planType === 'Regular') {
    effScore += 1.0;
    if (preferences.planType === 'all') {
      factorsReducingScore.push('Regular Plan carries higher distribution cost than Direct Plan');
    }
  }
  if (scheme.optionType === 'Growth') {
    effScore += 1.5;
  }
  if (!classification.unsuitableForRetailSip && scheme.subCategory) {
    effScore += 0.5;
  }
  effScore = Number(Math.min(weights.diversificationEfficiency, effScore).toFixed(2));

  let totalScore = Number(
    (
      riskScore +
      horizonScore +
      categoryScore +
      perfScore +
      coverageScore +
      metadataScore +
      effScore
    ).toFixed(2)
  );

  // Strict priority rules: higher-risk or retail-unsuitable schemes never outrank clean compatible matches
  if (riskRelation === 'higher_risk' || classification.unsuitableForRetailSip) {
    totalScore = Math.min(totalScore, 54.99);
  }

  const canonicalAmc =
    scheme.canonicalFundHouse ||
    resolveCanonicalAmc(scheme.fundHouse, scheme.schemeName) ||
    'Other AMC';

  return {
    scheme: {
      ...scheme,
      canonicalFundHouse: canonicalAmc
    },
    canonicalAmc,
    broadCategory: broadCat,
    schemeSubType: classification.subType,
    unsuitableForRetailSip: classification.unsuitableForRetailSip,
    riskProfile: schemeRisk,
    riskRelation,
    matchingScore: totalScore,
    scoreBreakdown: {
      riskCompatibility: { score: riskScore, max: weights.riskCompatibility },
      horizonCompatibility: { score: horizonScore, max: weights.horizonCompatibility },
      categoryCompatibility: { score: categoryScore, max: weights.categoryCompatibility },
      historicalPerformance: { score: perfScore, max: weights.historicalPerformance },
      dataQualityCoverage: { score: coverageScore, max: weights.dataQualityCoverage },
      metadataCompleteness: { score: metadataScore, max: weights.metadataCompleteness },
      diversificationEfficiency: {
        score: effScore,
        max: weights.diversificationEfficiency
      }
    },
    performanceSummary: {
      oneYearCAGR: performance.returns.oneYearCAGR,
      threeYearsCAGR: performance.returns.threeYearsCAGR,
      fiveYearsCAGR: performance.returns.fiveYearsCAGR,
      annualizedVolatilityPct: performance.riskMetrics.annualizedVolatilityPct,
      maxDrawdownPct: performance.riskMetrics.maxDrawdownPct,
      historicalConsistencyScore: performance.riskMetrics.historicalConsistencyScore,
      observationsCount: performance.observationsCount
    },
    historicalSip: preferredSip
      ? {
          period: preferredSip.period,
          xirrPct: preferredSip.xirrPct,
          finalCorpus: preferredSip.finalCorpus,
          totalInvested: preferredSip.totalInvested
        }
      : null,
    matchReasons,
    factorsReducingScore
  };
}

/**
 * Interleaves tied-score schemes across AMCs so alphabetically early AMCs
 * do not monopolize identical score tiers.
 */
function rankWithTieFairness(items) {
  const groups = new Map();
  for (const item of items) {
    const key = `${item.matchingScore.toFixed(2)}::${item.performanceSummary.observationsCount > 1 ? 1 : 0}::${item.riskProfile.verified ? 1 : 0}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const sortedGroupKeys = Array.from(groups.keys()).sort((a, b) => {
    const [sa, ha, va] = a.split('::').map(Number);
    const [sb, hb, vb] = b.split('::').map(Number);
    if (sb !== sa) return sb - sa;
    if (hb !== ha) return hb - ha;
    return vb - va;
  });

  const result = [];
  for (const key of sortedGroupKeys) {
    const group = groups.get(key);
    if (group.length <= 1) {
      result.push(...group);
      continue;
    }

    const byAmc = new Map();
    for (const item of group) {
      if (!byAmc.has(item.canonicalAmc)) byAmc.set(item.canonicalAmc, []);
      byAmc.get(item.canonicalAmc).push(item);
    }

    const amcQueues = Array.from(byAmc.values());
    let added = true;
    while (added) {
      added = false;
      for (const q of amcQueues) {
        if (q.length > 0) {
          result.push(q.shift());
          added = true;
        }
      }
    }
  }

  return result;
}

/**
 * Selects up to `limit` compatible schemes in a bucket while enforcing `maxPerAmc` diversification.
 */
function diversifyBucketWithCap(items, { limit = 20, maxPerAmc = 2 } = {}) {
  const ordered = rankWithTieFairness(items);
  if (!maxPerAmc || maxPerAmc <= 0) {
    return ordered.slice(0, limit);
  }

  const picked = [];
  const overflow = [];
  const amcCounts = new Map();

  for (const item of ordered) {
    const count = amcCounts.get(item.canonicalAmc) || 0;
    if (count < maxPerAmc) {
      picked.push(item);
      amcCounts.set(item.canonicalAmc, count + 1);
      if (picked.length >= limit) break;
    } else {
      overflow.push(item);
    }
  }

  if (picked.length < limit && overflow.length > 0) {
    for (const item of overflow) {
      picked.push(item);
      if (picked.length >= limit) break;
    }
  }

  return picked;
}

/**
 * Matches and ranks across eligible stored schemes with strict category/plan/option/AMC filters
 * and retail suitability guards.
 */
function matchAndRankSchemes({
  schemes = [],
  historiesByCode = new Map(),
  preferences: rawPreferences = {},
  weights = DEFAULT_MATCHING_WEIGHTS,
  limitPerBucket = 20,
  includeUnsuitable = false
}) {
  const preferences = validateRecommendationPreferences(rawPreferences);

  const selectedAmcSet =
    preferences.amcs.length > 0
      ? new Set(
          preferences.amcs.map((a) => (resolveCanonicalAmc(a, a) || a).toLowerCase())
        )
      : null;

  let excludedUnsuitableCount = 0;

  const filtered = schemes.filter((s) => {
    if (!s || s.isActive === false) return false;
    if (preferences.planType !== 'all' && s.planType !== preferences.planType) return false;
    if (preferences.optionType !== 'all' && s.optionType !== preferences.optionType) return false;

    const classification = classifySchemeType(s);
    if (!includeUnsuitable && classification.unsuitableForRetailSip) {
      excludedUnsuitableCount += 1;
      return false;
    }

    if (!matchesRequestedCategory(s, preferences.category)) {
      return false;
    }

    if (selectedAmcSet) {
      const canonical = (
        s.canonicalFundHouse ||
        resolveCanonicalAmc(s.fundHouse, s.schemeName) ||
        ''
      ).toLowerCase();
      const raw = (s.fundHouse || '').toLowerCase();
      if (!selectedAmcSet.has(canonical) && !selectedAmcSet.has(raw)) {
        return false;
      }
    }

    return true;
  });

  const scored = filtered.map((scheme) =>
    scoreSingleScheme({
      scheme,
      historyAsc: historiesByCode.get(scheme.schemeCode) || [],
      preferences,
      weights
    })
  );

  const rawStrong = [];
  const rawCompatible = [];
  const rawHigherRisk = [];
  const rawLowerRisk = [];

  for (const item of scored) {
    if (item.riskRelation === 'higher_risk') {
      rawHigherRisk.push(item);
    } else if (item.riskRelation === 'lower_risk' && item.matchingScore < 58) {
      rawLowerRisk.push(item);
    } else if (item.matchingScore >= 58) {
      rawStrong.push(item);
    } else {
      rawCompatible.push(item);
    }
  }

  const maxPerAmc = preferences.maxPerAmc;
  const buckets = {
    strongMatches: diversifyBucketWithCap(rawStrong, { limit: limitPerBucket, maxPerAmc }),
    otherCompatible: diversifyBucketWithCap(rawCompatible, { limit: limitPerBucket, maxPerAmc }),
    higherRiskAlternatives: diversifyBucketWithCap(rawHigherRisk, {
      limit: limitPerBucket,
      maxPerAmc
    }),
    lowerRiskAlternatives: diversifyBucketWithCap(rawLowerRisk, {
      limit: limitPerBucket,
      maxPerAmc
    })
  };

  const amcsRepresented = new Set(
    [
      ...buckets.strongMatches,
      ...buckets.otherCompatible,
      ...buckets.higherRiskAlternatives,
      ...buckets.lowerRiskAlternatives
    ].map((i) => i.canonicalAmc)
  );

  return {
    preferences,
    weights,
    diversification: {
      enabled: Boolean(maxPerAmc),
      maxPerAmcPerBucket: maxPerAmc,
      uniqueAmcsEvaluated: new Set(scored.map((s) => s.canonicalAmc)).size,
      uniqueAmcsInResults: amcsRepresented.size
    },
    excludedUnsuitableCount,
    methodologyNotice:
      'Matching scores (0-100) evaluate all eligible stored schemes transparently. Risk compatibility strictly takes priority, missing historical data earns 0 performance credit, and category-estimated risk is separated from Verified SEBI Riskometer ratings.',
    totalEvaluated: scored.length,
    buckets
  };
}

module.exports = {
  DEFAULT_MATCHING_WEIGHTS,
  validateRecommendationPreferences,
  classifySchemeType,
  classifyBroadCategory,
  matchesRequestedCategory,
  normalizeRiskLabelToLevel,
  scoreSingleScheme,
  matchAndRankSchemes,
  rankWithTieFairness,
  diversifyBucketWithCap
};
