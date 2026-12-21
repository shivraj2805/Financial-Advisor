/**
 * Expense Intelligence Calculation & Spending Insights Service.
 *
 * Uses actual user transactions strictly as source of truth.
 * Computes deterministic Financial Health Score (0-100) across:
 *   - Savings rate
 *   - Expense-to-income ratio
 *   - Spending consistency
 *   - Budget adherence (when budgets exist)
 *   - Unusual spending patterns
 *
 * Never fabricates arbitrary scores when data is insufficient.
 */

const Transaction = require('../models/Transaction');
const mongoose = require('mongoose');

const ESSENTIAL_CATEGORIES = new Set([
  'Housing',
  'Utilities',
  'Healthcare',
  'Education',
  'Insurance'
]);

const DISCRETIONARY_CATEGORIES = new Set([
  'Entertainment',
  'Shopping',
  'Travel'
]);

const SEMI_ESSENTIAL_CATEGORIES = new Set([
  'Food & Dining',
  'Transportation',
  'Other'
]);

const SMALL_TXN_THRESHOLD_INR = 500;

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function getMonthKeyUTC(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function shiftMonthKey(monthKey, deltaMonths) {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC'
  });
}

function getDaysInMonthUTC(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function normalizeTransactions(rawTransactions = []) {
  const seenIds = new Set();
  const normalized = [];

  for (const raw of rawTransactions) {
    if (!raw) continue;
    const idStr = raw._id ? String(raw._id) : null;
    if (idStr) {
      if (seenIds.has(idStr)) continue;
      seenIds.add(idStr);
    }

    const dt = new Date(raw.date || raw.createdAt);
    if (Number.isNaN(dt.getTime())) continue;

    const amountNum = Number(raw.amount);
    if (!Number.isFinite(amountNum) || amountNum === 0) continue;

    const rawType = raw.type === 'income' ? 'income' : 'expense';
    const textLower = String(raw.text || '').toLowerCase();
    const isRefundText = /\b(refund|cashback|reversal|reversed)\b/i.test(textLower);
    const signedExpenseEffect =
      rawType === 'expense' ? (amountNum < 0 || isRefundText ? -Math.abs(amountNum) : amountNum) : 0;

    normalized.push({
      _id: idStr || `anon-${normalized.length}`,
      type: rawType,
      amount: Math.abs(amountNum),
      signedExpense: signedExpenseEffect,
      isRefund: rawType === 'expense' && (amountNum < 0 || isRefundText),
      date: dt,
      monthKey: getMonthKeyUTC(dt),
      dayOfWeek: dt.getUTCDay(),
      isWeekend: dt.getUTCDay() === 0 || dt.getUTCDay() === 6,
      category: raw.category || (rawType === 'income' ? 'Other Income' : 'Other'),
      text: String(raw.text || '').trim(),
      merchant: String(raw.extractedData?.merchant || '').trim(),
      notes: String(raw.notes || '').trim(),
      source: raw.source || 'manual'
    });
  }

  normalized.sort((a, b) => b.date.getTime() - a.date.getTime());
  return normalized;
}

/**
 * Computes fast MongoDB aggregation signature to power cache invalidation
 * without pulling full documents repeatedly when nothing changed.
 */
async function getUserTransactionSignature(userId, prefUpdatedAt = null) {
  if (!userId || typeof Transaction.aggregate !== 'function') {
    return `${String(userId)}:${Date.now()}`;
  }
  const queryUserId = mongoose.Types.ObjectId.isValid(userId)
    ? new mongoose.Types.ObjectId(userId)
    : userId;

  const agg = await Transaction.aggregate([
    { $match: { userId: queryUserId } },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        totalAmount: { $sum: '$amount' },
        maxUpdatedAt: { $max: '$updatedAt' },
        maxDate: { $max: '$date' }
      }
    }
  ]);

  const row = agg?.[0];
  const todayKey = new Date().toISOString().slice(0, 10);
  const prefTs = prefUpdatedAt ? new Date(prefUpdatedAt).getTime() : 0;
  if (!row) return `${todayKey}:0:0:0:0:${prefTs}`;
  const upd = row.maxUpdatedAt ? new Date(row.maxUpdatedAt).getTime() : 0;
  const maxD = row.maxDate ? new Date(row.maxDate).getTime() : 0;
  return `${todayKey}:${row.count}:${round2(row.totalAmount)}:${upd}:${maxD}:${prefTs}`;
}

async function loadUserTransactions(userId) {
  if (!userId) {
    const err = new Error('User ID is required');
    err.statusCode = 401;
    throw err;
  }

  const queryUserId = mongoose.Types.ObjectId.isValid(userId)
    ? new mongoose.Types.ObjectId(userId)
    : userId;

  const docs = await Transaction.find({ userId: queryUserId })
    .select('type amount date category text notes source extractedData createdAt updatedAt')
    .sort({ date: -1 })
    .lean();

  return normalizeTransactions(docs);
}

function aggregateByMonthAndCategory(transactions = [], referenceDate = new Date()) {
  const refMonthKey = getMonthKeyUTC(referenceDate);
  const monthsMap = new Map();

  for (const tx of transactions) {
    if (!tx.monthKey) continue;
    if (!monthsMap.has(tx.monthKey)) {
      monthsMap.set(tx.monthKey, {
        monthKey: tx.monthKey,
        label: formatMonthLabel(tx.monthKey),
        income: 0,
        expense: 0,
        refunds: 0,
        netSavings: 0,
        transactionCount: 0,
        expenseCount: 0,
        incomeCount: 0,
        categoryTotals: {},
        essentialExpense: 0,
        discretionaryExpense: 0,
        semiEssentialExpense: 0,
        activeDays: new Set()
      });
    }

    const bucket = monthsMap.get(tx.monthKey);
    bucket.transactionCount += 1;
    bucket.activeDays.add(tx.date.toISOString().slice(0, 10));

    if (tx.type === 'income') {
      bucket.income += tx.amount;
      bucket.incomeCount += 1;
    } else {
      bucket.expense = Math.max(0, bucket.expense + tx.signedExpense);
      if (tx.isRefund) bucket.refunds += tx.amount;
      bucket.expenseCount += 1;
      bucket.categoryTotals[tx.category] = Math.max(
        0,
        (bucket.categoryTotals[tx.category] || 0) + tx.signedExpense
      );

      if (ESSENTIAL_CATEGORIES.has(tx.category)) {
        bucket.essentialExpense = Math.max(0, bucket.essentialExpense + tx.signedExpense);
      } else if (DISCRETIONARY_CATEGORIES.has(tx.category)) {
        bucket.discretionaryExpense = Math.max(0, bucket.discretionaryExpense + tx.signedExpense);
      } else {
        bucket.semiEssentialExpense = Math.max(0, bucket.semiEssentialExpense + tx.signedExpense);
      }
    }
  }

  for (const bucket of monthsMap.values()) {
    bucket.income = round2(bucket.income);
    bucket.expense = round2(bucket.expense);
    bucket.refunds = round2(bucket.refunds);
    bucket.netSavings = round2(bucket.income - bucket.expense);
    bucket.essentialExpense = round2(bucket.essentialExpense);
    bucket.discretionaryExpense = round2(bucket.discretionaryExpense);
    bucket.semiEssentialExpense = round2(bucket.semiEssentialExpense);
    bucket.activeDayCount = bucket.activeDays.size;
    delete bucket.activeDays;
  }

  const sortedMonthKeys = Array.from(monthsMap.keys()).sort();
  return { refMonthKey, monthsMap, sortedMonthKeys };
}

/**
 * Deterministic Financial Health Overview & Score (0–100).
 * Accepts optional budgetSummary and anomalySummary so budget adherence
 * and unusual spending directly enter the score calculation.
 */
function buildOverviewFromTransactions(rawTransactions = [], options = {}) {
  const referenceDate = options.referenceDate ? new Date(options.referenceDate) : new Date();
  const transactions = normalizeTransactions(rawTransactions);

  if (transactions.length === 0) {
    return {
      hasData: false,
      insufficientDataForScore: true,
      insufficientHistory: true,
      dataStatus: 'empty',
      message: 'Add income and expense transactions to unlock AI Financial Intelligence.',
      activeMonthKey: getMonthKeyUTC(referenceDate),
      activeMonthLabel: formatMonthLabel(getMonthKeyUTC(referenceDate)),
      metrics: null,
      healthScore: null,
      healthObservations: [],
      categoryBreakdown: [],
      monthlySeries: []
    };
  }

  const { refMonthKey, monthsMap, sortedMonthKeys } = aggregateByMonthAndCategory(
    transactions,
    referenceDate
  );

  const currentBucket = monthsMap.get(refMonthKey);
  const activeMonthKey =
    currentBucket && currentBucket.transactionCount > 0
      ? refMonthKey
      : sortedMonthKeys[sortedMonthKeys.length - 1];
  const isCurrentCalendarMonth = activeMonthKey === refMonthKey;
  const activeBucket = monthsMap.get(activeMonthKey);
  const prevMonthKey = shiftMonthKey(activeMonthKey, -1);
  const prevBucket = monthsMap.get(prevMonthKey) || null;

  const monthlyIncome = activeBucket.income;
  const monthlyExpenses = activeBucket.expense;
  const monthlySavings = round2(monthlyIncome - monthlyExpenses);
  const savingsRatePct =
    monthlyIncome > 0 ? round2(((monthlyIncome - monthlyExpenses) / monthlyIncome) * 100) : null;
  const expenseToIncomeRatioPct =
    monthlyIncome > 0 ? round2((monthlyExpenses / monthlyIncome) * 100) : null;

  const totalDaysInActiveMonth = getDaysInMonthUTC(activeMonthKey);
  const elapsedDays = isCurrentCalendarMonth
    ? Math.max(1, Math.min(totalDaysInActiveMonth, referenceDate.getUTCDate()))
    : totalDaysInActiveMonth;
  const averageDailyExpenditure = round2(monthlyExpenses / elapsedDays);

  const essentialSpending = activeBucket.essentialExpense;
  const discretionarySpending = activeBucket.discretionaryExpense;
  const semiEssentialSpending = activeBucket.semiEssentialExpense;

  const categoryEntries = Object.entries(activeBucket.categoryTotals)
    .filter(([, amt]) => amt > 0)
    .sort((a, b) => b[1] - a[1]);

  const highestSpendingCategory =
    categoryEntries.length > 0
      ? {
          category: categoryEntries[0][0],
          amount: round2(categoryEntries[0][1]),
          sharePct:
            monthlyExpenses > 0 ? round2((categoryEntries[0][1] / monthlyExpenses) * 100) : 0
        }
      : null;

  const momExpenseDelta =
    prevBucket && prevBucket.expense > 0
      ? {
          previousMonthKey: prevMonthKey,
          previousMonthLabel: formatMonthLabel(prevMonthKey),
          previousMonthExpenses: prevBucket.expense,
          amountChange: round2(monthlyExpenses - prevBucket.expense),
          pctChange: round2(((monthlyExpenses - prevBucket.expense) / prevBucket.expense) * 100)
        }
      : null;

  // Check if sufficient data exists to score meaningfully (>= 2 transactions & expenses > 0)
  const hasAnyExpense = transactions.some((t) => t.type === 'expense' && t.signedExpense > 0);
  const insufficientDataForScore = transactions.length < 2 || !hasAnyExpense;

  const positiveFactors = [];
  const negativeFactors = [];
  const observations = [];
  let healthScoreObj = null;

  const discretionaryPct =
    monthlyExpenses > 0 ? round2((discretionarySpending / monthlyExpenses) * 100) : 0;

  if (!insufficientDataForScore) {
    // 1. Savings rate (0..30 pts)
    let savingsPts = 10;
    if (monthlyIncome > 0) {
      if (savingsRatePct >= 30) {
        savingsPts = 30;
        positiveFactors.push(`Strong savings rate (${savingsRatePct}% of income saved)`);
        observations.push({
          type: 'positive',
          title: 'Strong Savings Rate',
          detail: `You retained ${savingsRatePct}% (₹${Math.round(monthlySavings).toLocaleString('en-IN')}) in ${activeBucket.label}.`
        });
      } else if (savingsRatePct >= 15) {
        savingsPts = 22;
        positiveFactors.push(`Positive savings rate (${savingsRatePct}% saved)`);
        observations.push({
          type: 'positive',
          title: 'Healthy Savings Buffer',
          detail: `Your ${savingsRatePct}% savings rate keeps net cashflow positive.`
        });
      } else if (savingsRatePct >= 0) {
        savingsPts = 13;
        negativeFactors.push(`Narrow savings margin (${savingsRatePct}%)`);
        observations.push({
          type: 'warning',
          title: 'Thin Savings Cushion',
          detail: `Savings rate is ${savingsRatePct}%. Moving toward 20%+ provides stronger safety.`
        });
      } else {
        savingsPts = 0;
        negativeFactors.push(`Expenses exceed monthly income by ₹${Math.abs(Math.round(monthlySavings)).toLocaleString('en-IN')}`);
        observations.push({
          type: 'risk',
          title: 'Deficit Cashflow',
          detail: `Outflows exceeded recorded income by ₹${Math.abs(Math.round(monthlySavings)).toLocaleString('en-IN')}.`
        });
      }
    } else {
      negativeFactors.push('No income recorded in active month to measure savings rate');
      observations.push({
        type: 'info',
        title: 'Income Missing for Active Month',
        detail: `Log income entries in ${activeBucket.label} to unlock exact savings-rate scoring.`
      });
    }

    // 2. Expense-to-income ratio (0..20 pts)
    let ratioPts = 10;
    if (expenseToIncomeRatioPct !== null) {
      if (expenseToIncomeRatioPct <= 60) {
        ratioPts = 20;
        positiveFactors.push(`Disciplined expense-to-income ratio (${expenseToIncomeRatioPct}%)`);
      } else if (expenseToIncomeRatioPct <= 85) {
        ratioPts = 14;
      } else if (expenseToIncomeRatioPct <= 100) {
        ratioPts = 7;
        negativeFactors.push(`High expense-to-income ratio (${expenseToIncomeRatioPct}%)`);
      } else {
        ratioPts = 0;
        negativeFactors.push(`Expense-to-income ratio above 100% (${expenseToIncomeRatioPct}%)`);
      }
    }

    // 3. Spending consistency (0..15 pts)
    let consistencyPts = 10;
    if (momExpenseDelta) {
      if (momExpenseDelta.pctChange <= -5) {
        consistencyPts = 15;
        positiveFactors.push(`Spending dropped ${Math.abs(momExpenseDelta.pctChange)}% vs ${momExpenseDelta.previousMonthLabel}`);
      } else if (Math.abs(momExpenseDelta.pctChange) <= 12) {
        consistencyPts = 13;
        positiveFactors.push('Consistent month-over-month expenditure pace');
      } else if (momExpenseDelta.pctChange >= 25) {
        consistencyPts = 4;
        negativeFactors.push(`Monthly spend spiked +${momExpenseDelta.pctChange}% vs ${momExpenseDelta.previousMonthLabel}`);
      } else {
        consistencyPts = 8;
      }
    }

    // 4. Budget adherence / Discretionary balance (0..20 pts)
    let budgetPts = 14;
    const budgetRecs = options.budgetRecommendations || [];
    const activeBudgets = budgetRecs.filter(
      (b) => b.status === 'accepted' || b.status === 'edited'
    );
    if (activeBudgets.length > 0) {
      const overCount = activeBudgets.filter((b) => b.isOverBudget).length;
      const adherenceRatio = (activeBudgets.length - overCount) / activeBudgets.length;
      budgetPts = Math.round(adherenceRatio * 20);
      if (overCount === 0) {
        positiveFactors.push(`All ${activeBudgets.length} active category budget(s) on track`);
      } else {
        negativeFactors.push(`${overCount} of ${activeBudgets.length} active category budget(s) exceeded`);
      }
    } else if (monthlyExpenses > 0) {
      if (discretionaryPct <= 25) {
        budgetPts = 18;
        positiveFactors.push(`Low discretionary spend share (${discretionaryPct}%)`);
      } else if (discretionaryPct <= 38) {
        budgetPts = 12;
      } else {
        budgetPts = 5;
        negativeFactors.push(`Elevated discretionary spend (${discretionaryPct}% of total)`);
      }
    }

    // 5. Unusual spending patterns (0..15 pts)
    const activeAnomalies = (options.anomalies || []).filter((a) => a.status !== 'dismissed');
    let anomalyPts = 15;
    if (activeAnomalies.length > 0) {
      const highCount = activeAnomalies.filter((a) => a.severity === 'High').length;
      anomalyPts = Math.max(2, 15 - highCount * 6 - (activeAnomalies.length - highCount) * 3);
      negativeFactors.push(`${activeAnomalies.length} unusual spending observation(s) flagged`);
    } else if (transactions.length >= 4) {
      positiveFactors.push('No major unusual spending spikes detected');
    }

    const totalScore = Math.max(
      0,
      Math.min(100, Math.round(savingsPts + ratioPts + consistencyPts + budgetPts + anomalyPts))
    );
    const band =
      totalScore >= 85
        ? 'Excellent'
        : totalScore >= 70
          ? 'Healthy'
          : totalScore >= 50
            ? 'Moderate'
            : 'Needs Attention';

    const scoreExplanation =
      band === 'Excellent'
        ? 'Strong savings cushion, balanced discretionary spending, and stable monthly expenditure.'
        : band === 'Healthy'
          ? 'Positive financial trajectory with manageable spending consistency and controlled risks.'
          : band === 'Moderate'
            ? 'Cashflow is stable, though tighter category budgets or trimming spikes can lift your score.'
            : 'Monthly outflows are straining income or showing sharp spikes; review budgets and top drivers.';

    healthScoreObj = {
      score: totalScore,
      band,
      explanation: scoreExplanation,
      positiveFactors,
      negativeFactors,
      breakdown: {
        savingsRatePts: savingsPts,
        expenseToIncomePts: ratioPts,
        consistencyPts,
        budgetAdherencePts: budgetPts,
        anomalyControlPts: anomalyPts
      },
      isDeterministic: true
    };
  } else {
    observations.push({
      type: 'info',
      title: 'More Data Needed for Health Score',
      detail: 'Log at least 2 transactions including expense entries so FinAdvise can compute an accurate, non-fabricated Financial Health Score.'
    });
  }

  const monthlySeries = sortedMonthKeys.slice(-6).map((mk) => {
    const b = monthsMap.get(mk);
    return {
      monthKey: b.monthKey,
      month: b.label,
      income: b.income,
      expense: b.expense,
      savings: b.netSavings
    };
  });

  const categoryBreakdown = categoryEntries.map(([category, amount]) => ({
    category,
    amount: round2(amount),
    sharePct: monthlyExpenses > 0 ? round2((amount / monthlyExpenses) * 100) : 0,
    classification: ESSENTIAL_CATEGORIES.has(category)
      ? 'Essential'
      : DISCRETIONARY_CATEGORIES.has(category)
        ? 'Discretionary'
        : 'Everyday Flexible'
  }));

  return {
    hasData: true,
    insufficientDataForScore,
    insufficientHistory: sortedMonthKeys.length < 2,
    dataStatus: sortedMonthKeys.length < 2 ? 'partial_history' : 'sufficient',
    totalTransactionsAnalyzed: transactions.length,
    monthsTrackedCount: sortedMonthKeys.length,
    activeMonthKey,
    activeMonthLabel: activeBucket.label,
    isCurrentCalendarMonth,
    isIncompleteMonth: isCurrentCalendarMonth && elapsedDays < totalDaysInActiveMonth,
    elapsedDaysInActiveMonth: elapsedDays,
    totalDaysInActiveMonth,
    metrics: {
      totalMonthlyIncome: monthlyIncome,
      totalMonthlyExpenses: monthlyExpenses,
      monthlySavings,
      savingsRatePct,
      expenseToIncomeRatioPct,
      essentialSpending,
      discretionarySpending,
      semiEssentialSpending,
      essentialSharePct: monthlyExpenses > 0 ? round2((essentialSpending / monthlyExpenses) * 100) : 0,
      discretionarySharePct: discretionaryPct,
      averageDailyExpenditure,
      highestSpendingCategory,
      momExpenseDelta,
      allTimeIncome: round2(
        transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
      ),
      allTimeExpenses: round2(
        transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.signedExpense, 0)
      )
    },
    healthScore: healthScoreObj,
    healthObservations: observations,
    categoryBreakdown,
    monthlySeries
  };
}

/**
 * Generates structured AI Spending Insights backed strictly by actual transactions.
 * Each insight includes: id, title, explanation, supportingMetrics, severity/priority, recommendation.
 */
function buildSmartSpendingAnalysis(rawTransactions = [], options = {}) {
  const referenceDate = options.referenceDate ? new Date(options.referenceDate) : new Date();
  const transactions = normalizeTransactions(rawTransactions);
  const expenseTxns = transactions.filter((t) => t.type === 'expense' && t.signedExpense > 0);

  if (expenseTxns.length === 0) {
    return {
      hasData: false,
      message: 'No expense transactions available yet for spending behavior analysis.',
      topCategories: [],
      categorySurges: [],
      frequentSmallTransactions: null,
      potentialUnnecessaryExpenses: [],
      weekdayVsWeekend: null,
      categoriesAboveHistoricalAverage: [],
      structuredInsights: [],
      insights: []
    };
  }

  const { refMonthKey, monthsMap, sortedMonthKeys } = aggregateByMonthAndCategory(
    transactions,
    referenceDate
  );

  const activeMonthKey =
    monthsMap.get(refMonthKey)?.expense > 0
      ? refMonthKey
      : [...sortedMonthKeys].reverse().find((k) => monthsMap.get(k).expense > 0) || refMonthKey;
  const activeBucket = monthsMap.get(activeMonthKey);
  const prevMonthKey = shiftMonthKey(activeMonthKey, -1);
  const prevBucket = monthsMap.get(prevMonthKey) || null;

  const activeExpenses = expenseTxns.filter((t) => t.monthKey === activeMonthKey);
  const totalActiveExpense = activeBucket?.expense || 0;

  const topCategories = Object.entries(activeBucket?.categoryTotals || {})
    .filter(([, amt]) => amt > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([category, amount]) => ({
      category,
      amount: round2(amount),
      sharePct: totalActiveExpense > 0 ? round2((amount / totalActiveExpense) * 100) : 0
    }));

  const categorySurges = [];
  if (prevBucket && prevBucket.expense > 0) {
    for (const [category, currentAmt] of Object.entries(activeBucket.categoryTotals)) {
      const prevAmt = prevBucket.categoryTotals[category] || 0;
      if (prevAmt > 0 && currentAmt > prevAmt) {
        const pctIncrease = round2(((currentAmt - prevAmt) / prevAmt) * 100);
        if (pctIncrease >= 15 && currentAmt - prevAmt >= 300) {
          const catTxns = activeExpenses.filter((t) => t.category === category);
          const topDriver = [...catTxns].sort((a, b) => b.amount - a.amount)[0];
          categorySurges.push({
            category,
            currentAmount: round2(currentAmt),
            previousAmount: round2(prevAmt),
            pctIncrease,
            topDriverText: topDriver?.text || null,
            topDriverAmount: topDriver?.amount || null
          });
        }
      }
    }
    categorySurges.sort((a, b) => b.pctIncrease - a.pctIncrease);
  }

  const smallTxns = activeExpenses.filter((t) => t.amount <= SMALL_TXN_THRESHOLD_INR);
  const smallTotal = round2(smallTxns.reduce((s, t) => s + t.amount, 0));
  const frequentSmallTransactions = {
    thresholdAmount: SMALL_TXN_THRESHOLD_INR,
    count: smallTxns.length,
    totalAmount: smallTotal,
    shareOfMonthlyExpensePct:
      totalActiveExpense > 0 ? round2((smallTotal / totalActiveExpense) * 100) : 0,
    topDescriptions: Object.entries(
      smallTxns.reduce((acc, t) => {
        const key = t.text || t.category;
        acc[key] = (acc[key] || 0) + 1;
        return acc;
      }, {})
    )
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => ({ name, count }))
  };

  const discretionaryMap = activeExpenses
    .filter((t) => DISCRETIONARY_CATEGORIES.has(t.category))
    .reduce((acc, t) => {
      acc[t.category] = (acc[t.category] || 0) + t.amount;
      return acc;
    }, {});
  const discretionaryList = Object.entries(discretionaryMap)
    .map(([category, amount]) => ({
      category,
      amount: round2(amount),
      sharePct: totalActiveExpense > 0 ? round2((amount / totalActiveExpense) * 100) : 0
    }))
    .sort((a, b) => b.amount - a.amount);

  const weekdayTxns = expenseTxns.filter((t) => !t.isWeekend);
  const weekendTxns = expenseTxns.filter((t) => t.isWeekend);
  const weekdayTotal = round2(weekdayTxns.reduce((s, t) => s + t.amount, 0));
  const weekendTotal = round2(weekendTxns.reduce((s, t) => s + t.amount, 0));
  const weekdayVsWeekend = {
    weekdayTotal,
    weekdayCount: weekdayTxns.length,
    weekdayAvgPerTxn: weekdayTxns.length > 0 ? round2(weekdayTotal / weekdayTxns.length) : 0,
    weekendTotal,
    weekendCount: weekendTxns.length,
    weekendAvgPerTxn: weekendTxns.length > 0 ? round2(weekendTotal / weekendTxns.length) : 0,
    higherAvgPeriod:
      weekendTxns.length > 0 &&
      weekdayTxns.length > 0 &&
      weekendTotal / weekendTxns.length > (weekdayTotal / weekdayTxns.length) * 1.15
        ? 'weekend'
        : weekdayTxns.length > 0 &&
            weekendTxns.length > 0 &&
            weekdayTotal / weekdayTxns.length > (weekendTotal / weekendTxns.length) * 1.15
          ? 'weekday'
          : 'balanced'
  };

  const priorMonthKeys = sortedMonthKeys.filter((mk) => mk !== activeMonthKey);
  const categoriesAboveHistoricalAverage = [];
  if (priorMonthKeys.length >= 1) {
    for (const [category, currentAmt] of Object.entries(activeBucket?.categoryTotals || {})) {
      const histMonths = priorMonthKeys
        .map((mk) => monthsMap.get(mk)?.categoryTotals?.[category] || 0)
        .filter((v) => v > 0);
      if (histMonths.length === 0) continue;
      const histAvg = histMonths.reduce((s, v) => s + v, 0) / histMonths.length;
      if (currentAmt > histAvg * 1.15) {
        categoriesAboveHistoricalAverage.push({
          category,
          currentAmount: round2(currentAmt),
          historicalMonthlyAverage: round2(histAvg),
          excessAmount: round2(currentAmt - histAvg),
          pctAboveAverage: round2(((currentAmt - histAvg) / histAvg) * 100)
        });
      }
    }
    categoriesAboveHistoricalAverage.sort((a, b) => b.excessAmount - a.excessAmount);
  }

  // Build rich structured insight objects strictly backed by verified metrics
  const structuredInsights = [];

  if (categorySurges[0]) {
    const s = categorySurges[0];
    structuredInsights.push({
      id: `surge-${s.category}`,
      title: `${s.category} Spend Increased by ${s.pctIncrease}%`,
      explanation: `${s.category} expenses increased by ${s.pctIncrease}% compared with ${formatMonthLabel(prevMonthKey)}${
        s.topDriverText
          ? `, led by "${s.topDriverText}" (₹${Math.round(s.topDriverAmount).toLocaleString('en-IN')}).`
          : '.'
      }`,
      supportingMetrics: `Current: ₹${Math.round(s.currentAmount).toLocaleString('en-IN')} vs Prior: ₹${Math.round(s.previousAmount).toLocaleString('en-IN')}`,
      severity: s.pctIncrease >= 35 ? 'High' : 'Medium',
      priority: 1,
      recommendation: `Review discretionary entries inside ${s.category} to bring monthly spend closer to ₹${Math.round(s.previousAmount).toLocaleString('en-IN')}.`
    });
  }

  if (topCategories[0]) {
    const top = topCategories[0];
    structuredInsights.push({
      id: `top-${top.category}`,
      title: `${top.category} Is Your Highest Expense Category`,
      explanation: `${top.category} accounts for ${top.sharePct}% of your total expenditure in ${activeBucket.label}.`,
      supportingMetrics: `₹${Math.round(top.amount).toLocaleString('en-IN')} out of ₹${Math.round(totalActiveExpense).toLocaleString('en-IN')}`,
      severity: top.sharePct >= 50 ? 'Medium' : 'Info',
      priority: 2,
      recommendation: ESSENTIAL_CATEGORIES.has(top.category)
        ? 'Since this is an essential fixed/semi-fixed expense, focus trimming efforts on flexible discretionary categories.'
        : `Even a 10–15% trim in ${top.category} can unlock meaningful monthly savings.`
    });
  }

  if (categoriesAboveHistoricalAverage[0]) {
    const c = categoriesAboveHistoricalAverage[0];
    structuredInsights.push({
      id: `hist-${c.category}`,
      title: `${c.category} Above Historical Average`,
      explanation: `Your ${c.category} spending this month is ${c.pctAboveAverage}% higher than your prior monthly average.`,
      supportingMetrics: `Current: ₹${Math.round(c.currentAmount).toLocaleString('en-IN')} · Historical Avg: ₹${Math.round(c.historicalMonthlyAverage).toLocaleString('en-IN')}`,
      severity: c.pctAboveAverage >= 40 ? 'High' : 'Medium',
      priority: 2,
      recommendation: `Set a soft ceiling near ₹${Math.round(c.historicalMonthlyAverage).toLocaleString('en-IN')}/mo to curb category drift.`
    });
  }

  if (prevBucket && prevBucket.income > 0 && activeBucket.income > 0) {
    const prevRate = ((prevBucket.income - prevBucket.expense) / prevBucket.income) * 100;
    const currRate = ((activeBucket.income - activeBucket.expense) / activeBucket.income) * 100;
    if (currRate - prevRate >= 2) {
      structuredInsights.push({
        id: 'savings-rate-improved',
        title: 'Savings Rate Improved Month-over-Month',
        explanation: `Your savings rate improved from ${round2(prevRate)}% in ${prevBucket.label} to ${round2(currRate)}% in ${activeBucket.label}.`,
        supportingMetrics: `+${round2(currRate - prevRate)} percentage points net cashflow retention`,
        severity: 'Positive',
        priority: 3,
        recommendation: 'Channel the extra monthly surplus automatically into your SIP or Financial Goal plan.'
      });
    }
  }

  const totalDiscretionary = discretionaryList.reduce((s, d) => s + d.amount, 0);
  if (totalDiscretionary >= 1500) {
    const potentialSave = Math.round((totalDiscretionary * 0.15) / 50) * 50;
    structuredInsights.push({
      id: 'discretionary-savings',
      title: `Estimated ₹${potentialSave.toLocaleString('en-IN')}/mo Savings Opportunity`,
      explanation: `Reducing discretionary spending (${discretionaryList.map((d) => d.category).join(', ')}) by 15% can generate estimated monthly savings.`,
      supportingMetrics: `Current Discretionary Spend: ₹${Math.round(totalDiscretionary).toLocaleString('en-IN')}`,
      severity: 'Opportunity',
      priority: 2,
      recommendation: `Accept the suggested budget cuts in Budgets below to lock in ~₹${potentialSave.toLocaleString('en-IN')}/mo.`
    });
  }

  if (frequentSmallTransactions.count >= 5) {
    structuredInsights.push({
      id: 'micro-spends',
      title: `${frequentSmallTransactions.count} Frequent Small Purchases (≤₹${SMALL_TXN_THRESHOLD_INR})`,
      explanation: `Small everyday transactions add up to ${frequentSmallTransactions.shareOfMonthlyExpensePct}% of monthly expenditure.`,
      supportingMetrics: `${frequentSmallTransactions.count} txns totaling ₹${Math.round(frequentSmallTransactions.totalAmount).toLocaleString('en-IN')}`,
      severity: 'Low',
      priority: 4,
      recommendation: 'Batch small convenience orders or set a weekly UPI micro-spend allowance.'
    });
  }

  if (weekdayVsWeekend.higherAvgPeriod === 'weekend') {
    structuredInsights.push({
      id: 'weekend-pattern',
      title: 'Higher Weekend Transaction Size',
      explanation: `Your average weekend transaction is higher than weekday purchases.`,
      supportingMetrics: `Weekend avg ₹${Math.round(weekdayVsWeekend.weekendAvgPerTxn).toLocaleString('en-IN')} vs Weekday avg ₹${Math.round(weekdayVsWeekend.weekdayAvgPerTxn).toLocaleString('en-IN')}`,
      severity: 'Info',
      priority: 4,
      recommendation: 'Plan a fixed weekend leisure budget ahead of Friday evening.'
    });
  }

  const insights = structuredInsights.map((i) => `${i.title}: ${i.explanation}`);

  return {
    hasData: true,
    activeMonthKey,
    activeMonthLabel: activeBucket.label,
    topCategories,
    categorySurges,
    frequentSmallTransactions,
    potentialUnnecessaryExpenses: discretionaryList,
    weekdayVsWeekend,
    categoriesAboveHistoricalAverage,
    structuredInsights,
    insights
  };
}

module.exports = {
  ESSENTIAL_CATEGORIES,
  DISCRETIONARY_CATEGORIES,
  SEMI_ESSENTIAL_CATEGORIES,
  SMALL_TXN_THRESHOLD_INR,
  round2,
  getMonthKeyUTC,
  shiftMonthKey,
  formatMonthLabel,
  getDaysInMonthUTC,
  normalizeTransactions,
  getUserTransactionSignature,
  loadUserTransactions,
  aggregateByMonthAndCategory,
  buildOverviewFromTransactions,
  buildSmartSpendingAnalysis
};
