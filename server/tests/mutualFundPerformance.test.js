const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculatePerformanceFromHistory,
  calculateCagrPctByDays
} = require('../services/mutualFundPerformanceService');
const { simulateHistoricalSIP } = require('../services/historicalSIPService');
const {
  countEstimatedMissingBusinessDays,
  createNavBackfillService
} = require('../services/navBackfillService');

function buildDailySeries({ startIso, years = 5, annualRate = 0.12, startNav = 100 }) {
  const rows = [];
  const start = new Date(`${startIso}T00:00:00.000Z`);
  const totalDays = Math.round(years * 365.25);

  for (let d = 0; d <= totalDays; d += 1) {
    const dt = new Date(start.getTime() + d * 24 * 60 * 60 * 1000);
    const dow = dt.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const nav = Number((startNav * Math.pow(1 + annualRate, d / 365.25)).toFixed(6));
    rows.push({ schemeCode: '119551', navDate: dt, nav });
  }
  return rows;
}

test('calculateCagrPctByDays and calculatePerformanceFromHistory compute accurate 1Y/3Y/5Y CAGR and distinguish 0% vs null', () => {
  // Single NAV snapshot must return null metrics, never 0% returns
  const singleRes = calculatePerformanceFromHistory([
    { schemeCode: '119551', navDate: new Date('2026-12-01T00:00:00.000Z'), nav: 100 }
  ]);
  assert.equal(singleRes.status, 'insufficient_history');
  assert.equal(singleRes.returns.oneYearCAGR, null);
  assert.equal(singleRes.returns.threeYearsCAGR, null);
  assert.equal(singleRes.returns.fiveYearsCAGR, null);
  assert.equal(singleRes.riskMetrics.annualizedVolatilityPct, null);
  assert.equal(singleRes.riskMetrics.maxDrawdownPct, null);

  // Exact 12% constant annualized growth over 5+ years
  const growthSeries = buildDailySeries({ startIso: '2020-01-01', years: 5.5, annualRate: 0.12 });
  const perf = calculatePerformanceFromHistory(growthSeries, { schemeCode: '119551' });

  assert.equal(perf.status, 'computed');
  assert.ok(Math.abs(perf.returns.oneYearCAGR - 12) <= 0.25);
  assert.ok(Math.abs(perf.returns.threeYearsCAGR - 12) <= 0.25);
  assert.ok(Math.abs(perf.returns.fiveYearsCAGR - 12) <= 0.25);
  assert.equal(perf.riskMetrics.maxDrawdownPct, 0);

  // Genuine 0% return (flat NAV = 100 over 2 years) must return 0, not null
  const flatSeries = buildDailySeries({ startIso: '2024-01-01', years: 2, annualRate: 0 });
  const flatPerf = calculatePerformanceFromHistory(flatSeries, { schemeCode: '119551' });
  assert.equal(flatPerf.returns.oneYearCAGR, 0);
  assert.equal(flatPerf.riskMetrics.annualizedVolatilityPct, 0);
  assert.equal(calculateCagrPctByDays(100, 121, 730.5), 10);
});

test('calculatePerformanceFromHistory computes true max drawdown and annualized volatility', () => {
  const base = new Date('2026-01-01T00:00:00.000Z').getTime();
  const rows = [];
  // 40 daily observations oscillating +/- 2% with a clean 25% peak-to-trough drop in the middle
  for (let i = 0; i < 40; i += 1) {
    let nav = 100 + (i % 2 === 0 ? 2 : -2);
    if (i === 10) nav = 120; // peak
    if (i === 20) nav = 90;  // trough: -25% drawdown from 120
    rows.push({
      schemeCode: '119551',
      navDate: new Date(base + i * 24 * 60 * 60 * 1000),
      nav
    });
  }

  const res = calculatePerformanceFromHistory(rows, { schemeCode: '119551' });
  assert.equal(res.riskMetrics.maxDrawdownPct, -25);
  assert.ok(res.riskMetrics.annualizedVolatilityPct > 0);
});

test('simulateHistoricalSIP computes deterministic units and annualized SIP XIRR', () => {
  const growthSeries = buildDailySeries({ startIso: '2023-01-01', years: 3, annualRate: 0.15 });
  const sim = simulateHistoricalSIP({
    historyAsc: growthSeries,
    schemeCode: '119551',
    monthlyAmount: 5000,
    startDate: '2023-02-01',
    endDate: '2025-12-01',
    contributionTiming: 'beginning'
  });

  assert.equal(sim.available, true);
  assert.ok(sim.summary.installmentsExecuted >= 30);
  assert.ok(sim.summary.totalInvested > 150000);
  assert.ok(sim.summary.finalCorpus > sim.summary.totalInvested);
  assert.ok(Math.abs(sim.summary.xirrPct - 15) <= 1.0);
});

test('countEstimatedMissingBusinessDays detects prolonged NAV history gaps without flagging weekends', () => {
  const day = 24 * 60 * 60 * 1000;
  const mon1 = new Date('2026-11-02T00:00:00.000Z').getTime();
  const fri1 = mon1 + 4 * day;
  const mon2 = mon1 + 7 * day; // normal 3-day weekend gap -> 0 missing
  const twoWeeksLater = mon2 + 14 * day; // genuine missing data gap

  assert.equal(countEstimatedMissingBusinessDays([mon1, fri1, mon2]), 0);
  assert.ok(countEstimatedMissingBusinessDays([mon1, mon2, twoWeeksLater]) > 0);
});

test('runResumableBatchBackfill supports incremental date windowing and updates per-scheme historyCoverage', async () => {
  const schemeStore = new Map([
    [
      '122639',
      {
        schemeCode: '122639',
        schemeName: 'PPFAS Flexi Cap - Direct - Growth',
        fundHouse: 'PPFAS Mutual Fund',
        isActive: true,
        historyCoverage: {
          observationsCount: 100,
          firstNAVDate: new Date('2025-01-01T00:00:00.000Z'),
          latestNAVDate: new Date('2026-11-30T00:00:00.000Z'),
          lastBackfillStatus: 'complete'
        }
      }
    ]
  ]);
  const historyRows = [
    { schemeCode: '122639', navDate: new Date('2025-01-01T00:00:00.000Z'), nav: 70 },
    { schemeCode: '122639', navDate: new Date('2026-11-30T00:00:00.000Z'), nav: 86 }
  ];
  let requestedStartDate = null;

  const BackfillJobModel = {
    async create(doc) {
      return {
        ...doc,
        async save() {
          return this;
        }
      };
    }
  };

  const backfillService = createNavBackfillService({
    dataService: {
      providerName: 'mfnav.in',
      async getHistoricalNav(code, opts) {
        requestedStartDate = opts.startDate;
        return {
          schemeCode: code,
          page: 1,
          totalPages: 1,
          hasNext: false,
          invalidEntries: [],
          validEntries: [
            { schemeCode: code, nav: 86.45, navDate: '2026-12-01', source: 'mfnav.in' }
          ]
        };
      }
    },
    navSyncService: {
      async upsertNormalizedRecords(records) {
        for (const r of records) {
          historyRows.push({
            schemeCode: r.schemeCode,
            navDate: new Date(`${r.navDate}T00:00:00.000Z`),
            nav: r.nav
          });
        }
        return { navRecordsInserted: records.length, navRecordsUpdated: 0, duplicateRecordsSkipped: 0 };
      }
    },
    SchemeModel: {
      findOne(filter) {
        return {
          async lean() {
            const s = schemeStore.get(filter.schemeCode);
            return s ? { ...s } : null;
          }
        };
      },
      async updateOne(filter, update) {
        const s = schemeStore.get(filter.schemeCode);
        if (s) Object.assign(s, update.$set || {});
      }
    },
    NavHistoryModel: {
      find(filter) {
        return {
          sort() {
            return this;
          },
          async lean() {
            return historyRows.filter((h) => h.schemeCode === filter.schemeCode);
          }
        };
      }
    },
    BackfillJobModel
  });

  const job = await backfillService.runResumableBatchBackfill({
    schemeCodes: ['122639'],
    jobKey: 'inc_test',
    delayBetweenPagesMs: 0,
    delayBetweenSchemesMs: 0
  });

  assert.equal(requestedStartDate, '2026-12-01');
  assert.equal(job.status, 'completed');
  assert.equal(schemeStore.get('122639').historyCoverage.observationsCount, 3);
  assert.equal(schemeStore.get('122639').historyCoverage.has1YHistory, true);
  assert.equal(schemeStore.get('122639').historyCoverage.lastBackfillStatus, 'complete');
});
