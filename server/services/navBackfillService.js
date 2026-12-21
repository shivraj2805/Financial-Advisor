const MutualFundScheme = require('../models/MutualFundScheme');
const FundNAVHistory = require('../models/FundNAVHistory');
const NavBackfillJob = require('../models/NavBackfillJob');
const defaultDataService = require('./mutualFundDataService');
const { normalizeSchemeCode } = require('./mutualFundDataService');
const defaultNavSyncService = require('./navSyncService');

const DAY_MS = 24 * 60 * 60 * 1000;

const PRIORITY_AMC_PATTERNS = [
  /parag parikh|ppfas/i,
  /hdfc/i,
  /\bsbi\b/i,
  /icici prudential/i,
  /mirae asset/i,
  /kotak/i,
  /nippon india/i,
  /\buti\b/i,
  /axis/i,
  /quant/i,
  /motilal oswal/i,
  /dsp/i,
  /franklin/i,
  /tata/i,
  /aditya birla/i
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toIsoDate(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function pctOf(part, total) {
  if (!total || total <= 0) return 0;
  return Number(((part / total) * 100).toFixed(2));
}

function countEstimatedMissingBusinessDays(sortedDatesMs = []) {
  if (sortedDatesMs.length < 2) return 0;
  let missing = 0;
  for (let i = 1; i < sortedDatesMs.length; i += 1) {
    const gapDays = (sortedDatesMs[i] - sortedDatesMs[i - 1]) / DAY_MS;
    // Standard weekend is 3 calendar days (Fri->Mon); long holiday weekend is 4-5 days.
    if (gapDays > 5) {
      missing += Math.max(1, Math.round(((gapDays - 3) * 5) / 7));
    }
  }
  return missing;
}

function createNavBackfillService({
  dataService = defaultDataService,
  navSyncService = defaultNavSyncService,
  SchemeModel = MutualFundScheme,
  NavHistoryModel = FundNAVHistory,
  BackfillJobModel = NavBackfillJob
} = {}) {
  async function updateSchemeCoverageSnapshot(
    schemeCode,
    { lastBackfillStatus = 'complete', lastBackfillError = null } = {}
  ) {
    const rows = await NavHistoryModel.find(
      { schemeCode },
      { navDate: 1 }
    )
      .sort({ navDate: 1 })
      .lean();

    const validDatesMs = rows
      .map((r) => new Date(r.navDate).getTime())
      .filter((ms) => Number.isFinite(ms));

    const observationsCount = validDatesMs.length;
    const firstNAVDate = observationsCount > 0 ? new Date(validDatesMs[0]) : null;
    const latestNAVDate =
      observationsCount > 0 ? new Date(validDatesMs[observationsCount - 1]) : null;
    const spanDays =
      observationsCount >= 2
        ? (validDatesMs[observationsCount - 1] - validDatesMs[0]) / DAY_MS
        : 0;

    const historyCoverage = {
      observationsCount,
      firstNAVDate,
      latestNAVDate,
      has1YHistory: observationsCount >= 2 && spanDays >= 355,
      has3YHistory: observationsCount >= 2 && spanDays >= 3 * 365 - 10,
      has5YHistory: observationsCount >= 2 && spanDays >= 5 * 365 - 10,
      missingDatesCount: countEstimatedMissingBusinessDays(validDatesMs),
      lastBackfillAttemptAt: new Date(),
      lastBackfillStatus,
      lastBackfillError
    };

    if (typeof SchemeModel.updateOne === 'function') {
      await SchemeModel.updateOne({ schemeCode }, { $set: { historyCoverage } });
    } else if (typeof SchemeModel.bulkWrite === 'function') {
      await SchemeModel.bulkWrite([
        { updateOne: { filter: { schemeCode }, update: { $set: { historyCoverage } } } }
      ]);
    }
    return historyCoverage;
  }
  /**
   * Task 1: Audits actual historical NAV coverage in MongoDB.
   */
  async function getHistoricalNavCoverageReport() {
    const [totalUniqueSchemes, totalHistoricalNavRecords] = await Promise.all([
      SchemeModel.countDocuments({}),
      NavHistoryModel.countDocuments({})
    ]);

    let perSchemeStats = [];
    if (typeof NavHistoryModel.aggregate === 'function') {
      perSchemeStats = await NavHistoryModel.aggregate([
        {
          $group: {
            _id: '$schemeCode',
            count: { $sum: 1 },
            minDate: { $min: '$navDate' },
            maxDate: { $max: '$navDate' }
          }
        }
      ]);
    } else {
      const allRows = await NavHistoryModel.find(
        {},
        { schemeCode: 1, navDate: 1 }
      ).lean();
      const grouped = new Map();
      for (const row of allRows) {
        const dt = new Date(row.navDate);
        if (Number.isNaN(dt.getTime())) continue;
        const cur = grouped.get(row.schemeCode);
        if (!cur) {
          grouped.set(row.schemeCode, {
            _id: row.schemeCode,
            count: 1,
            minDate: dt,
            maxDate: dt
          });
        } else {
          cur.count += 1;
          if (dt < cur.minDate) cur.minDate = dt;
          if (dt > cur.maxDate) cur.maxDate = dt;
        }
      }
      perSchemeStats = Array.from(grouped.values());
    }

    const schemesWithHistory = perSchemeStats.length;
    let schemesWithMultiDayHistory = 0;
    let schemesWith1YHistory = 0;
    let schemesWith3YHistory = 0;
    let schemesWith5YHistory = 0;
    let schemesWith10YHistory = 0;
    let earliestMs = null;
    let latestMs = null;
    let minRecordsPerScheme = schemesWithHistory > 0 ? Infinity : 0;
    let maxRecordsPerScheme = 0;
    let sumRecords = 0;

    for (const s of perSchemeStats) {
      const count = s.count || 0;
      sumRecords += count;
      if (count >= 2) schemesWithMultiDayHistory += 1;
      if (count < minRecordsPerScheme) minRecordsPerScheme = count;
      if (count > maxRecordsPerScheme) maxRecordsPerScheme = count;

      const minDtMs = new Date(s.minDate).getTime();
      const maxDtMs = new Date(s.maxDate).getTime();
      if (earliestMs === null || minDtMs < earliestMs) earliestMs = minDtMs;
      if (latestMs === null || maxDtMs > latestMs) latestMs = maxDtMs;

      const spanDays = (maxDtMs - minDtMs) / DAY_MS;
      if (spanDays >= 355 && count >= 2) schemesWith1YHistory += 1;
      if (spanDays >= 3 * 365 - 10 && count >= 2) schemesWith3YHistory += 1;
      if (spanDays >= 5 * 365 - 10 && count >= 2) schemesWith5YHistory += 1;
      if (spanDays >= 10 * 365 - 10 && count >= 2) schemesWith10YHistory += 1;
    }

    return {
      generatedAt: new Date().toISOString(),
      totalUniqueSchemes,
      schemesWithHistory,
      schemesWithMultiDayHistory,
      totalHistoricalNavRecords,
      earliestNavDate: earliestMs !== null ? toIsoDate(earliestMs) : null,
      latestNavDate: latestMs !== null ? toIsoDate(latestMs) : null,
      recordsPerScheme: {
        avg: schemesWithHistory > 0 ? Number((sumRecords / schemesWithHistory).toFixed(2)) : 0,
        min: minRecordsPerScheme,
        max: maxRecordsPerScheme
      },
      coverageCounts: {
        with1YHistory: schemesWith1YHistory,
        with3YHistory: schemesWith3YHistory,
        with5YHistory: schemesWith5YHistory,
        with10YHistory: schemesWith10YHistory
      },
      coveragePercentagesOfStoredSchemes: {
        withHistoryPct: pctOf(schemesWithHistory, totalUniqueSchemes),
        with1YHistoryPct: pctOf(schemesWith1YHistory, totalUniqueSchemes),
        with3YHistoryPct: pctOf(schemesWith3YHistory, totalUniqueSchemes),
        with5YHistoryPct: pctOf(schemesWith5YHistory, totalUniqueSchemes),
        with10YHistoryPct: pctOf(schemesWith10YHistory, totalUniqueSchemes)
      }
    };
  }

  /**
   * Selects verified, widely used Direct-Growth schemes already present in MongoDB.
   * Never fabricates or hardcodes unverified scheme codes.
   */
  async function selectVerifiedPrioritySchemes({ limit = 25 } = {}) {
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 25));
    const candidates = await SchemeModel.find(
      { isActive: true, planType: 'Direct', optionType: 'Growth' },
      { schemeCode: 1, schemeName: 1, fundHouse: 1, category: 1 }
    )
      .sort({ schemeName: 1 })
      .limit(2000)
      .lean();

    const fallbackCandidates =
      candidates.length > 0
        ? candidates
        : await SchemeModel.find(
            { isActive: true },
            { schemeCode: 1, schemeName: 1, fundHouse: 1, category: 1 }
          )
            .sort({ schemeName: 1 })
            .limit(500)
            .lean();

    const scored = fallbackCandidates.map((s) => {
      const hay = `${s.fundHouse || ''} ${s.schemeName || ''}`;
      let priority = 0;
      PRIORITY_AMC_PATTERNS.forEach((regex, idx) => {
        if (regex.test(hay)) priority += 20 - Math.min(10, idx);
      });
      if (/nifty\s*50|index|flexi cap|bluechip|large cap|elss|liquid/i.test(s.schemeName || '')) {
        priority += 10;
      }
      if (s.planType === 'Direct') priority += 5;
      return { ...s, priority };
    });

    scored.sort((a, b) => b.priority - a.priority || a.schemeName.localeCompare(b.schemeName));
    return scored.slice(0, safeLimit).map((s) => s.schemeCode);
  }

  /**
   * Backfills a single scheme with page-level checkpointing, incremental resume,
   * missing-date detection, and idempotent upserts.
   */
  async function backfillSingleSchemeWithCheckpoint(
    schemeCode,
    jobDoc,
    {
      startDate = null,
      endDate = null,
      maxPagesPerScheme = 25,
      pageSize = 250,
      delayBetweenPagesMs = 150,
      startPage = 1,
      incremental = true
    } = {}
  ) {
    // Verify scheme exists in MongoDB or provider before attempting NAV history backfill
    let schemeDoc = await SchemeModel.findOne({ schemeCode }).lean();
    if (!schemeDoc) {
      const details = await dataService.getSchemeDetails(schemeCode);
      schemeDoc = details;
    }

    let effectiveStartDate = startDate || null;
    const wasPreviouslyComplete =
      schemeDoc?.historyCoverage?.lastBackfillStatus === 'complete' &&
      (schemeDoc?.historyCoverage?.observationsCount || 0) >= 2 &&
      schemeDoc?.historyCoverage?.latestNAVDate;

    // Only narrow startDate incrementally if full historical backfill already completed previously
    if (incremental && !effectiveStartDate && wasPreviouslyComplete) {
      const nextDayMs = new Date(schemeDoc.historyCoverage.latestNAVDate).getTime() + DAY_MS;
      const todayMs = Date.now();
      if (nextDayMs <= todayMs) {
        effectiveStartDate = toIsoDate(nextDayMs);
      }
    }

    let page = Math.max(1, startPage);
    let pagesFetched = 0;
    let inserted = 0;
    let updated = 0;
    let duplicates = 0;
    let invalid = 0;
    let reachedEnd = false;

    while (pagesFetched < maxPagesPerScheme) {
      jobDoc.cursorState = { currentSchemeCode: schemeCode, currentPage: page };
      await jobDoc.save();

      const pageData = await dataService.getHistoricalNav(schemeCode, {
        startDate: effectiveStartDate || undefined,
        endDate: endDate || undefined,
        page,
        pageSize
      });

      pagesFetched += 1;
      invalid += pageData.invalidEntries.length;

      let pageInsertedOrUpdated = 0;
      if (pageData.validEntries.length > 0) {
        const records = pageData.validEntries.map((entry) => ({
          schemeCode,
          schemeName: pageData.schemeName || schemeDoc.schemeName,
          fundHouse: schemeDoc.fundHouse || null,
          isin: pageData.isin || schemeDoc.isin || null,
          isinReinvest: schemeDoc.isinReinvest || null,
          category: schemeDoc.category || null,
          subCategory: schemeDoc.subCategory || null,
          planType: schemeDoc.planType || null,
          optionType: schemeDoc.optionType || null,
          nav: entry.nav,
          navDate: entry.navDate,
          dayChangePercentage: entry.dayChangePercentage ?? null
        }));

        const stats = await navSyncService.upsertNormalizedRecords(
          records,
          dataService.providerName || 'mfnav.in'
        );
        inserted += stats.navRecordsInserted;
        updated += stats.navRecordsUpdated;
        duplicates += stats.duplicateRecordsSkipped;
        pageInsertedOrUpdated = stats.navRecordsInserted + stats.navRecordsUpdated;
      }

      if (!pageData.hasNext || pageData.validEntries.length === 0) {
        reachedEnd = true;
        break;
      }

      // When incrementally syncing an already-backfilled scheme, stop once hitting known dates
      if (incremental && wasPreviouslyComplete && pageInsertedOrUpdated === 0) {
        reachedEnd = true;
        break;
      }

      page += 1;
      if (delayBetweenPagesMs > 0) {
        await sleep(delayBetweenPagesMs);
      }
    }

    const coverage = await updateSchemeCoverageSnapshot(schemeCode, {
      lastBackfillStatus: reachedEnd ? 'complete' : 'partial',
      lastBackfillError: null
    });

    return { inserted, updated, duplicates, invalid, pagesFetched, coverage };
  }

  /**
   * Task 2: Resumable, rate-limited batch historical NAV backfill.
   */
  async function runResumableBatchBackfill({
    schemeCodes = [],
    jobKey = 'manual_backfill',
    startDate = null,
    endDate = null,
    maxPagesPerScheme = 25,
    pageSize = 250,
    batchSize = 5,
    delayBetweenPagesMs = 150,
    delayBetweenSchemesMs = 250,
    resume = false
  } = {}) {
    let jobDoc = null;

    if (resume) {
      jobDoc = await BackfillJobModel.findOne({
        jobKey,
        status: { $in: ['running', 'pending', 'failed', 'completed_with_errors'] }
      }).sort({ createdAt: -1 });
    }

    if (!jobDoc) {
      const uniqueInputCodes = Array.from(new Set(schemeCodes.map((c) => String(c).trim()).filter(Boolean)));
      if (uniqueInputCodes.length === 0) {
        const err = new Error('No scheme codes provided for backfill');
        err.statusCode = 400;
        throw err;
      }

      const validCodes = [];
      const initialFailures = [];

      for (const rawCode of uniqueInputCodes) {
        const normalized = normalizeSchemeCode(rawCode);
        if (!normalized) {
          initialFailures.push({
            schemeCode: rawCode,
            error: 'Invalid scheme code format',
            attempts: 1,
            lastAttemptAt: new Date()
          });
        } else {
          validCodes.push(normalized);
        }
      }

      jobDoc = await BackfillJobModel.create({
        jobKey,
        status: 'running',
        targetSchemeCodes: uniqueInputCodes,
        completedSchemeCodes: [],
        pendingSchemeCodes: validCodes,
        failedSchemes: initialFailures,
        cursorState: { currentSchemeCode: null, currentPage: 1 },
        options: { startDate, endDate, maxPagesPerScheme, pageSize, batchSize },
        progress: {
          totalSchemes: uniqueInputCodes.length,
          completedCount: 0,
          failedCount: initialFailures.length,
          remainingCount: validCodes.length,
          totalRecordsInserted: 0,
          totalRecordsUpdated: 0,
          duplicateRecordsSkipped: 0,
          invalidRecordsSkipped: 0,
          pctComplete: pctOf(initialFailures.length, uniqueInputCodes.length)
        },
        startedAt: new Date()
      });
    } else {
      jobDoc.status = 'running';
      jobDoc.lastError = null;
      await jobDoc.save();
    }

    const opts = jobDoc.options || {};
    const effectiveBatchSize = Math.max(1, Number(opts.batchSize || batchSize));
    const pendingQueue = [...(jobDoc.pendingSchemeCodes || [])];

    try {
      for (let i = 0; i < pendingQueue.length; i += effectiveBatchSize) {
        const batchCodes = pendingQueue.slice(i, i + effectiveBatchSize);

        for (const schemeCode of batchCodes) {
          const resumePage =
            jobDoc.cursorState?.currentSchemeCode === schemeCode
              ? Math.max(1, jobDoc.cursorState.currentPage || 1)
              : 1;

          try {
            const res = await backfillSingleSchemeWithCheckpoint(schemeCode, jobDoc, {
              startDate: opts.startDate ?? startDate,
              endDate: opts.endDate ?? endDate,
              maxPagesPerScheme: opts.maxPagesPerScheme ?? maxPagesPerScheme,
              pageSize: opts.pageSize ?? pageSize,
              delayBetweenPagesMs,
              startPage: resumePage
            });

            if (!jobDoc.completedSchemeCodes.includes(schemeCode)) {
              jobDoc.completedSchemeCodes.push(schemeCode);
            }
            jobDoc.progress.totalRecordsInserted += res.inserted;
            jobDoc.progress.totalRecordsUpdated += res.updated;
            jobDoc.progress.duplicateRecordsSkipped += res.duplicates;
            jobDoc.progress.invalidRecordsSkipped += res.invalid;
          } catch (schemeErr) {
            if (typeof SchemeModel.updateOne === 'function') {
              await SchemeModel.updateOne(
                { schemeCode },
                {
                  $set: {
                    'historyCoverage.lastBackfillAttemptAt': new Date(),
                    'historyCoverage.lastBackfillStatus': 'failed',
                    'historyCoverage.lastBackfillError': schemeErr.message
                  }
                }
              ).catch(() => {});
            }
            const existingFail = jobDoc.failedSchemes.find((f) => f.schemeCode === schemeCode);
            if (existingFail) {
              existingFail.attempts += 1;
              existingFail.error = schemeErr.message;
              existingFail.lastAttemptAt = new Date();
            } else {
              jobDoc.failedSchemes.push({
                schemeCode,
                error: schemeErr.message,
                attempts: 1,
                lastAttemptAt: new Date()
              });
            }
          }

          jobDoc.pendingSchemeCodes = jobDoc.pendingSchemeCodes.filter((c) => c !== schemeCode);
          jobDoc.cursorState = { currentSchemeCode: null, currentPage: 1 };
          jobDoc.progress.completedCount = jobDoc.completedSchemeCodes.length;
          jobDoc.progress.failedCount = jobDoc.failedSchemes.length;
          jobDoc.progress.remainingCount = jobDoc.pendingSchemeCodes.length;
          jobDoc.progress.pctComplete = pctOf(
            jobDoc.completedSchemeCodes.length + jobDoc.failedSchemes.length,
            jobDoc.progress.totalSchemes
          );
          await jobDoc.save();

          if (delayBetweenSchemesMs > 0) {
            await sleep(delayBetweenSchemesMs);
          }
        }
      }

      jobDoc.status =
        jobDoc.failedSchemes.length > 0 ? 'completed_with_errors' : 'completed';
      jobDoc.completedAt = new Date();
      await jobDoc.save();

      return jobDoc.toObject ? jobDoc.toObject() : jobDoc;
    } catch (fatalErr) {
      jobDoc.status = 'failed';
      jobDoc.lastError = fatalErr.message;
      await jobDoc.save();
      throw fatalErr;
    }
  }

  async function getLatestBackfillStatus() {
    return BackfillJobModel.findOne({}).sort({ createdAt: -1 }).lean();
  }

  return {
    getHistoricalNavCoverageReport,
    selectVerifiedPrioritySchemes,
    runResumableBatchBackfill,
    getLatestBackfillStatus,
    updateSchemeCoverageSnapshot
  };
}

const defaultBackfillService = createNavBackfillService();

module.exports = {
  ...defaultBackfillService,
  createNavBackfillService,
  countEstimatedMissingBusinessDays
};
