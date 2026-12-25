/**
 * Safe, Resumable Mutual Fund Historical NAV Sync Script (dry-run by default).
 *
 * Usage:
 *   Dry run (default, zero writes):
 *     node server/scripts/sync_mutual_funds_resumable.js --limit=25
 *
 *   Apply writes against staging/target DB (explicit opt-in required):
 *     node server/scripts/sync_mutual_funds_resumable.js --apply --limit=50 --delay-ms=400
 *
 * Environment:
 *   MONGO_URL, MFNAV_API_BASE_URL (loaded from server/.env)
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const mongoose = require('mongoose');
const MutualFundScheme = require('../models/MutualFundScheme');
const FundNAVHistory = require('../models/FundNAVHistory');
const navSyncService = require('../services/navSyncService');

function parseArgs(argv) {
  const args = {
    apply: false,
    limit: 25,
    offset: 0,
    delayMs: 350,
    maxRetries: 2
  };
  for (const arg of argv) {
    if (arg === '--apply') args.apply = true;
    else if (arg === '--dry-run') args.apply = false;
    else if (arg.startsWith('--limit=')) args.limit = Math.max(1, Number(arg.slice(8)) || 25);
    else if (arg.startsWith('--offset=')) args.offset = Math.max(0, Number(arg.slice(9)) || 0);
    else if (arg.startsWith('--delay-ms=')) args.delayMs = Math.max(100, Number(arg.slice(11)) || 350);
    else if (arg.startsWith('--retries=')) args.maxRetries = Math.max(0, Math.min(5, Number(arg.slice(10)) || 2));
  }
  return args;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!process.env.MONGO_URL) {
    console.error('Missing MONGO_URL in server/.env');
    process.exit(1);
  }

  console.log(`Mode: ${opts.apply ? 'APPLY (WRITES ENABLED)' : 'DRY RUN (NO DB WRITES)'}`);
  console.log(`Params: limit=${opts.limit}, offset=${opts.offset}, delayMs=${opts.delayMs}, retries=${opts.maxRetries}`);

  await mongoose.connect(process.env.MONGO_URL);
  try {
    const schemes = await MutualFundScheme.find({})
      .select('schemeCode schemeName latestNAVDate planType optionType riskometer')
      .sort({ schemeCode: 1 })
      .skip(opts.offset)
      .limit(opts.limit)
      .lean();

    const codes = schemes.map((s) => s.schemeCode);
    const histCounts = await FundNAVHistory.aggregate([
      { $match: { schemeCode: { $in: codes } } },
      { $group: { _id: '$schemeCode', count: { $sum: 1 }, minDate: { $min: '$navDate' }, maxDate: { $max: '$navDate' } } }
    ]);
    const histMap = new Map(histCounts.map((h) => [h._id, h]));

    const missingHistory = schemes.filter((s) => (histMap.get(s.schemeCode)?.count || 0) < 2);
    const missingRiskometer = schemes.filter((s) => !s.riskometer);

    console.log(`\nScanned ${schemes.length} schemes (offset ${opts.offset}):`);
    console.log(`- Missing multi-day NAV history (<2 records): ${missingHistory.length}`);
    console.log(`- Missing AMFI Riskometer metadata: ${missingRiskometer.length}`);

    if (!opts.apply) {
      console.log('\nDry-run complete. No records were modified.');
      console.log('Re-run with --apply to invoke the existing navSyncService backfill pipeline.');
      return;
    }

    if (typeof navSyncService.backfillSchemeHistory !== 'function') {
      console.log(
        '\nNote: navSyncService.backfillSchemeHistory is not exposed as a standalone helper; ' +
        'use POST /api/mutual-funds/sync/backfill with an admin JWT (MF_ADMIN_EMAILS).'
      );
      return;
    }

    let ok = 0;
    let failed = 0;
    for (const scheme of missingHistory) {
      let attempt = 0;
      let done = false;
      while (!done && attempt <= opts.maxRetries) {
        try {
          attempt += 1;
          await navSyncService.backfillSchemeHistory(scheme.schemeCode);
          ok += 1;
          done = true;
        } catch (err) {
          if (attempt > opts.maxRetries) {
            failed += 1;
            console.warn(`Failed scheme ${scheme.schemeCode} after ${attempt} attempts: ${err.message}`);
          } else {
            await sleep(opts.delayMs * attempt);
          }
        }
      }
      await sleep(opts.delayMs);
    }

    console.log(`\nApply summary: succeeded=${ok}, failed=${failed}, nextOffset=${opts.offset + schemes.length}`);
  } finally {
    await mongoose.connection.close(false);
  }
}

main().catch((err) => {
  console.error('Sync script failed:', err.message);
  process.exit(1);
});
