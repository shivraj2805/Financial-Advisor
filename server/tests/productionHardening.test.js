const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const mutualFundRoutes = require('../routes/mutualFundRoutes');
const expenseIntelligenceController = require('../controllers/expenseIntelligenceController');
const { getUserTransactionSignature } = require('../services/expenseIntelligenceService');
const Transaction = require('../models/Transaction');
const ocrController = require('../controllers/ocrController');
const transactionController = require('../controllers/transactionController');
const AuthController = require('../controllers/AuthController');
const authRoutes = require('../routes/authRoutes');
const { createMutualFundController } = require('../controllers/mutualFundController');
const { createFinancialGoalPersistenceService } = require('../services/financialGoalPersistenceService');

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(key, val) {
      this.headers[key] = val;
      return this;
    },
    cookie() {
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  return res;
}

test('auth routes register only function callbacks', () => {
  const routes = authRoutes.stack.filter((layer) => layer.route);
  assert.ok(routes.length > 0);

  for (const layer of routes) {
    for (const handler of layer.route.stack) {
      assert.equal(
        typeof handler.handle,
        'function',
        `${Object.keys(layer.route.methods).join(',').toUpperCase()} ${layer.route.path} handler must be a function`
      );
    }
  }
});

test('requireSyncAuthorization enforces deny-by-default when MF_ADMIN_EMAILS is unset and allows configured admins', () => {
  const prevAdmins = process.env.MF_ADMIN_EMAILS;
  const { requireSyncAuthorization } = mutualFundRoutes;

  try {
    delete process.env.MF_ADMIN_EMAILS;

    // 1. Unauthenticated request -> 401
    let nextCalled = false;
    const unauthRes = createMockRes();
    requireSyncAuthorization({ user: null }, unauthRes, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(unauthRes.statusCode, 401);

    // 2. Signed-in user with MF_ADMIN_EMAILS unset -> 403 fail-closed
    nextCalled = false;
    const unsetRes = createMockRes();
    requireSyncAuthorization({ user: { email: 'user@example.com' } }, unsetRes, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(unsetRes.statusCode, 403);

    // 3. Non-admin when allowlist configured -> 403
    process.env.MF_ADMIN_EMAILS = 'admin@finadvise.in, ops@finadvise.in';
    nextCalled = false;
    const nonAdminRes = createMockRes();
    requireSyncAuthorization({ user: { email: 'intruder@example.com' } }, nonAdminRes, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(nonAdminRes.statusCode, 403);

    // 4. Case-insensitive admin email -> allowed
    nextCalled = false;
    const adminRes = createMockRes();
    requireSyncAuthorization({ user: { email: 'ADMIN@FINADVISE.IN' } }, adminRes, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
  } finally {
    if (prevAdmins === undefined) {
      delete process.env.MF_ADMIN_EMAILS;
    } else {
      process.env.MF_ADMIN_EMAILS = prevAdmins;
    }
  }
});

test('expenseIntelligenceController.updateAnomalyDecision rejects malformed ObjectId with HTTP 400 instead of CastError 500', async () => {
  const req = {
    user: { _id: new mongoose.Types.ObjectId() },
    params: { transactionId: 'invalid-id-123' },
    body: { status: 'reviewed' }
  };
  const res = createMockRes();
  await expenseIntelligenceController.updateAnomalyDecision(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.match(res.body.error, /invalid transaction id/i);
});

test('getUserTransactionSignature includes current UTC date so day/month rollovers invalidate cached intelligence bundles', async () => {
  const origAggregate = Transaction.aggregate;
  const userId = new mongoose.Types.ObjectId();
  Transaction.aggregate = async () => [
    {
      count: 3,
      totalAmount: 4500,
      maxUpdatedAt: new Date('2026-12-01T10:00:00Z'),
      maxDate: new Date('2026-12-01T00:00:00Z')
    }
  ];

  try {
    const sig = await getUserTransactionSignature(userId, null);
    const expectedUtcDate = new Date().toISOString().slice(0, 10);
    assert.equal(sig.startsWith(`${expectedUtcDate}:3:4500:`), true);
  } finally {
    Transaction.aggregate = origAggregate;
  }
});

test('Transaction.getFilteredTransactions strips non-string NoSQL filter operator objects and invalid dates', async () => {
  const origFind = Transaction.find;
  let capturedQuery = null;
  Transaction.find = (q) => {
    capturedQuery = q;
    return { sort: async () => [] };
  };

  try {
    const userId = new mongoose.Types.ObjectId();
    await Transaction.getFilteredTransactions(
      {
        type: { $ne: null },
        category: { $regex: '.*' },
        source: 'manual',
        startDate: 'not-a-date',
        endDate: '2026-12-01'
      },
      userId
    );

    assert.equal(capturedQuery.userId, userId);
    assert.equal(capturedQuery.type, undefined);
    assert.equal(capturedQuery.category, undefined);
    assert.equal(capturedQuery.source, 'manual');
    assert.equal(capturedQuery.date, undefined);
  } finally {
    Transaction.find = origFind;
  }
});

test('ocrController.handleExtract enforces string validation and 100k character ceiling', async () => {
  const emptyRes = createMockRes();
  await ocrController.handleExtract({ body: { ocrText: '   ' } }, emptyRes);
  assert.equal(emptyRes.statusCode, 400);

  const oversizedRes = createMockRes();
  await ocrController.handleExtract({ body: { ocrText: 'x'.repeat(100001) } }, oversizedRes);
  assert.equal(oversizedRes.statusCode, 400);
});

test('transactionController.processReceiptWithGemini rejects missing/nonexistent files with 400/404 and never returns mock Mumbai data', async () => {
  const userId = new mongoose.Types.ObjectId();

  const missingRes = createMockRes();
  await transactionController.processReceiptWithGemini(
    { user: { _id: userId }, body: {} },
    missingRes
  );
  assert.equal(missingRes.statusCode, 400);

  const traversalRes = createMockRes();
  await transactionController.processReceiptWithGemini(
    { user: { _id: userId }, body: { receiptUrl: '../../nonexistent-secret.png' } },
    traversalRes
  );
  assert.equal(traversalRes.statusCode, 404);
  assert.equal(traversalRes.body.extractedData, undefined);
});

test('AuthController validates register input types and rejects invalid/expired OAuth exchange codes', async () => {
  const badTypeRes = createMockRes();
  await AuthController.register(
    { body: { name: 'Tester', email: { $ne: '' }, password: 'password123' } },
    badTypeRes
  );
  assert.equal(badTypeRes.statusCode, 400);

  const badCodeRes = createMockRes();
  await AuthController.exchangeOAuthCode(
    { body: { code: 'nonexistent-oauth-code' } },
    badCodeRes
  );
  assert.equal(badCodeRes.statusCode, 401);
  assert.equal(badCodeRes.body.token, undefined);
});

test('financialGoalPersistenceService.listGoals batches SipPlan lookups in a single $in query (no N+1 loop)', async () => {
  const userId = new mongoose.Types.ObjectId();
  const sipId1 = new mongoose.Types.ObjectId();
  const sipId2 = new mongoose.Types.ObjectId();
  const futureDate = new Date(Date.now() + 365 * 5 * 24 * 60 * 60 * 1000);

  let sipFindCalls = 0;
  const mockGoalModel = {
    find() {
      return {
        sort() {
          return {
            async lean() {
              return [
                {
                  _id: new mongoose.Types.ObjectId(),
                  userId,
                  goalName: 'Goal One',
                  category: 'Buying a House',
                  status: 'active',
                  currentCost: 1000000,
                  expectedInflation: 6,
                  expectedReturn: 12,
                  targetDate: futureDate,
                  durationYears: 5,
                  linkedSipPlanIds: [sipId1]
                },
                {
                  _id: new mongoose.Types.ObjectId(),
                  userId,
                  goalName: 'Goal Two',
                  category: 'Higher Education',
                  status: 'active',
                  currentCost: 800000,
                  expectedInflation: 6,
                  expectedReturn: 12,
                  targetDate: futureDate,
                  durationYears: 5,
                  linkedSipPlanIds: [sipId2]
                }
              ];
            }
          };
        }
      };
    }
  };

  const mockSipPlanModel = {
    find(query) {
      sipFindCalls += 1;
      assert.ok(Array.isArray(query._id?.$in));
      assert.equal(query._id.$in.length, 2);
      return {
        async lean() {
          return [
            {
              _id: sipId1,
              name: 'SIP 1',
              planType: 'regular',
              inputs: { monthlyInvestment: 10000, years: 5, annualReturn: 12 },
              calculatedSummary: { maturityValue: 816697 }
            },
            {
              _id: sipId2,
              name: 'SIP 2',
              planType: 'regular',
              inputs: { monthlyInvestment: 8000, years: 5, annualReturn: 12 },
              calculatedSummary: { maturityValue: 653357 }
            }
          ];
        }
      };
    }
  };

  const service = createFinancialGoalPersistenceService({
    GoalModel: mockGoalModel,
    SipPlanModel: mockSipPlanModel
  });

  const result = await service.listGoals(userId);
  assert.equal(sipFindCalls, 1);
  assert.equal(result.goals.length, 2);
  assert.equal(result.goals[0].linkedSipPlans.length, 1);
  assert.equal(result.goals[1].linkedSipPlans.length, 1);
});

test('mutualFundController handles both minimal mock NavHistory chains (no .select) and Mongoose .select chains without HTTP 500', async () => {
  const sampleScheme = {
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
  };

  const makeSchemeChain = () => ({
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    lean: async () => [sampleScheme]
  });

  const MinimalSchemeModel = {
    find: () => makeSchemeChain(),
    countDocuments: async () => 1
  };
  const MinimalNavHistoryModel = {
    find: () => ({ sort: () => ({ lean: async () => [] }) })
  };
  const MinimalWatchlistModel = {
    find: () => ({
      sort: () => ({
        lean: async () => [{ _id: new mongoose.Types.ObjectId(), schemeCode: '119062' }]
      })
    })
  };
  const noopSyncService = { getDataQualityReport: async () => null };

  const minimalCtrl = createMutualFundController({
    SchemeModel: MinimalSchemeModel,
    NavHistoryModel: MinimalNavHistoryModel,
    WatchlistModel: MinimalWatchlistModel,
    navSyncService: noopSyncService
  });

  const listRes = createMockRes();
  await minimalCtrl.listMutualFunds({ query: {} }, listRes);
  assert.equal(listRes.statusCode, 200);
  assert.equal(listRes.body.data.length, 1);

  const recRes = createMockRes();
  await minimalCtrl.getRecommendations(
    {
      body: {
        monthlyInvestment: 5000,
        horizonYears: 5,
        expectedReturnMin: 10,
        expectedReturnMax: 15,
        riskAppetite: 'moderate',
        category: 'equity'
      }
    },
    recRes
  );
  assert.equal(recRes.statusCode, 200);
  assert.equal(recRes.body.data.totalEvaluated, 1);

  const watchRes = createMockRes();
  await minimalCtrl.getWatchlist({ user: { _id: new mongoose.Types.ObjectId() } }, watchRes);
  assert.equal(watchRes.statusCode, 200);
  assert.equal(watchRes.body.data.length, 1);

  // Verify Mongoose-compatible .select('schemeCode nav navDate -_id') IS called when available
  let capturedProjection = null;
  const SelectingNavHistoryModel = {
    find: () => ({
      select(proj) {
        capturedProjection = proj;
        return { sort: () => ({ lean: async () => [] }) };
      },
      sort: () => ({ lean: async () => [] })
    })
  };
  const selectCtrl = createMutualFundController({
    SchemeModel: MinimalSchemeModel,
    NavHistoryModel: SelectingNavHistoryModel,
    WatchlistModel: MinimalWatchlistModel,
    navSyncService: noopSyncService
  });

  const listRes2 = createMockRes();
  await selectCtrl.listMutualFunds({ query: {} }, listRes2);
  assert.equal(listRes2.statusCode, 200);
  assert.equal(capturedProjection, 'schemeCode nav navDate -_id');
});
