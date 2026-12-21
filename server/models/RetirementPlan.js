const mongoose = require('mongoose');

const AssetItemSchema = new mongoose.Schema(
  {
    assetType: {
      type: String,
      enum: ['mutual_funds', 'epf', 'ppf', 'nps', 'fixed_deposit', 'savings', 'other'],
      required: true
    },
    label: {
      type: String,
      trim: true,
      maxlength: 80,
      default: ''
    },
    currentValue: {
      type: Number,
      required: true,
      min: 0
    }
  },
  { _id: false }
);

const ExpenseBreakdownSchema = new mongoose.Schema(
  {
    housing: { type: Number, min: 0, default: 0 },
    healthcare: { type: Number, min: 0, default: 0 },
    food: { type: Number, min: 0, default: 0 },
    transportation: { type: Number, min: 0, default: 0 },
    travel: { type: Number, min: 0, default: 0 },
    familyResponsibilities: { type: Number, min: 0, default: 0 },
    insurance: { type: Number, min: 0, default: 0 }
  },
  { _id: false }
);

const RetirementPlanSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true
    },
    planName: {
      type: String,
      required: [true, 'Plan name is required'],
      trim: true,
      minlength: [1, 'Plan name cannot be empty'],
      maxlength: [120, 'Plan name cannot exceed 120 characters']
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes cannot exceed 500 characters'],
      default: ''
    },
    currentAge: { type: Number, required: true, min: 18, max: 85 },
    retirementAge: { type: Number, required: true, min: 25, max: 95 },
    lifeExpectancy: { type: Number, required: true, min: 40, max: 110 },
    currentMonthlyIncome: { type: Number, min: 0, default: 0 },
    currentMonthlyExpenses: { type: Number, required: true, min: 1000 },
    lifestylePreset: {
      type: String,
      enum: ['basic', 'comfortable', 'premium', 'custom'],
      default: 'comfortable'
    },
    expenseBreakdown: { type: ExpenseBreakdownSchema, default: () => ({}) },
    inflationRate: { type: Number, required: true, min: 0, max: 20, default: 6 },
    healthcareInflationRate: { type: Number, min: 0, max: 25, default: 8 },
    preRetirementReturn: { type: Number, required: true, min: 0, max: 30, default: 12 },
    postRetirementReturn: { type: Number, required: true, min: 0, max: 25, default: 8 },
    contributionTiming: {
      type: String,
      enum: ['beginning', 'end'],
      default: 'beginning'
    },
    withdrawalTiming: {
      type: String,
      enum: ['beginning', 'end'],
      default: 'beginning'
    },
    stepUpEnabled: { type: Boolean, default: false },
    stepUpType: { type: String, enum: ['percentage', 'fixed'], default: 'percentage' },
    stepUpValue: { type: Number, min: 0, default: 10 },
    currentMonthlySIPContribution: { type: Number, min: 0, default: 0 },
    existingAssets: {
      type: [AssetItemSchema],
      default: []
    },
    linkedSipPlanIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SipPlan'
      }
    ],
    // Deterministic backend-computed summary snapshots
    targetCorpus: { type: Number, min: 0, default: 0 },
    requiredMonthlySIP: { type: Number, min: 0, default: 0 },
    projectedCorpus: { type: Number, min: 0, default: 0 },
    corpusGap: { type: Number, default: 0 },
    futureMonthlyExpense: { type: Number, min: 0, default: 0 }
  },
  {
    timestamps: true
  }
);

RetirementPlanSchema.index({ userId: 1, updatedAt: -1 });

module.exports =
  mongoose.models.RetirementPlan ||
  mongoose.model('RetirementPlan', RetirementPlanSchema);
