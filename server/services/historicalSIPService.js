/**
 * Deterministic Historical Mutual Fund SIP Simulation & XIRR Engine.
 *
 * Documented NAV-Date Convention for Holidays & Non-Business Days:
 * - Installment NAV allocation uses "next_business_day" (first available business-day NAV
 *   on or after the scheduled installment date, within a 10-calendar-day tolerance window).
 * - Final portfolio valuation uses the nearest available NAV on or before `endDate`
 *   (within a 10-calendar-day tolerance window).
 * - Missing dates beyond tolerance are skipped and reported rather than fabricated.
 * - XIRR is computed over exact installment cashflow dates (365-day year basis),
 *   distinct from point-to-point CAGR.
 */

const { parseIsoDateString } = require('./mutualFundDataService');
const { findNearestNavOnOrBefore } = require('./mutualFundPerformanceService');

const DAY_MS = 24 * 60 * 60 * 1000;
const FORWARD_TOLERANCE_DAYS = 10;

function toIsoDate(dateVal) {
  return new Date(dateVal).toISOString().slice(0, 10);
}

function findFirstNavOnOrAfter(
  sortedAscHistory,
  targetDateMs,
  maxToleranceDays = FORWARD_TOLERANCE_DAYS
) {
  if (!sortedAscHistory.length) return null;
  const maxAllowedMs = targetDateMs + maxToleranceDays * DAY_MS;

  let lo = 0;
  let hi = sortedAscHistory.length - 1;
  let bestIdx = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const midMs = new Date(sortedAscHistory[mid].navDate).getTime();
    if (midMs >= targetDateMs) {
      bestIdx = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }

  if (bestIdx === -1) return null;
  const match = sortedAscHistory[bestIdx];
  const matchMs = new Date(match.navDate).getTime();
  return matchMs <= maxAllowedMs ? match : null;
}

/**
 * Computes XIRR (annualized money-weighted rate of return) via Newton-Raphson + bisection fallback.
 * Returns percentage (e.g., 14.52) or null if unsolvable / insufficient duration.
 */
function computeXIRR(cashflows = []) {
  if (!Array.isArray(cashflows) || cashflows.length < 2) return null;

  const sorted = [...cashflows].sort((a, b) => a.dateMs - b.dateMs);
  const t0 = sorted[0].dateMs;
  const tEnd = sorted[sorted.length - 1].dateMs;

  if (tEnd - t0 < 30 * DAY_MS) {
    return null; // Do not annualize sub-30-day cashflows
  }

  const hasPositive = sorted.some((c) => c.amount > 0);
  const hasNegative = sorted.some((c) => c.amount < 0);
  if (!hasPositive || !hasNegative) return null;

  const years = sorted.map((c) => (c.dateMs - t0) / (365 * DAY_MS));

  const npv = (rate) => {
    let sum = 0;
    for (let i = 0; i < sorted.length; i++) {
      sum += sorted[i].amount / Math.pow(1 + rate, years[i]);
    }
    return sum;
  };

  const dNpv = (rate) => {
    let sum = 0;
    for (let i = 0; i < sorted.length; i++) {
      if (years[i] === 0) continue;
      sum -= (years[i] * sorted[i].amount) / Math.pow(1 + rate, years[i] + 1);
    }
    return sum;
  };

  // Try Newton-Raphson first
  let guess = 0.12;
  for (let iter = 0; iter < 60; iter++) {
    const f = npv(guess);
    if (Math.abs(f) < 1e-6) {
      return Number((guess * 100).toFixed(2));
    }
    const df = dNpv(guess);
    if (!Number.isFinite(df) || Math.abs(df) < 1e-10) break;
    const next = guess - f / df;
    if (!Number.isFinite(next) || next <= -0.99 || next > 10) break;
    if (Math.abs(next - guess) < 1e-7) {
      return Number((next * 100).toFixed(2));
    }
    guess = next;
  }

  // Bisection fallback over [-0.95, 5.0]
  let low = -0.95;
  let high = 5.0;
  let fLow = npv(low);
  let fHigh = npv(high);
  if (!Number.isFinite(fLow) || !Number.isFinite(fHigh) || fLow * fHigh > 0) {
    return null;
  }

  for (let iter = 0; iter < 100; iter++) {
    const mid = (low + high) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-6 || (high - low) / 2 < 1e-7) {
      return Number((mid * 100).toFixed(2));
    }
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }

  return null;
}

function buildScheduledDateForMonth(year, monthZeroBased, targetDay) {
  const daysInMonth = new Date(Date.UTC(year, monthZeroBased + 1, 0)).getUTCDate();
  const clampedDay = Math.min(targetDay, daysInMonth);
  return new Date(Date.UTC(year, monthZeroBased, clampedDay));
}

/**
 * Simulates a historical SIP over stored FundNAVHistory.
 */
function simulateHistoricalSIP({
  historyAsc = [],
  schemeCode = null,
  monthlyAmount,
  startDate,
  endDate,
  contributionTiming = 'beginning',
  sipDay = null
}) {
  const amount = Number(monthlyAmount);
  if (!Number.isFinite(amount) || amount < 100 || amount > 10000000) {
    const err = new Error('monthlyAmount must be between 100 and 10000000');
    err.statusCode = 400;
    throw err;
  }

  const validStart = parseIsoDateString(startDate);
  const validEnd = parseIsoDateString(endDate);
  if (!validStart || !validEnd) {
    const err = new Error('startDate and endDate must be valid YYYY-MM-DD dates');
    err.statusCode = 400;
    throw err;
  }
  if (validStart >= validEnd) {
    const err = new Error('startDate must be earlier than endDate');
    err.statusCode = 400;
    throw err;
  }
  if (!['beginning', 'end'].includes(contributionTiming)) {
    const err = new Error('contributionTiming must be beginning or end');
    err.statusCode = 400;
    throw err;
  }
  if (sipDay !== null && sipDay !== undefined && sipDay !== '') {
    const dayNum = Number(sipDay);
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 28) {
      const err = new Error('sipDay must be an integer between 1 and 28');
      err.statusCode = 400;
      throw err;
    }
  }

  const validRows = historyAsc
    .filter(
      (r) =>
        r &&
        r.navDate &&
        typeof r.nav === 'number' &&
        Number.isFinite(r.nav) &&
        r.nav > 0
    )
    .sort((a, b) => new Date(a.navDate).getTime() - new Date(b.navDate).getTime());

  if (validRows.length < 2) {
    return {
      available: false,
      schemeCode,
      reason: 'Insufficient historical NAV data stored for this scheme'
    };
  }

  const startDt = new Date(`${validStart}T00:00:00.000Z`);
  const endDt = new Date(`${validEnd}T00:00:00.000Z`);
  const firstStoredDate = toIsoDate(validRows[0].navDate);
  const latestStoredDate = toIsoDate(validRows[validRows.length - 1].navDate);

  // Determine final valuation NAV on or before endDate
  const finalValuationRow = findNearestNavOnOrBefore(validRows, endDt.getTime());
  if (!finalValuationRow) {
    return {
      available: false,
      schemeCode,
      reason: `No NAV data available near endDate ${validEnd} (stored history: ${firstStoredDate} to ${latestStoredDate})`
    };
  }

  const anchorDay =
    sipDay !== null && sipDay !== undefined && sipDay !== ''
      ? Number(sipDay)
      : contributionTiming === 'end'
        ? 28
        : startDt.getUTCDate();
  let curYear = startDt.getUTCFullYear();
  let curMonth = startDt.getUTCMonth();

  const installments = [];
  const skippedInstallments = [];
  const cashflows = [];

  let totalUnits = 0;
  let totalInvested = 0;

  while (true) {
    const schedDt =
      contributionTiming === 'end' && (sipDay === null || sipDay === undefined || sipDay === '')
        ? new Date(Date.UTC(curYear, curMonth + 1, 0)) // calendar end of month
        : buildScheduledDateForMonth(curYear, curMonth, anchorDay);

    if (schedDt.getTime() > endDt.getTime()) {
      break;
    }

    if (schedDt.getTime() >= startDt.getTime()) {
      const navRow = findFirstNavOnOrAfter(validRows, schedDt.getTime());
      if (navRow && new Date(navRow.navDate).getTime() <= new Date(finalValuationRow.navDate).getTime()) {
        const unitsPurchased = amount / navRow.nav;
        totalUnits += unitsPurchased;
        totalInvested += amount;

        const actualNavDate = toIsoDate(navRow.navDate);
        const portfolioValueAtInstallment = Number((totalUnits * navRow.nav).toFixed(2));

        installments.push({
          installmentNumber: installments.length + 1,
          scheduledDate: toIsoDate(schedDt),
          navDate: actualNavDate,
          nav: Number(navRow.nav.toFixed(4)),
          unitsPurchased: Number(unitsPurchased.toFixed(6)),
          cumulativeUnits: Number(totalUnits.toFixed(6)),
          cumulativeInvested: Number(totalInvested.toFixed(2)),
          portfolioValue: portfolioValueAtInstallment
        });

        cashflows.push({
          dateMs: new Date(navRow.navDate).getTime(),
          amount: -amount
        });
      } else {
        skippedInstallments.push({
          scheduledDate: toIsoDate(schedDt),
          reason: 'No NAV found within 10-day business-day tolerance'
        });
      }
    }

    curMonth += 1;
    if (curMonth > 11) {
      curMonth = 0;
      curYear += 1;
    }
  }

  if (installments.length === 0) {
    return {
      available: false,
      schemeCode,
      reason: `No valid NAV observations found between ${validStart} and ${validEnd} (stored history: ${firstStoredDate} to ${latestStoredDate})`
    };
  }

  const finalNAV = Number(finalValuationRow.nav.toFixed(4));
  const finalNAVDate = toIsoDate(finalValuationRow.navDate);
  const finalCorpus = Number((totalUnits * finalValuationRow.nav).toFixed(2));
  const absoluteReturnAmount = Number((finalCorpus - totalInvested).toFixed(2));
  const absoluteReturnPct =
    totalInvested > 0
      ? Number((((finalCorpus - totalInvested) / totalInvested) * 100).toFixed(2))
      : 0;

  cashflows.push({
    dateMs: new Date(finalValuationRow.navDate).getTime(),
    amount: finalCorpus
  });

  const xirrPct = computeXIRR(cashflows);

  return {
    available: true,
    schemeCode,
    inputs: {
      monthlyAmount: amount,
      startDate: validStart,
      endDate: validEnd,
      contributionTiming
    },
    navDateConvention: {
      installmentRule: 'next_business_day_within_10_days',
      valuationRule: 'nearest_business_day_on_or_before_end_date',
      timingBehavior:
        contributionTiming === 'end'
          ? 'Month-end scheduled installment date (last calendar day shifted to next business day if holiday)'
          : 'Beginning-of-period scheduled date anchored on startDate day (shifted to next business day if holiday)'
    },
    dataRange: {
      storedHistoryStart: firstStoredDate,
      storedHistoryEnd: latestStoredDate,
      firstInstallmentDate: installments[0].navDate,
      finalValuationDate: finalNAVDate
    },
    summary: {
      installmentsExecuted: installments.length,
      installmentsSkipped: skippedInstallments.length,
      totalInvested: Number(totalInvested.toFixed(2)),
      totalUnits: Number(totalUnits.toFixed(6)),
      finalNAV,
      finalNAVDate,
      finalCorpus,
      absoluteReturnAmount,
      absoluteReturnPct,
      xirrPct
    },
    installments,
    skippedInstallments
  };
}

/**
 * Generates standard 1Y, 3Y, 5Y, 10Y historical SIP results where sufficient history exists.
 */
function computePresetHistoricalSIPs({
  historyAsc = [],
  schemeCode = null,
  monthlyAmount = 5000,
  contributionTiming = 'beginning'
}) {
  const validRows = historyAsc
    .filter(
      (r) =>
        r &&
        r.navDate &&
        typeof r.nav === 'number' &&
        Number.isFinite(r.nav) &&
        r.nav > 0
    )
    .sort((a, b) => new Date(a.navDate).getTime() - new Date(b.navDate).getTime());

  const periods = [1, 3, 5, 10];
  if (validRows.length < 2) {
    return periods.map((yrs) => ({
      period: `${yrs}Y`,
      years: yrs,
      available: false,
      reason: 'Insufficient NAV history'
    }));
  }

  const firstDt = new Date(validRows[0].navDate);
  const latestDt = new Date(validRows[validRows.length - 1].navDate);
  const latestIso = toIsoDate(latestDt);

  return periods.map((yrs) => {
    const startDt = new Date(latestDt.getTime());
    startDt.setUTCFullYear(startDt.getUTCFullYear() - yrs);

    if (firstDt.getTime() > startDt.getTime() + FORWARD_TOLERANCE_DAYS * DAY_MS) {
      return {
        period: `${yrs}Y`,
        years: yrs,
        available: false,
        requiredFrom: toIsoDate(startDt),
        storedFrom: toIsoDate(firstDt),
        reason: `Insufficient NAV history (requires data from ${toIsoDate(startDt)})`
      };
    }

    const sim = simulateHistoricalSIP({
      historyAsc: validRows,
      schemeCode,
      monthlyAmount,
      startDate: toIsoDate(startDt),
      endDate: latestIso,
      contributionTiming
    });

    if (!sim.available) {
      return {
        period: `${yrs}Y`,
        years: yrs,
        available: false,
        reason: sim.reason
      };
    }

    return {
      period: `${yrs}Y`,
      years: yrs,
      available: true,
      startDate: sim.dataRange.firstInstallmentDate,
      endDate: sim.dataRange.finalValuationDate,
      ...sim.summary
    };
  });
}

module.exports = {
  simulateHistoricalSIP,
  computePresetHistoricalSIPs,
  computeXIRR,
  findFirstNavOnOrAfter
};
