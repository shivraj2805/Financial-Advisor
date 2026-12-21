/**
 * Recurring Expense & Suspected Subscription Detection Service.
 *
 * Groups normalized transactions by merchant/description signature and detects
 * regular intervals (weekly, bi-weekly, monthly, quarterly, annual) with consistent amounts.
 * Clearly labels every auto-detected item as "suspected" until confirmed by the user.
 */

const {
  normalizeTransactions,
  round2
} = require('./expenseIntelligenceService');

const SUBSCRIPTION_HINT_RULES = [
  {
    type: 'OTT Subscription',
    pattern: /\b(netflix|prime|amazon prime|hotstar|disney|spotify|youtube|zee5|sonyliv|jiocinema|apple tv|apple music)\b/i
  },
  {
    type: 'Software Subscription',
    pattern: /\b(adobe|microsoft|office|365|google one|icloud|chatgpt|openai|notion|figma|github|canva|dropbox|zoom)\b/i
  },
  {
    type: 'Fitness Membership',
    pattern: /\b(gym|cult\.?fit|gold'?s gym|anytime fitness|yoga|fitness|pilates)\b/i
  },
  {
    type: 'Monthly Bill',
    pattern: /\b(airtel|jio|vi|vodafone|bsnl|act fibernet|broadband|wifi|internet|electricity|power|gas|water bill|postpaid|dth|tata sky|rent|maintenance|emi|insurance)\b/i
  }
];

function createSignature(tx) {
  const rawName = tx.merchant || tx.text || tx.category;
  const cleaned = rawName
    .toLowerCase()
    .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/g, '')
    .replace(/\b20\d{2}\b/g, '')
    .replace(/[#\-_/\\*]+/g, ' ')
    .replace(/\d{4,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned || rawName.toLowerCase().trim();
}

function classifyFrequency(avgGapDays) {
  if (avgGapDays >= 5 && avgGapDays <= 9) {
    return { label: 'Weekly', annualMultiplier: 52 };
  }
  if (avgGapDays >= 12 && avgGapDays <= 17) {
    return { label: 'Bi-weekly', annualMultiplier: 26 };
  }
  if (avgGapDays >= 24 && avgGapDays <= 38) {
    return { label: 'Monthly', annualMultiplier: 12 };
  }
  if (avgGapDays >= 75 && avgGapDays <= 105) {
    return { label: 'Quarterly', annualMultiplier: 4 };
  }
  if (avgGapDays >= 335 && avgGapDays <= 395) {
    return { label: 'Annual', annualMultiplier: 1 };
  }
  return null;
}

function inferRecurringType(displayName, category) {
  for (const rule of SUBSCRIPTION_HINT_RULES) {
    if (rule.pattern.test(displayName)) return rule.type;
  }
  if (category === 'Utilities' || category === 'Housing' || category === 'Insurance') {
    return 'Monthly Bill';
  }
  if (category === 'Entertainment') {
    return 'Subscription / Media';
  }
  return 'Regular Transfer / Payment';
}

function detectRecurringExpenses(rawTransactions = [], preferenceDoc = null) {
  const transactions = normalizeTransactions(rawTransactions);
  const expenses = transactions.filter((t) => t.type === 'expense' && t.signedExpense > 0);

  if (expenses.length === 0) {
    return {
      hasData: false,
      labelNotice:
        'Automatically identified recurring items are labeled Suspected until you confirm or dismiss them.',
      totalSuspectedOrConfirmedMonthly: 0,
      totalEstimatedAnnualCost: 0,
      suspectedCount: 0,
      confirmedCount: 0,
      recurringExpenses: []
    };
  }

  const decisionsMap = new Map(
    (preferenceDoc?.subscriptionDecisions || []).map((d) => [d.signatureKey, d])
  );

  // Group by normalized merchant/text signature
  const groups = new Map();
  for (const tx of expenses) {
    const signature = createSignature(tx);
    if (!signature) continue;
    if (!groups.has(signature)) groups.set(signature, []);
    groups.get(signature).push(tx);
  }

  const recurringExpenses = [];

  for (const [signatureKey, txns] of groups.entries()) {
    if (txns.length < 2) continue;

    // Sort ascending by date to compute interval cadence
    const ordered = [...txns].sort((a, b) => a.date.getTime() - b.date.getTime());
    const amounts = ordered.map((t) => t.amount);
    const avgAmount = amounts.reduce((s, a) => s + a, 0) / amounts.length;
    const withinTolerance = amounts.every(
      (a) => Math.abs(a - avgAmount) <= Math.max(25, avgAmount * 0.12)
    );

    if (!withinTolerance) continue;

    const gapsDays = [];
    for (let i = 1; i < ordered.length; i++) {
      const gap = (ordered[i].date.getTime() - ordered[i - 1].date.getTime()) / (1000 * 60 * 60 * 24);
      if (gap >= 4) gapsDays.push(gap);
    }
    if (gapsDays.length === 0) continue;

    const avgGapDays = gapsDays.reduce((s, g) => s + g, 0) / gapsDays.length;
    const freq = classifyFrequency(avgGapDays);
    if (!freq) continue;

    // Ensure gap consistency if >= 2 gaps
    const consistentCadence =
      gapsDays.length === 1 ||
      gapsDays.every((g) => Math.abs(g - avgGapDays) <= Math.max(7, avgGapDays * 0.3));
    if (!consistentCadence) continue;

    const latestTx = ordered[ordered.length - 1];
    const displayName = latestTx.merchant || latestTx.text;
    const typicalAmount = round2(avgAmount);
    const estimatedAnnualCost = round2(typicalAmount * freq.annualMultiplier);
    const estimatedMonthlyCost = round2(estimatedAnnualCost / 12);

    const saved = decisionsMap.get(signatureKey);
    const status = saved?.status || 'suspected';

    recurringExpenses.push({
      signatureKey,
      name: displayName,
      category: latestTx.category,
      recurringType: inferRecurringType(displayName, latestTx.category),
      typicalAmount,
      billingFrequency: freq.label,
      occurrencesCount: ordered.length,
      lastDetectedDate: latestTx.date.toISOString(),
      estimatedMonthlyCost,
      estimatedAnnualCost,
      status,
      isConfirmed: status === 'confirmed'
    });
  }

  recurringExpenses.sort((a, b) => b.estimatedAnnualCost - a.estimatedAnnualCost);

  const activeItems = recurringExpenses.filter((r) => r.status !== 'dismissed');
  const totalEstimatedAnnualCost = round2(
    activeItems.reduce((s, r) => s + r.estimatedAnnualCost, 0)
  );
  const totalSuspectedOrConfirmedMonthly = round2(
    activeItems.reduce((s, r) => s + r.estimatedMonthlyCost, 0)
  );

  return {
    hasData: recurringExpenses.length > 0,
    labelNotice:
      'Automatically detected recurring payments are labeled Suspected until confirmed by you.',
    totalSuspectedOrConfirmedMonthly,
    totalEstimatedAnnualCost,
    suspectedCount: recurringExpenses.filter((r) => r.status === 'suspected').length,
    confirmedCount: recurringExpenses.filter((r) => r.status === 'confirmed').length,
    recurringExpenses
  };
}

module.exports = {
  createSignature,
  classifyFrequency,
  detectRecurringExpenses
};
