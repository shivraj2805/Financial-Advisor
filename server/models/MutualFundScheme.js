const mongoose = require('mongoose');

const MutualFundSchemeSchema = new mongoose.Schema(
  {
    schemeCode: {
      type: String,
      required: [true, 'Scheme code is required'],
      unique: true,
      trim: true,
      index: true
    },
    schemeName: {
      type: String,
      required: [true, 'Scheme name is required'],
      trim: true,
      index: true
    },
    fundHouse: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    canonicalFundHouse: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    historicalFundHouses: [{ type: String, trim: true }],
    isin: {
      type: String,
      trim: true,
      default: null,
      index: { sparse: true }
    },
    isinReinvest: {
      type: String,
      trim: true,
      default: null
    },
    category: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    subCategory: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    planType: {
      type: String,
      enum: ['Direct', 'Regular', null],
      default: null,
      index: true
    },
    optionType: {
      type: String,
      enum: ['Growth', 'IDCW', 'Bonus', null],
      default: null
    },
    latestNAV: {
      type: Number,
      default: null,
      validate: {
        validator: (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v > 0),
        message: 'latestNAV must be null or a positive finite number'
      }
    },
    latestNAVDate: {
      type: Date,
      default: null,
      index: true
    },
    dayChangePercentage: {
      type: Number,
      default: null
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    },
    previousSchemeNames: [
      {
        name: { type: String, trim: true },
        changedAt: { type: Date, default: Date.now }
      }
    ],
    dataSource: {
      type: String,
      required: true,
      default: 'mfnav.in',
      trim: true
    },
    lastSyncedAt: {
      type: Date,
      default: null
    },
    // Optional verified scheme disclosures (never fabricated; remain null until sourced from official disclosures)
    riskometer: {
      type: String,
      enum: ['Low', 'Low to Moderate', 'Moderate', 'Moderately High', 'High', 'Very High', null],
      default: null,
      index: true
    },
    expenseRatio: {
      type: Number,
      default: null,
      min: 0,
      max: 10
    },
    aumCrores: {
      type: Number,
      default: null,
      min: 0
    },
    minimumSip: {
      type: Number,
      default: null,
      min: 0
    },
    benchmark: {
      type: String,
      trim: true,
      default: null
    },
    officialUrl: {
      type: String,
      trim: true,
      default: null
    },
    disclosureSource: {
      type: String,
      trim: true,
      default: null
    },
    disclosureUpdatedAt: {
      type: Date,
      default: null
    },
    // Per-scheme historical NAV coverage & backfill state
    historyCoverage: {
      observationsCount: { type: Number, default: 0 },
      firstNAVDate: { type: Date, default: null },
      latestNAVDate: { type: Date, default: null },
      has1YHistory: { type: Boolean, default: false },
      has3YHistory: { type: Boolean, default: false },
      has5YHistory: { type: Boolean, default: false },
      missingDatesCount: { type: Number, default: 0 },
      lastBackfillAttemptAt: { type: Date, default: null },
      lastBackfillStatus: {
        type: String,
        enum: ['not_started', 'partial', 'complete', 'failed'],
        default: 'not_started'
      },
      lastBackfillError: { type: String, default: null }
    }
  },
  {
    timestamps: true
  }
);

MutualFundSchemeSchema.index({ schemeName: 'text', fundHouse: 'text', category: 'text' });
MutualFundSchemeSchema.index({ category: 1, subCategory: 1, planType: 1, isActive: 1 });
MutualFundSchemeSchema.index({ isActive: 1, canonicalFundHouse: 1, category: 1 });
MutualFundSchemeSchema.index({ isActive: 1, latestNAVDate: -1 });
MutualFundSchemeSchema.index({ isActive: 1, 'historyCoverage.observationsCount': -1 });

module.exports =
  mongoose.models.MutualFundScheme ||
  mongoose.model('MutualFundScheme', MutualFundSchemeSchema);
