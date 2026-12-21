const mongoose = require('mongoose');

const FundNAVHistorySchema = new mongoose.Schema(
  {
    schemeCode: {
      type: String,
      required: [true, 'Scheme code is required'],
      trim: true
    },
    nav: {
      type: Number,
      required: [true, 'NAV is required'],
      validate: {
        validator: (v) => typeof v === 'number' && Number.isFinite(v) && v > 0,
        message: 'NAV must be a positive finite number'
      }
    },
    navDate: {
      type: Date,
      required: [true, 'NAV date is required']
    },
    dayChangePercentage: {
      type: Number,
      default: null
    },
    source: {
      type: String,
      required: true,
      default: 'mfnav.in',
      trim: true
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true
    }
  },
  {
    versionKey: false
  }
);

// Prevent duplicate NAV records per scheme & date and speed up time-series lookups
FundNAVHistorySchema.index({ schemeCode: 1, navDate: 1 }, { unique: true });
FundNAVHistorySchema.index({ schemeCode: 1, navDate: -1 });
FundNAVHistorySchema.index({ navDate: -1 });

module.exports =
  mongoose.models.FundNAVHistory ||
  mongoose.model('FundNAVHistory', FundNAVHistorySchema);
