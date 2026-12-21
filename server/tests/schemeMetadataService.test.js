const test = require('node:test');
const assert = require('node:assert/strict');
const { createSchemeMetadataService } = require('../services/schemeMetadataService');
const { parseAmfiNavText } = require('../services/mutualFundDataService');

test('schemeMetadataService merges verified disclosures separately without overwriting verified values with null', async () => {
  const store = new Map([
    [
      '122639',
      {
        schemeCode: '122639',
        schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
        fundHouse: 'PPFAS Mutual Fund',
        canonicalFundHouse: 'PPFAS Mutual Fund',
        category: 'Equity',
        subCategory: 'Flexi Cap Fund',
        planType: 'Direct',
        optionType: 'Growth',
        expenseRatio: 0.63,
        minimumSip: 1000,
        aumCrores: 85000,
        riskometer: 'Very High',
        benchmark: null,
        officialUrl: null
      }
    ]
  ]);

  const SchemeModel = {
    find() {
      return {
        async lean() {
          return Array.from(store.values()).map((d) => ({ ...d }));
        }
      };
    },
    async bulkWrite(ops) {
      for (const op of ops) {
        const { filter, update } = op.updateOne;
        const prev = store.get(filter.schemeCode);
        store.set(filter.schemeCode, { ...prev, ...(update.$set || {}) });
      }
      return { ok: 1 };
    }
  };

  const metadataService = createSchemeMetadataService({
    SchemeModel,
    dataService: {
      async fetchAmfiNavSnapshot() {
        return {
          source: 'amfiindia.com',
          ...parseAmfiNavText(
            'Open Ended Schemes(Equity Scheme - Flexi Cap Fund)\nPPFAS Mutual Fund\n122639;INF879O01027;-;Parag Parikh Flexi Cap Fund - Direct Plan - Growth;86.45;01-Dec-2026'
          )
        };
      }
    }
  });

  // Pass a record where expenseRatio is null (missing) and benchmark is verified
  const result = await metadataService.syncSchemeMetadata({
    includeAmfiClassification: true,
    disclosureRecords: [
      {
        schemeCode: '122639',
        expenseRatio: null,
        riskometer: 'N.A.',
        benchmark: 'NIFTY 500 TRI',
        officialUrl: 'https://amc.ppfas.com/schemes/parag-parikh-flexi-cap-fund/',
        source: 'amfi_disclosures'
      }
    ]
  });

  const updated = store.get('122639');
  // Existing verified fields MUST remain intact and NOT be overwritten with null
  assert.equal(updated.expenseRatio, 0.63);
  assert.equal(updated.riskometer, 'Very High');
  // Newly verified field + timestamps MUST be updated
  assert.equal(updated.benchmark, 'NIFTY 500 TRI');
  assert.equal(updated.disclosureSource, 'amfi_disclosures');
  assert.ok(updated.disclosureUpdatedAt instanceof Date);
  assert.equal(result.disclosureFeed.disclosuresUpdated, 1);
});
