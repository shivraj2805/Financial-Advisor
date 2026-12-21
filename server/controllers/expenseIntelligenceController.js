const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const ExpenseIntelligencePreference = require('../models/ExpenseIntelligencePreference');
const {
  getUserTransactionSignature,
  loadUserTransactions,
  buildOverviewFromTransactions,
  buildSmartSpendingAnalysis
} = require('../services/expenseIntelligenceService');
const { detectUnusualTransactions } = require('../services/expenseAnomalyDetectionService');
const { buildExpenseForecast } = require('../services/expenseForecastService');
const { buildBudgetRecommendations } = require('../services/expenseBudgetRecommendationService');
const { detectRecurringExpenses } = require('../services/recurringExpenseDetectionService');
const expenseAiService = require('../services/expenseIntelligenceAIService');
const {
  DEFAULT_AI_TTL_MS,
  getCached,
  setCached,
  invalidateUserCache
} = require('../services/expenseIntelligenceCache');

const VALID_EXPENSE_CATEGORIES = new Set(
  Transaction.schema.path('category').enumValues || []
);

function getUserId(req) {
  return req.user?._id || null;
}

async function computeBundleCached(userId) {
  const prefDoc = await ExpenseIntelligencePreference.findOne({ userId }).lean();
  const signature = await getUserTransactionSignature(userId, prefDoc?.updatedAt);
  const cached = getCached(userId, 'bundle', signature);
  if (cached) {
    return { ...cached, cached: true, signature };
  }

  const transactions = await loadUserTransactions(userId);
  const budgets = buildBudgetRecommendations(transactions, prefDoc);
  const anomalies = detectUnusualTransactions(transactions, prefDoc);
  const overview = buildOverviewFromTransactions(transactions, {
    budgetRecommendations: budgets.recommendations,
    anomalies: anomalies.anomalies
  });
  const insights = buildSmartSpendingAnalysis(transactions);
  const forecast = buildExpenseForecast(transactions, {
    budgetRecommendations: budgets.recommendations
  });
  const recurring = detectRecurringExpenses(transactions, prefDoc);

  const bundle = {
    overview,
    insights,
    anomalies,
    forecast,
    budgets,
    recurring
  };
  setCached(userId, 'bundle', signature, bundle);
  return { ...bundle, cached: false, signature };
}

exports.getDashboardBundle = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const data = await computeBundleCached(userId);
    return res.json({ success: true, data });
  } catch (err) {
    console.error('Expense intelligence bundle error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: 'Failed to load AI financial intelligence dashboard.'
    });
  }
};

exports.getOverview = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const { overview } = await computeBundleCached(userId);
    return res.json({ success: true, data: overview });
  } catch (err) {
    console.error('Expense intelligence overview error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: 'Failed to generate financial health overview.'
    });
  }
};

exports.getSpendingAnalysis = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const { insights } = await computeBundleCached(userId);
    return res.json({ success: true, data: insights });
  } catch (err) {
    console.error('Expense spending analysis error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: 'Failed to analyze spending patterns.'
    });
  }
};

exports.getAnomalies = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const { anomalies } = await computeBundleCached(userId);
    return res.json({ success: true, data: anomalies });
  } catch (err) {
    console.error('Expense anomaly detection error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: 'Failed to detect unusual spending observations.'
    });
  }
};

exports.updateAnomalyDecision = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const transactionId = String(req.params.transactionId || '').trim();
    if (!transactionId) {
      return res.status(400).json({ success: false, error: 'Transaction ID is required.' });
    }
    if (!mongoose.Types.ObjectId.isValid(transactionId)) {
      return res.status(400).json({ success: false, error: 'Invalid transaction ID format.' });
    }

    const { status } = req.body || {};
    if (!['flagged', 'reviewed', 'dismissed'].includes(status)) {
      return res.status(400).json({
        success: false,
        error: 'Status must be flagged, reviewed, or dismissed.'
      });
    }

    // Verify user owns this transaction in MongoDB before saving anomaly decision
    const ownedTxn = await Transaction.findOne({ _id: transactionId, userId }).select('_id').lean();
    if (!ownedTxn) {
      return res.status(404).json({
        success: false,
        error: 'Transaction not found for this account.'
      });
    }

    let pref = await ExpenseIntelligencePreference.findOne({ userId });
    if (!pref) {
      pref = new ExpenseIntelligencePreference({
        userId,
        budgetDecisions: [],
        subscriptionDecisions: [],
        anomalyDecisions: []
      });
    }

    const idx = pref.anomalyDecisions.findIndex((a) => a.transactionId === transactionId);
    const entry = { transactionId, status, updatedAt: new Date() };
    if (idx >= 0) pref.anomalyDecisions[idx] = entry;
    else pref.anomalyDecisions.push(entry);

    await pref.save();
    invalidateUserCache(userId);

    const { anomalies } = await computeBundleCached(userId);
    return res.json({ success: true, data: anomalies });
  } catch (err) {
    console.error('Update anomaly decision error:', err.message);
    return res.status(500).json({
      success: false,
      error: 'Failed to update unusual transaction status.'
    });
  }
};

exports.getForecast = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const { forecast } = await computeBundleCached(userId);
    return res.json({ success: true, data: forecast });
  } catch (err) {
    console.error('Expense forecast error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: 'Failed to compute spending predictions.'
    });
  }
};

exports.getBudgetRecommendations = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const { budgets } = await computeBundleCached(userId);
    return res.json({ success: true, data: budgets });
  } catch (err) {
    console.error('Expense budget recommendation error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: 'Failed to compute budget recommendations.'
    });
  }
};

exports.updateBudgetDecision = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const category = decodeURIComponent(String(req.params.category || '')).trim();
    if (!category || !VALID_EXPENSE_CATEGORIES.has(category)) {
      return res.status(400).json({ success: false, error: 'Invalid expense category.' });
    }

    const { status, customBudget } = req.body || {};
    if (!['accepted', 'edited', 'dismissed', 'suggested'].includes(status)) {
      return res.status(400).json({
        success: false,
        error: 'Status must be accepted, edited, dismissed, or suggested.'
      });
    }

    let parsedCustomBudget;
    if (status === 'edited') {
      parsedCustomBudget = Number(customBudget);
      if (!Number.isFinite(parsedCustomBudget) || parsedCustomBudget <= 0 || parsedCustomBudget > 10000000) {
        return res.status(400).json({
          success: false,
          error: 'Custom budget must be a valid positive number up to ₹1,00,00,000.'
        });
      }
    }

    let pref = await ExpenseIntelligencePreference.findOne({ userId });
    if (!pref) {
      pref = new ExpenseIntelligencePreference({
        userId,
        budgetDecisions: [],
        subscriptionDecisions: [],
        anomalyDecisions: []
      });
    }

    const idx = pref.budgetDecisions.findIndex((b) => b.category === category);
    const nextEntry = {
      category,
      status,
      ...(parsedCustomBudget !== undefined ? { customBudget: parsedCustomBudget } : {}),
      updatedAt: new Date()
    };

    if (idx >= 0) {
      pref.budgetDecisions[idx] = {
        ...(pref.budgetDecisions[idx].toObject?.() || pref.budgetDecisions[idx]),
        ...nextEntry
      };
    } else {
      pref.budgetDecisions.push(nextEntry);
    }

    await pref.save();
    invalidateUserCache(userId);

    const { budgets } = await computeBundleCached(userId);
    return res.json({ success: true, data: budgets });
  } catch (err) {
    console.error('Update budget decision error:', err.message);
    return res.status(500).json({
      success: false,
      error: 'Failed to update budget recommendation decision.'
    });
  }
};

exports.getRecurringExpenses = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const { recurring } = await computeBundleCached(userId);
    return res.json({ success: true, data: recurring });
  } catch (err) {
    console.error('Recurring expense detection error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: 'Failed to detect recurring expenses.'
    });
  }
};

exports.updateRecurringDecision = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const signatureKey = decodeURIComponent(String(req.params.signatureKey || '')).trim().slice(0, 120);
    if (!signatureKey) {
      return res.status(400).json({ success: false, error: 'Subscription signature is required.' });
    }

    const { status, name } = req.body || {};
    if (!['confirmed', 'dismissed', 'suspected'].includes(status)) {
      return res.status(400).json({
        success: false,
        error: 'Status must be confirmed, dismissed, or suspected.'
      });
    }

    let pref = await ExpenseIntelligencePreference.findOne({ userId });
    if (!pref) {
      pref = new ExpenseIntelligencePreference({
        userId,
        budgetDecisions: [],
        subscriptionDecisions: [],
        anomalyDecisions: []
      });
    }

    const idx = pref.subscriptionDecisions.findIndex((s) => s.signatureKey === signatureKey);
    const entry = {
      signatureKey,
      name: String(name || signatureKey).trim().slice(0, 120),
      status,
      updatedAt: new Date()
    };

    if (idx >= 0) pref.subscriptionDecisions[idx] = entry;
    else pref.subscriptionDecisions.push(entry);

    await pref.save();
    invalidateUserCache(userId);

    const { recurring } = await computeBundleCached(userId);
    return res.json({ success: true, data: recurring });
  } catch (err) {
    console.error('Update recurring decision error:', err.message);
    return res.status(500).json({
      success: false,
      error: 'Failed to update subscription status.'
    });
  }
};

exports.generateAiInsights = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const prefDoc = await ExpenseIntelligencePreference.findOne({ userId }).lean();
    const signature = await getUserTransactionSignature(userId, prefDoc?.updatedAt);
    const cachedAi = getCached(userId, 'ai_briefing', signature);
    if (cachedAi) {
      return res.json({ success: true, data: { ...cachedAi, cached: true } });
    }

    const transactions = await loadUserTransactions(userId);
    const result = await expenseAiService.generateInsights({
      transactions,
      preferenceDoc: prefDoc,
      question: ''
    });
    setCached(userId, 'ai_briefing', signature, result, DEFAULT_AI_TTL_MS);

    return res.json({ success: true, data: { ...result, cached: false } });
  } catch (err) {
    console.error('Expense AI insights error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'Unable to generate Gemini AI expense insights right now.'
    });
  }
};

exports.askAiQuestion = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const { question, conversationHistory } = req.body || {};
    if (question === undefined || question === null || typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid financial question.'
      });
    }

    const [transactions, preferenceDoc] = await Promise.all([
      loadUserTransactions(userId),
      ExpenseIntelligencePreference.findOne({ userId }).lean()
    ]);

    const result = await expenseAiService.generateInsights({
      transactions,
      preferenceDoc,
      question,
      conversationHistory
    });

    return res.json({ success: true, data: result });
  } catch (err) {
    console.error('Expense AI Q&A error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'Unable to answer expense question right now.'
    });
  }
};
