const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createMutualFundDataService,
  validateAndNormalizeNavRow,
  parseAmfiNavText
} = require('../services/mutualFundDataService');
const { createNavSyncService } = require('../services/navSyncService');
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
      if (typeof n === 'number') result = result.slice(0, n);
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

test('1 & 2. Handles multiple pages (even without total_pages) and empty final page cleanly', async () => {
  const dataService = createMutualFundDataService({
    baseUrl: 'https://mfnav.test',
    rateLimitPerMin: 0,
    httpClient: {
      async get(url, config) {
        const p = config.params.page;
        if (p === 1) {
          // Simulates response with `data` + `total` (no `total_pages`, no `next`)
          return {
            data: {
              total: 3,
              page_size: 2,
              data: [
                { scheme_code: '100001', scheme_name: 'Fund A', nav: 10 },
                { scheme_code: '100002', scheme_name: 'Fund B', nav: 20 }
              ]
            }
          };
        }
        if (p === 2) {
          return {
            data: {
              total: 3,
              page_size: 2,
              data: [{ scheme_code: '100003', scheme_name: 'Fund C', nav: 30 }]
            }
          };
        }
        // Empty final page case
        return { data: { total: 3, page_size: 2, data: [] } };
      }
    }
  });

  const res = await dataService.fetchAllNavsForDate('2026-12-01', { pageSize: 2 });
  assert.equal(res.pagesFetched, 2);
  assert.equal(res.uniqueSchemeCount, 3);
  assert.equal(res.incompletePagination, false);
  assert.equal(res.repeatedPageDetected, false);
});

test('3. Detects repeated pagination cursor or repeated page rows without infinite looping', async () => {
  const cursorLoopService = createMutualFundDataService({
    baseUrl: 'https://mfnav.test',
    rateLimitPerMin: 0,
    httpClient: {
      async get() {
        return {
          data: {
            total: 5000,
            has_next: true,
            next_cursor: 'SAME_CURSOR',
            data: [{ scheme_code: '100001', scheme_name: 'Fund A', nav: 10 }]
          }
        };
      }
    }
  });

  const res = await cursorLoopService.fetchAllNavsForDate('2026-12-01', { pageSize: 1 });
  assert.equal(res.repeatedPageDetected, true);
  assert.equal(res.incompletePagination, true);
  assert.equal(res.pagesFetched, 2);
});

test('4. API pagination failure marks NavSyncStatus failed and preserves existing schemes', async () => {
  const SchemeModel = createInMemoryCollection(['schemeCode']);
  const NavHistoryModel = createInMemoryCollection(['schemeCode', 'navDate']);
  const SyncStatusModel = createInMemoryCollection(['jobName']);

  SchemeModel.docs.push({
    schemeCode: '100001',
    schemeName: 'Existing Safe Fund',
    latestNAV: 50,
    latestNAVDate: new Date('2026-11-30T00:00:00.000Z'),
    isActive: true
  });

  const failingDataService = {
    providerName: 'mfnav.in',
    async getLatestNavDate() {
      return { latestNavDate: '2026-12-01' };
    },
    async fetchAllNavsForDate() {
      throw new Error('Pagination request failed on page 2');
    }
  };

  const syncService = createNavSyncService({
    dataService: failingDataService,
    SchemeModel,
    NavHistoryModel,
    SyncStatusModel
  });

  await assert.rejects(() => syncService.syncLatestNavData(), /page 2/);
  assert.equal(SchemeModel.docs.length, 1);
  assert.equal(SchemeModel.docs[0].latestNAV, 50);
  assert.equal(SyncStatusModel.docs[0].status, 'failed');
});

test('5, 6 & 7. AMFI verification distinguishes same-date NAV match, date mismatch, and genuine NAV mismatch', async () => {
  const SchemeModel = createInMemoryCollection(['schemeCode']);
  const NavHistoryModel = createInMemoryCollection(['schemeCode', 'navDate']);
  const SyncStatusModel = createInMemoryCollection(['jobName']);

  SchemeModel.docs.push(
    // Case 5: Same scheme, same date (2026-12-02), matching NAV (972.29)
    {
      schemeCode: '100033',
      schemeName: 'Scheme 100033',
      latestNAV: 972.29,
      latestNAVDate: new Date('2026-12-02T00:00:00.000Z'),
      isActive: true
    },
    // Case 6: Same scheme, different date (Stored 2026-12-01 vs AMFI 2026-12-02) -> dateMismatch, NOT navMismatch
    {
      schemeCode: '100034',
      schemeName: 'Scheme 100034',
      latestNAV: 132.34,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    },
    // Case 7: Same scheme, same date (2026-12-02), genuinely different NAV (105.00 vs 100.00) -> navMismatch
    {
      schemeCode: '100035',
      schemeName: 'Scheme 100035',
      latestNAV: 105.0,
      latestNAVDate: new Date('2026-12-02T00:00:00.000Z'),
      isActive: true
    }
  );

  NavHistoryModel.docs.push(
    { schemeCode: '100033', navDate: new Date('2026-12-02T00:00:00.000Z'), nav: 972.29 },
    { schemeCode: '100034', navDate: new Date('2026-12-01T00:00:00.000Z'), nav: 132.34 },
    { schemeCode: '100035', navDate: new Date('2026-12-02T00:00:00.000Z'), nav: 100.0 }
  );

  const mockDataService = {
    providerName: 'mfnav.in',
    async fetchAmfiNavSnapshot() {
      return {
        source: 'amfiindia.com',
        count: 4,
        invalidCount: 0,
        records: [
          { schemeCode: '100033', nav: 972.29, navDate: '2026-12-02' },
          { schemeCode: '100034', nav: 131.69, navDate: '2026-12-02' },
          { schemeCode: '100035', nav: 105.0, navDate: '2026-12-02' },
          { schemeCode: '999999', nav: 10.0, navDate: '2026-12-02' } // Missing in store
        ]
      };
    }
  };

  const syncService = createNavSyncService({
    dataService: mockDataService,
    SchemeModel,
    NavHistoryModel,
    SyncStatusModel
  });

  const report = await syncService.verifyWithAmfi();
  assert.equal(report.matchingSchemeCodes, 3);
  assert.equal(report.matchingNavDates, 2);
  assert.equal(report.navMatches, 1);
  assert.equal(report.navMismatches, 1);
  assert.equal(report.dateMismatches, 1);
  assert.equal(report.missingInStore, 1);
  assert.equal(report.sameDateMatchRatePct, 50);
  assert.equal(report.status, 'nav_discrepancy_found');
});

test('8 & 9. Rejects missing scheme code and missing/invalid NAV in both mfnav and AMFI parser', () => {
  assert.equal(validateAndNormalizeNavRow({ scheme_name: 'No Code', nav: 10 }, '2026-12-01').valid, false);
  assert.equal(validateAndNormalizeNavRow({ scheme_code: '100001', scheme_name: 'No NAV', nav: null }, '2026-12-01').valid, false);
  assert.equal(validateAndNormalizeNavRow({ scheme_code: '100001', scheme_name: 'Zero NAV', nav: 0 }, '2026-12-01').valid, false);

  const parsed = parseAmfiNavText([
    ';INF000;;Missing Code;Direct;Growth;10.00;01-Dec-2026',
    '100001;INF001;;No NAV Fund;Direct;Growth;N.A.;01-Dec-2026',
    '100002;INF002;;Valid Fund;Direct;Growth;12.3456;01-Dec-2026'
  ].join('\n'));
  assert.equal(parsed.records.length, 1);
  assert.equal(parsed.invalidCount, 2);
});

test('10 & 11. Deduplicates NAV records and never overwrites a newer NAV with an older NAV', async () => {
  const SchemeModel = createInMemoryCollection(['schemeCode']);
  const NavHistoryModel = createInMemoryCollection(['schemeCode', 'navDate']);
  const SyncStatusModel = createInMemoryCollection(['jobName']);

  const syncService = createNavSyncService({ SchemeModel, NavHistoryModel, SyncStatusModel });

  // First ingest newer 2026-12-02
  const newerStats = await syncService.upsertNormalizedRecords([
    {
      schemeCode: '100033',
      schemeName: 'Fund X',
      nav: 972.29,
      navDate: '2026-12-02',
      dayChangePercentage: null
    }
  ]);
  assert.equal(newerStats.navRecordsInserted, 1);
  assert.equal(SchemeModel.docs[0].latestNAV, 972.29);

  // Then ingest older 2026-12-01 -> history saved, but latestNAV stays 972.29 (2026-12-02)!
  const olderStats = await syncService.upsertNormalizedRecords([
    {
      schemeCode: '100033',
      schemeName: 'Fund X',
      nav: 977.08,
      navDate: '2026-12-01',
      dayChangePercentage: null
    }
  ]);
  assert.equal(olderStats.navRecordsInserted, 1);
  assert.equal(SchemeModel.docs[0].latestNAV, 972.29);
  assert.equal(SchemeModel.docs[0].latestNAVDate.toISOString().slice(0, 10), '2026-12-02');

  // Re-ingesting identical 2026-12-02 is counted as duplicate skipped
  const dupStats = await syncService.upsertNormalizedRecords([
    {
      schemeCode: '100033',
      schemeName: 'Fund X',
      nav: 972.29,
      navDate: '2026-12-02',
      dayChangePercentage: null
    }
  ]);
  assert.equal(dupStats.duplicateRecordsSkipped, 1);
  assert.equal(dupStats.navRecordsInserted, 0);
});

test('12 & 13. Partial sync status is never labelled complete and latestNavDate reflects stored records', async () => {
  const SchemeModel = createInMemoryCollection(['schemeCode']);
  const NavHistoryModel = createInMemoryCollection(['schemeCode', 'navDate']);
  const SyncStatusModel = createInMemoryCollection(['jobName']);

  const partialDataService = {
    providerName: 'mfnav.in',
    async getLatestNavDate() {
      return { latestNavDate: '2026-12-01' };
    },
    async fetchAllNavsForDate() {
      return {
        navDate: '2026-12-01',
        pagesFetched: 1,
        expectedTotal: 14000,
        totalReceived: 1,
        incompletePagination: true,
        repeatedPageDetected: false,
        validRecords: [
          {
            schemeCode: '100033',
            schemeName: 'Fund X - Direct - Growth',
            nav: 977.08,
            navDate: '2026-12-01',
            dayChangePercentage: null
          }
        ],
        invalidRecords: []
      };
    }
  };

  const syncService = createNavSyncService({
    dataService: partialDataService,
    SchemeModel,
    NavHistoryModel,
    SyncStatusModel
  });

  const syncRes = await syncService.syncLatestNavData({ allowAmfiFallback: false });
  assert.equal(syncRes.status, 'partial');
  assert.equal(SyncStatusModel.docs[0].lastSuccessfulNavDate, null);

  const report = await syncService.getDataQualityReport();
  assert.equal(report.syncStatus, 'partial');
  assert.equal(report.dataSourceStatus, 'partial');
  assert.equal(report.paginationComplete, false);
  // Actual stored record date MUST be returned (never "Not synced yet" / null when records exist)
  assert.equal(report.latestNavDate, '2026-12-01');

  // Verify controller listMutualFunds surfaces catalogSummary & dataFreshness accurately
  const controller = createMutualFundController({
    SchemeModel,
    NavHistoryModel,
    navSyncService: syncService
  });
  const listRes = {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; }
  };
  await controller.listMutualFunds({ query: {} }, listRes);
  assert.equal(listRes.statusCode, 200);
  assert.equal(listRes.body.dataFreshness.latestNavDate, '2026-12-01');
  assert.equal(listRes.body.dataFreshness.syncStatus, 'partial');
  assert.equal(listRes.body.catalogSummary.totalSchemesInDb, 1);
});
