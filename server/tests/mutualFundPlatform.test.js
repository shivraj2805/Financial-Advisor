const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const {
  calculatePerformanceFromHistory,
  calculateCagrPctByDays
} = require('../services/mutualFundPerformanceService');
const {
  simulateHistoricalSIP,
  computePresetHistoricalSIPs,
  computeXIRR
} = require('../services/historicalSIPService');
const {
  matchAndRankSchemes,
  DEFAULT_MATCHING_WEIGHTS
} = require('../services/fundMatchingService');
const { compareMutualFundSchemes } = require('../services/fundComparisonService');
const {
  createAiFundExplanationService,
  checkDataFreshness
} = require('../services/aiFundExplanationService');
const MutualFundWatchlist = require('../models/MutualFundWatchlist');
const { createMutualFundController } = require('../controllers/mutualFundController');

function mkHistory(points) {
  return points.map(([isoDate, nav]) => ({
    schemeCode: '119551',
    navDate: new Date(`${isoDate}T00:00:00.000Z`),
    nav,
    source: 'mfnav.in'
  }));
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

test('Historical CAGR matches exact formula and returns null when insufficient history exists', () => {
  // Exact 365.25 days doubling from 100 to 200 => 100.00% CAGR
  const cagrDouble = calculateCagrPctByDays(100, 200, 365.25);
  assert.equal(cagrDouble, 100);

  // 3 years (1095.75 days) from 100 to 133.1 => ~10.00% CAGR
  const cagr3Y = calculateCagrPctByDays(100, 133.1, 3 * 365.25);
  assert.equal(cagr3Y, 10);

  const hist = mkHistory([
    ['2023-12-01', 100],
    ['2024-12-01', 110],
    ['2025-12-01', 121],
    ['2026-12-01', 133.1]
  ]);

  const perf = calculatePerformanceFromHistory(hist, { schemeCode: '119551' });
  assert.ok(Math.abs(perf.returns.oneYearCAGR - 10) <= 0.02);
  assert.equal(perf.returns.threeYearsCAGR, 10);
  assert.equal(perf.returns.fiveYearsCAGR, null);
  assert.equal(perf.returns.tenYearsCAGR, null);
});

test('Volatility, Standard Deviation, Max Drawdown, and Benchmark Comparison', () => {
  // Generate 45 daily NAVs with a known drawdown from 120 down to 90 (-25%) and recovery to 115
  const points = [];
  const startMs = new Date('2026-10-01T00:00:00.000Z').getTime();
  for (let i = 0; i < 45; i++) {
    const iso = new Date(startMs + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let nav = 100 + i * 0.5;
    if (i === 20) nav = 120;
    if (i === 25) nav = 90; // -25% drawdown from peak 120
    if (i > 25) nav = 90 + (i - 25);
    points.push([iso, Number(nav.toFixed(2))]);
  }

  const hist = mkHistory(points);
  const benchHist = mkHistory(
    points.map(([iso], idx) => [iso, Number((100 + idx * 0.25).toFixed(2))])
  );

  const perfNoBench = calculatePerformanceFromHistory(hist, {
    schemeCode: '119551',
    benchmark: 'NIFTY 500 TRI'
  });
  assert.ok(perfNoBench.riskMetrics.dailyStdDevPct > 0);
  assert.ok(perfNoBench.riskMetrics.annualizedVolatilityPct > 0);
  assert.equal(perfNoBench.riskMetrics.maxDrawdownPct, -25);
  assert.equal(perfNoBench.benchmarkComparison.available, false);
  assert.equal(perfNoBench.benchmarkComparison.status, 'unavailable');

  const perfWithBench = calculatePerformanceFromHistory(
    hist,
    { schemeCode: '119551', benchmark: 'NIFTY 500 TRI' },
    benchHist
  );
  assert.equal(perfWithBench.benchmarkComparison.available, true);
  assert.equal(perfWithBench.benchmarkComparison.status, 'computed');
});

test('Historical SIP monthly unit allocation, holiday NAV shifting, and XIRR calculation', () => {
  // Note: 2025-02-01 is missing (e.g. weekend/holiday) -> should allocate on 2025-02-03!
  const hist = mkHistory([
    ['2025-01-01', 100],
    ['2025-02-03', 125], // Holiday shift from 2025-02-01
    ['2025-03-01', 100],
    ['2025-04-01', 150]
  ]);

  const sim = simulateHistoricalSIP({
    historyAsc: hist,
    schemeCode: '119551',
    monthlyAmount: 10000,
    startDate: '2025-01-01',
    endDate: '2025-04-01',
    contributionTiming: 'beginning'
  });

  assert.equal(sim.available, true);
  assert.equal(sim.summary.installmentsExecuted, 4);
  assert.equal(sim.installments[1].scheduledDate, '2025-02-01');
  assert.equal(sim.installments[1].navDate, '2025-02-03');
  // Units: 10000/100 + 10000/125 + 10000/100 + 10000/150 = 100 + 80 + 100 + 66.666667 = 346.666667
  assert.equal(sim.summary.totalUnits, 346.666667);
  assert.equal(sim.summary.totalInvested, 40000);
  assert.equal(sim.summary.finalCorpus, 52000);
  assert.ok(sim.summary.xirrPct !== null && sim.summary.xirrPct > 0);

  // Independently verify XIRR solver with an exact 1-year doubling cashflow:
  // Invest -1000 on 2025-01-01, receive +2000 on 2026-01-01 (365 days) => XIRR = 100.00%
  const exactXirr = computeXIRR([
    { dateMs: new Date('2025-01-01T00:00:00.000Z').getTime(), amount: -1000 },
    { dateMs: new Date('2026-01-01T00:00:00.000Z').getTime(), amount: 2000 }
  ]);
  assert.equal(exactXirr, 100);

  // Preset periods only unlock when sufficient history exists
  const presets = computePresetHistoricalSIPs({
    historyAsc: hist,
    schemeCode: '119551',
    monthlyAmount: 5000
  });
  assert.equal(presets.find((p) => p.period === '1Y').available, false);
  assert.equal(presets.find((p) => p.period === '5Y').available, false);
});

test('Matching score prioritizes risk compatibility over high historical returns and handles expense ratio', () => {
  assert.equal(
    Object.values(DEFAULT_MATCHING_WEIGHTS).reduce((a, b) => a + b, 0),
    100
  );

  const lowRiskDebt = {
    schemeCode: '100001',
    schemeName: 'Safe Liquid Debt Fund - Direct Plan - Growth',
    category: 'Debt',
    subCategory: 'Liquid',
    planType: 'Direct',
    optionType: 'Growth',
    riskometer: 'Low',
    expenseRatio: 0.2,
    isActive: true
  };

  const highRiskSmallCap = {
    schemeCode: '100002',
    schemeName: 'High Beta Small Cap Equity Fund - Direct Plan - Growth',
    category: 'Equity',
    subCategory: 'Small Cap',
    planType: 'Direct',
    optionType: 'Growth',
    riskometer: 'Very High',
    expenseRatio: 0.6,
    isActive: true
  };

  const historiesByCode = new Map([
    [
      '100001',
      mkHistory([
        ['2024-12-01', 100],
        ['2025-12-01', 107],
        ['2026-12-01', 114.5]
      ])
    ],
    [
      '100002',
      mkHistory([
        ['2024-12-01', 100],
        ['2025-12-01', 135],
        ['2026-12-01', 180]
      ])
    ]
  ]);

  const result = matchAndRankSchemes({
    schemes: [highRiskSmallCap, lowRiskDebt],
    historiesByCode,
    preferences: {
      monthlyInvestment: 5000,
      horizonYears: 2,
      expectedReturnMin: 6,
      expectedReturnMax: 12,
      riskAppetite: 'conservative',
      category: 'all',
      planType: 'Direct'
    }
  });

  // High-risk scheme MUST NOT appear in strongMatches or outrank compatible low-risk scheme
  assert.equal(
    result.buckets.strongMatches.some((m) => m.scheme.schemeCode === '100002'),
    false
  );
  assert.equal(result.buckets.higherRiskAlternatives.length, 1);
  assert.equal(result.buckets.higherRiskAlternatives[0].scheme.schemeCode, '100002');
  assert.ok(result.buckets.strongMatches[0].matchingScore > result.buckets.higherRiskAlternatives[0].matchingScore);
});

test('Comparison engine uses consistent overlapping period and enforces 2-5 scheme limits', () => {
  assert.throws(
    () => compareMutualFundSchemes({ schemes: [{ schemeCode: '100001' }] }),
    /at least 2/i
  );
  assert.throws(
    () =>
      compareMutualFundSchemes({
        schemes: [1, 2, 3, 4, 5, 6].map((n) => ({ schemeCode: String(100000 + n) }))
      }),
    /up to 5/i
  );

  const schemes = [
    { schemeCode: '100001', schemeName: 'Fund A - Direct - Growth', latestNAV: 120 },
    { schemeCode: '100002', schemeName: 'Fund B - Direct - Growth', latestNAV: 130 }
  ];
  const historiesByCode = new Map([
    [
      '100001',
      mkHistory([
        ['2024-01-01', 90], // Earlier than Fund B
        ['2025-01-01', 100],
        ['2026-01-01', 120]
      ])
    ],
    [
      '100002',
      mkHistory([
        ['2025-01-01', 100],
        ['2026-01-01', 130]
      ])
    ]
  ]);

  const cmp = compareMutualFundSchemes({ schemes, historiesByCode, monthlySipAmount: 5000 });
  assert.equal(cmp.observationWindow.commonStartDate, '2025-01-01');
  assert.equal(cmp.observationWindow.commonEndDate, '2026-01-01');
  assert.ok(Math.abs(cmp.schemes[0].returns.oneYearCAGR - 20) <= 0.02);
  assert.ok(Math.abs(cmp.schemes[1].returns.oneYearCAGR - 30) <= 0.02);
});

test('Watchlist authorization enforces user isolation and unique index', async () => {
  const idx = MutualFundWatchlist.schema.indexes();
  assert.ok(
    idx.some(([fields, opts]) => fields.userId === 1 && fields.schemeCode === 1 && opts?.unique)
  );

  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();

  const watchlistDocs = [{ userId: userA, schemeCode: '119551', notes: 'Long term' }];
  const MockWatchlistModel = {
    find(filter) {
      const items = watchlistDocs.filter((d) => d.userId.toString() === filter.userId.toString());
      return {
        sort: () => ({ lean: async () => items })
      };
    },
    async findOneAndDelete(filter) {
      const i = watchlistDocs.findIndex(
        (d) => d.userId.toString() === filter.userId.toString() && d.schemeCode === filter.schemeCode
      );
      if (i === -1) return null;
      return watchlistDocs.splice(i, 1)[0];
    }
  };

  const controller = createMutualFundController({ WatchlistModel: MockWatchlistModel });

  // Unauthenticated blocked
  const unauthRes = createMockRes();
  await controller.getWatchlist({ user: null }, unauthRes);
  assert.equal(unauthRes.statusCode, 401);

  // User B cannot see or delete User A's watchlist item
  const listBRes = createMockRes();
  await controller.getWatchlist({ user: { _id: userB } }, listBRes);
  assert.equal(listBRes.statusCode, 200);
  assert.equal(listBRes.body.data.length, 0);

  const delBRes = createMockRes();
  await controller.removeFromWatchlist(
    { user: { _id: userB }, params: { schemeCode: '119551' } },
    delBRes
  );
  assert.equal(delBRes.statusCode, 404);
  assert.equal(watchlistDocs.length, 1);
});

test('Gemini AI safeguards, stale data detection, and invalid API input validation', async () => {
  const staleCheck = checkDataFreshness('2025-01-01T00:00:00.000Z');
  assert.equal(staleCheck.isStale, true);

  let capturedPrompt = '';
  const aiService = createAiFundExplanationService({
    gemini: async (prompt) => {
      capturedPrompt = prompt;
      return 'Educational explanation';
    }
  });

  const result = await aiService.explainFund({
    question: 'Explain its historical returns and risks',
    primaryContext: {
      scheme: {
        schemeCode: '119551',
        schemeName: 'Test Fund - Direct - Growth',
        latestNAV: 86.45,
        latestNAVDate: '2025-01-01T00:00:00.000Z',
        expenseRatio: null,
        riskometer: null
      },
      performance: {
        observationsCount: 10,
        returns: { oneYearCAGR: null },
        riskMetrics: { annualizedVolatilityPct: null, maxDrawdownPct: -12 }
      }
    }
  });

  assert.equal(result.dataFreshness.isStale, true);
  assert.ok(capturedPrompt.includes('NEVER invent'));
  assert.ok(capturedPrompt.includes('STALE DATA'));
  assert.ok(capturedPrompt.includes('Unavailable'));

  // Controller invalid API input checks
  const controller = createMutualFundController();
  const badCodeRes = createMockRes();
  await controller.getMutualFundByCode({ params: { schemeCode: 'abc' } }, badCodeRes);
  assert.equal(badCodeRes.statusCode, 400);

  const badFilterRes = createMockRes();
  await controller.listMutualFunds({ query: { planType: 'InvalidPlan' } }, badFilterRes);
  assert.equal(badFilterRes.statusCode, 400);

  const badSipRes = createMockRes();
  await controller.simulateSchemeHistoricalSip(
    { body: { schemeCode: '119551', monthlyAmount: 10 } },
    badSipRes
  );
  assert.equal(badSipRes.statusCode, 400);
});
