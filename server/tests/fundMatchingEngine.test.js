const test = require('node:test');
const assert = require('node:assert/strict');
const {
  classifySchemeType,
  normalizeRiskLabelToLevel,
  scoreSingleScheme,
  matchAndRankSchemes
} = require('../services/fundMatchingService');

function makeRichHistory(years = 5, annualRate = 0.14) {
  const start = new Date('2021-01-01T00:00:00.000Z').getTime();
  const rows = [];
  const totalDays = Math.round(years * 365.25);
  for (let d = 0; d <= totalDays; d += 7) {
    const dt = new Date(start + d * 24 * 60 * 60 * 1000);
    rows.push({
      schemeCode: 'RICH',
      navDate: dt,
      nav: Number((100 * Math.pow(1 + annualRate, d / 365.25)).toFixed(4))
    });
  }
  return rows;
}

test('classifySchemeType and normalizeRiskLabelToLevel handle Arbitrage, FoF, ULIP, Childrens, and Estimated vs Verified Risk', () => {
  const arb = classifySchemeType({
    schemeName: 'Kotak Equity Arbitrage Fund - Direct - Growth',
    category: 'Hybrid',
    subCategory: 'Arbitrage Fund'
  });
  assert.equal(arb.broadCategory, 'arbitrage');
  assert.equal(arb.unsuitableForRetailSip, false);

  const arbRisk = normalizeRiskLabelToLevel({
    schemeName: 'Kotak Equity Arbitrage Fund - Direct - Growth',
    category: 'Hybrid',
    subCategory: 'Arbitrage Fund',
    riskometer: null
  });
  assert.equal(arbRisk.verified, false);
  assert.equal(arbRisk.riskBadgeLabel, 'Estimated Risk');
  assert.equal(arbRisk.level, 2);

  const verifiedRisk = normalizeRiskLabelToLevel({
    schemeName: 'PPFAS Flexi Cap',
    riskometer: 'Very High'
  });
  assert.equal(verifiedRisk.verified, true);
  assert.equal(verifiedRisk.riskBadgeLabel, 'Verified Riskometer');
  assert.equal(verifiedRisk.level, 6);

  const ulip = classifySchemeType({ schemeName: 'Sample ULIP Wealth Plan' });
  assert.equal(ulip.unsuitableForRetailSip, true);

  const fof = classifySchemeType({ schemeName: 'Motilal Oswal Nasdaq 100 FOF - Direct - Growth' });
  assert.equal(fof.broadCategory, 'fof');
  assert.equal(fof.subType, 'overseas_fof');

  const child = classifySchemeType({ schemeName: 'HDFC Childrens Gift Fund' });
  assert.equal(child.broadCategory, 'childrens');
});

test('scoreSingleScheme awards 0 performance points for missing history and breaks ties using verified metadata/coverage', () => {
  const prefs = {
    monthlyInvestment: 5000,
    horizonYears: 10,
    expectedReturnMin: 10,
    expectedReturnMax: 16,
    riskAppetite: 'aggressive',
    category: 'all',
    planType: 'all',
    optionType: 'all',
    amcs: []
  };

  const poorDataScheme = {
    schemeCode: 'POOR1',
    schemeName: 'ABC Flexi Cap Fund - Regular Plan - IDCW',
    fundHouse: 'ABC Mutual Fund',
    category: 'Equity',
    planType: 'Regular',
    optionType: 'IDCW',
    riskometer: null,
    expenseRatio: null,
    minimumSip: null,
    aumCrores: null,
    benchmark: null
  };

  const richDataScheme = {
    schemeCode: 'RICH1',
    schemeName: 'PPFAS Flexi Cap Fund - Direct Plan - Growth',
    fundHouse: 'PPFAS Mutual Fund',
    category: 'Equity',
    subCategory: 'Flexi Cap Fund',
    planType: 'Direct',
    optionType: 'Growth',
    riskometer: 'Very High',
    expenseRatio: 0.58,
    minimumSip: 1000,
    aumCrores: 85000,
    benchmark: 'NIFTY 500 TRI'
  };

  const poorScored = scoreSingleScheme({ scheme: poorDataScheme, historyAsc: [], preferences: prefs });
  const richScored = scoreSingleScheme({
    scheme: richDataScheme,
    historyAsc: makeRichHistory(5, 0.15),
    preferences: prefs
  });

  // Missing historical data must NEVER earn positive performance credit
  assert.equal(poorScored.scoreBreakdown.historicalPerformance.score, 0);
  assert.equal(poorScored.scoreBreakdown.dataQualityCoverage.score, 0);
  assert.ok(
    poorScored.factorsReducingScore.some((f) => /Insufficient NAV history/i.test(f))
  );
  assert.ok(richScored.matchingScore > poorScored.matchingScore + 25);
});

test('matchAndRankSchemes enforces category filtering, plan filtering, unsuitable exclusion, and maxPerAmc diversification', () => {
  const sampleSchemes = [
    {
      schemeCode: '1',
      schemeName: 'HDFC Top 100 - Direct Plan - Growth',
      fundHouse: 'HDFC Mutual Fund',
      canonicalFundHouse: 'HDFC Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      isActive: true
    },
    {
      schemeCode: '2',
      schemeName: 'HDFC Flexi Cap - Direct Plan - Growth',
      fundHouse: 'HDFC Mutual Fund',
      canonicalFundHouse: 'HDFC Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      isActive: true
    },
    {
      schemeCode: '3',
      schemeName: 'HDFC Mid Cap - Direct Plan - Growth',
      fundHouse: 'HDFC Mutual Fund',
      canonicalFundHouse: 'HDFC Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      isActive: true
    },
    {
      schemeCode: '4',
      schemeName: 'SBI Bluechip - Direct Plan - Growth',
      fundHouse: 'SBI Mutual Fund',
      canonicalFundHouse: 'SBI Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      isActive: true
    },
    {
      schemeCode: '5',
      schemeName: 'HDFC Liquid Fund - Direct Plan - Growth',
      fundHouse: 'HDFC Mutual Fund',
      canonicalFundHouse: 'HDFC Mutual Fund',
      category: 'Debt',
      planType: 'Direct',
      optionType: 'Growth',
      isActive: true
    },
    {
      schemeCode: '6',
      schemeName: 'HDFC Top 100 - Regular Plan - Growth',
      fundHouse: 'HDFC Mutual Fund',
      canonicalFundHouse: 'HDFC Mutual Fund',
      category: 'Equity',
      planType: 'Regular',
      optionType: 'Growth',
      isActive: true
    },
    {
      schemeCode: '7',
      schemeName: 'XYZ ULIP Protection Plan',
      fundHouse: 'XYZ Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      isActive: true
    }
  ];

  const equityRes = matchAndRankSchemes({
    schemes: sampleSchemes,
    historiesByCode: new Map(),
    preferences: {
      monthlyInvestment: 5000,
      expectedReturnMin: 10,
      expectedReturnMax: 18,
      horizonYears: 10,
      riskAppetite: 'aggressive',
      category: 'equity',
      planType: 'Direct',
      optionType: 'Growth',
      maxPerAmc: 1
    }
  });

  const allEvaluatedCodes = [
    ...equityRes.buckets.strongMatches,
    ...equityRes.buckets.otherCompatible,
    ...equityRes.buckets.higherRiskAlternatives,
    ...equityRes.buckets.lowerRiskAlternatives
  ].map((i) => i.scheme.schemeCode);

  // Debt (#5), Regular (#6), and ULIP (#7) must NOT appear
  assert.ok(!allEvaluatedCodes.includes('5'));
  assert.ok(!allEvaluatedCodes.includes('6'));
  assert.ok(!allEvaluatedCodes.includes('7'));
  assert.equal(equityRes.excludedUnsuitableCount, 1);

  // Notice maxPerAmc: 1 limits HDFC to 1 in top priority before overflow
  const compatible = equityRes.buckets.strongMatches.length > 0
    ? equityRes.buckets.strongMatches
    : equityRes.buckets.otherCompatible;
  assert.equal(compatible[0].canonicalAmc === compatible[1].canonicalAmc, false);
});
