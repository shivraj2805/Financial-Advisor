const test = require('node:test');
const assert = require('node:assert/strict');

const { createNavSyncService } = require('../services/navSyncService');
const { createNavBackfillService } = require('../services/navBackfillService');
const { calculatePerformanceFromHistory } = require('../services/mutualFundPerformanceService');
const { simulateHistoricalSIP, computeXIRR } = require('../services/historicalSIPService');

function createInMemoryCollection(uniqueKeys = ['schemeCode']) {
  const docs = [];

  function findIndexByFilter(filter) {
    return docs.findIndex((d) =>
      uniqueKeys.every((k) => {
        const dv = d[k] instanceof Date ? d[k].getTime() : d[k];
        const fv = filter[k] instanceof Date ? filter[k].getTime() : filter[k];
        return dv === fv;
      })
    );
  }

  function matches(doc, filter = {}) {
    for (const [k, cond] of Object.entries(filter)) {
      const val = doc[k];
      if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
        if ('$in' in cond) {
          const inVals = cond.$in.map((v) => (v instanceof Date ? v.getTime() : v));
          const dv = val instanceof Date ? val.getTime() : val;
          if (!inVals.includes(dv)) return false;
        }
        if ('$ne' in cond && val === cond.$ne) return false;
      } else if (val !== cond) {
        return false;
      }
    }
    return true;
  }

  return {
    docs,
    find(filter = {}) {
      const filtered = docs.filter((d) => matches(d, filter));
      const chain = {
        sort() { return chain; },
        limit(n) { return createChain(filtered.slice(0, n)); },
        lean: async () => filtered.map((d) => ({ ...d }))
      };
      function createChain(arr) {
        return {
          sort() { return this; },
          limit(n) { return createChain(arr.slice(0, n)); },
          lean: async () => arr.map((d) => ({ ...d }))
        };
      }
      return chain;
    },
    findOne(filter = {}) {
      const filtered = docs.filter((d) => matches(d, filter));
      let sortObj = null;
      const chain = {
        sort(s) { sortObj = s; return chain; },
        lean: async () => {
          const copy = [...filtered];
          if (sortObj) {
            const [[k, dir]] = Object.entries(sortObj);
            copy.sort((a, b) => {
              const av = a[k] instanceof Date ? a[k].getTime() : a[k];
              const bv = b[k] instanceof Date ? b[k].getTime() : b[k];
              return (av > bv ? 1 : av < bv ? -1 : 0) * dir;
            });
          }
          return copy[0] ? { ...copy[0] } : null;
        },
        then: (res, rej) => Promise.resolve(filtered[0] || null).then(res, rej)
      };
      return chain;
    },
    async countDocuments(filter = {}) {
      return docs.filter((d) => matches(d, filter)).length;
    },
    async create(doc) {
      const stored = {
        ...doc,
        async save() {
          return this;
        }
      };
      docs.push(stored);
      return stored;
    },
    async bulkWrite(ops) {
      for (const op of ops) {
        const { filter, update, upsert } = op.updateOne;
        const idx = findIndexByFilter(filter);
        if (idx >= 0) {
          Object.assign(docs[idx], update.$set || {});
        } else if (upsert) {
          docs.push({
            ...filter,
            ...(update.$setOnInsert || {}),
            ...(update.$set || {}),
            previousSchemeNames: []
          });
        }
      }
      return { ok: 1 };
    }
  };
}

test('Coverage audit reports accurate 1Y, 3Y, 5Y, and 10Y historical NAV percentages', async () => {
  const SchemeModel = createInMemoryCollection(['schemeCode']);
  const NavHistoryModel = createInMemoryCollection(['schemeCode', 'navDate']);

  SchemeModel.docs.push(
    { schemeCode: '100001', schemeName: 'Fund 1 (5Y)', isActive: true },
    { schemeCode: '100002', schemeName: 'Fund 2 (1Y)', isActive: true },
    { schemeCode: '100003', schemeName: 'Fund 3 (1-day snapshot)', isActive: true },
    { schemeCode: '100004', schemeName: 'Fund 4 (no history)', isActive: true }
  );

  NavHistoryModel.docs.push(
    // 5Y+ span for 100001
    { schemeCode: '100001', navDate: new Date('2021-11-20T00:00:00.000Z'), nav: 50 },
    { schemeCode: '100001', navDate: new Date('2026-12-01T00:00:00.000Z'), nav: 100 },
    // 1Y span for 100002
    { schemeCode: '100002', navDate: new Date('2025-11-25T00:00:00.000Z'), nav: 80 },
    { schemeCode: '100002', navDate: new Date('2026-12-01T00:00:00.000Z'), nav: 92 },
    // Single snapshot for 100003
    { schemeCode: '100003', navDate: new Date('2026-12-01T00:00:00.000Z'), nav: 25 }
  );

  const backfillService = createNavBackfillService({ SchemeModel, NavHistoryModel });
  const coverage = await backfillService.getHistoricalNavCoverageReport();

  assert.equal(coverage.totalUniqueSchemes, 4);
  assert.equal(coverage.schemesWithHistory, 3);
  assert.equal(coverage.schemesWithMultiDayHistory, 2);
  assert.equal(coverage.totalHistoricalNavRecords, 5);
  assert.equal(coverage.earliestNavDate, '2021-11-20');
  assert.equal(coverage.latestNavDate, '2026-12-01');
  assert.equal(coverage.coverageCounts.with1YHistory, 2);
  assert.equal(coverage.coverageCounts.with3YHistory, 1);
  assert.equal(coverage.coverageCounts.with5YHistory, 1);
  assert.equal(coverage.coverageCounts.with10YHistory, 0);
  assert.equal(coverage.coveragePercentagesOfStoredSchemes.with1YHistoryPct, 50);
  assert.equal(coverage.coveragePercentagesOfStoredSchemes.with5YHistoryPct, 25);
});

test('Resumable batch backfill tracks failed/invalid codes, skips duplicates, and resumes after interruption', async () => {
  const SchemeModel = createInMemoryCollection(['schemeCode']);
  const NavHistoryModel = createInMemoryCollection(['schemeCode', 'navDate']);
  const SyncStatusModel = createInMemoryCollection(['jobName']);
  const BackfillJobModel = createInMemoryCollection(['jobKey']);

  SchemeModel.docs.push(
    {
      schemeCode: '119551',
      schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
      fundHouse: 'PPFAS Mutual Fund',
      planType: 'Direct',
      optionType: 'Growth',
      latestNAV: 86.45,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    },
    {
      schemeCode: '120503',
      schemeName: 'Axis Bluechip Fund - Direct Plan - Growth',
      fundHouse: 'Axis Mutual Fund',
      planType: 'Direct',
      optionType: 'Growth',
      latestNAV: 62.11,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    }
  );

  // Pre-existing newer NAV (2026-12-01) and duplicate 2025-12-01
  NavHistoryModel.docs.push({
    schemeCode: '119551',
    navDate: new Date('2025-12-01T00:00:00.000Z'),
    nav: 75.0
  });

  let failSecondSchemeOnce = true;
  const mockDataService = {
    providerName: 'mfnav.in',
    async getHistoricalNav(schemeCode) {
      if (schemeCode === '120503' && failSecondSchemeOnce) {
        failSecondSchemeOnce = false;
        throw new Error('Simulated interruption on 120503');
      }
      return {
        schemeCode,
        schemeName: `Scheme ${schemeCode}`,
        hasNext: false,
        invalidEntries: [],
        validEntries: [
          { schemeCode, nav: 75.0, navDate: '2025-12-01', dayChangePercentage: null }, // Duplicate for 119551
          { schemeCode, nav: 65.0, navDate: '2024-12-01', dayChangePercentage: null }  // Older than 2026-12-01
        ]
      };
    }
  };

  const navSyncService = createNavSyncService({
    dataService: mockDataService,
    SchemeModel,
    NavHistoryModel,
    SyncStatusModel
  });
  const backfillService = createNavBackfillService({
    dataService: mockDataService,
    navSyncService,
    SchemeModel,
    NavHistoryModel,
    BackfillJobModel
  });

  // Verify priority selection returns only verified DB schemes
  const selected = await backfillService.selectVerifiedPrioritySchemes({ limit: 10 });
  assert.deepEqual(selected.sort(), ['119551', '120503']);

  // First run: 'bad_code' invalid, '119551' succeeds, '120503' fails mid-batch
  const firstRun = await backfillService.runResumableBatchBackfill({
    schemeCodes: ['bad_code', '119551', '120503'],
    jobKey: 'test_job',
    delayBetweenPagesMs: 0,
    delayBetweenSchemesMs: 0
  });

  assert.equal(firstRun.status, 'completed_with_errors');
  assert.equal(firstRun.progress.completedCount, 1);
  assert.equal(firstRun.progress.failedCount, 2); // bad_code + 120503
  assert.equal(firstRun.progress.duplicateRecordsSkipped, 1);
  // Newer latestNAV (86.45 on 2026-12-01) was NOT overwritten by older backfilled 2024-12-01 NAV!
  assert.equal(SchemeModel.docs.find((s) => s.schemeCode === '119551').latestNAV, 86.45);

  // Resume interrupted job (after simulating re-queueing failed code 120503)
  BackfillJobModel.docs[0].pendingSchemeCodes = ['120503'];
  const resumed = await backfillService.runResumableBatchBackfill({
    jobKey: 'test_job',
    delayBetweenPagesMs: 0,
    delayBetweenSchemesMs: 0,
    resume: true
  });
  assert.ok(resumed.completedSchemeCodes.includes('120503'));
  assert.ok(resumed.completedSchemeCodes.includes('119551'));
});

test('Insufficient single-day NAV history returns explicit unavailability reasons without fabricating CAGR or Riskometer', () => {
  const perf = calculatePerformanceFromHistory(
    [{ schemeCode: '119551', navDate: new Date('2026-12-01T00:00:00.000Z'), nav: 86.45 }],
    { schemeCode: '119551', riskometer: null }
  );

  assert.equal(perf.status, 'insufficient_history');
  assert.equal(perf.returns.oneYearCAGR, null);
  assert.equal(perf.riskMetrics.annualizedVolatilityPct, null);
  assert.equal(perf.unavailableMetadata.riskometer.status, 'unavailable');
  assert.match(perf.availabilityReasons.oneYearCAGR, /Only 1 NAV record stored/i);
});

test('Historical SIP supports explicit sipDay convention and independent XIRR check', () => {
  const hist = [
    { schemeCode: '119551', navDate: new Date('2025-01-15T00:00:00.000Z'), nav: 100 },
    { schemeCode: '119551', navDate: new Date('2025-02-17T00:00:00.000Z'), nav: 125 }, // 15th/16th weekend -> 17th
    { schemeCode: '119551', navDate: new Date('2025-03-17T00:00:00.000Z'), nav: 100 },
    { schemeCode: '119551', navDate: new Date('2026-01-15T00:00:00.000Z'), nav: 150 }
  ];

  const sim = simulateHistoricalSIP({
    historyAsc: hist,
    schemeCode: '119551',
    monthlyAmount: 5000,
    startDate: '2025-01-01',
    endDate: '2026-01-15',
    contributionTiming: 'beginning',
    sipDay: 15
  });

  assert.equal(sim.available, true);
  assert.equal(sim.installments[0].scheduledDate, '2025-01-15');
  assert.equal(sim.installments[1].scheduledDate, '2025-02-15');
  assert.equal(sim.installments[1].navDate, '2025-02-17');

  // Verify invalid sipDay rejected
  assert.throws(
    () =>
      simulateHistoricalSIP({
        historyAsc: hist,
        schemeCode: '119551',
        monthlyAmount: 5000,
        startDate: '2025-01-01',
        endDate: '2026-01-15',
        sipDay: 31
      }),
    /sipDay must be an integer between 1 and 28/
  );

  // Independently verify 2-cashflow 2-year XIRR: -1000 on 2024-01-01, +1210 on 2026-01-01 (731 days) => ~10%
  const xirr = computeXIRR([
    { dateMs: new Date('2024-01-01T00:00:00.000Z').getTime(), amount: -1000 },
    { dateMs: new Date('2026-01-01T00:00:00.000Z').getTime(), amount: 1210 }
  ]);
  assert.ok(xirr >= 9.95 && xirr <= 10.05);
});
