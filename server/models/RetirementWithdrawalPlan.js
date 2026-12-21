const mongoose = require('mongoose');

const RetirementWithdrawalPlanSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true
    },
    retirementPlanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RetirementPlan',
      default: null,
      index: true
    },
    startingCorpus: { type: Number, required: true, min: 0 },
    monthlyWithdrawal: { type: Number, required: true, min: 0 },
    annualWithdrawalIncrease: { type: Number, min: 0, max: 25, default: 6 },
    expectedReturn: { type: Number, min: 0, max: 25, default: 8 },
    inflationRate: { type: Number, min: 0, max: 20, default: 6 },
    retirementDuration: { type: Number, required: true, min: 1, max: 70 },
    withdrawalTiming: {
      type: String,
      enum: ['beginning', 'end'],
      default: 'beginning'
    },
    estimatedExhaustionAge: { type: Number, default: null },
    lastsThroughDuration: { type: Boolean, default: true }
  },
  {
    timestamps: true
  }
);

RetirementWithdrawalPlanSchema.index({ userId: 1, retirementPlanId: 1, updatedAt: -1 });

module.exports =
  mongoose.models.RetirementWithdrawalPlan ||
  mongoose.model('RetirementWithdrawalPlan', RetirementWithdrawalPlanSchema);
