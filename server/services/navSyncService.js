const MutualFundScheme = require('../models/MutualFundScheme');
const FundNAVHistory = require('../models/FundNAVHistory');
const NavSyncStatus = require('../models/NavSyncStatus');
const defaultDataService = require('./mutualFundDataService');
const { resolveCanonicalAmc } = require('./amcNormalizationService');

const DEFAULT_JOB_NAME = 'daily_nav_sync';
const DEFAULT_STALE_DAYS = Number(process.env.MF_INACTIVE_AFTER_DAYS) || 30;
const DEFAULT_SYNC_INTERVAL_MS = Number(process.env.MF_SYNC_INTERVAL_MS) || 12 * 60 * 60 * 1000;
const NAV_PRECISION_TOLERANCE = 0.0001;

function toUtcMidnightDate(isoDate) {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function toIsoDate(val) {
  if (!val) return null;
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createNavSyncService({
  dataService = defaultDataService,
  SchemeModel = MutualFundScheme,
  NavHistoryModel = FundNAVHistory,
  SyncStatusModel = NavSyncStatus,
  staleDaysThreshold = DEFAULT_STALE_DAYS,
  logger = null
} = {}) {
  let activeSyncPromise = null;
  let schedulerTimer = null;

  function logStructured(level, event, details = {}) {
    if (logger && typeof logger[level] === 'function') {
      logger[level](event, details);
      return;
    }
    if (process.env.NODE_ENV === 'test') return;
    const payload = JSON.stringify({
      ts: new Date().toISOString(),
      service: 'navSyncService',
      level,
      event,
      ...details
    });
    if (level === 'error') console.error(payload);
    else if (level === 'warn') console.warn(payload);
    else console.info(payload);
  }

  async function ensureSyncStatusDoc() {
    let statusDoc = await SyncStatusModel.findOne({ jobName: DEFAULT_JOB_NAME });
    if (!statusDoc) {
      statusDoc = await SyncStatusModel.create({
        jobName: DEFAULT_JOB_NAME,
        status: 'idle',
        lastSuccessfulNavDate: null,
        dataSource: dataService.providerName || 'mfnav.in'
      });
    }
    return statusDoc;
  }

  async function recoverStaleSyncState() {
    const statusDoc = await ensureSyncStatusDoc();
    if (statusDoc.status === 'running') {
      statusDoc.status = 'failed';
      statusDoc.lastError = 'Previous synchronization was interrupted by server restart';
      await statusDoc.save();
    }
    return statusDoc;
  }

  /**
   * Idempotently upserts a batch of validated records into MutualFundScheme and FundNAVHistory.
   * - Never overwrites a newer NAV with an older NAV.
   * - Preserves existing category/subCategory when supplementing from AMFI fallback.
   * - Tracks inserted, updated, and duplicate skipped counts accurately.
   */
  async function upsertNormalizedRecords(records, sourceName = 'mfnav.in') {
    const dedupedMap = new Map();
    let duplicateRecordsSkipped = 0;

    for (const rec of records) {
      const key = `${rec.schemeCode}::${rec.navDate}`;
      if (dedupedMap.has(key)) {
        duplicateRecordsSkipped += 1;
      }
      dedupedMap.set(key, rec);
    }

    const uniqueRecords = Array.from(dedupedMap.values());
    if (uniqueRecords.length === 0) {
      return {
        uniqueSchemesProcessed: 0,
        navRecordsInserted: 0,
        navRecordsUpdated: 0,
        duplicateRecordsSkipped,
        newestNavDateIso: null
      };
    }

    const schemeCodes = Array.from(new Set(uniqueRecords.map((r) => r.schemeCode)));
    const uniqueDateObjs = Array.from(new Set(uniqueRecords.map((r) => r.navDate))).map(
      toUtcMidnightDate
    );

    const [existingSchemes, existingHistoryRows] = await Promise.all([
      SchemeModel.find(
        { schemeCode: { $in: schemeCodes } },
        {
          schemeCode: 1,
          schemeName: 1,
          latestNAVDate: 1,
          category: 1,
          subCategory: 1,
          fundHouse: 1,
          isin: 1,
          isinReinvest: 1,
          planType: 1,
          optionType: 1
        }
      ).lean(),
      NavHistoryModel.find(
        { schemeCode: { $in: schemeCodes }, navDate: { $in: uniqueDateObjs } },
        { schemeCode: 1, navDate: 1, nav: 1 }
      ).lean()
    ]);

    const existingSchemeMap = new Map(existingSchemes.map((s) => [s.schemeCode, s]));
    const existingHistoryMap = new Map(
      existingHistoryRows.map((h) => [`${h.schemeCode}::${toIsoDate(h.navDate)}`, h.nav])
    );

    const now = new Date();
    const schemeBulkOps = [];
    const historyBulkOps = [];
    let schemesInserted = 0;
    let schemesUpdated = 0;
    let navRecordsInserted = 0;
    let navRecordsUpdated = 0;
    let newestNavDateIso = null;

    // Group latest record per schemeCode in case batch contains multiple dates
    const latestPerScheme = new Map();
    for (const rec of uniqueRecords) {
      if (!newestNavDateIso || rec.navDate > newestNavDateIso) {
        newestNavDateIso = rec.navDate;
      }
      const prev = latestPerScheme.get(rec.schemeCode);
      if (!prev || rec.navDate >= prev.navDate) {
        latestPerScheme.set(rec.schemeCode, rec);
      }

      const histKey = `${rec.schemeCode}::${rec.navDate}`;
      const existingNav = existingHistoryMap.get(histKey);
      const navDateObj = toUtcMidnightDate(rec.navDate);

      if (existingNav === undefined) {
        navRecordsInserted += 1;
        historyBulkOps.push({
          updateOne: {
            filter: { schemeCode: rec.schemeCode, navDate: navDateObj },
            update: {
              $set: {
                nav: rec.nav,
                dayChangePercentage: rec.dayChangePercentage,
                source: sourceName
              },
              $setOnInsert: { createdAt: now }
            },
            upsert: true
          }
        });
      } else if (Math.abs(existingNav - rec.nav) > NAV_PRECISION_TOLERANCE) {
        navRecordsUpdated += 1;
        historyBulkOps.push({
          updateOne: {
            filter: { schemeCode: rec.schemeCode, navDate: navDateObj },
            update: {
              $set: {
                nav: rec.nav,
                dayChangePercentage: rec.dayChangePercentage,
                source: sourceName
              },
              $setOnInsert: { createdAt: now }
            },
            upsert: true
          }
        });
      } else {
        duplicateRecordsSkipped += 1;
      }
    }

    for (const rec of latestPerScheme.values()) {
      const existing = existingSchemeMap.get(rec.schemeCode);
      if (existing) schemesUpdated += 1;
      else schemesInserted += 1;
      const nameChanged = existing && existing.schemeName !== rec.schemeName;
      const navDateObj = toUtcMidnightDate(rec.navDate);
      const effectiveFundHouse = rec.fundHouse ?? existing?.fundHouse ?? null;
      const canonicalFundHouse = resolveCanonicalAmc(effectiveFundHouse, rec.schemeName);
      const amcChanged =
        existing?.fundHouse &&
        effectiveFundHouse &&
        existing.fundHouse !== effectiveFundHouse;

      const setFields = {
        schemeName: rec.schemeName,
        fundHouse: effectiveFundHouse,
        canonicalFundHouse,
        isin: rec.isin ?? existing?.isin ?? null,
        isinReinvest: rec.isinReinvest ?? existing?.isinReinvest ?? null,
        category: rec.category ?? existing?.category ?? null,
        subCategory: rec.subCategory ?? existing?.subCategory ?? null,
        planType: rec.planType ?? existing?.planType ?? null,
        optionType: rec.optionType ?? existing?.optionType ?? null,
        isActive: true,
        dataSource: sourceName,
        lastSyncedAt: now
      };

      const existingDateMs = existing?.latestNAVDate
        ? new Date(existing.latestNAVDate).getTime()
        : 0;
      if (navDateObj.getTime() >= existingDateMs) {
        setFields.latestNAV = rec.nav;
        setFields.latestNAVDate = navDateObj;
        if (rec.dayChangePercentage !== null && rec.dayChangePercentage !== undefined) {
          setFields.dayChangePercentage = rec.dayChangePercentage;
        }
      }

      const updateDoc = { $set: setFields };
      if (nameChanged) {
        updateDoc.$push = {
          previousSchemeNames: {
            name: existing.schemeName,
            changedAt: now
          }
        };
      }
      if (amcChanged || (effectiveFundHouse && canonicalFundHouse && effectiveFundHouse !== canonicalFundHouse)) {
        updateDoc.$addToSet = {
          historicalFundHouses: amcChanged ? existing.fundHouse : effectiveFundHouse
        };
      }

      schemeBulkOps.push({
        updateOne: {
          filter: { schemeCode: rec.schemeCode },
          update: updateDoc,
          upsert: true
        }
      });
    }

    const CHUNK_SIZE = 1000;
    for (let i = 0; i < schemeBulkOps.length; i += CHUNK_SIZE) {
      await SchemeModel.bulkWrite(schemeBulkOps.slice(i, i + CHUNK_SIZE), { ordered: false });
    }
    for (let i = 0; i < historyBulkOps.length; i += CHUNK_SIZE) {
      await NavHistoryModel.bulkWrite(historyBulkOps.slice(i, i + CHUNK_SIZE), { ordered: false });
    }

    return {
      uniqueSchemesProcessed: latestPerScheme.size,
      processedSchemeCodes: Array.from(latestPerScheme.keys()),
      schemesInserted,
      schemesUpdated,
      navRecordsInserted,
      navRecordsUpdated,
      duplicateRecordsSkipped,
      newestNavDateIso
    };
  }

  /**
   * Executes the daily NAV sync workflow with complete pagination, partial-sync detection,
   * and optional official AMFI fallback if the anonymous primary provider returns incomplete pages.
   */
  async function syncLatestNavData({ force = false, allowAmfiFallback = true } = {}) {
    if (activeSyncPromise) {
      return activeSyncPromise;
    }

    activeSyncPromise = (async () => {
      const startedAt = Date.now();
      const statusDoc = await recoverStaleSyncState();

      try {
        const { latestNavDate } = await dataService.getLatestNavDate();
        logStructured('info', 'nav_sync_started', { latestNavDate, force });

        if (
          !force &&
          statusDoc.status === 'success' &&
          statusDoc.lastRunStats?.paginationComplete &&
          statusDoc.lastSuccessfulNavDate === latestNavDate
        ) {
          logStructured('info', 'nav_sync_skipped_up_to_date', { latestNavDate });
          return {
            skipped: true,
            reason: 'already_up_to_date',
            latestNavDate,
            lastSuccessfulSyncAt: statusDoc.lastSuccessfulSyncAt,
            dataSource: statusDoc.dataSource || dataService.providerName || 'mfnav.in'
          };
        }

        statusDoc.status = 'running';
        statusDoc.lastAttemptedNavDate = latestNavDate;
        statusDoc.lastAttemptAt = new Date();
        statusDoc.lastError = null;
        await statusDoc.save();

        const batch = await dataService.fetchAllNavsForDate(latestNavDate);
        const primaryStats = await upsertNormalizedRecords(
          batch.validRecords,
          dataService.providerName || 'mfnav.in'
        );

        const unionProcessedCodes = new Set(primaryStats.processedSchemeCodes || []);
        let amfiFallbackUsed = false;
        let amfiRecordsIngested = 0;
        let amfiInvalidRecords = 0;
        let amfiTotalDataLines = 0;
        let amfiFallbackError = null;
        let totalSchemesInserted = primaryStats.schemesInserted || 0;
        let totalSchemesUpdated = primaryStats.schemesUpdated || 0;
        let totalInserted = primaryStats.navRecordsInserted;
        let totalUpdated = primaryStats.navRecordsUpdated;
        let totalDupSkipped = primaryStats.duplicateRecordsSkipped;
        let effectiveLatestNavDate = primaryStats.newestNavDateIso || latestNavDate;

        // If primary provider returned incomplete pagination, supplement via complete official AMFI file
        if (batch.incompletePagination && allowAmfiFallback) {
          try {
            const amfiSnapshot = await dataService.fetchAmfiNavSnapshot();
            amfiInvalidRecords = amfiSnapshot.invalidCount || 0;
            amfiTotalDataLines = amfiSnapshot.totalDataLines || amfiSnapshot.count || 0;
            if (amfiSnapshot.records.length > 0) {
              amfiFallbackUsed = true;
              const amfiStats = await upsertNormalizedRecords(
                amfiSnapshot.records,
                amfiSnapshot.source || 'amfiindia.com'
              );
              amfiRecordsIngested = amfiSnapshot.records.length;
              for (const code of amfiStats.processedSchemeCodes || []) {
                unionProcessedCodes.add(code);
              }
              totalSchemesInserted += amfiStats.schemesInserted || 0;
              totalSchemesUpdated += amfiStats.schemesUpdated || 0;
              totalInserted += amfiStats.navRecordsInserted;
              totalUpdated += amfiStats.navRecordsUpdated;
              totalDupSkipped += amfiStats.duplicateRecordsSkipped;
              if (
                amfiStats.newestNavDateIso &&
                amfiStats.newestNavDateIso > effectiveLatestNavDate
              ) {
                effectiveLatestNavDate = amfiStats.newestNavDateIso;
              }
            }
          } catch (fallbackErr) {
            amfiFallbackError = fallbackErr.message;
            logStructured('error', 'amfi_fallback_failed', { error: fallbackErr.message });
          }
        }

        const totalUniqueProcessed = unionProcessedCodes.size;

        const navDateObj = toUtcMidnightDate(effectiveLatestNavDate);
        let inactiveMarkedCount = 0;
        if (staleDaysThreshold > 0) {
          const cutoffDate = new Date(
            navDateObj.getTime() - staleDaysThreshold * 24 * 60 * 60 * 1000
          );
          const inactiveRes = await SchemeModel.updateMany(
            {
              isActive: true,
              latestNAVDate: { $ne: null, $lt: cutoffDate }
            },
            { $set: { isActive: false } }
          );
          inactiveMarkedCount = inactiveRes?.modifiedCount || 0;
        }

        const durationMs = Date.now() - startedAt;
        const failedRecords = batch.invalidRecords.length + amfiInvalidRecords;
        const paginationComplete =
          totalUniqueProcessed > 0 &&
          (!batch.incompletePagination || (amfiFallbackUsed && amfiRecordsIngested > 0));
        const noValidRecords = totalUniqueProcessed === 0;

        const finalStatus = noValidRecords
          ? 'failed'
          : !paginationComplete || Boolean(amfiFallbackError)
            ? 'partial'
            : 'success';

        const totalRecordsAvailable = amfiFallbackUsed
          ? Math.max(batch.expectedTotal || 0, amfiTotalDataLines || amfiRecordsIngested)
          : (batch.totalRecordsAvailable ?? batch.expectedTotal ?? batch.totalReceived);
        const recordsFetched = batch.totalReceived + amfiRecordsIngested;

        statusDoc.status = finalStatus;
        if (finalStatus === 'success') {
          statusDoc.lastSuccessfulNavDate = effectiveLatestNavDate;
          statusDoc.lastSuccessfulSyncAt = new Date();
        }
        statusDoc.dataSource = amfiFallbackUsed
          ? `${dataService.providerName || 'mfnav.in'} + amfiindia.com`
          : dataService.providerName || 'mfnav.in';

        if (!paginationComplete) {
          statusDoc.lastError = `Incomplete pagination: received ${batch.totalReceived} of ${batch.expectedTotal ?? '?'} records${amfiFallbackError ? ` (AMFI fallback error: ${amfiFallbackError})` : ''}`;
        } else if (failedRecords > 0) {
          statusDoc.lastError = `Completed with ${failedRecords} invalid/skipped provider records`;
        } else {
          statusDoc.lastError = null;
        }

        statusDoc.lastRunStats = {
          totalRecordsAvailable,
          providerRecordsReceived: batch.totalReceived,
          recordsFetched,
          uniqueSchemesProcessed: totalUniqueProcessed,
          totalSchemesSynced: totalUniqueProcessed,
          schemesInserted: totalSchemesInserted,
          schemesUpdated: totalSchemesUpdated,
          navRecordsInserted: totalInserted,
          navRecordsUpdated: totalUpdated,
          totalNavRecordsUpserted: totalInserted + totalUpdated,
          failedRecords,
          duplicateRecordsSkipped: totalDupSkipped,
          inactiveMarkedCount,
          pagesFetched: batch.pagesFetched,
          expectedTotal: batch.expectedTotal,
          incompletePagination: !paginationComplete,
          paginationComplete,
          repeatedPageDetected: batch.repeatedPageDetected,
          amfiFallbackUsed,
          amfiRecordsIngested,
          durationMs
        };

        await statusDoc.save();
        logStructured('info', 'nav_sync_completed', {
          status: finalStatus,
          latestNavDate: effectiveLatestNavDate,
          totalUniqueProcessed,
          totalRecordsAvailable,
          failedRecords,
          paginationComplete,
          amfiFallbackUsed,
          durationMs
        });

        return {
          skipped: false,
          status: finalStatus,
          latestNavDate: effectiveLatestNavDate,
          stats: statusDoc.lastRunStats,
          dataSource: statusDoc.dataSource
        };
      } catch (error) {
        statusDoc.status = 'failed';
        statusDoc.lastError = error.message;
        await statusDoc.save();
        throw error;
      } finally {
        activeSyncPromise = null;
      }
    })();

    return activeSyncPromise;
  }

  /**
   * Controlled, paginated historical backfill for a single scheme.
   */
  async function backfillSchemeHistory(
    schemeCode,
    { startDate, endDate, maxPages = 10, pageSize = 250, delayBetweenPagesMs = 150 } = {}
  ) {
    let page = 1;
    let totalPages = 1;
    let pagesFetched = 0;
    let recordsUpserted = 0;
    let failedRecords = 0;
    let duplicateRecordsSkipped = 0;
    let newestEntry = null;

    while (page <= totalPages && pagesFetched < maxPages) {
      const pageData = await dataService.getHistoricalNav(schemeCode, {
        startDate,
        endDate,
        page,
        pageSize
      });

      pagesFetched += 1;
      totalPages = pageData.totalPages;
      failedRecords += pageData.invalidEntries.length;

      if (pageData.validEntries.length > 0) {
        const deduped = new Map();
        for (const item of pageData.validEntries) {
          if (deduped.has(item.navDate)) {
            duplicateRecordsSkipped += 1;
          }
          deduped.set(item.navDate, item);
        }

        const uniqueEntries = Array.from(deduped.values());
        const now = new Date();
        const bulkOps = uniqueEntries.map((entry) => {
          const navDateObj = toUtcMidnightDate(entry.navDate);
          if (!newestEntry || navDateObj > newestEntry.navDateObj) {
            newestEntry = { ...entry, navDateObj };
          }
          return {
            updateOne: {
              filter: { schemeCode: entry.schemeCode, navDate: navDateObj },
              update: {
                $set: {
                  nav: entry.nav,
                  dayChangePercentage: entry.dayChangePercentage,
                  source: entry.source
                },
                $setOnInsert: { createdAt: now }
              },
              upsert: true
            }
          };
        });

        await NavHistoryModel.bulkWrite(bulkOps, { ordered: false });
        recordsUpserted += bulkOps.length;
      }

      if (!pageData.hasNext || pageData.validEntries.length === 0) {
        break;
      }
      page += 1;
      if (delayBetweenPagesMs > 0) {
        await sleep(delayBetweenPagesMs);
      }
    }

    if (newestEntry) {
      const existing = await SchemeModel.findOne({ schemeCode: newestEntry.schemeCode }).lean();
      const existingDateMs = existing?.latestNAVDate
        ? new Date(existing.latestNAVDate).getTime()
        : 0;
      if (newestEntry.navDateObj.getTime() >= existingDateMs) {
        await SchemeModel.updateOne(
          { schemeCode: newestEntry.schemeCode },
          {
            $set: {
              latestNAV: newestEntry.nav,
              latestNAVDate: newestEntry.navDateObj,
              dayChangePercentage: newestEntry.dayChangePercentage,
              lastSyncedAt: new Date()
            }
          }
        );
      }
    }

    return {
      schemeCode,
      pagesFetched,
      recordsUpserted,
      failedRecords,
      duplicateRecordsSkipped
    };
  }

  /**
   * Independent same-date verification against AMFI's official NAVAll.txt feed.
   * Compares stored NAVs against AMFI ONLY on identical NAV dates and separates
   * genuine NAV mismatches from date mismatches (e.g. Dec 1 vs Dec 2).
   */
  async function verifyWithAmfi({ sampleLimit = null } = {}) {
    const amfiSnapshot = await dataService.fetchAmfiNavSnapshot();
    const amfiByCode = new Map(amfiSnapshot.records.map((r) => [r.schemeCode, r]));

    const schemeQuery = SchemeModel.find(
      { isActive: true },
      { schemeCode: 1, latestNAV: 1, latestNAVDate: 1 }
    );
    if (Number.isFinite(Number(sampleLimit)) && Number(sampleLimit) > 0) {
      schemeQuery.limit(Number(sampleLimit));
    }
    const storedSchemes = await schemeQuery.lean();

    const storedSchemeMap = new Map(storedSchemes.map((s) => [s.schemeCode, s]));

    // Build exact-date lookup in FundNAVHistory for schemes that exist in both AMFI and MongoDB
    const overlappingSchemes = storedSchemes.filter((s) => amfiByCode.has(s.schemeCode));
    const overlappingCodes = overlappingSchemes.map((s) => s.schemeCode);
    const uniqueAmfiDates = Array.from(
      new Set(overlappingSchemes.map((s) => amfiByCode.get(s.schemeCode).navDate))
    ).map(toUtcMidnightDate);

    const sameDateHistoryRows =
      overlappingCodes.length > 0 && uniqueAmfiDates.length > 0
        ? await NavHistoryModel.find(
            {
              schemeCode: { $in: overlappingCodes },
              navDate: { $in: uniqueAmfiDates }
            },
            { schemeCode: 1, navDate: 1, nav: 1 }
          ).lean()
        : [];

    const historyByCodeAndDate = new Map(
      sameDateHistoryRows.map((h) => [`${h.schemeCode}::${toIsoDate(h.navDate)}`, h.nav])
    );

    let matchingSchemeCodes = 0;
    let matchingNavDates = 0;
    let navMatches = 0;
    let navMismatches = 0;
    let dateMismatches = 0;
    let unmatchedProviderRecords = 0;
    let unverifiedStoredRecords = 0;
    const navMismatchSamples = [];
    const dateMismatchSamples = [];

    for (const scheme of storedSchemes) {
      const amfiRec = amfiByCode.get(scheme.schemeCode);
      if (!amfiRec) {
        unmatchedProviderRecords += 1;
        continue;
      }

      matchingSchemeCodes += 1;
      const storedLatestDate = toIsoDate(scheme.latestNAVDate);
      const exactDateHistNav = historyByCodeAndDate.get(
        `${scheme.schemeCode}::${amfiRec.navDate}`
      );

      const sameDateStoredNav =
        exactDateHistNav !== undefined
          ? exactDateHistNav
          : storedLatestDate === amfiRec.navDate
            ? scheme.latestNAV
            : undefined;

      if (sameDateStoredNav !== undefined && sameDateStoredNav !== null) {
        matchingNavDates += 1;
        const diff = Math.abs(Number(sameDateStoredNav) - Number(amfiRec.nav));
        if (diff <= NAV_PRECISION_TOLERANCE) {
          navMatches += 1;
        } else {
          navMismatches += 1;
          if (navMismatchSamples.length < 20) {
            navMismatchSamples.push({
              schemeCode: scheme.schemeCode,
              navDate: amfiRec.navDate,
              storedNav: sameDateStoredNav,
              amfiNav: amfiRec.nav,
              diff: Number(diff.toFixed(6))
            });
          }
        }
      } else if (scheme.latestNAV === null || scheme.latestNAV === undefined || !storedLatestDate) {
        unverifiedStoredRecords += 1;
      } else {
        dateMismatches += 1;
        if (dateMismatchSamples.length < 20) {
          dateMismatchSamples.push({
            schemeCode: scheme.schemeCode,
            storedLatestDate,
            storedLatestNav: scheme.latestNAV,
            amfiDate: amfiRec.navDate,
            amfiNav: amfiRec.nav
          });
        }
      }
    }

    let missingInStore = 0;
    for (const code of amfiByCode.keys()) {
      if (!storedSchemeMap.has(code)) {
        missingInStore += 1;
      }
    }

    const unverifiedRecords = unmatchedProviderRecords + unverifiedStoredRecords;
    const sameDateComparable = navMatches + navMismatches;
    const sameDateMatchRatePct =
      sameDateComparable > 0
        ? Number(((navMatches / sameDateComparable) * 100).toFixed(2))
        : null;

    let verificationStatus = 'no_overlap';
    if (matchingSchemeCodes > 0) {
      if (matchingNavDates === 0) {
        verificationStatus = 'date_offset_only';
      } else if (navMismatches === 0) {
        verificationStatus = dateMismatches > 0 ? 'verified_with_date_offset' : 'verified';
      } else {
        verificationStatus = 'nav_discrepancy_found';
      }
    }

    const verificationPayload = {
      verifiedAt: new Date(),
      amfiTotalRecords: amfiSnapshot.count,
      amfiInvalidRecords: amfiSnapshot.invalidCount || 0,
      matchingSchemeCodes,
      matchingNavDates,
      exactMatches: navMatches,
      valueMismatches: navMismatches,
      missingRecords: missingInStore,
      unverifiedRecords,
      navMatches,
      navMismatches,
      dateMismatches,
      missingInStore,
      unmatchedProviderRecords,
      sameDateMatchRatePct,
      checkedCount: matchingSchemeCodes,
      matchedCount: navMatches,
      mismatchCount: navMismatches,
      status: verificationStatus
    };

    const statusDoc = await ensureSyncStatusDoc();
    statusDoc.amfiVerification = verificationPayload;
    await statusDoc.save();

    return {
      ...verificationPayload,
      navMismatchSamples,
      dateMismatchSamples
    };
  }

  /**
   * Builds the comprehensive Data Quality Report using actual stored MongoDB records.
   */
  async function getDataQualityReport() {
    const [
      statusDoc,
      totalSchemes,
      activeSchemes,
      totalNavRecords,
      latestSchemeDoc,
      latestHistoryDoc
    ] = await Promise.all([
      ensureSyncStatusDoc(),
      SchemeModel.countDocuments({}),
      SchemeModel.countDocuments({ isActive: true }),
      NavHistoryModel.countDocuments({}),
      SchemeModel.findOne({ latestNAVDate: { $ne: null } })
        .sort({ latestNAVDate: -1 })
        .lean(),
      NavHistoryModel.findOne({}).sort({ navDate: -1 }).lean()
    ]);

    const latestSchemeIso = toIsoDate(latestSchemeDoc?.latestNAVDate);
    const latestHistoryIso = toIsoDate(latestHistoryDoc?.navDate);
    const actualStoredLatestDate =
      latestHistoryIso && latestSchemeIso
        ? latestHistoryIso > latestSchemeIso
          ? latestHistoryIso
          : latestSchemeIso
        : latestHistoryIso || latestSchemeIso || statusDoc.lastSuccessfulNavDate || null;

    const effectiveLastSyncAt =
      statusDoc.lastSuccessfulSyncAt ||
      (totalSchemes > 0 ? latestSchemeDoc?.lastSyncedAt || statusDoc.lastAttemptAt : null);

    let dataSourceStatus = 'not_synced_yet';
    if (statusDoc.status === 'failed') {
      dataSourceStatus = totalSchemes > 0 ? 'degraded_with_cached_data' : 'degraded';
    } else if (statusDoc.status === 'partial') {
      dataSourceStatus = 'partial';
    } else if (statusDoc.status === 'success' || totalSchemes > 0) {
      dataSourceStatus = 'healthy';
    }

    return {
      totalSchemesSynced: totalSchemes,
      activeSchemesCount: activeSchemes,
      inactiveSchemesCount: Math.max(0, totalSchemes - activeSchemes),
      totalNavRecords,
      latestNavDate: actualStoredLatestDate,
      lastSuccessfulNavDate: statusDoc.lastSuccessfulNavDate,
      lastAttemptedNavDate: statusDoc.lastAttemptedNavDate,
      providerRecordsReceived: statusDoc.lastRunStats?.providerRecordsReceived || 0,
      uniqueSchemesProcessed: statusDoc.lastRunStats?.uniqueSchemesProcessed || 0,
      navRecordsInserted: statusDoc.lastRunStats?.navRecordsInserted || 0,
      navRecordsUpdated: statusDoc.lastRunStats?.navRecordsUpdated || 0,
      failedRecords: statusDoc.lastRunStats?.failedRecords || 0,
      duplicateRecordsSkipped: statusDoc.lastRunStats?.duplicateRecordsSkipped || 0,
      incompletePagination: Boolean(statusDoc.lastRunStats?.incompletePagination),
      paginationComplete:
        totalSchemes > 0 && !statusDoc.lastRunStats?.incompletePagination,
      amfiFallbackUsed: Boolean(statusDoc.lastRunStats?.amfiFallbackUsed),
      lastSuccessfulSynchronization: effectiveLastSyncAt,
      lastAttemptAt: statusDoc.lastAttemptAt,
      syncStatus: statusDoc.status,
      lastError: statusDoc.lastError,
      dataSource: statusDoc.dataSource,
      dataSourceStatus,
      amfiVerification: statusDoc.amfiVerification,
      lastRunStats: statusDoc.lastRunStats
    };
  }

  function startNavSyncScheduler({
    intervalMs = DEFAULT_SYNC_INTERVAL_MS,
    runOnStartup = process.env.MF_SYNC_ON_STARTUP === 'true'
  } = {}) {
    if (process.env.NODE_ENV === 'test') return null;
    if (schedulerTimer) return schedulerTimer;

    recoverStaleSyncState().catch((err) => {
      console.error('Failed to recover stale NAV sync state:', err.message);
    });

    if (runOnStartup) {
      syncLatestNavData().catch((err) => {
        console.error('Initial NAV sync failed:', err.message);
      });
    }

    schedulerTimer = setInterval(() => {
      syncLatestNavData().catch((err) => {
        console.error('Scheduled NAV sync failed:', err.message);
      });
    }, intervalMs);

    if (typeof schedulerTimer.unref === 'function') {
      schedulerTimer.unref();
    }

    return schedulerTimer;
  }

  function stopNavSyncScheduler() {
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }

  return {
    recoverStaleSyncState,
    upsertNormalizedRecords,
    syncLatestNavData,
    backfillSchemeHistory,
    verifyWithAmfi,
    getDataQualityReport,
    startNavSyncScheduler,
    stopNavSyncScheduler
  };
}

const defaultSyncService = createNavSyncService();

module.exports = {
  ...defaultSyncService,
  createNavSyncService,
  toUtcMidnightDate,
  toIsoDate
};
