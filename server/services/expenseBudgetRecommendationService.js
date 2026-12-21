/**
 * Smart Budget Recommendation Service.
 *
 * Uses historical category expenditure PLUS monthly income & existing savings
 * to recommend realistic monthly category budgets. Never mutates transactions;
 * persists only user-controlled Accept / Edit / Dismiss decisions.
 */

const {
  ESSENTIAL_CATEGORIES,
  DISCRETIONARY_CATEGORIES,
  normalizeTransactions,
  aggregateByMonthAndCategory,
  getMonthKeyUTC,
  round2
} = require('./expenseIntelligenceService');

const CATEGORY_SAVING_TIPS = {
  'Food & Dining': 'Cook more weekday meals, plan groceries, and cap weekend dining orders.',
  Entertainment: 'Audit overlapping OTT subscriptions and cap weekend outings.',
  Shopping: 'Use a 48-hour wishlist cooling rule before discretionary purchases.',
  Travel: 'Book tickets ahead of time and limit surge/peak trip upgrades.',
  Transportation: 'Use transit passes and combine short local errands.',
  Utilities: 'Compare broadband/mobile plans and monitor peak appliance usage.',
  Housing: 'Track recurring maintenance add-ons separately from fixed rent.',
  Healthcare: 'Use preventive health checkups and generic medicine equivalents.',
  Education: 'Review unused course subscriptions before renewal.',
  Insurance: 'Evaluate annual premium billing to save installment surcharges.',
  Other: 'Categorize miscellaneous entries clearly to spot recurring leaks.'
};

function buildBudgetRecommendations(rawTransactions = [], preferenceDoc = null, options = {}) {
  const referenceDate = options.referenceDate ? new Date(options.referenceDate) : new Date();
  const transactions = normalizeTransactions(rawTransactions);
  const expenses = transactions.filter((t) => t.type === 'expense' && t.signedExpense > 0);

  if (expenses.length === 0) {
    return {
      hasData: false,
      insufficientHistory: true,
      isEstimate: true,
      message: 'Log expense transactions across categories to unlock personalized budget recommendations.',
      activeMonthKey: getMonthKeyUTC(referenceDate),
      totalCurrentMonthlySpend: 0,
      totalRecommendedBudget: 0,
      totalPotentialMonthlySavings: 0,
      overBudgetCount: 0,
      recommendations: []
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
  const monthlyIncome = activeBucket?.income || 0;
  const monthlyExpense = activeBucket?.expense || 0;
  const existingMonthlySavings = monthlyIncome > 0 ? monthlyIncome - monthlyExpense : null;

  // Consider income/savings pressure: if savings rate < 15% or deficit, apply stronger realistic trim on discretionary
  const savingsPressured =
    existingMonthlySavings !== null &&
    monthlyIncome > 0 &&
    existingMonthlySavings / monthlyIncome < 0.15;

  const recentMonthKeys = sortedMonthKeys.slice(-6);
  const allCategories = new Set();
  for (const mk of recentMonthKeys) {
    Object.keys(monthsMap.get(mk).categoryTotals || {}).forEach((c) => allCategories.add(c));
  }

  const decisionsMap = new Map(
    (preferenceDoc?.budgetDecisions || []).map((d) => [d.category, d])
  );

  const recommendations = [];

  for (const category of allCategories) {
    const activeSpend = round2(activeBucket?.categoryTotals?.[category] || 0);
    const activeMonthsForCat = recentMonthKeys
      .map((mk) => monthsMap.get(mk)?.categoryTotals?.[category] || 0)
      .filter((v) => v > 0);

    if (activeMonthsForCat.length === 0) continue;

    const historicalAvg = round2(
      activeMonthsForCat.reduce((s, v) => s + v, 0) / activeMonthsForCat.length
    );
    const baseline = historicalAvg > 0 ? historicalAvg : activeSpend;
    if (baseline <= 0) continue;

    let suggestedReductionPct = savingsPressured ? 15 : 10;
    if (DISCRETIONARY_CATEGORIES.has(category) || category === 'Food & Dining') {
      suggestedReductionPct = savingsPressured ? 20 : 15;
    } else if (ESSENTIAL_CATEGORIES.has(category)) {
      // Keep essential fixed expenses realistic (never force drastic cuts on Housing/Insurance)
      if (category === 'Housing' || category === 'Insurance') {
        suggestedReductionPct = 0;
      } else {
        suggestedReductionPct = activeSpend > historicalAvg * 1.15 ? 8 : 0;
      }
    }

    const rawTarget = baseline * (1 - suggestedReductionPct / 100);
    // Keep recommended floor realistic (at least 50% of baseline or ₹500 when baseline >= 500)
    const floor = baseline >= 500 ? Math.min(baseline, 500) : baseline;
    const recommendedBudget = Math.max(
      floor,
      Math.round(rawTarget / 50) * 50
    );

    const savedDecision = decisionsMap.get(category);
    const userStatus = savedDecision?.status || 'suggested';
    const effectiveBudget =
      userStatus === 'edited' && Number.isFinite(Number(savedDecision.customBudget))
        ? round2(savedDecision.customBudget)
        : recommendedBudget;

    const utilizationPct =
      effectiveBudget > 0 ? round2((activeSpend / effectiveBudget) * 100) : 0;
    const isOverBudget = activeSpend > effectiveBudget;
    const potentialMonthlySavings =
      userStatus === 'dismissed'
        ? 0
        : round2(Math.max(0, Math.max(activeSpend, baseline) - effectiveBudget));

    const explanation =
      suggestedReductionPct > 0
        ? `Historical average is ₹${Math.round(baseline).toLocaleString('en-IN')}. Targeting ₹${Math.round(recommendedBudget).toLocaleString('en-IN')}/mo (${suggestedReductionPct}% trim${savingsPressured ? ', adjusted for low savings cushion' : ''}) saves ~₹${Math.round(Math.max(0, baseline - recommendedBudget)).toLocaleString('en-IN')}/mo.`
        : `Essential category average is ₹${Math.round(baseline).toLocaleString('en-IN')}. Keeping this stable preserves household essentials.`;

    recommendations.push({
      category,
      currentMonthSpend: activeSpend,
      historicalAverage: historicalAvg,
      historicalMonthlyAverage: historicalAvg,
      recommendedBudget,
      effectiveBudget,
      suggestedReductionPct,
      potentialMonthlySavings,
      utilizationPct,
      isOverBudget,
      overBudgetAmount: isOverBudget ? round2(activeSpend - effectiveBudget) : 0,
      status: userStatus,
      isEssential: ESSENTIAL_CATEGORIES.has(category),
      suggestion: CATEGORY_SAVING_TIPS[category] || CATEGORY_SAVING_TIPS.Other,
      explanation
    });
  }

  recommendations.sort((a, b) => b.currentMonthSpend - a.currentMonthSpend);

  const activeRecs = recommendations.filter((r) => r.status !== 'dismissed');
  const totalCurrentMonthlySpend = round2(
    recommendations.reduce((s, r) => s + r.currentMonthSpend, 0)
  );
  const totalRecommendedBudget = round2(
    activeRecs.reduce((s, r) => s + r.effectiveBudget, 0)
  );
  const totalPotentialMonthlySavings = round2(
    activeRecs.reduce((s, r) => s + r.potentialMonthlySavings, 0)
  );

  return {
    hasData: recommendations.length > 0,
    insufficientHistory: sortedMonthKeys.length < 2,
    isEstimate: true,
    note:
      sortedMonthKeys.length < 2
        ? 'Single-month data detected — recommendations improve automatically as you track more months. Budgets never modify stored transactions.'
        : 'Recommendations consider your historical spend, income, and savings rate, and never modify stored transactions.',
    activeMonthKey,
    activeMonthLabel: activeBucket?.label || '',
    totalCurrentMonthlySpend,
    totalRecommendedBudget,
    totalPotentialMonthlySavings,
    overBudgetCount: activeRecs.filter((r) => r.isOverBudget).length,
    recommendations
  };
}

module.exports = {
  buildBudgetRecommendations
};
