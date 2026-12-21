const mongoose = require('mongoose');

const SipPlanSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true
    },
    name: {
      type: String,
      required: [true, 'Plan name is required'],
      trim: true,
      minlength: [1, 'Plan name cannot be empty'],
      maxlength: [100, 'Plan name cannot exceed 100 characters']
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes cannot exceed 500 characters'],
      default: ''
    },
    planType: {
      type: String,
      enum: ['regular', 'stepup', 'target', 'inflation'],
      default: 'regular',
      required: true
    },
    inputs: {
      monthlyInvestment: { type: Number, min: 0 },
      initialMonthlyInvestment: { type: Number, min: 0 },
      years: { type: Number, min: 1, max: 50, required: true },
      annualReturn: { type: Number, min: 0, max: 50 },
      contributionTiming: {
        type: String,
        enum: ['beginning', 'end'],
        default: 'beginning'
      },
      stepUpType: {
        type: String,
        enum: ['percentage', 'fixed'],
        default: 'percentage'
      },
      stepUpValue: { type: Number, min: 0, default: 0 },
      targetCorpus: { type: Number, min: 0 },
      existingSavings: { type: Number, min: 0, default: 0 },
      currentGoalCost: { type: Number, min: 0 },
      expectedInflation: { type: Number, min: 0, max: 30 },
      expectedReturn: { type: Number, min: 0, max: 50 }
    },
    calculatedSummary: {
      totalInvested: { type: Number, default: 0 },
      totalInterest: { type: Number, default: 0 },
      maturityValue: { type: Number, default: 0 },
      returnsMultiple: { type: Number, default: 0 },
      requiredMonthlySip: { type: Number, default: 0 },
      futureGoalCost: { type: Number, default: 0 },
      todaysPurchasingPower: { type: Number, default: 0 },
      finalMonthlySip: { type: Number, default: 0 }
    },
    isFavorite: {
      type: Boolean,
      default: false
    },
    linkedGoalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FinancialGoal',
      default: null
    }
  },
  {
    timestamps: true
  }
);

SipPlanSchema.index({ userId: 1, updatedAt: -1 });
SipPlanSchema.index({ userId: 1, linkedGoalId: 1 });

module.exports = mongoose.models.SipPlan || mongoose.model('SipPlan', SipPlanSchema);
