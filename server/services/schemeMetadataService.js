const axios = require('axios');
const MutualFundScheme = require('../models/MutualFundScheme');
const defaultDataService = require('./mutualFundDataService');
const {
  normalizeSchemeCode,
  extractVerifiedPlanAndOption
} = require('./mutualFundDataService');
const { resolveCanonicalAmc } = require('./amcNormalizationService');

const ALLOWED_RISKOMETER = new Set([
  'Low',
  'Low to Moderate',
  'Moderate',
  'Moderately High',
  'High',
  'Very High'
]);

const RISKMAPPINGS = {
  low: 'Low',
  'low to moderate': 'Low to Moderate',
  'low-to-moderate': 'Low to Moderate',
  moderate: 'Moderate',
  'moderately high': 'Moderately High',
  'moderately-high': 'Moderately High',
  high: 'High',
  'very high': 'Very High',
  'very-high': 'Very High'
};

function cleanNullableString(val) {
  if (typeof val !== 'string') return null;
  const t = val.trim();
  if (!t || t === '-' || t.toUpperCase() === 'N.A.' || t.toUpperCase() === 'NA') return null;
  return t;
}

function parseFiniteBounded(val, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return Number(num.toFixed(4));
}

function normalizeRiskometerValue(val) {
  const str = cleanNullableString(val);
  if (!str) return null;
  if (ALLOWED_RISKOMETER.has(str)) return str;
  return RISKMAPPINGS[str.toLowerCase()] || null;
}

/**
 * Normalizes a metadata payload record from any verified source.
 * Unavailable or unverified fields strictly remain `null` and never fabricate values.
 */
function normalizeVerifiedMetadataRecord(raw = {}, defaultSource = 'amfiindia.com') {
  const schemeCode = normalizeSchemeCode(raw.schemeCode ?? raw.scheme_code);
  if (!schemeCode) return null;

  const schemeName = cleanNullableString(raw.schemeName ?? raw.scheme_name);
  const fundHouse = cleanNullableString(raw.fundHouse ?? raw.fund_house ?? raw.amcName ?? raw.amc);
  const category = cleanNullableString(raw.category);
  const subCategory = cleanNullableString(raw.subCategory ?? raw.sub_category);
  const { planType, optionType } = extractVerifiedPlanAndOption({
    planType: raw.planType ?? raw.plan_type,
    optionType: raw.optionType ?? raw.option_type,
    schemeName: schemeName || ''
  });

  const expenseRatio = parseFiniteBounded(raw.expenseRatio ?? raw.expense_ratio, {
    min: 0,
    max: 10
  });
  const minimumSip = parseFiniteBounded(raw.minimumSip ?? raw.minimum_sip ?? raw.minSip, {
    min: 0,
    max: 10000000
  });
  const aumCrores = parseFiniteBounded(raw.aumCrores ?? raw.aum_crores ?? raw.aum, {
    min: 0,
    max: 100000000
  });
  const riskometer = normalizeRiskometerValue(raw.riskometer ?? raw.risk_level);
  const benchmark = cleanNullableString(raw.benchmark ?? raw.benchmark_name);
  const officialUrl = cleanNullableString(raw.officialUrl ?? raw.official_url);
  const source = cleanNullableString(raw.source ?? raw.disclosureSource) || defaultSource;

  return {
    schemeCode,
    fundHouse,
    canonicalFundHouse: fundHouse ? resolveCanonicalAmc(fundHouse, schemeName) : null,
    category,
    subCategory,
    planType,
    optionType,
    expenseRatio,
    minimumSip,
    aumCrores,
    riskometer,
    benchmark,
    officialUrl: officialUrl && /^https?:\/\//i.test(officialUrl) ? officialUrl : null,
    source
  };
}

/**
 * Separate Scheme Metadata Synchronization Service (decoupled from NAV price ingestion).
 */
function createSchemeMetadataService({
  SchemeModel = MutualFundScheme,
  dataService = defaultDataService,
  httpClient = axios.create({ timeout: 15000 }),
  metadataFeedUrl = process.env.MF_METADATA_FEED_URL || null
} = {}) {
  /**
   * Idempotently applies verified metadata updates to stored schemes.
   * Never overwrites existing non-null verified fields with null.
   */
  async function mergeVerifiedMetadataBatch(records = [], sourceName = 'amfiindia.com') {
    const normalizedList = records
      .map((r) => normalizeVerifiedMetadataRecord(r, sourceName))
      .filter(Boolean);

    if (normalizedList.length === 0) {
      return {
        schemesInspected: 0,
        schemesUpdated: 0,
        disclosuresUpdated: 0,
        missingFieldCounts: {
          expenseRatio: 0,
          minimumSip: 0,
          aumCrores: 0,
          riskometer: 0,
          benchmark: 0
        }
      };
    }

    const codes = Array.from(new Set(normalizedList.map((r) => r.schemeCode)));
    const existingRows = await SchemeModel.find(
      { schemeCode: { $in: codes } },
      {
        schemeCode: 1,
        schemeName: 1,
        fundHouse: 1,
        canonicalFundHouse: 1,
        category: 1,
        subCategory: 1,
        planType: 1,
        optionType: 1,
        expenseRatio: 1,
        minimumSip: 1,
        aumCrores: 1,
        riskometer: 1,
        benchmark: 1,
        officialUrl: 1
      }
    ).lean();

    const existingMap = new Map(existingRows.map((s) => [s.schemeCode, s]));
    const now = new Date();
    const ops = [];
    let disclosuresUpdated = 0;
    const missingFieldCounts = {
      expenseRatio: 0,
      minimumSip: 0,
      aumCrores: 0,
      riskometer: 0,
      benchmark: 0
    };

    for (const rec of normalizedList) {
      const existing = existingMap.get(rec.schemeCode);
      if (!existing) continue;

      const setFields = {};
      const assignIfVerified = (field, nextVal) => {
        if (nextVal !== null && nextVal !== undefined && existing[field] !== nextVal) {
          setFields[field] = nextVal;
          return true;
        }
        return false;
      };

      assignIfVerified('fundHouse', rec.fundHouse);
      assignIfVerified(
        'canonicalFundHouse',
        rec.canonicalFundHouse ||
          resolveCanonicalAmc(rec.fundHouse || existing.fundHouse, existing.schemeName)
      );
      assignIfVerified('category', rec.category);
      assignIfVerified('subCategory', rec.subCategory);
      assignIfVerified('planType', rec.planType);
      assignIfVerified('optionType', rec.optionType);

      let touchedDisclosure = false;
      if (assignIfVerified('expenseRatio', rec.expenseRatio)) touchedDisclosure = true;
      if (assignIfVerified('minimumSip', rec.minimumSip)) touchedDisclosure = true;
      if (assignIfVerified('aumCrores', rec.aumCrores)) touchedDisclosure = true;
      if (assignIfVerified('riskometer', rec.riskometer)) touchedDisclosure = true;
      if (assignIfVerified('benchmark', rec.benchmark)) touchedDisclosure = true;
      if (assignIfVerified('officialUrl', rec.officialUrl)) touchedDisclosure = true;

      const finalExpense = setFields.expenseRatio ?? existing.expenseRatio ?? null;
      const finalMinSip = setFields.minimumSip ?? existing.minimumSip ?? null;
      const finalAum = setFields.aumCrores ?? existing.aumCrores ?? null;
      const finalRisk = setFields.riskometer ?? existing.riskometer ?? null;
      const finalBench = setFields.benchmark ?? existing.benchmark ?? null;

      if (finalExpense === null) missingFieldCounts.expenseRatio += 1;
      if (finalMinSip === null) missingFieldCounts.minimumSip += 1;
      if (finalAum === null) missingFieldCounts.aumCrores += 1;
      if (finalRisk === null) missingFieldCounts.riskometer += 1;
      if (finalBench === null) missingFieldCounts.benchmark += 1;

      if (Object.keys(setFields).length > 0) {
        if (touchedDisclosure || rec.category || rec.subCategory) {
          setFields.disclosureSource = rec.source || sourceName;
          setFields.disclosureUpdatedAt = now;
        }
        if (touchedDisclosure) disclosuresUpdated += 1;

        ops.push({
          updateOne: {
            filter: { schemeCode: rec.schemeCode },
            update: { $set: setFields }
          }
        });
      }
    }

    const CHUNK = 1000;
    for (let i = 0; i < ops.length; i += CHUNK) {
      await SchemeModel.bulkWrite(ops.slice(i, i + CHUNK), { ordered: false });
    }

    return {
      schemesInspected: existingRows.length,
      schemesUpdated: ops.length,
      disclosuresUpdated,
      missingFieldCounts
    };
  }

  /**
   * Synchronizes scheme structural classifications from official AMFI NAVAll.txt headers
   * and optional external verified disclosure feed (never inventing unavailable disclosures).
   */
  async function syncSchemeMetadata({
    includeAmfiClassification = true,
    disclosureRecords = null
  } = {}) {
    const syncedAt = new Date().toISOString();
    const sourcesUsed = [];
    let amfiSummary = null;
    let feedSummary = null;

    if (includeAmfiClassification) {
      const amfi = await dataService.fetchAmfiNavSnapshot();
      sourcesUsed.push(amfi.source || 'amfiindia.com');
      amfiSummary = await mergeVerifiedMetadataBatch(
        amfi.records || [],
        amfi.source || 'amfiindia.com'
      );
    }

    let externalRows = Array.isArray(disclosureRecords) ? disclosureRecords : null;
    if (!externalRows && metadataFeedUrl) {
      const response = await httpClient.get(metadataFeedUrl);
      externalRows = Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response?.data?.data)
          ? response.data.data
          : [];
    }

    if (Array.isArray(externalRows) && externalRows.length > 0) {
      const sourceLabel = metadataFeedUrl || 'verified_disclosure_feed';
      sourcesUsed.push(sourceLabel);
      feedSummary = await mergeVerifiedMetadataBatch(externalRows, sourceLabel);
    }

    return {
      syncedAt,
      sourcesUsed,
      amfiClassification: amfiSummary,
      disclosureFeed: feedSummary,
      metadataFeedConfigured: Boolean(metadataFeedUrl || (externalRows && externalRows.length > 0))
    };
  }

  return {
    normalizeVerifiedMetadataRecord,
    mergeVerifiedMetadataBatch,
    syncSchemeMetadata
  };
}

const defaultMetadataService = createSchemeMetadataService();

module.exports = {
  ...defaultMetadataService,
  createSchemeMetadataService,
  normalizeVerifiedMetadataRecord
};
