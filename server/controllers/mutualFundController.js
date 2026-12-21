const MutualFundScheme = require('../models/MutualFundScheme');
const FundNAVHistory = require('../models/FundNAVHistory');
const MutualFundWatchlist = require('../models/MutualFundWatchlist');
const defaultNavSyncService = require('../services/navSyncService');
const defaultBackfillService = require('../services/navBackfillService');
const defaultAmcAuditService = require('../services/amcAuditService');
const defaultMetadataService = require('../services/schemeMetadataService');
const { buildAmcMongoFilter } = require('../services/amcNormalizationService');
const {
  normalizeSchemeCode,
  parseIsoDateString
} = require('../services/mutualFundDataService');
const {
  calculatePerformanceFromHistory
} = require('../services/mutualFundPerformanceService');
const {
  simulateHistoricalSIP,
  computePresetHistoricalSIPs
} = require('../services/historicalSIPService');
const {
  matchAndRankSchemes,
  scoreSingleScheme,
  validateRecommendationPreferences,
  normalizeRiskLabelToLevel
} = require('../services/fundMatchingService');
const { compareMutualFundSchemes } = require('../services/fundComparisonService');
const defaultAiService = require('../services/aiFundExplanationService');

const ALLOWED_SORT_FIELDS = new Set([
  'schemeName',
  'latestNAV',
  'latestNAVDate',
  'dayChangePercentage',
  'category',
  'fundHouse',
  'schemeCode'
]);

const ALLOWED_PLAN_TYPES = new Set(['Direct', 'Regular']);
const ALLOWED_OPTION_TYPES = new Set(['Growth', 'IDCW', 'Bonus']);
const ALLOWED_RISKOMETER = new Set([
  'Low',
  'Low to Moderate',
  'Moderate',
  'Moderately High',
  'High',
  'Very High'
]);

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePaginationParams(query = {}, { defaultLimit = 25, maxLimit = 100 } = {}) {
  const pageRaw = query.page ?? 1;
  const limitRaw = query.limit ?? query.pageSize ?? defaultLimit;

  const page = Number(pageRaw);
  const limit = Number(limitRaw);

  if (!Number.isInteger(page) || page < 1) {
    const err = new Error('page must be a positive integer');
    err.statusCode = 400;
    throw err;
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    const err = new Error(`limit must be an integer between 1 and ${maxLimit}`);
    err.statusCode = 400;
    throw err;
  }

  return { page, limit, skip: (page - 1) * limit };
}

function buildSchemeFilter(query = {}) {
  const filter = {};

  if (query.includeInactive !== 'true') {
    filter.isActive = true;
  }

  const searchTerm =
    typeof (query.search ?? query.q) === 'string'
      ? (query.search ?? query.q).trim()
      : '';
  if (searchTerm) {
    const regex = new RegExp(escapeRegex(searchTerm), 'i');
    filter.$or = [
      { schemeName: regex },
      { schemeCode: regex },
      { isin: regex },
      { fundHouse: regex }
    ];
  }

  if (typeof query.category === 'string' && query.category.trim()) {
    const cat = query.category.trim();
    if (cat.toLowerCase() === 'index') {
      filter.$and = [
        ...(filter.$and || []),
        {
          $or: [
            { category: /index/i },
            { subCategory: /index/i },
            { schemeName: /\bindex\b|\bnifty\b|\bsensex\b/i }
          ]
        }
      ];
    } else if (cat.toLowerCase() === 'elss') {
      filter.$and = [
        ...(filter.$and || []),
        {
          $or: [
            { category: /elss/i },
            { subCategory: /elss/i },
            { schemeName: /\belss\b|tax\s*saver/i }
          ]
        }
      ];
    } else {
      filter.$and = [
        ...(filter.$and || []),
        {
          $or: [
            { category: new RegExp(escapeRegex(cat), 'i') },
            { subCategory: new RegExp(escapeRegex(cat), 'i') }
          ]
        }
      ];
    }
  }

  if (typeof query.subCategory === 'string' && query.subCategory.trim()) {
    filter.subCategory = new RegExp(`^${escapeRegex(query.subCategory.trim())}$`, 'i');
  }

  const amcFilterInput = query.amc ?? query.amcs ?? query.fundHouse;
  if (amcFilterInput !== undefined && amcFilterInput !== '') {
    const amcOr = buildAmcMongoFilter(amcFilterInput);
    if (amcOr) {
      filter.$and = [...(filter.$and || []), amcOr];
    }
  }

  if (query.planType !== undefined && query.planType !== '') {
    if (!ALLOWED_PLAN_TYPES.has(query.planType)) {
      const err = new Error('planType must be either Direct or Regular');
      err.statusCode = 400;
      throw err;
    }
    filter.planType = query.planType;
  }

  if (query.optionType !== undefined && query.optionType !== '') {
    if (!ALLOWED_OPTION_TYPES.has(query.optionType)) {
      const err = new Error('optionType must be one of Growth, IDCW, Bonus');
      err.statusCode = 400;
      throw err;
    }
    filter.optionType = query.optionType;
  }

  if (query.riskometer !== undefined && query.riskometer !== '') {
    if (!ALLOWED_RISKOMETER.has(query.riskometer)) {
      const err = new Error('Invalid riskometer value');
      err.statusCode = 400;
      throw err;
    }
    filter.riskometer = query.riskometer;
  }

  return filter;
}

function buildUnavailableMetadata(scheme = null) {
  const mk = (val) =>
    val !== null && val !== undefined
      ? { value: val, status: 'verified' }
      : { value: null, status: 'unavailable' };

  return {
    aum: mk(scheme?.aumCrores ?? null),
    expenseRatio: mk(scheme?.expenseRatio ?? null),
    minimumSip: mk(scheme?.minimumSip ?? null),
    riskometer: mk(scheme?.riskometer ?? null),
    benchmark: mk(scheme?.benchmark ?? null)
  };
}

function groupHistoriesByCode(historyRows = []) {
  const map = new Map();
  for (const row of historyRows) {
    if (!map.has(row.schemeCode)) {
      map.set(row.schemeCode, []);
    }
    map.get(row.schemeCode).push(row);
  }
  return map;
}

function createMutualFundController({
  SchemeModel = MutualFundScheme,
  NavHistoryModel = FundNAVHistory,
  WatchlistModel = MutualFundWatchlist,
  navSyncService = defaultNavSyncService,
  navBackfillService = defaultBackfillService,
  amcAuditService = defaultAmcAuditService,
  metadataService = defaultMetadataService,
  aiService = defaultAiService
} = {}) {
  const findNavHistoriesAsc = (queryFilter = {}) => {
    const queryChain = NavHistoryModel.find(queryFilter);
    if (queryChain && typeof queryChain.select === 'function') {
      return queryChain.select('schemeCode nav navDate -_id').sort({ navDate: 1 }).lean();
    }
    return queryChain.sort({ navDate: 1 }).lean();
  };

  const listMutualFunds = async (req, res) => {
    try {
      const { page, limit, skip } = parsePaginationParams(req.query, {
        defaultLimit: 25,
        maxLimit: 100
      });

      const filter = buildSchemeFilter(req.query);
      const sortBy = req.query.sortBy || 'schemeName';
      if (!ALLOWED_SORT_FIELDS.has(sortBy)) {
        return res.status(400).json({
          success: false,
          error: `sortBy must be one of: ${Array.from(ALLOWED_SORT_FIELDS).join(', ')}`
        });
      }

      const sortOrder = req.query.sortOrder === 'desc' ? -1 : 1;
      const sortObj = { [sortBy]: sortOrder, schemeCode: 1 };

      // Filter schemes with >=2 NAV history records BEFORE pagination when hasHistory=true
      if (req.query.hasHistory === 'true') {
        let codesWithHistory = [];
        if (typeof NavHistoryModel.aggregate === 'function') {
          const agg = await NavHistoryModel.aggregate([
            { $group: { _id: '$schemeCode', count: { $sum: 1 } } },
            { $match: { count: { $gte: 2 } } },
            { $project: { _id: 1 } }
          ]);
          codesWithHistory = agg.map((row) => row._id);
        } else {
          const allHist = await NavHistoryModel.find({}, { schemeCode: 1 }).lean();
          const counts = new Map();
          for (const h of allHist) {
            counts.set(h.schemeCode, (counts.get(h.schemeCode) || 0) + 1);
          }
          codesWithHistory = Array.from(counts.entries())
            .filter(([, c]) => c >= 2)
            .map(([code]) => code);
        }
        filter.schemeCode = { $in: codesWithHistory };
      }

      const [schemes, total, syncReport, totalSchemesInDb] = await Promise.all([
        SchemeModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean(),
        SchemeModel.countDocuments(filter),
        navSyncService.getDataQualityReport().catch(() => null),
        SchemeModel.countDocuments({})
      ]);

      // Attach quick performance summary from stored NAV history for the current page
      const pageCodes = schemes.map((s) => s.schemeCode);
      const historyRows =
        pageCodes.length > 0
          ? await findNavHistoriesAsc({ schemeCode: { $in: pageCodes } })
          : [];
      const historiesByCode = groupHistoriesByCode(historyRows);

      const enriched = schemes.map((s) => {
        const hist = historiesByCode.get(s.schemeCode) || [];
        const perf = hist.length >= 2 ? calculatePerformanceFromHistory(hist, s) : null;

        let historicalSip = null;
        let sipUnavailableReason = 'Requires >= 1Y stored NAV history';
        if (hist.length >= 2) {
          const presets = computePresetHistoricalSIPs({
            historyAsc: hist,
            schemeCode: s.schemeCode,
            monthlyAmount: 5000,
            contributionTiming: 'beginning'
          });
          const bestSip =
            presets.find((p) => p.period === '5Y' && p.available) ||
            presets.find((p) => p.period === '3Y' && p.available) ||
            presets.find((p) => p.period === '1Y' && p.available) ||
            null;
          if (bestSip) {
            historicalSip = {
              period: bestSip.period,
              xirrPct: bestSip.xirrPct,
              finalCorpus: bestSip.finalCorpus,
              totalInvested: bestSip.totalInvested
            };
            sipUnavailableReason = null;
          } else {
            const p1 = presets.find((p) => p.period === '1Y');
            sipUnavailableReason = p1?.reason || sipUnavailableReason;
          }
        }

        return {
          ...s,
          returns: perf?.returns || {
            oneMonth: null,
            threeMonths: null,
            sixMonths: null,
            oneYearCAGR: null,
            threeYearsCAGR: null,
            fiveYearsCAGR: null
          },
          riskMetrics: perf?.riskMetrics || {
            annualizedVolatilityPct: null,
            maxDrawdownPct: null,
            historicalConsistencyScore: null
          },
          historicalSip,
          availabilityReasons: {
            ...(perf?.availabilityReasons || {
              oneYearCAGR: 'Only 1 NAV snapshot stored; backfill required',
              threeYearsCAGR: 'Only 1 NAV snapshot stored; backfill required',
              fiveYearsCAGR: 'Only 1 NAV snapshot stored; backfill required',
              volatility: 'Requires >= 31 NAV observations',
              maxDrawdown: 'Requires >= 2 NAV observations'
            }),
            sipXirr: sipUnavailableReason
          },
          observationsCount: hist.length || s.historyCoverage?.observationsCount || 0,
          historyCoverage: s.historyCoverage || null,
          riskProfile: normalizeRiskLabelToLevel(s),
          unavailableMetadata: buildUnavailableMetadata(s)
        };
      });

      const latestStoredFromPage = schemes.reduce((maxDate, s) => {
        if (!s.latestNAVDate) return maxDate;
        const iso = new Date(s.latestNAVDate).toISOString().slice(0, 10);
        return !maxDate || iso > maxDate ? iso : maxDate;
      }, null);

      const effectiveLatestNavDate =
        syncReport?.latestNavDate || latestStoredFromPage || null;

      return res.json({
        success: true,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit))
        },
        catalogSummary: {
          totalSchemesInDb,
          totalNavRecordsInDb: syncReport?.totalNavRecords ?? null,
          syncStatus: syncReport?.syncStatus ?? 'idle',
          incompletePagination: Boolean(syncReport?.incompletePagination)
        },
        dataFreshness: {
          latestNavDate: effectiveLatestNavDate,
          lastSuccessfulSynchronization: syncReport?.lastSuccessfulSynchronization || null,
          syncStatus: syncReport?.syncStatus || (totalSchemesInDb > 0 ? 'synced' : 'not_synced_yet'),
          dataSourceStatus: syncReport?.dataSourceStatus || (totalSchemesInDb > 0 ? 'healthy' : 'not_synced_yet'),
          incompletePagination: Boolean(syncReport?.incompletePagination),
          dataSource: syncReport?.dataSource || 'mfnav.in'
        },
        filtersApplied: {
          category: req.query.category || null,
          subCategory: req.query.subCategory || null,
          planType: req.query.planType || null,
          optionType: req.query.optionType || null,
          riskometer: req.query.riskometer || null,
          sortBy,
          sortOrder: sortOrder === -1 ? 'desc' : 'asc'
        },
        data: enriched
      });
    } catch (error) {
      const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
      return res.status(status).json({
        success: false,
        error: status < 500 ? error.message : 'Failed to fetch mutual funds'
      });
    }
  };

  const searchMutualFunds = async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) {
        return res.status(400).json({
          success: false,
          error: "Search query parameter 'q' is required"
        });
      }
      if (q.length > 100) {
        return res.status(400).json({
          success: false,
          error: 'Search query cannot exceed 100 characters'
        });
      }

      const { page, limit, skip } = parsePaginationParams(req.query, {
        defaultLimit: 25,
        maxLimit: 100
      });

      const filter = buildSchemeFilter({ ...req.query, q });
      const [results, total] = await Promise.all([
        SchemeModel.find(filter).sort({ schemeName: 1 }).skip(skip).limit(limit).lean(),
        SchemeModel.countDocuments(filter)
      ]);

      return res.json({
        success: true,
        query: q,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit))
        },
        data: results.map((s) => ({
          ...s,
          unavailableMetadata: buildUnavailableMetadata(s)
        }))
      });
    } catch (error) {
      const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
      return res.status(status).json({
        success: false,
        error: status < 500 ? error.message : 'Failed to search mutual funds'
      });
    }
  };

  const getMutualFundByCode = async (req, res) => {
    try {
      const schemeCode = normalizeSchemeCode(req.params.schemeCode);
      if (!schemeCode) {
        return res.status(400).json({
          success: false,
          error: 'Invalid mutual fund schemeCode'
        });
      }

      const scheme = await SchemeModel.findOne({ schemeCode }).lean();
      if (!scheme) {
        return res.status(404).json({
          success: false,
          error: `Mutual fund scheme ${schemeCode} not found`
        });
      }

      const historyAsc = await NavHistoryModel.find({ schemeCode }).sort({ navDate: 1 }).lean();
      const performance = calculatePerformanceFromHistory(historyAsc, scheme);
      const presetHistoricalSips = computePresetHistoricalSIPs({
        historyAsc,
        schemeCode,
        monthlyAmount: 5000,
        contributionTiming: 'beginning'
      });
      const freshness = aiService.checkDataFreshness(scheme.latestNAVDate);

      return res.json({
        success: true,
        data: {
          ...scheme,
          dataFreshness: freshness,
          performance,
          presetHistoricalSips,
          unavailableMetadata: buildUnavailableMetadata(scheme)
        }
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to retrieve mutual fund details'
      });
    }
  };

  const getSchemeNavHistory = async (req, res) => {
    try {
      const schemeCode = normalizeSchemeCode(req.params.schemeCode);
      if (!schemeCode) {
        return res.status(400).json({
          success: false,
          error: 'Invalid mutual fund schemeCode'
        });
      }

      const scheme = await SchemeModel.findOne({ schemeCode }).lean();
      if (!scheme) {
        return res.status(404).json({
          success: false,
          error: `Mutual fund scheme ${schemeCode} not found`
        });
      }

      const { page, limit, skip } = parsePaginationParams(req.query, {
        defaultLimit: 100,
        maxLimit: 1000
      });

      const filter = { schemeCode };
      let startIso = null;
      let endIso = null;

      if (req.query.startDate) {
        startIso = parseIsoDateString(req.query.startDate);
        if (!startIso) {
          return res.status(400).json({
            success: false,
            error: 'startDate must be in YYYY-MM-DD format'
          });
        }
      }
      if (req.query.endDate) {
        endIso = parseIsoDateString(req.query.endDate);
        if (!endIso) {
          return res.status(400).json({
            success: false,
            error: 'endDate must be in YYYY-MM-DD format'
          });
        }
      }
      if (startIso && endIso && startIso > endIso) {
        return res.status(400).json({
          success: false,
          error: 'startDate must be on or before endDate'
        });
      }

      if (startIso || endIso) {
        filter.navDate = {};
        if (startIso) filter.navDate.$gte = new Date(`${startIso}T00:00:00.000Z`);
        if (endIso) filter.navDate.$lte = new Date(`${endIso}T00:00:00.000Z`);
      }

      const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

      const [records, total] = await Promise.all([
        NavHistoryModel.find(filter).sort({ navDate: sortOrder }).skip(skip).limit(limit).lean(),
        NavHistoryModel.countDocuments(filter)
      ]);

      return res.json({
        success: true,
        schemeCode,
        schemeName: scheme.schemeName,
        dataSource: scheme.dataSource || 'mfnav.in',
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit))
        },
        data: records.map((r) => ({
          navDate: new Date(r.navDate).toISOString().slice(0, 10),
          nav: r.nav,
          dayChangePercentage: r.dayChangePercentage ?? null,
          source: r.source
        }))
      });
    } catch (error) {
      const status = error.statusCode || 500;
      return res.status(status).json({
        success: false,
        error: error.message || 'Failed to retrieve NAV history'
      });
    }
  };

  const getSchemePerformance = async (req, res) => {
    try {
      const schemeCode = normalizeSchemeCode(req.params.schemeCode);
      if (!schemeCode) {
        return res.status(400).json({
          success: false,
          error: 'Invalid mutual fund schemeCode'
        });
      }

      const scheme = await SchemeModel.findOne({ schemeCode }).lean();
      if (!scheme) {
        return res.status(404).json({
          success: false,
          error: `Mutual fund scheme ${schemeCode} not found`
        });
      }

      const historyAsc = await NavHistoryModel.find({ schemeCode }).sort({ navDate: 1 }).lean();
      const performance = calculatePerformanceFromHistory(historyAsc, scheme);

      return res.json({
        success: true,
        schemeName: scheme.schemeName,
        category: scheme.category,
        planType: scheme.planType,
        data: performance
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to compute mutual fund performance'
      });
    }
  };

  /**
   * POST /api/mutual-funds/recommendations
   * Evaluates ALL eligible stored schemes (no alphabetical truncation) with AMC diversification.
   */
  const getRecommendations = async (req, res) => {
    try {
      const prefs = validateRecommendationPreferences(req.body || {});
      const queryFilter = { isActive: true };
      if (prefs.planType !== 'all') queryFilter.planType = prefs.planType;
      if (prefs.optionType !== 'all') queryFilter.optionType = prefs.optionType;

      if (prefs.amcs.length > 0) {
        const amcFilter = buildAmcMongoFilter(prefs.amcs);
        if (amcFilter) {
          queryFilter.$and = [...(queryFilter.$and || []), amcFilter];
        }
      }

      // Fetch ALL eligible schemes across all AMCs (never truncate alphabetically at 250!)
      const candidateSchemes = await SchemeModel.find(queryFilter).lean();
      const candidateCodeSet = new Set(candidateSchemes.map((s) => s.schemeCode));

      // Efficiently load NAV histories only for eligible schemes that actually have >= 2 records
      let codesWithMultiDayHistory = [];
      if (typeof NavHistoryModel.aggregate === 'function') {
        const agg = await NavHistoryModel.aggregate([
          { $group: { _id: '$schemeCode', count: { $sum: 1 } } },
          { $match: { count: { $gte: 2 } } },
          { $project: { _id: 1 } }
        ]);
        codesWithMultiDayHistory = agg
          .map((row) => row._id)
          .filter((code) => candidateCodeSet.has(code));
      } else {
        codesWithMultiDayHistory = Array.from(candidateCodeSet);
      }

      const historyRows =
        codesWithMultiDayHistory.length > 0
          ? await findNavHistoriesAsc({ schemeCode: { $in: codesWithMultiDayHistory } })
          : [];

      const result = matchAndRankSchemes({
        schemes: candidateSchemes,
        historiesByCode: groupHistoriesByCode(historyRows),
        preferences: prefs,
        limitPerBucket: Math.min(50, Math.max(10, Number(req.body?.limitPerBucket) || 20))
      });

      return res.json({
        success: true,
        data: result
      });
    } catch (error) {
      const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
      const body = {
        success: false,
        error: status < 500 ? error.message : 'Failed to compute mutual fund recommendations'
      };
      if (error.errors && status < 500) {
        body.errors = error.errors;
      }
      return res.status(status).json(body);
    }
  };

  /**
   * POST /api/mutual-funds/historical-sip
   * Deterministic historical SIP simulation + preset period breakdown.
   */
  const simulateSchemeHistoricalSip = async (req, res) => {
    try {
      const {
        schemeCode: rawCode,
        monthlyAmount = 5000,
        startDate,
        endDate,
        contributionTiming = 'beginning',
        sipDay = null
      } = req.body || {};

      const schemeCode = normalizeSchemeCode(rawCode);
      if (!schemeCode) {
        return res.status(400).json({
          success: false,
          error: 'Valid schemeCode is required'
        });
      }

      const numericAmount = Number(monthlyAmount);
      if (!Number.isFinite(numericAmount) || numericAmount < 100 || numericAmount > 10000000) {
        return res.status(400).json({
          success: false,
          error: 'monthlyAmount must be between 100 and 10000000'
        });
      }
      if (!['beginning', 'end'].includes(contributionTiming)) {
        return res.status(400).json({
          success: false,
          error: 'contributionTiming must be beginning or end'
        });
      }
      if (sipDay !== null && sipDay !== undefined && sipDay !== '') {
        const dayNum = Number(sipDay);
        if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 28) {
          return res.status(400).json({
            success: false,
            error: 'sipDay must be an integer between 1 and 28'
          });
        }
      }
      if ((startDate && !parseIsoDateString(startDate)) || (endDate && !parseIsoDateString(endDate))) {
        return res.status(400).json({
          success: false,
          error: 'startDate and endDate must be valid YYYY-MM-DD dates'
        });
      }

      const scheme = await SchemeModel.findOne({ schemeCode }).lean();
      if (!scheme) {
        return res.status(404).json({
          success: false,
          error: `Mutual fund scheme ${schemeCode} not found`
        });
      }

      const historyAsc = await NavHistoryModel.find({ schemeCode }).sort({ navDate: 1 }).lean();

      const presetPeriods = computePresetHistoricalSIPs({
        historyAsc,
        schemeCode,
        monthlyAmount: Number(monthlyAmount) || 5000,
        contributionTiming
      });

      let simulation = null;
      if (startDate && endDate) {
        simulation = simulateHistoricalSIP({
          historyAsc,
          schemeCode,
          monthlyAmount,
          startDate,
          endDate,
          contributionTiming,
          sipDay
        });
      } else if (historyAsc.length >= 2) {
        const firstIso = new Date(historyAsc[0].navDate).toISOString().slice(0, 10);
        const lastIso = new Date(historyAsc[historyAsc.length - 1].navDate)
          .toISOString()
          .slice(0, 10);
        if (firstIso < lastIso) {
          simulation = simulateHistoricalSIP({
            historyAsc,
            schemeCode,
            monthlyAmount,
            startDate: firstIso,
            endDate: lastIso,
            contributionTiming,
            sipDay
          });
        }
      }

      return res.json({
        success: true,
        scheme: {
          schemeCode: scheme.schemeCode,
          schemeName: scheme.schemeName,
          dataSource: scheme.dataSource || 'mfnav.in'
        },
        data: {
          simulation: simulation || {
            available: false,
            schemeCode,
            reason: 'Insufficient NAV history stored for SIP simulation'
          },
          presetPeriods
        }
      });
    } catch (error) {
      const status = error.statusCode || 500;
      return res.status(status).json({
        success: false,
        error: error.message || 'Historical SIP simulation failed'
      });
    }
  };

  /**
   * POST /api/mutual-funds/compare
   * Compares up to 5 mutual fund schemes over a consistent overlapping window.
   */
  const compareSchemes = async (req, res) => {
    try {
      const { schemeCodes, monthlySipAmount = 5000 } = req.body || {};
      if (!Array.isArray(schemeCodes)) {
        return res.status(400).json({
          success: false,
          error: 'schemeCodes must be an array of 2 to 5 scheme codes'
        });
      }

      const normalizedCodes = Array.from(
        new Set(schemeCodes.map((c) => normalizeSchemeCode(c)).filter(Boolean))
      );

      if (normalizedCodes.length !== schemeCodes.length) {
        return res.status(400).json({
          success: false,
          error: 'All schemeCodes must be valid unique mutual fund scheme codes'
        });
      }
      if (normalizedCodes.length < 2 || normalizedCodes.length > 5) {
        return res.status(400).json({
          success: false,
          error: 'Select between 2 and 5 mutual fund schemes to compare'
        });
      }

      const sipAmt = Number(monthlySipAmount);
      if (!Number.isFinite(sipAmt) || sipAmt < 100 || sipAmt > 10000000) {
        return res.status(400).json({
          success: false,
          error: 'monthlySipAmount must be between 100 and 10000000'
        });
      }

      const schemes = await SchemeModel.find({ schemeCode: { $in: normalizedCodes } }).lean();
      if (schemes.length !== normalizedCodes.length) {
        return res.status(404).json({
          success: false,
          error: 'One or more requested mutual fund schemes were not found in the database'
        });
      }

      // Preserve user-specified ordering
      const schemeMap = new Map(schemes.map((s) => [s.schemeCode, s]));
      const orderedSchemes = normalizedCodes.map((c) => schemeMap.get(c));

      const historyRows = await NavHistoryModel.find({
        schemeCode: { $in: normalizedCodes }
      })
        .sort({ navDate: 1 })
        .lean();

      const comparison = compareMutualFundSchemes({
        schemes: orderedSchemes,
        historiesByCode: groupHistoriesByCode(historyRows),
        monthlySipAmount: sipAmt
      });

      return res.json({
        success: true,
        data: comparison
      });
    } catch (error) {
      const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
      return res.status(status).json({
        success: false,
        error: status < 500 ? error.message : 'Failed to compare mutual funds'
      });
    }
  };

  /**
   * POST /api/mutual-funds/ai-explanation
   * Passes strictly backend-verified fund metrics & optional preferences to Gemini.
   */
  const getAiFundExplanation = async (req, res) => {
    try {
      const {
        schemeCode: rawCode,
        compareSchemeCode: rawCompareCode = null,
        question,
        preferences = null
      } = req.body || {};

      const schemeCode = normalizeSchemeCode(rawCode);
      if (!schemeCode) {
        return res.status(400).json({
          success: false,
          error: 'Valid schemeCode is required'
        });
      }

      const scheme = await SchemeModel.findOne({ schemeCode }).lean();
      if (!scheme) {
        return res.status(404).json({
          success: false,
          error: `Mutual fund scheme ${schemeCode} not found`
        });
      }

      const historyAsc = await NavHistoryModel.find({ schemeCode }).sort({ navDate: 1 }).lean();
      const performance = calculatePerformanceFromHistory(historyAsc, scheme);

      let validatedPrefs = null;
      let matchingResult = null;
      if (preferences && typeof preferences === 'object') {
        validatedPrefs = validateRecommendationPreferences(preferences);
        matchingResult = scoreSingleScheme({
          scheme,
          historyAsc,
          preferences: validatedPrefs
        });
      }

      const sipPresets = computePresetHistoricalSIPs({
        historyAsc,
        schemeCode,
        monthlyAmount: validatedPrefs?.monthlyInvestment || 5000,
        contributionTiming: 'beginning'
      });
      const bestSip =
        sipPresets.find((p) => p.period === '5Y' && p.available) ||
        sipPresets.find((p) => p.period === '3Y' && p.available) ||
        sipPresets.find((p) => p.period === '1Y' && p.available) ||
        null;

      let secondaryContext = null;
      if (rawCompareCode) {
        const cmpCode = normalizeSchemeCode(rawCompareCode);
        if (!cmpCode) {
          return res.status(400).json({
            success: false,
            error: 'Invalid compareSchemeCode'
          });
        }
        const cmpScheme = await SchemeModel.findOne({ schemeCode: cmpCode }).lean();
        if (!cmpScheme) {
          return res.status(404).json({
            success: false,
            error: `Comparison scheme ${cmpCode} not found`
          });
        }
        const cmpHist = await NavHistoryModel.find({ schemeCode: cmpCode })
          .sort({ navDate: 1 })
          .lean();
        const cmpPerf = calculatePerformanceFromHistory(cmpHist, cmpScheme);
        const cmpPresets = computePresetHistoricalSIPs({
          historyAsc: cmpHist,
          schemeCode: cmpCode,
          monthlyAmount: validatedPrefs?.monthlyInvestment || 5000
        });
        const cmpSip =
          cmpPresets.find((p) => p.period === '5Y' && p.available) ||
          cmpPresets.find((p) => p.period === '3Y' && p.available) ||
          cmpPresets.find((p) => p.period === '1Y' && p.available) ||
          null;
        secondaryContext = {
          scheme: cmpScheme,
          performance: cmpPerf,
          historicalSip: cmpSip
        };
      }

      const aiResult = await aiService.explainFund({
        question,
        primaryContext: {
          scheme,
          performance,
          historicalSip: bestSip,
          matchingResult
        },
        secondaryContext,
        userPreferences: validatedPrefs
      });

      return res.json({
        success: true,
        data: aiResult
      });
    } catch (error) {
      const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500
        ? error.statusCode
        : 500;
      return res.status(status).json({
        success: false,
        error: status < 500 ? error.message : 'Failed to generate AI fund explanation'
      });
    }
  };

  // ─── User-Owned Watchlist Endpoints ─────────────────────────────────────────
  const getWatchlist = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }

      const entries = await WatchlistModel.find({ userId }).sort({ createdAt: -1 }).lean();
      const codes = entries.map((e) => e.schemeCode);

      const [schemes, historyRows] = await Promise.all([
        codes.length > 0 ? SchemeModel.find({ schemeCode: { $in: codes } }).lean() : [],
        codes.length > 0
          ? findNavHistoriesAsc({ schemeCode: { $in: codes } })
          : []
      ]);

      const schemeMap = new Map(schemes.map((s) => [s.schemeCode, s]));
      const histMap = groupHistoriesByCode(historyRows);

      const items = entries.map((entry) => {
        const scheme = schemeMap.get(entry.schemeCode) || null;
        const hist = histMap.get(entry.schemeCode) || [];
        const perf = scheme && hist.length >= 2 ? calculatePerformanceFromHistory(hist, scheme) : null;
        return {
          ...entry,
          scheme,
          performance: perf
            ? {
                oneYearCAGR: perf.returns.oneYearCAGR,
                threeYearsCAGR: perf.returns.threeYearsCAGR,
                fiveYearsCAGR: perf.returns.fiveYearsCAGR,
                maxDrawdownPct: perf.riskMetrics.maxDrawdownPct
              }
            : null
        };
      });

      return res.json({ success: true, data: items });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to retrieve watchlist'
      });
    }
  };

  const addToWatchlist = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }

      const { schemeCode: rawCode, notes = '', targetMonthlySip = null } = req.body || {};
      const schemeCode = normalizeSchemeCode(rawCode);
      if (!schemeCode) {
        return res.status(400).json({ success: false, error: 'Valid schemeCode is required' });
      }

      const scheme = await SchemeModel.findOne({ schemeCode }).lean();
      if (!scheme) {
        return res.status(404).json({
          success: false,
          error: `Mutual fund scheme ${schemeCode} not found`
        });
      }

      if (targetMonthlySip !== null && targetMonthlySip !== undefined && targetMonthlySip !== '') {
        const sipNum = Number(targetMonthlySip);
        if (!Number.isFinite(sipNum) || sipNum < 0 || sipNum > 10000000) {
          return res.status(400).json({
            success: false,
            error: 'targetMonthlySip must be between 0 and 10000000'
          });
        }
      }

      const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 500) : '';
      const cleanSip =
        targetMonthlySip !== null && targetMonthlySip !== undefined && targetMonthlySip !== ''
          ? Number(targetMonthlySip)
          : null;

      const updated = await WatchlistModel.findOneAndUpdate(
        { userId, schemeCode },
        {
          $set: {
            notes: cleanNotes,
            targetMonthlySip: cleanSip
          },
          $setOnInsert: {
            userId,
            schemeCode
          }
        },
        { upsert: true, new: true }
      );

      return res.status(201).json({
        success: true,
        data: updated,
        scheme
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to save scheme to watchlist'
      });
    }
  };

  const removeFromWatchlist = async (req, res) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }

      const schemeCode = normalizeSchemeCode(req.params.schemeCode);
      if (!schemeCode) {
        return res.status(400).json({ success: false, error: 'Valid schemeCode is required' });
      }

      const deleted = await WatchlistModel.findOneAndDelete({ userId, schemeCode });
      if (!deleted) {
        return res.status(404).json({
          success: false,
          error: 'Scheme not found in your watchlist'
        });
      }

      return res.json({
        success: true,
        message: 'Removed from watchlist',
        schemeCode
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to remove scheme from watchlist'
      });
    }
  };

  // ─── Sync & Verification Endpoints ──────────────────────────────────────────
  const getSyncStatus = async (req, res) => {
    try {
      const report = await navSyncService.getDataQualityReport();
      return res.json({
        success: true,
        data: report
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to load NAV synchronization status'
      });
    }
  };

  const triggerDailySync = async (req, res) => {
    try {
      const force = Boolean(req.body?.force);
      const result = await navSyncService.syncLatestNavData({ force });
      return res.json({
        success: true,
        data: result
      });
    } catch (error) {
      const status = error.statusCode || 502;
      return res.status(status).json({
        success: false,
        error: error.message || 'NAV synchronization failed'
      });
    }
  };

  const getCoverageReport = async (req, res) => {
    try {
      const report = await navBackfillService.getHistoricalNavCoverageReport();
      return res.json({
        success: true,
        data: report
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to generate historical NAV coverage report'
      });
    }
  };

  const getBackfillStatus = async (req, res) => {
    try {
      const job = await navBackfillService.getLatestBackfillStatus();
      return res.json({
        success: true,
        data: job || null
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to retrieve backfill job status'
      });
    }
  };

  const triggerBackfill = async (req, res) => {
    try {
      const {
        schemeCodes = null,
        popularLimit = 25,
        startDate = null,
        endDate = null,
        maxPages = 20,
        resume = false
      } = req.body || {};

      let targetCodes = Array.isArray(schemeCodes) ? schemeCodes : null;
      if (!targetCodes && !resume) {
        targetCodes = await navBackfillService.selectVerifiedPrioritySchemes({
          limit: Math.min(50, Math.max(1, Number(popularLimit) || 25))
        });
      }

      if (targetCodes && targetCodes.length > 50) {
        return res.status(400).json({
          success: false,
          error: 'Backfill is limited to at most 50 schemes per API request'
        });
      }

      const jobResult = await navBackfillService.runResumableBatchBackfill({
        schemeCodes: targetCodes || [],
        jobKey: targetCodes ? 'api_backfill' : 'popular_backfill',
        startDate,
        endDate,
        maxPagesPerScheme: Math.min(30, Math.max(1, Math.round(Number(maxPages) || 20))),
        resume: Boolean(resume)
      });

      return res.json({
        success: true,
        data: jobResult
      });
    } catch (error) {
      const status = error.statusCode || 502;
      return res.status(status).json({
        success: false,
        error: error.message || 'Historical NAV backfill failed'
      });
    }
  };

  const triggerAmfiVerification = async (req, res) => {
    try {
      const sampleLimit = req.body?.sampleLimit ? Number(req.body.sampleLimit) : null;
      const report = await navSyncService.verifyWithAmfi({ sampleLimit });
      return res.json({
        success: true,
        data: report
      });
    } catch (error) {
      const status = error.statusCode || 502;
      return res.status(status).json({
        success: false,
        error: error.message || 'AMFI verification failed'
      });
    }
  };

  const getAmcs = async (req, res) => {
    try {
      const amcs = await amcAuditService.getAvailableAmcs();
      return res.json({ success: true, data: amcs });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to retrieve mutual fund AMCs'
      });
    }
  };

  const getAmcAudit = async (req, res) => {
    try {
      const audit = await amcAuditService.generateAmcDatabaseAudit();
      return res.json({ success: true, data: audit });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to generate AMC database audit'
      });
    }
  };

  const getSubCategories = async (req, res) => {
    try {
      const filter = { isActive: true, subCategory: { $ne: null } };
      if (typeof req.query.category === 'string' && req.query.category.trim()) {
        filter.category = new RegExp(escapeRegex(req.query.category.trim()), 'i');
      }
      const rows = await SchemeModel.aggregate([
        { $match: filter },
        { $group: { _id: '$subCategory', count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } }
      ]);
      return res.json({
        success: true,
        data: rows.map((r) => ({ name: r._id, count: r.count }))
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to retrieve mutual fund subcategories'
      });
    }
  };

  const triggerMetadataSync = async (req, res) => {
    try {
      const result = await metadataService.syncSchemeMetadata({
        includeAmfiClassification: req.body?.includeAmfiClassification !== false,
        disclosureRecords: Array.isArray(req.body?.disclosureRecords)
          ? req.body.disclosureRecords
          : null
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      const status = error.statusCode || 502;
      return res.status(status).json({
        success: false,
        error: error.message || 'Scheme metadata synchronization failed'
      });
    }
  };

  return {
    listMutualFunds,
    searchMutualFunds,
    getMutualFundByCode,
    getSchemeNavHistory,
    getSchemePerformance,
    getRecommendations,
    simulateSchemeHistoricalSip,
    compareSchemes,
    getAiFundExplanation,
    getWatchlist,
    addToWatchlist,
    removeFromWatchlist,
    getSyncStatus,
    getCoverageReport,
    getBackfillStatus,
    getAmcs,
    getAmcAudit,
    getSubCategories,
    triggerDailySync,
    triggerBackfill,
    triggerAmfiVerification,
    triggerMetadataSync
  };
}

const defaultController = createMutualFundController();

module.exports = {
  ...defaultController,
  createMutualFundController
};
