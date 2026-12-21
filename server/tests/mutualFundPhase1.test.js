const test = require('node:test');
const assert = require('node:assert/strict');

const MutualFundScheme = require('../models/MutualFundScheme');
const FundNAVHistory = require('../models/FundNAVHistory');
const NavSyncStatus = require('../models/NavSyncStatus');

const {
  createMutualFundDataService,
  validateAndNormalizeNavRow,
  parseAmfiNavText
} = require('../services/mutualFundDataService');
const { createNavSyncService } = require('../services/navSyncService');
const { calculatePerformanceFromHistory } = require('../services/mutualFundPerformanceService');
const { createMutualFundController } = require('../controllers/mutualFundController');

function createQueryChain(items) {
  let result = [...items];
  const chain = {
    sort(sortObj = {}) {
      const entries = Object.entries(sortObj);
      result.sort((a, b) => {
        for (const [key, dir] of entries) {
          const av = a[key] instanceof Date ? a[key].getTime() : a[key];
          const bv = b[key] instanceof Date ? b[key].getTime() : b[key];
          if (av === bv) continue;
          if (av === null || av === undefined) return 1;
          if (bv === null || bv === undefined) return -1;
          return (av > bv ? 1 : -1) * dir;
        }
        return 0;
      });
      return chain;
    },
    skip(n = 0) {
      result = result.slice(n);
      return chain;
    },
    limit(n) {
      if (typeof n === 'number') {
        result = result.slice(0, n);
      }
      return chain;
    },
    lean() {
      return Promise.resolve(result.map((item) => ({ ...item })));
    },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    }
  };
  return chain;
}

function matchesFilter(doc, filter = {}) {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$and' && Array.isArray(cond)) {
      if (!cond.every((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === '$or' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    const val = doc[key];
    if (cond instanceof RegExp) {
      if (!cond.test(String(val ?? ''))) return false;
    } else if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('$in' in cond) {
        const inVals = cond.$in.map((v) => (v instanceof Date ? v.getTime() : v));
        const dv = val instanceof Date ? val.getTime() : val;
        if (!inVals.includes(dv)) return false;
      }
      if ('$ne' in cond && val === cond.$ne) return false;
      if ('$lt' in cond) {
        if (val === null || val === undefined) return false;
        const vMs = val instanceof Date ? val.getTime() : new Date(val).getTime();
        const cMs = cond.$lt instanceof Date ? cond.$lt.getTime() : new Date(cond.$lt).getTime();
        if (!(vMs < cMs)) return false;
      }
      if ('$gte' in cond) {
        const vMs = val instanceof Date ? val.getTime() : new Date(val).getTime();
        const cMs = cond.$gte instanceof Date ? cond.$gte.getTime() : new Date(cond.$gte).getTime();
        if (!(vMs >= cMs)) return false;
      }
      if ('$lte' in cond) {
        const vMs = val instanceof Date ? val.getTime() : new Date(val).getTime();
        const cMs = cond.$lte instanceof Date ? cond.$lte.getTime() : new Date(cond.$lte).getTime();
        if (!(vMs <= cMs)) return false;
      }
    } else {
      if (val !== cond) return false;
    }
  }
  return true;
}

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

  return {
    docs,
    find(filter = {}) {
      return createQueryChain(docs.filter((d) => matchesFilter(d, filter)));
    },
    findOne(filter = {}) {
      const filtered = docs.filter((d) => matchesFilter(d, filter));
      let sortObj = null;
      const chain = {
        sort(s) {
          sortObj = s;
          return chain;
        },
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
        then: (resolve, reject) => Promise.resolve(filtered[0] || null).then(resolve, reject)
      };
      return chain;
    },
    async countDocuments(filter = {}) {
      return docs.filter((d) => matchesFilter(d, filter)).length;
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
    async updateOne(filter, update) {
      const idx = findIndexByFilter(filter);
      if (idx >= 0) {
        Object.assign(docs[idx], update.$set || {});
        return { modifiedCount: 1 };
      }
      return { modifiedCount: 0 };
    },
    async updateMany(filter, update) {
      let modifiedCount = 0;
      for (const d of docs) {
        if (matchesFilter(d, filter)) {
          Object.assign(d, update.$set || {});
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    },
    async bulkWrite(ops) {
      for (const op of ops) {
        const { filter, update, upsert } = op.updateOne;
        const idx = findIndexByFilter(filter);
        if (idx >= 0) {
          Object.assign(docs[idx], update.$set || {});
          if (update.$push) {
            for (const [arrKey, pushVal] of Object.entries(update.$push)) {
              docs[idx][arrKey] = [...(docs[idx][arrKey] || []), pushVal];
            }
          }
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

test('1 & 2. Fetch latest NAV date and paginated NAV data from provider', async () => {
  const calls = [];
  const dataService = createMutualFundDataService({
    baseUrl: 'https://mfnav.test',
    rateLimitPerMin: 0,
    httpClient: {
      async get(url, config) {
        calls.push({ url, params: config?.params });
        if (url.endsWith('/api/date/latest')) {
          return { data: { latest_nav_date: '2026-12-01' } };
        }
        if (url.endsWith('/api/date/2026-12-01')) {
          const page = config.params.page;
          if (page === 1) {
            return {
              data: {
                page: 1,
                total_pages: 2,
                total: 2,
                results: [
                  {
                    scheme_code: 119551,
                    scheme_name: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
                    fund_house: 'PPFAS Mutual Fund',
                    isin: 'INF879O01027',
                    category: 'Equity',
                    sub_category: 'Flexi Cap Fund',
                    nav: '86.4512',
                    day_change_pct: 0.42
                  }
                ]
              }
            };
          }
          return {
            data: {
              page: 2,
              total_pages: 2,
              total: 2,
              results: [
                {
                  scheme_code: 120503,
                  scheme_name: 'Axis Bluechip Fund - Regular Plan - Growth',
                  fund_house: 'Axis Mutual Fund',
                  isin: 'INF846K01164',
                  category: 'Equity',
                  sub_category: 'Large Cap Fund',
                  nav: '62.1100',
                  day_change_pct: -0.15
                }
              ]
            }
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      }
    }
  });

  const latest = await dataService.getLatestNavDate();
  assert.equal(latest.latestNavDate, '2026-12-01');

  const allNavs = await dataService.fetchAllNavsForDate('2026-12-01', { pageSize: 1 });
  assert.equal(allNavs.pagesFetched, 2);
  assert.equal(allNavs.incompletePagination, false);
  assert.equal(allNavs.validRecords.length, 2);
  assert.equal(allNavs.validRecords[0].planType, 'Direct');
  assert.equal(allNavs.validRecords[1].planType, 'Regular');
});

test('3, 4, 5, 6 & 9. Store scheme metadata & NAV history, handle duplicates, name changes, missing dates, and invalid NAVs', async () => {
  const SchemeModel = createInMemoryCollection(['schemeCode']);
  const NavHistoryModel = createInMemoryCollection(['schemeCode', 'navDate']);
  const SyncStatusModel = createInMemoryCollection(['jobName']);

  // Seed an older scheme that stops publishing NAVs (>30 days stale)
  SchemeModel.docs.push({
    schemeCode: '999001',
    schemeName: 'Old Inactive Scheme - Regular Plan - Growth',
    latestNAV: 42.5,
    latestNAVDate: new Date('2026-10-01T00:00:00.000Z'),
    isActive: true,
    previousSchemeNames: []
  });

  // Seed scheme that will undergo a name change
  SchemeModel.docs.push({
    schemeCode: '119551',
    schemeName: 'PPFAS Long Term Equity Fund - Direct Plan - Growth',
    latestNAV: 85.0,
    latestNAVDate: new Date('2026-11-30T00:00:00.000Z'),
    isActive: true,
    previousSchemeNames: []
  });

  const mockDataService = {
    providerName: 'mfnav.in',
    async getLatestNavDate() {
      return { latestNavDate: '2026-12-01' };
    },
    async fetchAllNavsForDate() {
      const rows = [
        {
          scheme_code: '119551',
          scheme_name: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
          fund_house: 'PPFAS Mutual Fund',
          isin: 'INF879O01027',
          category: 'Equity',
          sub_category: 'Flexi Cap',
          nav: '86.45',
          day_change_pct: 1.7
        },
        // Duplicate of 119551 in same batch
        {
          scheme_code: '119551',
          scheme_name: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
          fund_house: 'PPFAS Mutual Fund',
          isin: 'INF879O01027',
          category: 'Equity',
          sub_category: 'Flexi Cap',
          nav: '86.45',
          day_change_pct: 1.7
        }
      ];

      const invalidCandidates = [
        { scheme_code: '120001', scheme_name: 'Bad Zero NAV Fund', nav: 0 },
        { scheme_code: '120002', scheme_name: 'Bad NA NAV Fund', nav: 'N.A.' },
        { scheme_code: '120003', scheme_name: 'Bad Negative NAV Fund', nav: -12.5 }
      ];

      const validRecords = [];
      const invalidRecords = [];
      for (const r of [...rows, ...invalidCandidates]) {
        const v = validateAndNormalizeNavRow(r, '2026-12-01');
        if (v.valid) validRecords.push(v.record);
        else invalidRecords.push({ row: r, reason: v.reason });
      }

      return {
        navDate: '2026-12-01',
        pagesFetched: 1,
        expectedTotal: 5,
        totalReceived: 5,
        incompletePagination: false,
        validRecords,
        invalidRecords
      };
    }
  };

  const syncService = createNavSyncService({
    dataService: mockDataService,
    SchemeModel,
    NavHistoryModel,
    SyncStatusModel
  });

  const firstRun = await syncService.syncLatestNavData();
  assert.equal(firstRun.skipped, false);
  assert.equal(firstRun.status, 'success');
  assert.equal(firstRun.stats.totalSchemesSynced, 1);
  assert.equal(firstRun.stats.failedRecords, 3);
  assert.equal(firstRun.stats.duplicateRecordsSkipped, 1);
  assert.equal(firstRun.stats.inactiveMarkedCount, 1);

  // Verify name change recorded
  const updatedScheme = SchemeModel.docs.find((s) => s.schemeCode === '119551');
  assert.equal(updatedScheme.previousSchemeNames.length, 1);
  assert.equal(
    updatedScheme.previousSchemeNames[0].name,
    'PPFAS Long Term Equity Fund - Direct Plan - Growth'
  );

  // Verify missing-on-latest-date scheme kept its original NAV (never set to 0!)
  const staleScheme = SchemeModel.docs.find((s) => s.schemeCode === '999001');
  assert.equal(staleScheme.isActive, false);
  assert.equal(staleScheme.latestNAV, 42.5);

  // Verify unique NAV history stored
  assert.equal(NavHistoryModel.docs.length, 1);
  assert.equal(NavHistoryModel.docs[0].nav, 86.45);

  // Duplicate synchronization on same date skips cleanly
  const secondRun = await syncService.syncLatestNavData();
  assert.equal(secondRun.skipped, true);
  assert.equal(secondRun.reason, 'already_up_to_date');

  // Force re-sync detects duplicate history entry and does not insert duplicate doc
  const forcedRun = await syncService.syncLatestNavData({ force: true });
  assert.equal(forcedRun.stats.totalNavRecordsUpserted, 0);
  assert.equal(NavHistoryModel.docs.length, 1);
});

test('7 & 8. Handles API timeout and API unavailable errors cleanly', async () => {
  const timeoutService = createMutualFundDataService({
    baseUrl: 'https://mfnav.test',
    timeoutMs: 100,
    maxRetries: 1,
    rateLimitPerMin: 0,
    httpClient: {
      async get() {
        const err = new Error('timeout of 100ms exceeded');
        err.code = 'ECONNABORTED';
        throw err;
      }
    }
  });

  await assert.rejects(
    () => timeoutService.getLatestNavDate(),
    /timed out after 100ms/i
  );

  const unavailableService = createMutualFundDataService({
    baseUrl: 'https://mfnav.test',
    maxRetries: 1,
    rateLimitPerMin: 0,
    httpClient: {
      async get() {
        const err = new Error('Service Unavailable');
        err.response = { status: 503 };
        throw err;
      }
    }
  });

  await assert.rejects(
    () => unavailableService.getLatestNavDate(),
    /HTTP 503/i
  );
});

test('10, 11 & 12. Search, category/planType filters, historical NAV retrieval, and self-computed performance', async () => {
  const SchemeModel = createInMemoryCollection(['schemeCode']);
  const NavHistoryModel = createInMemoryCollection(['schemeCode', 'navDate']);
  const SyncStatusModel = createInMemoryCollection(['jobName']);

  SchemeModel.docs.push(
    {
      schemeCode: '119551',
      schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
      fundHouse: 'PPFAS Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      latestNAV: 120,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    },
    {
      schemeCode: '119552',
      schemeName: 'Parag Parikh Flexi Cap Fund - Regular Plan - Growth',
      fundHouse: 'PPFAS Mutual Fund',
      category: 'Equity',
      planType: 'Regular',
      latestNAV: 112,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    },
    {
      schemeCode: '118989',
      schemeName: 'HDFC Liquid Fund - Direct Plan - Growth',
      fundHouse: 'HDFC Mutual Fund',
      category: 'Debt',
      planType: 'Direct',
      latestNAV: 4800,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    }
  );

  NavHistoryModel.docs.push(
    { schemeCode: '119551', navDate: new Date('2025-12-01T00:00:00.000Z'), nav: 100, source: 'mfnav.in' },
    { schemeCode: '119551', navDate: new Date('2026-06-01T00:00:00.000Z'), nav: 110, source: 'mfnav.in' },
    { schemeCode: '119551', navDate: new Date('2026-12-01T00:00:00.000Z'), nav: 120, source: 'mfnav.in' }
  );

  const syncService = createNavSyncService({ SchemeModel, NavHistoryModel, SyncStatusModel });
  const controller = createMutualFundController({ SchemeModel, NavHistoryModel, navSyncService: syncService });

  // Search
  const searchRes = createMockRes();
  await controller.searchMutualFunds({ query: { q: 'Parag' } }, searchRes);
  assert.equal(searchRes.statusCode, 200);
  assert.equal(searchRes.body.data.length, 2);

  // Filter by category + verified Direct planType
  const filterRes = createMockRes();
  await controller.listMutualFunds(
    { query: { category: 'Equity', planType: 'Direct' } },
    filterRes
  );
  assert.equal(filterRes.statusCode, 200);
  assert.equal(filterRes.body.data.length, 1);
  assert.equal(filterRes.body.data[0].schemeCode, '119551');
  assert.equal(filterRes.body.data[0].unavailableMetadata.aum.status, 'unavailable');
  assert.equal(filterRes.body.data[0].unavailableMetadata.aum.value, null);

  // Historical NAV retrieval
  const historyRes = createMockRes();
  await controller.getSchemeNavHistory(
    { params: { schemeCode: '119551' }, query: { sortOrder: 'asc' } },
    historyRes
  );
  assert.equal(historyRes.statusCode, 200);
  assert.equal(historyRes.body.data.length, 3);

  // Self-computed performance (1Y ~ 20% using 365.25-day annualization, 3Y/5Y = null due to insufficient history)
  const perfRes = createMockRes();
  await controller.getSchemePerformance({ params: { schemeCode: '119551' } }, perfRes);
  assert.equal(perfRes.statusCode, 200);
  assert.ok(Math.abs(perfRes.body.data.returns.oneYear - 20) <= 0.02);
  assert.equal(perfRes.body.data.returns.threeYearsCAGR, null);
  assert.equal(perfRes.body.data.unavailableMetadata.expenseRatio.status, 'unavailable');
});

test('13. MongoDB schema indexes are properly configured', () => {
  const schemeIndexes = MutualFundScheme.schema.indexes();
  const hasUniqueSchemeCode = schemeIndexes.some(
    ([fields, opts]) => fields.schemeCode === 1 && opts?.unique === true
  );
  const hasCategoryPlanIndex = schemeIndexes.some(
    ([fields]) => fields.category === 1 && fields.planType === 1
  );
  assert.ok(hasUniqueSchemeCode || MutualFundScheme.schema.path('schemeCode').options.unique);
  assert.ok(hasCategoryPlanIndex);

  const historyIndexes = FundNAVHistory.schema.indexes();
  const hasUniqueSchemeDate = historyIndexes.some(
    ([fields, opts]) =>
      fields.schemeCode === 1 && fields.navDate === 1 && opts?.unique === true
  );
  assert.ok(hasUniqueSchemeDate);
  assert.ok(NavSyncStatus.schema.path('jobName').options.unique);
});

test('14. Synchronization restart recovery & AMFI independent parser verification', async () => {
  const SchemeModel = createInMemoryCollection(['schemeCode']);
  const NavHistoryModel = createInMemoryCollection(['schemeCode', 'navDate']);
  const SyncStatusModel = createInMemoryCollection(['jobName']);

  // Simulate leftover 'running' state after an abrupt crash/restart
  await SyncStatusModel.create({
    jobName: 'daily_nav_sync',
    status: 'running',
    lastAttemptedNavDate: '2026-12-01'
  });

  const syncService = createNavSyncService({ SchemeModel, NavHistoryModel, SyncStatusModel });
  const recovered = await syncService.recoverStaleSyncState();
  assert.equal(recovered.status, 'failed');
  assert.match(recovered.lastError, /interrupted by server restart/i);

  // AMFI semicolon-delimited parser verification
  const sampleAmfiText = [
    'Open Ended Schemes(Equity Scheme - Flexi Cap Fund)',
    'PPFAS Mutual Fund',
    '119551;INF879O01027;-;Parag Parikh Flexi Cap Fund - Direct Plan - Growth;Direct Plan;Growth Option;86.4512;01-Dec-2026',
    '119552;INF879O01019;-;Parag Parikh Flexi Cap Fund - Regular Plan - Growth;Regular Plan;Growth Option;N.A.;01-Dec-2026'
  ].join('\n');

  const parsedAmfi = parseAmfiNavText(sampleAmfiText);
  const amfiRecords = parsedAmfi.records;
  assert.equal(amfiRecords.length, 1);
  assert.equal(parsedAmfi.invalidCount, 1);
  assert.equal(amfiRecords[0].schemeCode, '119551');
  assert.equal(amfiRecords[0].nav, 86.4512);
  assert.equal(amfiRecords[0].navDate, '2026-12-01');
  assert.equal(amfiRecords[0].planType, 'Direct');

  // Verify calculatePerformanceFromHistory edge case with empty history
  const emptyPerf = calculatePerformanceFromHistory([], { schemeCode: '119551' });
  assert.equal(emptyPerf.status, 'insufficient_history');
  assert.equal(emptyPerf.returns.oneYear, null);
});
