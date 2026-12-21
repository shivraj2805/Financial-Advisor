/**
 * Expense Anomaly & Unusual Transaction Detection Service.
 *
 * Detects statistical category spikes, rare-category outliers, short-window
 * repeat charges, and sudden daily expenditure surges with confidence indicators
 * and persistent user review/dismiss actions.
 *
 * Never labels transactions as confirmed fraud.
 */

const {
  normalizeTransactions,
  round2
} = require('./expenseIntelligenceService');

const OBSERVATION_DISCLAIMER =
  'Unusual spending observations highlight statistical deviations from your history and are not confirmed fraud.';

function meanAndStdDev(values = []) {
  if (values.length === 0) return { mean: 0, stdDev: 0 };
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance =
    values.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / values.length;
  return { mean, stdDev: Math.sqrt(variance) };
}

function classifySeverity(ratio) {
  if (ratio >= 3.5) return 'High';
  if (ratio >= 2.4) return 'Medium';
  return 'Low';
}

function computeConfidencePct(ratio, sampleCount) {
  const base = Math.min(96, 62 + Math.round((ratio - 1.5) * 10) + Math.min(10, sampleCount * 2));
  return Math.max(55, Math.min(99, base));
}

function detectUnusualTransactions(rawTransactions = [], preferenceDoc = null) {
  const transactions = normalizeTransactions(rawTransactions);
  const expenses = transactions.filter((t) => t.type === 'expense' && t.signedExpense > 0);

  if (expenses.length < 3) {
    return {
      hasData: expenses.length > 0,
      insufficientHistory: true,
      observationLabel: OBSERVATION_DISCLAIMER,
      summary: { totalFlagged: 0, activeFlagged: 0, highCount: 0, mediumCount: 0, lowCount: 0 },
      anomalies: []
    };
  }

  const decisionsMap = new Map(
    (preferenceDoc?.anomalyDecisions || []).map((d) => [d.transactionId, d])
  );

  const flaggedMap = new Map();

  const addAnomaly = (tx, severity, reason, indicatorType, confidencePct, categoryAverage = null) => {
    const key = String(tx._id);
    const saved = decisionsMap.get(key);
    const existing = flaggedMap.get(key);
    const rank = { Low: 1, Medium: 2, High: 3 };

    if (!existing) {
      flaggedMap.set(key, {
        transactionId: key,
        amount: round2(tx.amount),
        category: tx.category,
        description: tx.text,
        merchant: tx.merchant || null,
        date: tx.date.toISOString(),
        severity,
        anomalyIndicator: indicatorType,
        confidencePct,
        reasons: [reason],
        categoryAverage: categoryAverage !== null ? round2(categoryAverage) : null,
        status: saved?.status || 'flagged',
        label: 'Unusual spending observation'
      });
    } else {
      if (rank[severity] > rank[existing.severity]) existing.severity = severity;
      if (confidencePct > existing.confidencePct) existing.confidencePct = confidencePct;
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
    }
  };

  const byCategory = new Map();
  for (const tx of expenses) {
    if (!byCategory.has(tx.category)) byCategory.set(tx.category, []);
    byCategory.get(tx.category).push(tx);
  }

  const overallAmounts = expenses.map((t) => t.amount);
  const overallStats = meanAndStdDev(overallAmounts);

  for (const [category, catTxns] of byCategory.entries()) {
    for (const tx of catTxns) {
      const peerAmounts = catTxns
        .filter((peer) => peer._id !== tx._id)
        .map((peer) => peer.amount);

      if (peerAmounts.length >= 2) {
        const { mean, stdDev } = meanAndStdDev(peerAmounts);
        const zThreshold = mean + Math.max(stdDev * 2, mean * 1.15);
        if (tx.amount > zThreshold && tx.amount >= 500) {
          const ratio = mean > 0 ? tx.amount / mean : 2.5;
          addAnomaly(
            tx,
            classifySeverity(ratio),
            `Amount (₹${Math.round(tx.amount).toLocaleString('en-IN')}) is ${round2(ratio)}x your usual ${category} average (₹${Math.round(mean).toLocaleString('en-IN')}).`,
            'High Category Outlier',
            computeConfidencePct(ratio, peerAmounts.length),
            mean
          );
        }
      } else if (
        catTxns.length === 1 &&
        expenses.length >= 6 &&
        overallStats.mean > 0 &&
        tx.amount > Math.max(overallStats.mean * 2.2, 2000)
      ) {
        const ratio = tx.amount / overallStats.mean;
        addAnomaly(
          tx,
          classifySeverity(ratio),
          `Unexpected spend in ${category} (${round2(ratio)}x your typical transaction size of ₹${Math.round(overallStats.mean).toLocaleString('en-IN')}).`,
          'Rare Category Spike',
          computeConfidencePct(ratio, expenses.length),
          overallStats.mean
        );
      }
    }
  }

  // Repeated similar transactions in 48h window
  const ascending = [...expenses].sort((a, b) => a.date.getTime() - b.date.getTime());
  for (let i = 0; i < ascending.length; i++) {
    const a = ascending[i];
    const normA = (a.merchant || a.text).toLowerCase().replace(/[^a-z0-9]/g, '');
    const cluster = [a];
    for (let j = i + 1; j < ascending.length; j++) {
      const b = ascending[j];
      const diffHours = (b.date.getTime() - a.date.getTime()) / (1000 * 60 * 60);
      if (diffHours > 48) break;
      const normB = (b.merchant || b.text).toLowerCase().replace(/[^a-z0-9]/g, '');
      const amountClose = Math.abs(b.amount - a.amount) <= Math.max(25, a.amount * 0.1);
      const textMatch = normA.length >= 3 && normA === normB;
      if (b.category === a.category && (textMatch || amountClose)) {
        cluster.push(b);
      }
    }
    if (cluster.length >= 2 && a.amount >= 100) {
      const latest = cluster[cluster.length - 1];
      addAnomaly(
        latest,
        cluster.length >= 3 ? 'High' : 'Low',
        `${cluster.length} similar transactions in ${a.category} within 48 hours (~₹${Math.round(a.amount).toLocaleString('en-IN')} each).`,
        'Repeated Similar Transactions',
        cluster.length >= 3 ? 90 : 72,
        a.amount
      );
    }
  }

  // Daily expenditure spike
  const dailyTotals = new Map();
  for (const tx of expenses) {
    const dayKey = tx.date.toISOString().slice(0, 10);
    if (!dailyTotals.has(dayKey)) dailyTotals.set(dayKey, { total: 0, txns: [] });
    const entry = dailyTotals.get(dayKey);
    entry.total += tx.amount;
    entry.txns.push(tx);
  }

  if (dailyTotals.size >= 4) {
    const dayAmounts = Array.from(dailyTotals.values()).map((d) => d.total);
    const { mean: dailyMean } = meanAndStdDev(dayAmounts);
    for (const [dayKey, entry] of dailyTotals.entries()) {
      if (dailyMean > 0 && entry.total >= dailyMean * 2.5 && entry.total >= 1500) {
        const largestOfDay = [...entry.txns].sort((a, b) => b.amount - a.amount)[0];
        const ratio = entry.total / dailyMean;
        addAnomaly(
          largestOfDay,
          ratio >= 4 ? 'High' : 'Medium',
          `Total spend on ${dayKey} (₹${Math.round(entry.total).toLocaleString('en-IN')}) reached ${round2(ratio)}x your daily average (₹${Math.round(dailyMean).toLocaleString('en-IN')}).`,
          'Daily Expenditure Spike',
          computeConfidencePct(ratio, dailyTotals.size),
          dailyMean
        );
      }
    }
  }

  const anomalies = Array.from(flaggedMap.values())
    .map((item) => ({
      ...item,
      whyFlagged: item.reasons.join(' ')
    }))
    .sort((a, b) => {
      if ((a.status === 'dismissed') !== (b.status === 'dismissed')) {
        return a.status === 'dismissed' ? 1 : -1;
      }
      const rank = { High: 3, Medium: 2, Low: 1 };
      if (rank[b.severity] !== rank[a.severity]) return rank[b.severity] - rank[a.severity];
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });

  const activeAnomalies = anomalies.filter((a) => a.status !== 'dismissed');

  return {
    hasData: true,
    insufficientHistory: false,
    observationLabel: OBSERVATION_DISCLAIMER,
    summary: {
      totalFlagged: anomalies.length,
      activeFlagged: activeAnomalies.length,
      highCount: activeAnomalies.filter((a) => a.severity === 'High').length,
      mediumCount: activeAnomalies.filter((a) => a.severity === 'Medium').length,
      lowCount: activeAnomalies.filter((a) => a.severity === 'Low').length
    },
    anomalies
  };
}

module.exports = {
  OBSERVATION_DISCLAIMER,
  detectUnusualTransactions
};
