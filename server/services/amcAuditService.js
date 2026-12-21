const MutualFundScheme = require('../models/MutualFundScheme');
const {
  resolveCanonicalAmc,
  buildAmcMongoFilter
} = require('./amcNormalizationService');

const KEY_INDIAN_AMCS = [
  { label: 'HDFC Mutual Fund', queries: ['HDFC'] },
  { label: 'SBI Mutual Fund', queries: ['SBI'] },
  { label: 'Bandhan Mutual Fund (formerly IDFC)', queries: ['Bandhan', 'IDFC'] },
  { label: 'JioBlackRock Mutual Fund', queries: ['JioBlackRock', 'BlackRock'] },
  { label: 'ICICI Prudential Mutual Fund', queries: ['ICICI Prudential'] },
  { label: 'Axis Mutual Fund', queries: ['Axis'] },
  { label: 'Nippon India Mutual Fund', queries: ['Nippon India'] },
  { label: 'Kotak Mahindra Mutual Fund', queries: ['Kotak'] },
  { label: 'UTI Mutual Fund', queries: ['UTI'] },
  { label: 'PPFAS Mutual Fund', queries: ['PPFAS'] },
  { label: 'Mirae Asset Mutual Fund', queries: ['Mirae Asset'] },
  { label: 'DSP Mutual Fund', queries: ['DSP'] },
  { label: 'Tata Mutual Fund', queries: ['Tata'] },
  { label: 'Aditya Birla Sun Life Mutual Fund', queries: ['Aditya Birla'] },
  { label: '360 ONE Mutual Fund', queries: ['360 ONE'] }
];

function createAmcAuditService({ SchemeModel = MutualFundScheme } = {}) {
  /**
   * Task 1: Audits MongoDB MutualFundScheme collection across all AMCs, categories,
   * Direct/Regular plans, Growth/IDCW options, and key Indian AMCs.
   */
  async function generateAmcDatabaseAudit() {
    const schemes = await SchemeModel.find(
      {},
      {
        schemeCode: 1,
        schemeName: 1,
        fundHouse: 1,
        canonicalFundHouse: 1,
        category: 1,
        subCategory: 1,
        planType: 1,
        optionType: 1,
        isActive: 1
      }
    ).lean();

    const rawAmcCounts = new Map();
    const canonicalAmcCounts = new Map();
    const categoryCounts = new Map();
    const planDistribution = { Direct: 0, Regular: 0, Unverified: 0 };
    const optionDistribution = { Growth: 0, IDCW: 0, Bonus: 0, Unverified: 0 };

    for (const s of schemes) {
      const rawAmc = s.fundHouse || 'Unknown / Missing AMC';
      rawAmcCounts.set(rawAmc, (rawAmcCounts.get(rawAmc) || 0) + 1);

      const canonical =
        s.canonicalFundHouse ||
        resolveCanonicalAmc(s.fundHouse, s.schemeName) ||
        'Unknown / Missing AMC';
      canonicalAmcCounts.set(canonical, (canonicalAmcCounts.get(canonical) || 0) + 1);

      const cat = s.category || 'Uncategorized';
      categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);

      if (s.planType === 'Direct') planDistribution.Direct += 1;
      else if (s.planType === 'Regular') planDistribution.Regular += 1;
      else planDistribution.Unverified += 1;

      if (s.optionType === 'Growth') optionDistribution.Growth += 1;
      else if (s.optionType === 'IDCW') optionDistribution.IDCW += 1;
      else if (s.optionType === 'Bonus') optionDistribution.Bonus += 1;
      else optionDistribution.Unverified += 1;
    }

    const toSortedList = (map) =>
      Array.from(map.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    // Explicit search for key AMCs using case-insensitive + alias matching
    const keyAmcPresence = [];
    for (const target of KEY_INDIAN_AMCS) {
      const filter = buildAmcMongoFilter(target.queries);
      const matched = schemes.filter((s) => {
        if (!filter?.$or) return false;
        return filter.$or.some((clause) => {
          const [[field, regex]] = Object.entries(clause);
          return regex.test(String(s[field] || ''));
        });
      });
      keyAmcPresence.push({
        amc: target.label,
        queriesChecked: target.queries,
        existsInDb: matched.length > 0,
        schemeCount: matched.length,
        sampleSchemeCodes: matched.slice(0, 3).map((m) => m.schemeCode)
      });
    }

    return {
      auditedAt: new Date().toISOString(),
      totalSchemes: schemes.length,
      activeSchemes: schemes.filter((s) => s.isActive !== false).length,
      uniqueRawAmcCount: rawAmcCounts.size,
      uniqueCanonicalAmcCount: canonicalAmcCounts.size,
      schemesPerCanonicalAmc: toSortedList(canonicalAmcCounts),
      schemesPerRawAmc: toSortedList(rawAmcCounts),
      schemesByCategory: toSortedList(categoryCounts),
      planDistribution,
      optionDistribution,
      keyAmcPresence
    };
  }

  /**
   * Backfills canonicalFundHouse and historicalFundHouses on existing MongoDB documents
   * safely without modifying schemeCode, NAVs, or merging schemes.
   */
  async function normalizeExistingSchemeAmcs() {
    const schemes = await SchemeModel.find(
      {},
      { schemeCode: 1, schemeName: 1, fundHouse: 1, canonicalFundHouse: 1, historicalFundHouses: 1 }
    ).lean();

    const ops = [];
    for (const s of schemes) {
      const canonical = resolveCanonicalAmc(s.fundHouse, s.schemeName);
      if (!canonical) continue;

      const existingHistory = Array.isArray(s.historicalFundHouses)
        ? s.historicalFundHouses
        : [];
      const needsHistoryAdd =
        s.fundHouse &&
        s.fundHouse !== canonical &&
        !existingHistory.includes(s.fundHouse);

      if (s.canonicalFundHouse !== canonical || needsHistoryAdd) {
        const update = { $set: { canonicalFundHouse: canonical } };
        if (needsHistoryAdd) {
          update.$addToSet = { historicalFundHouses: s.fundHouse };
        }
        ops.push({
          updateOne: {
            filter: { schemeCode: s.schemeCode },
            update
          }
        });
      }
    }

    const CHUNK = 1000;
    for (let i = 0; i < ops.length; i += CHUNK) {
      await SchemeModel.bulkWrite(ops.slice(i, i + CHUNK), { ordered: false });
    }

    return {
      inspectedCount: schemes.length,
      updatedCount: ops.length
    };
  }

  /**
   * Returns canonical AMC list with scheme counts for frontend dropdowns/multi-selects.
   */
  async function getAvailableAmcs() {
    const audit = await generateAmcDatabaseAudit();
    return audit.schemesPerCanonicalAmc.filter(
      (item) => item.name !== 'Unknown / Missing AMC'
    );
  }

  return {
    generateAmcDatabaseAudit,
    normalizeExistingSchemeAmcs,
    getAvailableAmcs
  };
}

const defaultAmcAuditService = createAmcAuditService();

module.exports = {
  ...defaultAmcAuditService,
  createAmcAuditService
};
