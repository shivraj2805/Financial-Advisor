/**
 * Manual CLI runner for Mutual Fund NAV sync, AMC database audit, normalization,
 * coverage audit, resumable historical backfill & AMFI verification.
 * Usage:
 *   node scripts/syncMutualFunds.js --amc-audit
 *   node scripts/syncMutualFunds.js --normalize-amcs
 *   node scripts/syncMutualFunds.js --coverage
 *   node scripts/syncMutualFunds.js --force --verify-amfi
 *   node scripts/syncMutualFunds.js --backfill-popular=25
 *   node scripts/syncMutualFunds.js --backfill-popular=25 --resume
 */
require('dotenv').config();
const mongoose = require('mongoose');
require('../models/db');

const {
  syncLatestNavData,
  verifyWithAmfi,
  getDataQualityReport
} = require('../services/navSyncService');

const {
  getHistoricalNavCoverageReport,
  selectVerifiedPrioritySchemes,
  runResumableBatchBackfill
} = require('../services/navBackfillService');

const {
  generateAmcDatabaseAudit,
  normalizeExistingSchemeAmcs
} = require('../services/amcAuditService');

const { syncSchemeMetadata } = require('../services/schemeMetadataService');

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const resume = args.includes('--resume');
  const shouldVerifyAmfi = args.includes('--verify-amfi');
  const syncMetadata = args.includes('--sync-metadata');
  const coverageOnly = args.includes('--coverage');
  const amcAuditOnly = args.includes('--amc-audit');
  const normalizeAmcs = args.includes('--normalize-amcs');
  const backfillArg = args.find((a) => a.startsWith('--backfill='));
  const popularArg = args.find((a) => a.startsWith('--backfill-popular'));

  try {
    if (normalizeAmcs) {
      console.log('🏷️ Normalizing canonicalFundHouse on existing MongoDB schemes...');
      const normRes = await normalizeExistingSchemeAmcs();
      console.log('✅ AMC Normalization Result:', JSON.stringify(normRes, null, 2));
    }

    if (amcAuditOnly) {
      const audit = await generateAmcDatabaseAudit();
      console.log('🏛️ AMC Database Audit Report:', JSON.stringify(audit, null, 2));
      return;
    }

    if (coverageOnly) {
      const coverage = await getHistoricalNavCoverageReport();
      console.log('📊 Historical NAV Coverage Report:', JSON.stringify(coverage, null, 2));
      return;
    }

    if (!backfillArg && !popularArg && !normalizeAmcs && !syncMetadata) {
      console.log('🚀 Starting Mutual Fund Daily NAV Synchronization...');
      const syncResult = await syncLatestNavData({ force });
      console.log('📊 Daily Sync Result:', JSON.stringify(syncResult, null, 2));
    }

    if (syncMetadata) {
      console.log('🗂️ Synchronizing verified mutual fund scheme metadata...');
      const metadataResult = await syncSchemeMetadata();
      console.log('✅ Metadata Sync Result:', JSON.stringify(metadataResult, null, 2));
    }

    if (backfillArg) {
      const codes = backfillArg
        .replace('--backfill=', '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      console.log(`⏳ Running resumable backfill for ${codes.length} schemes...`);
      const job = await runResumableBatchBackfill({
        schemeCodes: codes,
        jobKey: 'cli_explicit_backfill',
        maxPagesPerScheme: 25,
        resume
      });
      console.log('✅ Backfill Job Result:', JSON.stringify(job.progress, null, 2));
      if (job.failedSchemes?.length) {
        console.log('⚠️ Failed Schemes:', JSON.stringify(job.failedSchemes, null, 2));
      }
    }

    if (popularArg) {
      const limitPart = popularArg.includes('=') ? Number(popularArg.split('=')[1]) : 25;
      const limit = Math.min(200, Math.max(1, limitPart || 25));
      const priorityCodes = resume ? [] : await selectVerifiedPrioritySchemes({ limit });
      console.log(
        resume
          ? '🔄 Resuming previous popular schemes backfill job...'
          : `⏳ Running resumable backfill for ${priorityCodes.length} verified popular schemes...`
      );
      const job = await runResumableBatchBackfill({
        schemeCodes: priorityCodes,
        jobKey: 'cli_popular_backfill',
        maxPagesPerScheme: 25,
        batchSize: 5,
        resume
      });
      console.log('✅ Popular Backfill Result:', JSON.stringify(job.progress, null, 2));
      if (job.failedSchemes?.length) {
        console.log('⚠️ Failed Schemes:', JSON.stringify(job.failedSchemes, null, 2));
      }
    }

    if (shouldVerifyAmfi) {
      console.log('🔍 Verifying stored schemes against AMFI NAVAll.txt (same-date comparison)...');
      const amfiReport = await verifyWithAmfi({ sampleLimit: null });
      console.log('📋 AMFI Verification:', JSON.stringify(amfiReport, null, 2));
    }

    const [qualityReport, coverageReport, amcAudit] = await Promise.all([
      getDataQualityReport(),
      getHistoricalNavCoverageReport(),
      generateAmcDatabaseAudit()
    ]);
    console.log('📈 Data Quality Report:', JSON.stringify(qualityReport, null, 2));
    console.log('📊 Historical NAV Coverage Report:', JSON.stringify(coverageReport, null, 2));
    console.log('🏛️ AMC Coverage Summary:', JSON.stringify({
      totalSchemes: amcAudit.totalSchemes,
      uniqueCanonicalAmcCount: amcAudit.uniqueCanonicalAmcCount,
      keyAmcPresence: amcAudit.keyAmcPresence
    }, null, 2));
  } catch (err) {
    console.error('❌ Synchronization error:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main();
