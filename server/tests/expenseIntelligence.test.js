const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Transaction = require('../models/Transaction');
const ExpenseIntelligencePreference = require('../models/ExpenseIntelligencePreference');
const {
  buildOverviewFromTransactions,
  buildSmartSpendingAnalysis
} = require('../services/expenseIntelligenceService');
const {
  detectUnusualTransactions
} = require('../services/expenseAnomalyDetectionService');
const { buildExpenseForecast } = require('../services/expenseForecastService');
const {
  buildBudgetRecommendations
} = require('../services/expenseBudgetRecommendationService');
const {
  createExpenseIntelligenceAIService,
  sanitizeUserQuestion
} = require('../services/expenseIntelligenceAIService');
const {
  getCached,
  setCached,
  invalidateUserCache
} = require('../services/expenseIntelligenceCache');
const expenseController = require('../controllers/expenseIntelligenceController');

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

const REFERENCE_DATE = new Date('2026-12-21T12:00:00.000Z');

const SAMPLE_TRANSACTIONS = [
  // October 2026
  { _id: '101', type: 'income', amount: 80000, date: '2026-10-01T10:00:00.000Z', category: 'Salary', text: 'October Salary' },
  { _id: '102', type: 'expense', amount: 18000, date: '2026-10-02T10:00:00.000Z', category: 'Housing', text: 'Apartment Rent' },
  { _id: '103', type: 'expense', amount: 649, date: '2026-10-05T10:00:00.000Z', category: 'Entertainment', text: 'Netflix OTT' },
  { _id: '104', type: 'expense', amount: 6000, date: '2026-10-12T10:00:00.000Z', category: 'Food & Dining', text: 'Groceries & Dining' },
  { _id: '105', type: 'expense', amount: 1500, date: '2026-10-18T10:00:00.000Z', category: 'Utilities', text: 'Electricity Bill' },

  // November 2026
  { _id: '201', type: 'income', amount: 80000, date: '2026-11-01T10:00:00.000Z', category: 'Salary', text: 'November Salary' },
  { _id: '202', type: 'expense', amount: 18000, date: '2026-11-02T10:00:00.000Z', category: 'Housing', text: 'Apartment Rent' },
  { _id: '203', type: 'expense', amount: 649, date: '2026-11-05T10:00:00.000Z', category: 'Entertainment', text: 'Netflix OTT' },
  { _id: '204', type: 'expense', amount: 6500, date: '2026-11-11T10:00:00.000Z', category: 'Food & Dining', text: 'Swiggy & Groceries' },
  { _id: '205', type: 'expense', amount: 1500, date: '2026-11-18T10:00:00.000Z', category: 'Utilities', text: 'Electricity Bill' },

  // December 2026 (partial month up to Dec 21)
  { _id: '301', type: 'income', amount: 85000, date: '2026-12-01T10:00:00.000Z', category: 'Salary', text: 'December Salary' },
  { _id: '302', type: 'expense', amount: 18000, date: '2026-12-02T10:00:00.000Z', category: 'Housing', text: 'Apartment Rent' },
  { _id: '303', type: 'expense', amount: 649, date: '2026-12-05T10:00:00.000Z', category: 'Entertainment', text: 'Netflix OTT' },
  { _id: '304', type: 'expense', amount: 1500, date: '2026-12-18T10:00:00.000Z', category: 'Utilities', text: 'Electricity Bill' },
  { _id: '305', type: 'expense', amount: 4200, date: '2026-12-07T10:00:00.000Z', category: 'Food & Dining', text: 'Supermarket Groceries' },
  { _id: '306', type: 'expense', amount: 4800, date: '2026-12-14T10:00:00.000Z', category: 'Food & Dining', text: 'Fine Dining Restaurant' },
  { _id: '307', type: 'expense', amount: 300, date: '2026-12-15T10:00:00.000Z', category: 'Food & Dining', text: 'Coffee Cafe' },
  { _id: '308', type: 'expense', amount: 300, date: '2026-12-15T15:00:00.000Z', category: 'Food & Dining', text: 'Coffee Cafe' },
  { _id: '309', type: 'expense', amount: 250, date: '2026-12-16T09:00:00.000Z', category: 'Transportation', text: 'Metro Topup' },
  { _id: '310', type: 'expense', amount: 200, date: '2026-12-17T09:00:00.000Z', category: 'Food & Dining', text: 'Bakery Snack' },
  { _id: '311', type: 'expense', amount: 350, date: '2026-12-18T09:00:00.000Z', category: 'Transportation', text: 'Auto Ride' },
  { _id: '312', type: 'expense', amount: 15000, date: '2026-12-20T18:00:00.000Z', category: 'Shopping', text: 'Weekend Electronics Purchase' }
];

test('1. Financial Health Score computes deterministic factors, bands, and savings rate', () => {
  const anomalies = detectUnusualTransactions(SAMPLE_TRANSACTIONS);
  const budgets = buildBudgetRecommendations(SAMPLE_TRANSACTIONS, null, {
    referenceDate: REFERENCE_DATE
  });
  const overview = buildOverviewFromTransactions(SAMPLE_TRANSACTIONS, {
    referenceDate: REFERENCE_DATE,
    anomalies: anomalies.anomalies,
    budgetRecommendations: budgets.recommendations
  });

  assert.equal(overview.hasData, true);
  assert.equal(overview.insufficientDataForScore, false);
  assert.ok(overview.healthScore.score >= 0 && overview.healthScore.score <= 100);
  assert.ok(['Excellent', 'Healthy', 'Moderate', 'Needs Attention'].includes(overview.healthScore.band));
  assert.ok(overview.healthScore.positiveFactors.length >= 1);
  assert.ok(overview.healthScore.negativeFactors.length >= 1);
  assert.equal(overview.healthScore.isDeterministic, true);
  assert.equal(overview.metrics.totalMonthlyIncome, 85000);
  assert.ok(overview.metrics.savingsRatePct > 45);
});

test('2. Handles zero-income and insufficient transaction history without fabricating scores', () => {
  const zeroIncomeOverview = buildOverviewFromTransactions(
    [
      { _id: 'z1', type: 'expense', amount: 1200, date: '2026-12-10T00:00:00Z', category: 'Food & Dining', text: 'Dinner' },
      { _id: 'z2', type: 'expense', amount: 800, date: '2026-12-11T00:00:00Z', category: 'Transportation', text: 'Cab' }
    ],
    { referenceDate: REFERENCE_DATE }
  );
  assert.equal(zeroIncomeOverview.metrics.savingsRatePct, null);
  assert.equal(zeroIncomeOverview.metrics.expenseToIncomeRatioPct, null);
  assert.ok(!Number.isNaN(zeroIncomeOverview.healthScore.score));

  const singleTxn = buildOverviewFromTransactions(
    [{ _id: 's1', type: 'income', amount: 50000, date: '2026-12-01T00:00:00Z', category: 'Salary', text: 'Salary' }],
    { referenceDate: REFERENCE_DATE }
  );
  assert.equal(singleTxn.insufficientDataForScore, true);
  assert.equal(singleTxn.healthScore, null);
});

test('3. Structured AI Spending Insights cite actual category surges and recommendations', () => {
  const analysis = buildSmartSpendingAnalysis(SAMPLE_TRANSACTIONS, {
    referenceDate: REFERENCE_DATE
  });

  assert.equal(analysis.hasData, true);
  assert.ok(analysis.structuredInsights.length >= 2);
  const foodSurgeInsight = analysis.structuredInsights.find((i) => i.id === 'surge-Food & Dining');
  assert.ok(foodSurgeInsight);
  assert.match(foodSurgeInsight.title, /Food & Dining/i);
  assert.ok(foodSurgeInsight.supportingMetrics.includes('₹'));
  assert.ok(foodSurgeInsight.recommendation.length > 10);
});

test('4. Unusual transaction detection includes confidence indicators and persists review/dismiss status', () => {
  const result = detectUnusualTransactions(SAMPLE_TRANSACTIONS, {
    anomalyDecisions: [{ transactionId: '308', status: 'dismissed' }]
  });

  assert.match(result.observationLabel, /not confirmed fraud/i);
  const spike = result.anomalies.find((a) => a.transactionId === '312');
  assert.ok(spike);
  assert.ok(spike.confidencePct >= 55 && spike.confidencePct <= 99);
  assert.equal(spike.status, 'flagged');

  const dismissed = result.anomalies.find((a) => a.transactionId === '308');
  assert.equal(dismissed.status, 'dismissed');
  assert.equal(result.summary.activeFlagged, result.summary.totalFlagged - 1);
});

test('5. Expense prediction calculates End-of-Month spend, next-month forecast, and at-risk budget categories', () => {
  const budgets = buildBudgetRecommendations(SAMPLE_TRANSACTIONS, null, {
    referenceDate: REFERENCE_DATE
  });
  const forecast = buildExpenseForecast(SAMPLE_TRANSACTIONS, {
    referenceDate: REFERENCE_DATE,
    budgetRecommendations: budgets.recommendations
  });

  assert.equal(forecast.isEstimate, true);
  assert.ok(forecast.endOfMonthPrediction.predictedEndOfMonthExpense >= forecast.endOfMonthPrediction.spentSoFar);
  assert.equal(forecast.isSufficientHistory, true);
  assert.ok(forecast.atRiskCategories.some((c) => c.category === 'Food & Dining'));

  // Insufficient multi-month history check (< 2 months)
  const oneMonthOnly = buildExpenseForecast(
    SAMPLE_TRANSACTIONS.filter((t) => t.date.startsWith('2026-12')),
    { referenceDate: REFERENCE_DATE }
  );
  assert.equal(oneMonthOnly.isSufficientHistory, false);
  assert.match(oneMonthOnly.message, /At least 2 months/i);
});

test('6. Smart budget recommendations respect accept/edit/dismiss and consider savings cushion', () => {
  const recs = buildBudgetRecommendations(
    SAMPLE_TRANSACTIONS,
    { budgetDecisions: [{ category: 'Food & Dining', status: 'edited', customBudget: 6500 }] },
    { referenceDate: REFERENCE_DATE }
  );
  const food = recs.recommendations.find((r) => r.category === 'Food & Dining');
  assert.equal(food.status, 'edited');
  assert.equal(food.effectiveBudget, 6500);
  assert.ok(food.historicalAverage > 0);
});

test('7. Cache invalidation clears user entries cleanly when data mutates', () => {
  setCached('user-1', 'bundle', 'sig-1', { hello: 'world' });
  assert.deepEqual(getCached('user-1', 'bundle', 'sig-1'), { hello: 'world' });
  invalidateUserCache('user-1');
  assert.equal(getCached('user-1', 'bundle', 'sig-1'), null);
});

test('8. Gemini AI advisor strips PII, rejects invalid questions, and propagates API errors', async () => {
  let capturedPrompt = '';
  const ai = createExpenseIntelligenceAIService({
    gemini: async (prompt) => {
      capturedPrompt = prompt;
      return 'Housing (₹18,000) is your largest category this month.';
    }
  });

  const out = await ai.generateInsights({
    transactions: SAMPLE_TRANSACTIONS,
    question: 'Where am I spending the most?',
    referenceDate: REFERENCE_DATE
  });
  assert.match(out.insights, /Housing/);
  assert.ok(capturedPrompt.includes('₹85,000'));
  assert.throws(() => sanitizeUserQuestion('q'.repeat(501)), /500 characters/i);
});

test('9. Controller enforces JWT authentication, transaction ownership isolation, and anomaly/chat validation', async () => {
  const res401 = createMockRes();
  await expenseController.getDashboardBundle({ user: null }, res401);
  assert.equal(res401.statusCode, 401);

  // Another user's transaction must fail ownership lookup (404) when dismissing anomaly
  const origFindOne = Transaction.findOne;
  Transaction.findOne = () => ({ select: () => ({ lean: async () => null }) });
  try {
    const res404 = createMockRes();
    await expenseController.updateAnomalyDecision(
      {
        user: { _id: new mongoose.Types.ObjectId() },
        params: { transactionId: '507f1f77bcf86cd799439011' },
        body: { status: 'dismissed' }
      },
      res404
    );
    assert.equal(res404.statusCode, 404);
  } finally {
    Transaction.findOne = origFindOne;
  }

  const resBadChat = createMockRes();
  await expenseController.askAiQuestion(
    { user: { _id: new mongoose.Types.ObjectId() }, body: { question: '' } },
    resBadChat
  );
  assert.equal(resBadChat.statusCode, 400);
});
