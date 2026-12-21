/**
 * Deterministic Expense Prediction & End-of-Month Forecast Service.
 *
 * Computes:
 * 1. Predicted End-of-Month (EOM) expenses for the active month (actual spent to date + projected remaining days pace).
 * 2. Weighted Next-Month Expense Forecast when >= 2 months of history exist.
 * 3. Expected category-wise spending & categories at risk of exceeding budget.
 *
 * All outputs are marked strictly as statistical estimates.
 */

const {
  ESSENTIAL_CATEGORIES,
  normalizeTransactions,
  aggregateByMonthAndCategory,
  getMonthKeyUTC,
  shiftMonthKey,
  formatMonthLabel,
  getDaysInMonthUTC,
  round2
} = require('./expenseIntelligenceService');

function buildExpenseForecast(rawTransactions = [], options = {}) {
  const referenceDate = options.referenceDate ? new Date(options.referenceDate) : new Date();
  const transactions = normalizeTransactions(rawTransactions);
  const expenses = transactions.filter((t) => t.type === 'expense' && t.signedExpense > 0);
  const budgetMap = new Map(
    (options.budgetRecommendations || []).map((b) => [b.category, b])
  );

  const refMonthKey = getMonthKeyUTC(referenceDate);
  const nextMonthKey = shiftMonthKey(refMonthKey, 1);
  const nextMonthLabel = formatMonthLabel(nextMonthKey);

  if (expenses.length === 0) {
    return {
      hasData: false,
      isSufficientHistory: false,
      isEstimate: true,
      estimateDisclaimer:
        'All spending predictions are statistical estimates based on historical transactions and are not guaranteed outcomes.',
      message: 'Log expense transactions to unlock end-of-month and next-month expense predictions.',
      activeMonthKey: refMonthKey,
      activeMonthLabel: formatMonthLabel(refMonthKey),
      nextMonthKey,
      nextMonthLabel,
      endOfMonthPrediction: null,
      forecast: null,
      categoryForecasts: [],
      atRiskCategories: [],
      categoriesLikelyToExceedAverage: []
    };
  }

  const { monthsMap, sortedMonthKeys } = aggregateByMonthAndCategory(transactions, referenceDate);
  const activeBucket = monthsMap.get(refMonthKey);
  const activeMonthExpenseSoFar = activeBucket ? activeBucket.expense : 0;
  const activeMonthIncomeSoFar = activeBucket ? activeBucket.income : 0;
  const daysInRefMonth = getDaysInMonthUTC(refMonthKey);
  const elapsedDays = Math.max(1, Math.min(daysInRefMonth, referenceDate.getUTCDate()));
  const remainingDays = Math.max(0, daysInRefMonth - elapsedDays);

  // Separate fixed-like essentials (often paid once early in month like Housing) from daily variable pace
  const variableSpentSoFar = activeBucket
    ? round2(
        Math.max(
          0,
          activeBucket.expense - (activeBucket.categoryTotals?.Housing || 0)
        )
      )
    : 0;
  const dailyVariablePace = variableSpentSoFar / elapsedDays;
  const projectedRemainingVariableSpend = round2(dailyVariablePace * remainingDays);
  const predictedEndOfMonthExpense = round2(
    activeMonthExpenseSoFar + projectedRemainingVariableSpend
  );

  const expenseMonthKeys = sortedMonthKeys.filter((mk) => monthsMap.get(mk).expense > 0);
  const completedOrMatureMonths = expenseMonthKeys.filter((mk) => {
    if (mk !== refMonthKey) return true;
    return elapsedDays >= Math.min(10, Math.floor(daysInRefMonth / 3));
  });
  const usableMonthKeys =
    completedOrMatureMonths.length >= 2 ? completedOrMatureMonths : expenseMonthKeys;

  // Compute Income Baseline for EOM & next-month estimated savings
  const recentKeysForIncome = sortedMonthKeys.slice(-6);
  const incomeMonths = recentKeysForIncome
    .map((mk) => monthsMap.get(mk).income)
    .filter((inc) => inc > 0);
  const expectedMonthlyIncome =
    activeMonthIncomeSoFar > 0
      ? round2(activeMonthIncomeSoFar)
      : incomeMonths.length > 0
        ? round2(incomeMonths.reduce((s, v) => s + v, 0) / incomeMonths.length)
        : 0;

  // Blend EOM prediction slightly with historical average if >=2 months exist so early-month spikes don't over-extrapolate wildly
  const priorExpenseMonths = expenseMonthKeys
    .filter((mk) => mk !== refMonthKey)
    .slice(-5)
    .map((mk) => monthsMap.get(mk).expense);
  const priorHistoricalAvg =
    priorExpenseMonths.length > 0
      ? round2(priorExpenseMonths.reduce((s, v) => s + v, 0) / priorExpenseMonths.length)
      : null;

  let refinedEomExpense = predictedEndOfMonthExpense;
  if (priorHistoricalAvg !== null && elapsedDays < 10) {
    refinedEomExpense = round2(predictedEndOfMonthExpense * 0.4 + priorHistoricalAvg * 0.6);
  }

  const endOfMonthPrediction = {
    activeMonthKey: refMonthKey,
    activeMonthLabel: formatMonthLabel(refMonthKey),
    spentSoFar: round2(activeMonthExpenseSoFar),
    projectedRemainingSpend: round2(Math.max(0, refinedEomExpense - activeMonthExpenseSoFar)),
    predictedEndOfMonthExpense: refinedEomExpense,
    expectedMonthlyIncome,
    estimatedEndOfMonthSavings: round2(expectedMonthlyIncome - refinedEomExpense),
    elapsedDays,
    totalDaysInMonth: daysInRefMonth
  };

  if (usableMonthKeys.length < 2) {
    const singleBucket = monthsMap.get(usableMonthKeys[0]);
    const singleCats = Object.entries(singleBucket?.categoryTotals || {}).map(
      ([category, amount]) => {
        const budgetInfo = budgetMap.get(category);
        const budgetLimit = budgetInfo?.effectiveBudget || null;
        return {
          category,
          predictedAmount: round2(amount),
          historicalAverage: round2(amount),
          latestMonthAmount: round2(amount),
          budgetTarget: budgetLimit,
          vsAveragePct: 0,
          likelyToExceedAverage: false,
          atRiskOfExceedingBudget: Boolean(budgetLimit && amount > budgetLimit)
        };
      }
    );

    return {
      hasData: true,
      isSufficientHistory: false,
      isEstimate: true,
      estimateDisclaimer:
        'All spending predictions are statistical estimates based on available transactions and are not guaranteed outcomes.',
      message:
        'At least 2 months of expense history are needed for multi-month trend forecasting. Showing end-of-month projection and single-month baseline only.',
      activeMonthKey: refMonthKey,
      activeMonthLabel: formatMonthLabel(refMonthKey),
      nextMonthKey,
      nextMonthLabel,
      monthsAnalyzed: usableMonthKeys.length,
      endOfMonthPrediction,
      forecast: {
        predictedTotalExpense: refinedEomExpense,
        historicalAverageExpense: singleBucket ? singleBucket.expense : 0,
        expectedMonthlyIncome,
        estimatedMonthlySavings: round2(expectedMonthlyIncome - refinedEomExpense),
        changeVsHistoricalAvgPct: 0,
        confidence: 'Low (1 month)'
      },
      categoryForecasts: singleCats,
      atRiskCategories: singleCats.filter((c) => c.atRiskOfExceedingBudget),
      categoriesLikelyToExceedAverage: []
    };
  }

  const recentKeys = usableMonthKeys.slice(-6);
  const monthlyTotals = recentKeys.map((mk) => {
    const b = monthsMap.get(mk);
    if (mk === refMonthKey && elapsedDays < daysInRefMonth) {
      return refinedEomExpense;
    }
    return b.expense;
  });

  const weights = monthlyTotals.map((_, idx) => idx + 1);
  const weightSum = weights.reduce((s, w) => s + w, 0);
  const weightedExpense =
    monthlyTotals.reduce((s, v, idx) => s + v * weights[idx], 0) / weightSum;
  const historicalAvgExpense =
    monthlyTotals.reduce((s, v) => s + v, 0) / monthlyTotals.length;

  const latestTotal = monthlyTotals[monthlyTotals.length - 1];
  const prevTotal = monthlyTotals[monthlyTotals.length - 2];
  let trendAdjustment = 0;
  if (prevTotal > 0) {
    trendAdjustment = Math.max(-0.15, Math.min(0.15, ((latestTotal - prevTotal) / prevTotal) * 0.25));
  }

  const predictedTotalExpense = round2(Math.max(0, weightedExpense * (1 + trendAdjustment)));
  const avgIncomeForNextMonth =
    incomeMonths.length > 0
      ? round2(incomeMonths.reduce((s, v) => s + v, 0) / incomeMonths.length)
      : expectedMonthlyIncome;
  const estimatedMonthlySavings = round2(avgIncomeForNextMonth - predictedTotalExpense);

  const allCats = new Set();
  for (const mk of recentKeys) {
    Object.keys(monthsMap.get(mk).categoryTotals || {}).forEach((c) => allCats.add(c));
  }

  const categoryForecasts = [];
  for (const category of allCats) {
    const catSeries = recentKeys.map((mk) => monthsMap.get(mk).categoryTotals[category] || 0);
    if (!catSeries.some((v) => v > 0)) continue;

    const histAvg = catSeries.reduce((s, v) => s + v, 0) / catSeries.length;
    const weightedCat =
      catSeries.reduce((s, v, idx) => s + v * weights[idx], 0) / weightSum;
    const recentVal = catSeries[catSeries.length - 1];
    const priorVal = catSeries[catSeries.length - 2] || 0;
    let catMomentum = 0;
    if (priorVal > 0) {
      catMomentum = Math.max(-0.15, Math.min(0.15, ((recentVal - priorVal) / priorVal) * 0.25));
    }

    const predictedAmount = round2(Math.max(0, weightedCat * (1 + catMomentum)));
    const vsAveragePct =
      histAvg > 0 ? round2(((predictedAmount - histAvg) / histAvg) * 100) : 0;

    const budgetInfo = budgetMap.get(category);
    const budgetTarget =
      budgetInfo && budgetInfo.status !== 'dismissed' ? budgetInfo.effectiveBudget : null;

    // For active month risk, scale non-housing active spend by remaining days
    const activeCatSpend = activeBucket?.categoryTotals?.[category] || 0;
    const eomCatEstimate =
      category === 'Housing' || ESSENTIAL_CATEGORIES.has(category)
        ? activeCatSpend
        : round2((activeCatSpend / elapsedDays) * daysInRefMonth);
    const atRiskOfExceedingBudget = Boolean(
      budgetTarget && (predictedAmount > budgetTarget || eomCatEstimate > budgetTarget)
    );

    categoryForecasts.push({
      category,
      predictedAmount,
      endOfMonthEstimate: eomCatEstimate,
      historicalAverage: round2(histAvg),
      latestMonthAmount: round2(recentVal),
      budgetTarget,
      vsAveragePct,
      likelyToExceedAverage: predictedAmount > histAvg * 1.1 && predictedAmount - histAvg >= 200,
      atRiskOfExceedingBudget
    });
  }

  categoryForecasts.sort((a, b) => b.predictedAmount - a.predictedAmount);

  const atRiskCategories = categoryForecasts.filter((c) => c.atRiskOfExceedingBudget);
  const categoriesLikelyToExceedAverage = categoryForecasts.filter(
    (c) => c.likelyToExceedAverage
  );

  const changeVsHistoricalAvgPct =
    historicalAvgExpense > 0
      ? round2(((predictedTotalExpense - historicalAvgExpense) / historicalAvgExpense) * 100)
      : 0;

  const confidence =
    recentKeys.length >= 4
      ? 'High (4+ months history)'
      : 'Moderate (2–3 months history)';

  return {
    hasData: true,
    isSufficientHistory: true,
    isEstimate: true,
    estimateDisclaimer:
      'All spending predictions are statistical estimates grounded in your historical patterns and are not guaranteed outcomes.',
    activeMonthKey: refMonthKey,
    activeMonthLabel: formatMonthLabel(refMonthKey),
    nextMonthKey,
    nextMonthLabel,
    monthsAnalyzed: recentKeys.length,
    endOfMonthPrediction,
    forecast: {
      predictedTotalExpense,
      historicalAverageExpense: round2(historicalAvgExpense),
      expectedMonthlyIncome: avgIncomeForNextMonth,
      estimatedMonthlySavings,
      changeVsHistoricalAvgPct,
      confidence
    },
    categoryForecasts,
    atRiskCategories,
    categoriesLikelyToExceedAverage
  };
}

module.exports = {
  buildExpenseForecast
};
