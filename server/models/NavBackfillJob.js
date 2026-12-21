const mongoose = require('mongoose');

const NavBackfillJobSchema = new mongoose.Schema(
  {
    jobKey: {
      type: String,
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'completed_with_errors', 'failed'],
      default: 'pending',
      index: true
    },
    targetSchemeCodes: [{ type: String, trim: true }],
    completedSchemeCodes: [{ type: String, trim: true }],
    pendingSchemeCodes: [{ type: String, trim: true }],
    failedSchemes: [
      {
        schemeCode: { type: String, trim: true },
        error: { type: String },
        attempts: { type: Number, default: 1 },
        lastAttemptAt: { type: Date, default: Date.now }
      }
    ],
    cursorState: {
      currentSchemeCode: { type: String, default: null },
      currentPage: { type: Number, default: 1 }
    },
    options: {
      startDate: { type: String, default: null },
      endDate: { type: String, default: null },
      maxPagesPerScheme: { type: Number, default: 25 },
      pageSize: { type: Number, default: 250 },
      batchSize: { type: Number, default: 5 }
    },
    progress: {
      totalSchemes: { type: Number, default: 0 },
      completedCount: { type: Number, default: 0 },
      failedCount: { type: Number, default: 0 },
      remainingCount: { type: Number, default: 0 },
      totalRecordsInserted: { type: Number, default: 0 },
      totalRecordsUpdated: { type: Number, default: 0 },
      duplicateRecordsSkipped: { type: Number, default: 0 },
      invalidRecordsSkipped: { type: Number, default: 0 },
      pctComplete: { type: Number, default: 0 }
    },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    lastError: { type: String, default: null }
  },
  {
    timestamps: true
  }
);

NavBackfillJobSchema.index({ jobKey: 1, createdAt: -1 });

module.exports =
  mongoose.models.NavBackfillJob ||
  mongoose.model('NavBackfillJob', NavBackfillJobSchema);
