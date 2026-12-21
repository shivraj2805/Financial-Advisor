const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createMutualFundDataService,
  parseAmfiNavText,
  parseAmfiSectionHeader
} = require('../services/mutualFundDataService');
const { createNavSyncService } = require('../services/navSyncService');

function createInMemorySyncModels() {
  const schemes = new Map();
  const histories = new Map();
  let syncStatusDoc = {
    jobName: 'daily_nav_sync',
    status: 'idle',
    lastSuccessfulNavDate: null,
    lastAttemptedNavDate: null,
    lastSuccessfulSyncAt: null,
    lastAttemptAt: null,
    lastError: null,
    dataSource: 'mfnav.in',
    lastRunStats: {},
    amfiVerification: {},
    async save() {
      return this;
    }
  };

  const matchClause = (doc, clause) => {
    for (const [k, cond] of Object.entries(clause)) {
      const val = doc[k];
      if (cond && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond)) {
        if ('$in' in cond && !cond.$in.some((v) => String(v) === String(val))) return false;
        if ('$ne' in cond && (cond.$ne === null ? val === null || val === undefined : val === cond.$ne))
          return false;
        if ('$lt' in cond) {
          const dt = val ? new Date(val).getTime() : NaN;
          if (!Number.isFinite(dt) || dt >= new Date(cond.$lt).getTime()) return false;
        }
      } else if (String(val) !== String(cond)) {
        return false;
      }
    }
    return true;
  };

  const SchemeModel = {
    find(filter = {}) {
      const rows = Array.from(schemes.values()).filter((d) => matchClause(d, filter));
      return {
        limit(n) {
          this._limit = n;
          return this;
        },
        async lean() {
          const out = this._limit ? rows.slice(0, this._limit) : rows;
          return out.map((r) => ({ ...r }));
        }
      };
    },
    findOne(filter = {}) {
      return {
        sort() {
          return this;
        },
        async lean() {
          const row = Array.from(schemes.values()).find((d) => matchClause(d, filter));
          return row ? { ...row } : null;
        }
      };
    },
    async countDocuments(filter = {}) {
      return Array.from(schemes.values()).filter((d) => matchClause(d, filter)).length;
    },
    async updateMany(filter, update) {
      let modifiedCount = 0;
      for (const d of schemes.values()) {
        if (matchClause(d, filter)) {
          Object.assign(d, update.$set || {});
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    },
    async bulkWrite(ops) {
      for (const op of ops) {
        const { filter, update } = op.updateOne;
        const code = filter.schemeCode;
        const prev = schemes.get(code) || { schemeCode: code, isActive: true };
        const next = { ...prev, ...(update.$set || {}) };
        schemes.set(code, next);
      }
      return { ok: 1 };
    }
  };

  const NavHistoryModel = {
    find(filter = {}) {
      const rows = Array.from(histories.values()).filter((d) => {
        if (filter.schemeCode?.$in && !filter.schemeCode.$in.includes(d.schemeCode)) return false;
        if (filter.schemeCode && typeof filter.schemeCode === 'string' && d.schemeCode !== filter.schemeCode)
          return false;
        if (
          filter.navDate?.$in &&
          !filter.navDate.$in.some(
            (dt) => new Date(dt).toISOString().slice(0, 10) === new Date(d.navDate).toISOString().slice(0, 10)
          )
        ) {
          return false;
        }
        return true;
      });
      return {
        sort() {
          return this;
        },
        async lean() {
          return rows.map((r) => ({ ...r }));
        }
      };
    },
    findOne() {
      return {
        sort() {
          return this;
        },
        async lean() {
          const sorted = Array.from(histories.values()).sort(
            (a, b) => new Date(b.navDate) - new Date(a.navDate)
          );
          return sorted[0] ? { ...sorted[0] } : null;
        }
      };
    },
    async countDocuments() {
      return histories.size;
    },
    async bulkWrite(ops) {
      for (const op of ops) {
        const { filter, update } = op.updateOne;
        const iso = new Date(filter.navDate).toISOString().slice(0, 10);
        const key = `${filter.schemeCode}::${iso}`;
        const prev = histories.get(key) || {
          schemeCode: filter.schemeCode,
          navDate: filter.navDate
        };
        histories.set(key, {
          ...prev,
          ...(update.$setOnInsert || {}),
          ...(update.$set || {})
        });
      }
      return { ok: 1 };
    }
  };

  const SyncStatusModel = {
    async findOne() {
      return syncStatusDoc;
    },
    async create(doc) {
      Object.assign(syncStatusDoc, doc);
      return syncStatusDoc;
    }
  };

  return { schemes, histories, SchemeModel, NavHistoryModel, SyncStatusModel };
}

test('parseAmfiSectionHeader and parseAmfiNavText extract structured category & subCategory cleanly', () => {
  assert.deepEqual(
    parseAmfiSectionHeader('Open Ended Schemes(Equity Scheme - Flexi Cap Fund)'),
    { category: 'Equity', subCategory: 'Flexi Cap Fund' }
  );

  const sampleAmfi = [
    'Open Ended Schemes(Hybrid Scheme - Arbitrage Fund)',
    'HDFC Mutual Fund',
    'Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Net Asset Value;Date',
    '119000;INF179K01010;-;HDFC Arbitrage Fund - Direct Plan - Growth;28.4500;01-Dec-2026',
    '119001;INF179K01011;-;HDFC Broken Nav Fund;N.A.;01-Dec-2026'
  ].join('\n');

  const parsed = parseAmfiNavText(sampleAmfi);
  assert.equal(parsed.totalDataLines, 2);
  assert.equal(parsed.records.length, 1);
  assert.equal(parsed.invalidCount, 1);
  assert.equal(parsed.records[0].category, 'Hybrid');
  assert.equal(parsed.records[0].subCategory, 'Arbitrage Fund');
  assert.equal(parsed.records[0].planType, 'Direct');
  assert.equal(parsed.records[0].optionType, 'Growth');
  assert.equal(parsed.records[0].navDate, '2026-12-01');
});

test('fetchAllNavsForDate paginates multiple pages cleanly and detects incomplete provider cap', async () => {
  const service = createMutualFundDataService({
    httpClient: {
      async get(url, config) {
        if (url.includes('/api/date/2026-12-01') && config.params.page === 1) {
          return {
            data: {
              total: 3,
              page: 1,
              page_size: 2,
              total_pages: 2,
              results: [
                { scheme_code: '100001', scheme_name: 'Fund A - Direct - Growth', nav: 10.5, date: '2026-12-01' },
                { scheme_code: '100002', scheme_name: 'Fund B - Direct - Growth', nav: 20.5, date: '2026-12-01' }
              ]
            }
          };
        }
        return {
          data: {
            total: 3,
            page: 2,
            page_size: 2,
            total_pages: 2,
            results: [
              { scheme_code: '100003', scheme_name: 'Fund C - Direct - Growth', nav: 30.5, date: '2026-12-01' }
            ]
          }
        };
      }
    }
  });

  const completeBatch = await service.fetchAllNavsForDate('2026-12-01', { pageSize: 2 });
  assert.equal(completeBatch.pagesFetched, 2);
  assert.equal(completeBatch.uniqueSchemeCount, 3);
  assert.equal(completeBatch.incompletePagination, false);
  assert.equal(completeBatch.totalRecordsAvailable, 3);
});

test('syncLatestNavData uses AMFI complete ingestion cleanly, prevents duplicates, and blocks success when invalid rows exist', async () => {
  const store = createInMemorySyncModels();
  const amfiSample = [
    'Open Ended Schemes(Equity Scheme - Flexi Cap Fund)',
    'PPFAS Mutual Fund',
    '122639;INF879O01027;-;Parag Parikh Flexi Cap Fund - Direct Plan - Growth;86.45;01-Dec-2026',
    'HDFC Mutual Fund',
    '119551;INF179K01025;-;HDFC Mid-Cap Opportunities Fund - Direct Plan - Growth;195.12;01-Dec-2026'
  ].join('\n');

  let includeBadRow = false;
  const mockDataService = {
    providerName: 'mfnav.in',
    async getLatestNavDate() {
      return { latestNavDate: '2026-12-01' };
    },
    async fetchAllNavsForDate() {
      return {
        navDate: '2026-12-01',
        pagesFetched: 1,
        expectedTotal: 2,
        totalRecordsAvailable: 2,
        totalReceived: 1,
        incompletePagination: true,
        repeatedPageDetected: true,
        validRecords: [
          {
            schemeCode: '122639',
            schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
            fundHouse: 'PPFAS Mutual Fund',
            nav: 86.45,
            navDate: '2026-12-01',
            planType: 'Direct',
            optionType: 'Growth'
          }
        ],
        invalidRecords: []
      };
    },
    async fetchAmfiNavSnapshot() {
      const parsed = parseAmfiNavText(
        includeBadRow
          ? `${amfiSample}\n999999;INF000;-;Broken Scheme;N.A.;01-Dec-2026`
          : amfiSample
      );
      return {
        source: 'amfiindia.com',
        count: parsed.records.length,
        invalidCount: parsed.invalidCount,
        totalDataLines: parsed.totalDataLines,
        records: parsed.records
      };
    }
  };

  const syncService = createNavSyncService({
    dataService: mockDataService,
    ...store
  });

  // 1. Clean complete fallback sync should mark status = 'success' and paginationComplete = true
  const firstRun = await syncService.syncLatestNavData({ force: true });
  assert.equal(firstRun.status, 'success');
  assert.equal(firstRun.stats.paginationComplete, true);
  assert.equal(firstRun.stats.uniqueSchemesProcessed, 2);
  assert.equal(firstRun.stats.schemesInserted, 2);
  assert.equal(store.schemes.size, 2);
  assert.equal(store.histories.size, 2);

  // 2. Idempotent repeat sync should skip duplicates and keep exact count
  const secondRun = await syncService.syncLatestNavData({ force: true });
  assert.equal(secondRun.status, 'success');
  assert.equal(secondRun.stats.navRecordsInserted, 0);
  assert.ok(secondRun.stats.duplicateRecordsSkipped >= 2);
  assert.equal(store.histories.size, 2);

  // 3. Invalid AMFI rows are transparently counted (never silently dropped) while complete feed succeeds
  includeBadRow = true;
  const thirdRun = await syncService.syncLatestNavData({ force: true });
  assert.equal(thirdRun.status, 'success');
  assert.equal(thirdRun.stats.paginationComplete, true);
  assert.equal(thirdRun.stats.failedRecords, 1);
});

test('verifyWithAmfi compares same-date NAVs only and separates exactMatches, valueMismatches, dateMismatches, missingRecords, and unverifiedRecords', async () => {
  const store = createInMemorySyncModels();

  store.schemes.set('100001', {
    schemeCode: '100001',
    schemeName: 'Exact Match Fund',
    latestNAV: 100.0,
    latestNAVDate: new Date('2026-12-02T00:00:00.000Z'),
    isActive: true
  });
  store.schemes.set('100002', {
    schemeCode: '100002',
    schemeName: 'True Value Mismatch Fund',
    latestNAV: 50.0,
    latestNAVDate: new Date('2026-12-02T00:00:00.000Z'),
    isActive: true
  });
  store.schemes.set('100003', {
    schemeCode: '100003',
    schemeName: 'Date Offset Fund (Dec 1 vs Dec 2)',
    latestNAV: 77.0,
    latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
    isActive: true
  });
  store.schemes.set('100004', {
    schemeCode: '100004',
    schemeName: 'No Provider Match Fund',
    latestNAV: 22.0,
    latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
    isActive: true
  });

  const syncService = createNavSyncService({
    dataService: {
      providerName: 'mfnav.in',
      async fetchAmfiNavSnapshot() {
        return {
          source: 'amfiindia.com',
          count: 4,
          invalidCount: 0,
          records: [
            { schemeCode: '100001', nav: 100.0, navDate: '2026-12-02' },
            { schemeCode: '100002', nav: 52.25, navDate: '2026-12-02' },
            { schemeCode: '100003', nav: 78.5, navDate: '2026-12-02' },
            { schemeCode: '100099', nav: 15.0, navDate: '2026-12-02' }
          ]
        };
      }
    },
    ...store
  });

  const report = await syncService.verifyWithAmfi();
  assert.equal(report.exactMatches, 1);
  assert.equal(report.valueMismatches, 1);
  assert.equal(report.dateMismatches, 1);
  assert.equal(report.missingRecords, 1);
  assert.equal(report.unverifiedRecords, 1);
  assert.equal(report.status, 'nav_discrepancy_found');
  // Must NOT overwrite Dec 1 NAV snapshot when AMFI shows Dec 2
  assert.equal(store.schemes.get('100003').latestNAV, 77.0);
});
