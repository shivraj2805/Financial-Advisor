/**
 * Phase 2 Historical Mutual Fund Performance & Risk Analytics Engine.
 *
 * All metrics are calculated deterministically from stored MongoDB FundNAVHistory
 * records (and verified benchmark history only when stored). Missing dates or
 * insufficient history return `null` rather than substituting zero.
 *
 * Assumptions documented in responses:
 * - Observation frequency: daily business-day NAV observations.
 * - CAGR convention: (Ending NAV / Beginning NAV) ^ (365.25 / Number of Days) - 1.
 * - Annualized volatility: Sample daily return std dev * sqrt(252) trading days.
 * - Lookback date matching: Nearest available NAV on or before target date within 10 calendar days.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const LOOKBACK_TOLERANCE_DAYS = 10;
const TRADING_DAYS_PER_YEAR = 252;

function toIsoDate(dateVal) {
  return new Date(dateVal).toISOString().slice(0, 10);
}

/**
 * Binary-searches nearest available NAV on or before targetDateMs within maxToleranceDays.
 */
function findNearestNavOnOrBefore(
  sortedAscHistory,
  targetDateMs,
  maxToleranceDays = LOOKBACK_TOLERANCE_DAYS
) {
  if (!sortedAscHistory.length) return null;
  const minAllowedMs = targetDateMs - maxToleranceDays * DAY_MS;

  let lo = 0;
  let hi = sortedAscHistory.length - 1;
  let bestIdx = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const midMs = new Date(sortedAscHistory[mid].navDate).getTime();
    if (midMs <= targetDateMs) {
      bestIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (bestIdx === -1) return null;
  const match = sortedAscHistory[bestIdx];
  const matchMs = new Date(match.navDate).getTime();
  return matchMs >= minAllowedMs ? match : null;
}

function subtractMonths(date, months) {
  const d = new Date(date.getTime());
  d.setUTCMonth(d.getUTCMonth() - months);
  return d;
}

function subtractYears(date, years) {
  const d = new Date(date.getTime());
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d;
}

function calculateAbsoluteReturnPct(startNav, endNav) {
  if (!startNav || startNav <= 0 || !endNav || endNav <= 0) return null;
  return Number((((endNav - startNav) / startNav) * 100).toFixed(2));
}

/**
 * Exact day-count CAGR formula:
 * CAGR = (Ending NAV / Beginning NAV) ^ (365.25 / Number of Days) - 1
 */
function calculateCagrPctByDays(startNav, endNav, numDays) {
  if (!startNav || startNav <= 0 || !endNav || endNav <= 0 || !numDays || numDays <= 0) {
    return null;
  }
  const cagr = Math.pow(endNav / startNav, 365.25 / numDays) - 1;
  return Number((cagr * 100).toFixed(2));
}

function calculateCagrPct(startNav, endNav, exactYears) {
  if (!exactYears || exactYears <= 0) return null;
  return calculateCagrPctByDays(startNav, endNav, exactYears * 365.25);
}

function computeMedian(numbers) {
  if (!numbers.length) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? Number(sorted[mid].toFixed(2))
    : Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2));
}

/**
 * Computes rolling CAGR series (e.g. 1-year or 3-year rolling returns) sampled at monthly intervals.
 */
function computeRollingReturns(validRows, yearsWindow) {
  if (validRows.length < 2) {
    return {
      windowYears: yearsWindow,
      count: 0,
      positiveCount: 0,
      negativeCount: 0,
      positivePct: null,
      minCagrPct: null,
      maxCagrPct: null,
      avgCagrPct: null,
      medianCagrPct: null,
      series: []
    };
  }

  const firstMs = new Date(validRows[0].navDate).getTime();
  const latestMs = new Date(validRows[validRows.length - 1].navDate).getTime();
  if (latestMs - firstMs < yearsWindow * 365 * DAY_MS - LOOKBACK_TOLERANCE_DAYS * DAY_MS) {
    return {
      windowYears: yearsWindow,
      count: 0,
      positiveCount: 0,
      negativeCount: 0,
      positivePct: null,
      minCagrPct: null,
      maxCagrPct: null,
      avgCagrPct: null,
      medianCagrPct: null,
      series: []
    };
  }

  // Group by month-end observation to keep rolling series clean & fast across 10-20y series
  const monthlySnapshots = [];
  let prevMonthKey = '';
  for (let i = 0; i < validRows.length; i++) {
    const key = toIsoDate(validRows[i].navDate).slice(0, 7);
    if (key !== prevMonthKey) {
      monthlySnapshots.push(validRows[i]);
      prevMonthKey = key;
    } else {
      monthlySnapshots[monthlySnapshots.length - 1] = validRows[i];
    }
  }

  const series = [];
  const values = [];

  for (const endRow of monthlySnapshots) {
    const endDate = new Date(endRow.navDate);
    const startTarget = subtractYears(endDate, yearsWindow);
    const startRow = findNearestNavOnOrBefore(validRows, startTarget.getTime());
    if (!startRow) continue;

    const days = (endDate.getTime() - new Date(startRow.navDate).getTime()) / DAY_MS;
    if (days < yearsWindow * 350) continue;

    const cagrPct = calculateCagrPctByDays(startRow.nav, endRow.nav, days);
    if (cagrPct === null) continue;

    values.push(cagrPct);
    series.push({
      endDate: toIsoDate(endDate),
      startDate: toIsoDate(startRow.navDate),
      cagrPct
    });
  }

  if (values.length === 0) {
    return {
      windowYears: yearsWindow,
      count: 0,
      positiveCount: 0,
      negativeCount: 0,
      positivePct: null,
      minCagrPct: null,
      maxCagrPct: null,
      avgCagrPct: null,
      medianCagrPct: null,
      series: []
    };
  }

  const positiveCount = values.filter((v) => v > 0).length;
  const negativeCount = values.filter((v) => v < 0).length;
  const sum = values.reduce((acc, v) => acc + v, 0);

  return {
    windowYears: yearsWindow,
    count: values.length,
    positiveCount,
    negativeCount,
    positivePct: Number(((positiveCount / values.length) * 100).toFixed(2)),
    minCagrPct: Number(Math.min(...values).toFixed(2)),
    maxCagrPct: Number(Math.max(...values).toFixed(2)),
    avgCagrPct: Number((sum / values.length).toFixed(2)),
    medianCagrPct: computeMedian(values),
    series
  };
}

/**
 * Computes monthly return periods to evaluate negative return frequency.
 */
function computeMonthlyNegativePeriods(validRows) {
  if (validRows.length < 2) {
    return {
      totalMonths: 0,
      negativeMonths: 0,
      positiveMonths: 0,
      negativeMonthsPct: null
    };
  }

  const monthEnds = [];
  let currentKey = '';
  for (const row of validRows) {
    const key = toIsoDate(row.navDate).slice(0, 7);
    if (key !== currentKey) {
      monthEnds.push(row);
      currentKey = key;
    } else {
      monthEnds[monthEnds.length - 1] = row;
    }
  }

  if (monthEnds.length < 2) {
    return {
      totalMonths: 0,
      negativeMonths: 0,
      positiveMonths: 0,
      negativeMonthsPct: null
    };
  }

  let negativeMonths = 0;
  let positiveMonths = 0;
  for (let i = 1; i < monthEnds.length; i++) {
    const ret = monthEnds[i].nav - monthEnds[i - 1].nav;
    if (ret < 0) negativeMonths += 1;
    else if (ret > 0) positiveMonths += 1;
  }

  const totalMonths = monthEnds.length - 1;
  return {
    totalMonths,
    negativeMonths,
    positiveMonths,
    negativeMonthsPct: Number(((negativeMonths / totalMonths) * 100).toFixed(2))
  };
}

/**
 * Downsamples large time series safely for UI charts while preserving first and last points.
 */
function downsampleSeries(series, maxPoints = 240) {
  if (series.length <= maxPoints) return series;
  const step = Math.ceil(series.length / maxPoints);
  const sampled = [];
  for (let i = 0; i < series.length; i += step) {
    sampled.push(series[i]);
  }
  const last = series[series.length - 1];
  if (sampled[sampled.length - 1] !== last) {
    sampled.push(last);
  }
  return sampled;
}

function buildUnavailableMetadata(scheme = null) {
  const mkField = (val, reason = 'Not provided by AMFI/mfnav.in NAV feed') =>
    val !== null && val !== undefined
      ? { value: val, status: 'verified', source: scheme?.disclosureSource || 'AMC disclosure' }
      : { value: null, status: 'unavailable', reason };

  return {
    aum: mkField(scheme?.aumCrores ?? null),
    expenseRatio: mkField(scheme?.expenseRatio ?? null),
    minimumSip: mkField(scheme?.minimumSip ?? null),
    riskometer: mkField(scheme?.riskometer ?? null),
    benchmark: mkField(scheme?.benchmark ?? null)
  };
}

/**
 * Computes full Phase 2 performance, rolling returns, drawdown, volatility,
 * consistency, and optional verified benchmark comparison.
 */
function calculatePerformanceFromHistory(
  historyAsc = [],
  scheme = null,
  benchmarkHistoryAsc = null
) {
  const validRows = historyAsc
    .filter(
      (row) =>
        row &&
        row.navDate &&
        typeof row.nav === 'number' &&
        Number.isFinite(row.nav) &&
        row.nav > 0
    )
    .sort((a, b) => new Date(a.navDate).getTime() - new Date(b.navDate).getTime());

  const unavailableMetadata = buildUnavailableMetadata(scheme);

  const assumptions = {
    observationFrequency: 'daily_business_day_nav',
    cagrFormula: '(Ending NAV / Beginning NAV) ^ (365.25 / Number of Days) - 1',
    tradingDaysPerYear: TRADING_DAYS_PER_YEAR,
    lookbackToleranceDays: LOOKBACK_TOLERANCE_DAYS
  };

  if (validRows.length < 2) {
    const singleRow = validRows[0] || null;
    const singleDate = singleRow ? toIsoDate(singleRow.navDate) : null;
    const reason =
      validRows.length === 0
        ? 'No historical NAV records stored yet'
        : `Only 1 NAV record stored (${singleDate}); historical backfill required`;

    return {
      schemeCode: scheme?.schemeCode || singleRow?.schemeCode || null,
      dataSource: 'self_computed_from_nav_history',
      observationsCount: validRows.length,
      firstStoredNAVDate: singleDate,
      latestNAV: singleRow?.nav ?? scheme?.latestNAV ?? null,
      latestNAVDate: singleDate || (scheme?.latestNAVDate ? toIsoDate(scheme.latestNAVDate) : null),
      returns: {
        oneMonth: null,
        threeMonths: null,
        sixMonths: null,
        oneYear: null,
        oneYearCAGR: null,
        threeYearsCAGR: null,
        fiveYearsCAGR: null,
        tenYearsCAGR: null,
        sinceFirstStoredNAV: null
      },
      riskMetrics: {
        dailyStdDevPct: null,
        annualizedVolatilityPct: null,
        maxDrawdownPct: null,
        historicalConsistencyScore: null
      },
      negativeReturnPeriods: {
        totalMonths: 0,
        negativeMonths: 0,
        positiveMonths: 0,
        negativeMonthsPct: null,
        negativeRolling1YCount: 0,
        totalRolling1YCount: 0
      },
      rollingReturns: {
        oneYear: computeRollingReturns([], 1),
        threeYear: computeRollingReturns([], 3)
      },
      drawdownSeries: [],
      benchmarkComparison: {
        available: false,
        status: 'unavailable',
        benchmarkName: scheme?.benchmark ?? null,
        reason: 'Insufficient scheme NAV history and no verified benchmark series stored'
      },
      availabilityReasons: {
        oneYearCAGR: reason,
        threeYearsCAGR: reason,
        fiveYearsCAGR: reason,
        tenYearsCAGR: reason,
        volatility: reason,
        maxDrawdown: reason
      },
      unavailableMetadata,
      assumptions,
      status: 'insufficient_history'
    };
  }

  const first = validRows[0];
  const latest = validRows[validRows.length - 1];
  const latestDate = new Date(latest.navDate);
  const firstDate = new Date(first.navDate);

  const p1M = findNearestNavOnOrBefore(validRows, subtractMonths(latestDate, 1).getTime());
  const p3M = findNearestNavOnOrBefore(validRows, subtractMonths(latestDate, 3).getTime());
  const p6M = findNearestNavOnOrBefore(validRows, subtractMonths(latestDate, 6).getTime());
  const p1Y = findNearestNavOnOrBefore(validRows, subtractYears(latestDate, 1).getTime());
  const p3Y = findNearestNavOnOrBefore(validRows, subtractYears(latestDate, 3).getTime());
  const p5Y = findNearestNavOnOrBefore(validRows, subtractYears(latestDate, 5).getTime());
  const p10Y = findNearestNavOnOrBefore(validRows, subtractYears(latestDate, 10).getTime());

  const daysSince = (row) =>
    row ? (latestDate.getTime() - new Date(row.navDate).getTime()) / DAY_MS : 0;

  const totalSpanDays = (latestDate.getTime() - firstDate.getTime()) / DAY_MS;

  const oneYearCAGR = p1Y ? calculateCagrPctByDays(p1Y.nav, latest.nav, daysSince(p1Y)) : null;
  const threeYearsCAGR = p3Y ? calculateCagrPctByDays(p3Y.nav, latest.nav, daysSince(p3Y)) : null;
  const fiveYearsCAGR = p5Y ? calculateCagrPctByDays(p5Y.nav, latest.nav, daysSince(p5Y)) : null;
  const tenYearsCAGR = p10Y ? calculateCagrPctByDays(p10Y.nav, latest.nav, daysSince(p10Y)) : null;

  const sinceFirstStoredNAV =
    totalSpanDays >= 365
      ? calculateCagrPctByDays(first.nav, latest.nav, totalSpanDays)
      : totalSpanDays >= 1
        ? calculateAbsoluteReturnPct(first.nav, latest.nav)
        : null;

  let dailyStdDevPct = null;
  let annualizedVolatilityPct = null;
  let maxDrawdownPct = null;
  const fullDrawdownSeries = [];

  if (validRows.length >= 2) {
    let peak = validRows[0].nav;
    let worstDrawdown = 0;
    const dailyReturns = [];

    for (let i = 0; i < validRows.length; i++) {
      const nav = validRows[i].nav;
      if (nav > peak) peak = nav;
      const drawdownPct = Number((((nav - peak) / peak) * 100).toFixed(2));
      if (drawdownPct < worstDrawdown) worstDrawdown = drawdownPct;

      fullDrawdownSeries.push({
        navDate: toIsoDate(validRows[i].navDate),
        nav,
        drawdownPct
      });

      if (i > 0) {
        const prevNav = validRows[i - 1].nav;
        dailyReturns.push((nav - prevNav) / prevNav);
      }
    }

    maxDrawdownPct = Number(worstDrawdown.toFixed(2));

    if (dailyReturns.length >= 30) {
      const mean = dailyReturns.reduce((sum, r) => sum + r, 0) / dailyReturns.length;
      const variance =
        dailyReturns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) /
        (dailyReturns.length - 1);
      const stdDev = Math.sqrt(variance);
      dailyStdDevPct = Number((stdDev * 100).toFixed(4));
      annualizedVolatilityPct = Number(
        (stdDev * Math.sqrt(TRADING_DAYS_PER_YEAR) * 100).toFixed(2)
      );
    }
  }

  const rolling1Y = computeRollingReturns(validRows, 1);
  const rolling3Y = computeRollingReturns(validRows, 3);
  const monthlyNeg = computeMonthlyNegativePeriods(validRows);

  // Transparent consistency score (0-100) derived solely from positive period hit-rate & drawdown
  let historicalConsistencyScore = null;
  if (rolling1Y.count >= 6 && rolling1Y.positivePct !== null) {
    const hitScore = rolling1Y.positivePct * 0.7;
    const ddPenalty = Math.min(30, Math.abs(maxDrawdownPct || 0) * 0.6);
    historicalConsistencyScore = Math.max(
      0,
      Math.min(100, Math.round(hitScore + (30 - ddPenalty)))
    );
  } else if (monthlyNeg.totalMonths >= 3 && monthlyNeg.negativeMonthsPct !== null) {
    const positiveMonthPct = 100 - monthlyNeg.negativeMonthsPct;
    historicalConsistencyScore = Math.max(0, Math.min(100, Math.round(positiveMonthPct)));
  }

  // Benchmark comparison ONLY when verified benchmark series is provided
  let benchmarkComparison = {
    available: false,
    status: 'unavailable',
    benchmarkName: scheme?.benchmark ?? null,
    reason: scheme?.benchmark
      ? `Benchmark (${scheme.benchmark}) historical index series is not stored in MongoDB`
      : 'No verified benchmark disclosed or stored for this scheme'
  };

  if (Array.isArray(benchmarkHistoryAsc) && benchmarkHistoryAsc.length >= 2) {
    const benchPerf = calculatePerformanceFromHistory(benchmarkHistoryAsc, null, null);
    if (benchPerf.status === 'computed') {
      benchmarkComparison = {
        available: true,
        status: 'computed',
        benchmarkName: scheme?.benchmark || 'Verified Benchmark',
        benchmarkReturns: benchPerf.returns,
        excessReturns: {
          oneYear:
            oneYearCAGR !== null && benchPerf.returns.oneYearCAGR !== null
              ? Number((oneYearCAGR - benchPerf.returns.oneYearCAGR).toFixed(2))
              : null,
          threeYearsCAGR:
            threeYearsCAGR !== null && benchPerf.returns.threeYearsCAGR !== null
              ? Number((threeYearsCAGR - benchPerf.returns.threeYearsCAGR).toFixed(2))
              : null,
          fiveYearsCAGR:
            fiveYearsCAGR !== null && benchPerf.returns.fiveYearsCAGR !== null
              ? Number((fiveYearsCAGR - benchPerf.returns.fiveYearsCAGR).toFixed(2))
              : null
        }
      };
    }
  }

  const firstIso = toIsoDate(firstDate);
  const needMsg = (label, targetDt) =>
    `Needs ${label} NAV history from ${toIsoDate(targetDt)} (earliest stored: ${firstIso})`;

  const availabilityReasons = {
    oneYearCAGR: oneYearCAGR !== null ? null : needMsg('1Y', subtractYears(latestDate, 1)),
    threeYearsCAGR: threeYearsCAGR !== null ? null : needMsg('3Y', subtractYears(latestDate, 3)),
    fiveYearsCAGR: fiveYearsCAGR !== null ? null : needMsg('5Y', subtractYears(latestDate, 5)),
    tenYearsCAGR: tenYearsCAGR !== null ? null : needMsg('10Y', subtractYears(latestDate, 10)),
    volatility:
      annualizedVolatilityPct !== null
        ? null
        : `Requires at least 31 NAV observations (stored: ${validRows.length})`,
    maxDrawdown: maxDrawdownPct !== null ? null : 'Requires at least 2 NAV observations'
  };

  return {
    schemeCode: scheme?.schemeCode || first.schemeCode,
    dataSource: 'self_computed_from_nav_history',
    observationsCount: validRows.length,
    firstStoredNAVDate: firstIso,
    latestNAV: latest.nav,
    latestNAVDate: toIsoDate(latestDate),
    returns: {
      oneMonth: p1M ? calculateAbsoluteReturnPct(p1M.nav, latest.nav) : null,
      threeMonths: p3M ? calculateAbsoluteReturnPct(p3M.nav, latest.nav) : null,
      sixMonths: p6M ? calculateAbsoluteReturnPct(p6M.nav, latest.nav) : null,
      oneYear: oneYearCAGR,
      oneYearCAGR,
      threeYearsCAGR,
      fiveYearsCAGR,
      tenYearsCAGR,
      sinceFirstStoredNAV
    },
    riskMetrics: {
      dailyStdDevPct,
      annualizedVolatilityPct,
      maxDrawdownPct,
      historicalConsistencyScore
    },
    negativeReturnPeriods: {
      ...monthlyNeg,
      negativeRolling1YCount: rolling1Y.negativeCount,
      totalRolling1YCount: rolling1Y.count
    },
    rollingReturns: {
      oneYear: rolling1Y,
      threeYear: rolling3Y
    },
    drawdownSeries: downsampleSeries(fullDrawdownSeries, 200),
    benchmarkComparison,
    availabilityReasons,
    unavailableMetadata,
    assumptions,
    status: 'computed'
  };
}

module.exports = {
  calculatePerformanceFromHistory,
  calculateAbsoluteReturnPct,
  calculateCagrPct,
  calculateCagrPctByDays,
  findNearestNavOnOrBefore,
  computeRollingReturns,
  buildUnavailableMetadata
};
