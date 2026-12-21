/**
 * Phase 5 Fund Comparison Engine.
 *
 * Compares up to 5 mutual fund schemes side by side using a consistent
 * overlapping observation period wherever cross-scheme metrics require it.
 */

const { calculatePerformanceFromHistory } = require('./mutualFundPerformanceService');
const { simulateHistoricalSIP } = require('./historicalSIPService');

function toIsoDate(d) {
  return new Date(d).toISOString().slice(0, 10);
}

/**
 * Compares 2 to 5 schemes using actual stored metadata and NAV histories.
 */
function compareMutualFundSchemes({
  schemes = [],
  historiesByCode = new Map(),
  monthlySipAmount = 5000
}) {
  if (!Array.isArray(schemes) || schemes.length < 2) {
    const err = new Error('Select at least 2 mutual fund schemes to compare');
    err.statusCode = 400;
    throw err;
  }
  if (schemes.length > 5) {
    const err = new Error('You can compare up to 5 mutual fund schemes at once');
    err.statusCode = 400;
    throw err;
  }

  // Determine common overlapping date window across all schemes that have NAV history
  const histories = schemes.map((s) =>
    (historiesByCode.get(s.schemeCode) || [])
      .filter((r) => r && r.navDate && typeof r.nav === 'number' && r.nav > 0)
      .sort((a, b) => new Date(a.navDate).getTime() - new Date(b.navDate).getTime())
  );

  const nonEmptyHistories = histories.filter((h) => h.length >= 2);
  let commonStartDate = null;
  let commonEndDate = null;

  if (nonEmptyHistories.length === schemes.length) {
    const maxStartMs = Math.max(
      ...nonEmptyHistories.map((h) => new Date(h[0].navDate).getTime())
    );
    const minEndMs = Math.min(
      ...nonEmptyHistories.map((h) => new Date(h[h.length - 1].navDate).getTime())
    );
    if (maxStartMs < minEndMs) {
      commonStartDate = toIsoDate(maxStartMs);
      commonEndDate = toIsoDate(minEndMs);
    }
  }

  const comparedSchemes = schemes.map((scheme, idx) => {
    const fullHistory = histories[idx];
    const commonWindowHistory =
      commonStartDate && commonEndDate
        ? fullHistory.filter((row) => {
            const iso = toIsoDate(row.navDate);
            return iso >= commonStartDate && iso <= commonEndDate;
          })
        : fullHistory;

    const perf = calculatePerformanceFromHistory(commonWindowHistory, scheme);

    const commonSip =
      commonStartDate && commonEndDate && commonWindowHistory.length >= 2
        ? simulateHistoricalSIP({
            historyAsc: commonWindowHistory,
            schemeCode: scheme.schemeCode,
            monthlyAmount: monthlySipAmount,
            startDate: commonStartDate,
            endDate: commonEndDate,
            contributionTiming: 'beginning'
          })
        : { available: false, reason: 'Insufficient overlapping NAV history for SIP comparison' };

    return {
      schemeCode: scheme.schemeCode,
      schemeName: scheme.schemeName,
      fundHouse: scheme.fundHouse || null,
      category: scheme.category || null,
      subCategory: scheme.subCategory || null,
      planType: scheme.planType || null,
      optionType: scheme.optionType || null,
      latestNAV: scheme.latestNAV ?? null,
      latestNAVDate: scheme.latestNAVDate ? toIsoDate(scheme.latestNAVDate) : null,
      expenseRatio: scheme.expenseRatio ?? null,
      aumCrores: scheme.aumCrores ?? null,
      riskometer: scheme.riskometer ?? null,
      benchmark: scheme.benchmark ?? null,
      returns: perf.returns,
      riskMetrics: perf.riskMetrics,
      historicalSip: commonSip.available
        ? {
            available: true,
            startDate: commonSip.dataRange.firstInstallmentDate,
            endDate: commonSip.dataRange.finalValuationDate,
            ...commonSip.summary
          }
        : { available: false, reason: commonSip.reason },
      unavailableMetadata: perf.unavailableMetadata
    };
  });

  // Build normalized NAV comparison chart (Base = 100 at commonStartDate)
  const navComparisonSeries = [];
  if (commonStartDate && commonEndDate) {
    const dateSet = new Set();
    const lookups = histories.map((h) => {
      const m = new Map();
      let baseNav = null;
      for (const row of h) {
        const iso = toIsoDate(row.navDate);
        if (iso >= commonStartDate && iso <= commonEndDate) {
          if (baseNav === null) baseNav = row.nav;
          m.set(iso, { nav: row.nav, indexedValue: Number(((row.nav / baseNav) * 100).toFixed(2)) });
          dateSet.add(iso);
        }
      }
      return m;
    });

    const sortedDates = Array.from(dateSet).sort();
    const step = Math.max(1, Math.ceil(sortedDates.length / 120));
    for (let i = 0; i < sortedDates.length; i += step) {
      const d = sortedDates[i];
      const point = { date: d };
      schemes.forEach((s, idx) => {
        const entry = lookups[idx].get(d);
        point[`nav_${s.schemeCode}`] = entry ? entry.nav : null;
        point[`idx_${s.schemeCode}`] = entry ? entry.indexedValue : null;
      });
      navComparisonSeries.push(point);
    }
  }

  return {
    observationWindow: {
      commonStartDate,
      commonEndDate,
      consistentPeriodApplied: Boolean(commonStartDate && commonEndDate)
    },
    monthlySipAmount,
    schemes: comparedSchemes,
    navComparisonSeries
  };
}

module.exports = {
  compareMutualFundSchemes
};
