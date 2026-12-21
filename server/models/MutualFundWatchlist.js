const mongoose = require('mongoose');

const MutualFundWatchlistSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true
    },
    schemeCode: {
      type: String,
      required: [true, 'Scheme code is required'],
      trim: true
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes cannot exceed 500 characters'],
      default: ''
    },
    targetMonthlySip: {
      type: Number,
      min: 0,
      default: null
    }
  },
  {
    timestamps: true
  }
);

MutualFundWatchlistSchema.index({ userId: 1, schemeCode: 1 }, { unique: true });

module.exports =
  mongoose.models.MutualFundWatchlist ||
  mongoose.model('MutualFundWatchlist', MutualFundWatchlistSchema);
