const test = require('node:test');
const assert = require('node:assert/strict');

const {
  resolveCanonicalAmc,
  buildAmcMongoFilter
} = require('../services/amcNormalizationService');
const { createAmcAuditService } = require('../services/amcAuditService');
const { matchAndRankSchemes } = require('../services/fundMatchingService');
const { createMutualFundController } = require('../controllers/mutualFundController');
const { createNavSyncService } = require('../services/navSyncService');
const { calculateRegularSIP } = require('../services/sipCalculationService');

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
      if ('$in' in cond && !cond.$in.includes(val)) return false;
      if ('$ne' in cond && val === cond.$ne) return false;
    } else if (val !== cond) {
      return false;
    }
  }
  return true;
}

function createMockSchemeModel(seedDocs = []) {
  const docs = [...seedDocs];

  function createChain(arr) {
    let cur = [...arr];
    const chain = {
      sort(sortObj = {}) {
        const entries = Object.entries(sortObj);
        cur.sort((a, b) => {
          for (const [k, dir] of entries) {
            if (a[k] === b[k]) continue;
            return (a[k] > b[k] ? 1 : -1) * dir;
          }
          return 0;
        });
        return chain;
      },
      skip(n = 0) {
        cur = cur.slice(n);
        return chain;
      },
      limit(n) {
        cur = cur.slice(0, n);
        return chain;
      },
      lean: async () => cur.map((d) => ({ ...d }))
    };
    return chain;
  }

  return {
    docs,
    find(filter = {}) {
      return createChain(docs.filter((d) => matchesFilter(d, filter)));
    },
    async countDocuments(filter = {}) {
      return docs.filter((d) => matchesFilter(d, filter)).length;
    },
    async bulkWrite(ops) {
      for (const op of ops) {
        const { filter, update, upsert } = op.updateOne;
        const idx = docs.findIndex((d) => d.schemeCode === filter.schemeCode);
        if (idx >= 0) {
          Object.assign(docs[idx], update.$set || {});
          if (update.$addToSet) {
            for (const [k, v] of Object.entries(update.$addToSet)) {
              const arr = docs[idx][k] || [];
              if (!arr.includes(v)) arr.push(v);
              docs[idx][k] = arr;
            }
          }
        } else if (upsert) {
          docs.push({ ...filter, ...(update.$set || {}), historicalFundHouses: [] });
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
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    }
  };
}

test('AMC alias mapping normalizes IDFC -> Bandhan and Jio BlackRock -> JioBlackRock without merging schemes', () => {
  assert.equal(resolveCanonicalAmc('IDFC Mutual Fund'), 'Bandhan Mutual Fund');
  assert.equal(resolveCanonicalAmc('Bandhan Asset Management'), 'Bandhan Mutual Fund');
  assert.equal(resolveCanonicalAmc('Jio BlackRock'), 'JioBlackRock Mutual Fund');
  assert.equal(resolveCanonicalAmc('JioBlackRock Mutual Fund'), 'JioBlackRock Mutual Fund');
  assert.equal(resolveCanonicalAmc('HDFC Asset Management Company Limited'), 'HDFC Mutual Fund');
  assert.equal(resolveCanonicalAmc('SBI Funds Management'), 'SBI Mutual Fund');

  const bandhanFilter = buildAmcMongoFilter('Bandhan Mutual Fund');
  assert.ok(bandhanFilter.$or.some((c) => c.fundHouse instanceof RegExp && c.fundHouse.test('IDFC Mutual Fund')));
  const jioFilter = buildAmcMongoFilter('JioBlackRock');
  assert.ok(jioFilter.$or.some((c) => c.fundHouse instanceof RegExp && c.fundHouse.test('Jio BlackRock')));
});

test('HDFC, SBI, Bandhan (legacy IDFC), and JioBlackRock scheme retrieval & database audit work accurately', async () => {
  const seed = [
    {
      schemeCode: '119062',
      schemeName: 'HDFC Flexi Cap Fund - Direct Plan - Growth',
      fundHouse: 'HDFC Mutual Fund',
      canonicalFundHouse: 'HDFC Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      latestNAV: 1950,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    },
    {
      schemeCode: '119598',
      schemeName: 'SBI Bluechip Fund - Direct Plan - Growth',
      fundHouse: 'SBI Mutual Fund',
      canonicalFundHouse: 'SBI Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      latestNAV: 95,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    },
    {
      schemeCode: '118477',
      schemeName: 'IDFC Sterling Value Fund - Direct Plan - Growth',
      fundHouse: 'IDFC Mutual Fund',
      canonicalFundHouse: 'Bandhan Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      latestNAV: 152,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    },
    {
      schemeCode: '153001',
      schemeName: 'JioBlackRock Flexi Cap Fund - Direct Plan - Growth',
      fundHouse: 'Jio BlackRock Mutual Fund',
      canonicalFundHouse: 'JioBlackRock Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      latestNAV: 11.2,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    }
  ];

  const SchemeModel = createMockSchemeModel(seed);
  const NavHistoryModel = { find: () => ({ sort: () => ({ lean: async () => [] }) }) };
  const SyncStatusModel = { findOne: async () => null, create: async (d) => d };
  const auditService = createAmcAuditService({ SchemeModel });
  const controller = createMutualFundController({
    SchemeModel,
    NavHistoryModel,
    amcAuditService: auditService,
    navSyncService: createNavSyncService({ SchemeModel, NavHistoryModel, SyncStatusModel })
  });

  const audit = await auditService.generateAmcDatabaseAudit();
  assert.equal(audit.totalSchemes, 4);
  assert.equal(audit.uniqueCanonicalAmcCount, 4);
  assert.equal(audit.keyAmcPresence.find((k) => k.amc.includes('HDFC')).existsInDb, true);
  assert.equal(audit.keyAmcPresence.find((k) => k.amc.includes('SBI')).existsInDb, true);
  assert.equal(audit.keyAmcPresence.find((k) => k.amc.includes('Bandhan')).existsInDb, true);
  assert.equal(audit.keyAmcPresence.find((k) => k.amc.includes('JioBlackRock')).existsInDb, true);

  for (const amcQuery of ['HDFC Mutual Fund', 'SBI Mutual Fund', 'Bandhan Mutual Fund', 'JioBlackRock']) {
    const res = createMockRes();
    await controller.listMutualFunds({ query: { amc: amcQuery, page: 1, limit: 10 } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.length, 1);
  }
});

test('Personalized recommendation evaluates ALL >250 schemes and prevents 360 ONE / Aditya Birla alphabetical monopoly', async () => {
  // Seed 260 alphabetical schemes from 360 ONE & Aditya Birla FIRST, then HDFC, SBI, Bandhan, JioBlackRock, PPFAS!
  const seed = [];
  for (let i = 1; i <= 130; i++) {
    seed.push({
      schemeCode: String(100000 + i),
      schemeName: `360 ONE Equity Fund ${i} - Direct Plan - Growth`,
      fundHouse: '360 ONE Mutual Fund',
      canonicalFundHouse: '360 ONE Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      latestNAV: 50,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    });
    seed.push({
      schemeCode: String(101000 + i),
      schemeName: `Aditya Birla Sun Life Equity Fund ${i} - Direct Plan - Growth`,
      fundHouse: 'Aditya Birla Sun Life Mutual Fund',
      canonicalFundHouse: 'Aditya Birla Sun Life Mutual Fund',
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      latestNAV: 60,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    });
  }

  const otherAmcs = [
    ['119062', 'HDFC Flexi Cap Fund - Direct Plan - Growth', 'HDFC Mutual Fund'],
    ['119598', 'SBI Flexi Cap Fund - Direct Plan - Growth', 'SBI Mutual Fund'],
    ['118477', 'Bandhan Core Equity Fund - Direct Plan - Growth', 'Bandhan Mutual Fund'],
    ['153001', 'JioBlackRock Flexi Cap Fund - Direct Plan - Growth', 'JioBlackRock Mutual Fund'],
    ['122639', 'PPFAS Flexi Cap Fund - Direct Plan - Growth', 'PPFAS Mutual Fund'],
    ['120503', 'Axis Bluechip Fund - Direct Plan - Growth', 'Axis Mutual Fund']
  ];
  for (const [code, name, amc] of otherAmcs) {
    seed.push({
      schemeCode: code,
      schemeName: name,
      fundHouse: amc,
      canonicalFundHouse: amc,
      category: 'Equity',
      planType: 'Direct',
      optionType: 'Growth',
      latestNAV: 100,
      latestNAVDate: new Date('2026-12-01T00:00:00.000Z'),
      isActive: true
    });
  }

  const SchemeModel = createMockSchemeModel(seed);
  const NavHistoryModel = {
    find: () => ({ sort: () => ({ lean: async () => [] }) })
  };

  const controller = createMutualFundController({ SchemeModel, NavHistoryModel });
  const res = createMockRes();

  await controller.getRecommendations(
    {
      body: {
        monthlyInvestment: 10000,
        horizonYears: 10,
        expectedReturnMin: 10,
        expectedReturnMax: 15,
        riskAppetite: 'aggressive',
        category: 'equity',
        planType: 'Direct',
        maxPerAmc: 2
      }
    },
    res
  );

  assert.equal(res.statusCode, 200);
  // Must evaluate ALL 266 schemes (not truncated to 250!)
  assert.equal(res.body.data.totalEvaluated, 266);
  const strong = res.body.data.buckets.strongMatches;
  const amcsInStrong = new Set(strong.map((m) => m.canonicalAmc));
  assert.ok(amcsInStrong.size >= 6, `Expected >=6 AMCs, got ${amcsInStrong.size}`);
  assert.ok(amcsInStrong.has('HDFC Mutual Fund'));
  assert.ok(amcsInStrong.has('SBI Mutual Fund'));
  assert.ok(amcsInStrong.has('Bandhan Mutual Fund'));
  assert.ok(amcsInStrong.has('JioBlackRock Mutual Fund'));
});

test('AMC diversification never forces unsuitable high-risk schemes into conservative matches', () => {
  const schemes = [
    {
      schemeCode: '100001',
      schemeName: '360 ONE Liquid Fund - Direct Plan - Growth',
      fundHouse: '360 ONE Mutual Fund',
      category: 'Debt',
      subCategory: 'Liquid',
      planType: 'Direct',
      riskometer: 'Low',
      isActive: true
    },
    {
      schemeCode: '100002',
      schemeName: 'HDFC Small Cap Fund - Direct Plan - Growth',
      fundHouse: 'HDFC Mutual Fund',
      category: 'Equity',
      subCategory: 'Small Cap',
      planType: 'Direct',
      riskometer: 'Very High',
      isActive: true
    }
  ];

  const result = matchAndRankSchemes({
    schemes,
    preferences: {
      monthlyInvestment: 5000,
      horizonYears: 2,
      expectedReturnMin: 6,
      expectedReturnMax: 10,
      riskAppetite: 'conservative',
      category: 'all',
      maxPerAmc: 1
    }
  });

  // HDFC Small Cap must remain in higherRiskAlternatives, NEVER in strongMatches
  assert.equal(
    result.buckets.strongMatches.some((s) => s.scheme.schemeCode === '100002'),
    false
  );
  assert.equal(result.buckets.higherRiskAlternatives[0].scheme.schemeCode, '100002');
  assert.equal(result.buckets.strongMatches[0].riskProfile.verified, true);
});

test('Duplicate scheme handling preserves unique schemeCode during AMC rebrand & keeps SIP math intact', async () => {
  const SchemeModel = createMockSchemeModel([
    {
      schemeCode: '118477',
      schemeName: 'IDFC Core Equity Fund - Direct - Growth',
      fundHouse: 'IDFC Mutual Fund',
      canonicalFundHouse: 'Bandhan Mutual Fund',
      latestNAV: 100,
      latestNAVDate: new Date('2026-11-30T00:00:00.000Z'),
      isActive: true,
      historicalFundHouses: []
    }
  ]);

  const NavHistoryModel = {
    find: () => ({ lean: async () => [] }),
    async bulkWrite() { return { ok: 1 }; }
  };
  const SyncStatusModel = { findOne: async () => null, create: async (d) => d };
  const syncService = createNavSyncService({ SchemeModel, NavHistoryModel, SyncStatusModel });

  await syncService.upsertNormalizedRecords([
    {
      schemeCode: '118477',
      schemeName: 'Bandhan Core Equity Fund - Direct - Growth',
      fundHouse: 'Bandhan Mutual Fund',
      nav: 105,
      navDate: '2026-12-01',
      dayChangePercentage: null
    }
  ]);

  assert.equal(SchemeModel.docs.length, 1);
  assert.equal(SchemeModel.docs[0].canonicalFundHouse, 'Bandhan Mutual Fund');
  assert.ok(SchemeModel.docs[0].historicalFundHouses.includes('IDFC Mutual Fund'));

  // Regression check: Existing SIP calculator formula intact
  const sip = calculateRegularSIP({ monthlyInvestment: 5000, annualReturn: 12, years: 10 });
  assert.equal(sip.maturityValue, 1161695);
});
