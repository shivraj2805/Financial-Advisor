const mongoose = require('mongoose');

const NavSyncStatusSchema = new mongoose.Schema(
  {
    jobName: {
      type: String,
      required: true,
      unique: true,
      default: 'daily_nav_sync'
    },
    lastSuccessfulNavDate: {
      type: String,
      default: null
    },
    lastAttemptedNavDate: {
      type: String,
      default: null
    },
    lastSuccessfulSyncAt: {
      type: Date,
      default: null
    },
    lastAttemptAt: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: ['idle', 'running', 'success', 'partial', 'failed'],
      default: 'idle'
    },
    dataSource: {
      type: String,
      default: 'mfnav.in'
    },
    lastError: {
      type: String,
      default: null
    },
    lastRunStats: {
      totalRecordsAvailable: { type: Number, default: null },
      providerRecordsReceived: { type: Number, default: 0 },
      recordsFetched: { type: Number, default: 0 },
      uniqueSchemesProcessed: { type: Number, default: 0 },
      totalSchemesSynced: { type: Number, default: 0 },
      schemesInserted: { type: Number, default: 0 },
      schemesUpdated: { type: Number, default: 0 },
      navRecordsInserted: { type: Number, default: 0 },
      navRecordsUpdated: { type: Number, default: 0 },
      totalNavRecordsUpserted: { type: Number, default: 0 },
      failedRecords: { type: Number, default: 0 },
      duplicateRecordsSkipped: { type: Number, default: 0 },
      inactiveMarkedCount: { type: Number, default: 0 },
      pagesFetched: { type: Number, default: 0 },
      expectedTotal: { type: Number, default: null },
      incompletePagination: { type: Boolean, default: false },
      paginationComplete: { type: Boolean, default: false },
      repeatedPageDetected: { type: Boolean, default: false },
      amfiFallbackUsed: { type: Boolean, default: false },
      amfiRecordsIngested: { type: Number, default: 0 },
      durationMs: { type: Number, default: 0 }
    },
    amfiVerification: {
      verifiedAt: { type: Date, default: null },
      amfiTotalRecords: { type: Number, default: 0 },
      amfiInvalidRecords: { type: Number, default: 0 },
      matchingSchemeCodes: { type: Number, default: 0 },
      matchingNavDates: { type: Number, default: 0 },
      exactMatches: { type: Number, default: 0 },
      valueMismatches: { type: Number, default: 0 },
      missingRecords: { type: Number, default: 0 },
      unverifiedRecords: { type: Number, default: 0 },
      navMatches: { type: Number, default: 0 },
      navMismatches: { type: Number, default: 0 },
      dateMismatches: { type: Number, default: 0 },
      missingInStore: { type: Number, default: 0 },
      unmatchedProviderRecords: { type: Number, default: 0 },
      sameDateMatchRatePct: { type: Number, default: null },
      // Backward-compatible summary fields
      checkedCount: { type: Number, default: 0 },
      matchedCount: { type: Number, default: 0 },
      mismatchCount: { type: Number, default: 0 },
      status: { type: String, default: 'not_run' }
    }
  },
  {
    timestamps: true
  }
);

module.exports =
  mongoose.models.NavSyncStatus ||
  mongoose.model('NavSyncStatus', NavSyncStatusSchema);
