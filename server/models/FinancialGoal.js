const mongoose = require('mongoose');
const {
  GOAL_CATEGORIES,
  GOAL_STRATEGIES,
  GOAL_STATUSES,
  CONTRIBUTION_TIMINGS
} = require('../services/financialGoalValidationService');

const ProgressLogSchema = new mongoose.Schema(
  {
    amountAdded: { type: Number, min: 0, default: 0 },
    netChange: { type: Number, default: 0 },
    resultingCurrentSavings: { type: Number, min: 0, required: true },
    resultingExistingInvestment: { type: Number, min: 0, default: 0 },
    resultingTotalAllocated: { type: Number, min: 0, default: 0 },
    clientRequestId: { type: String, trim: true, maxlength: 100, default: null },
    note: { type: String, trim: true, maxlength: 200, default: '' },
    recordedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const FinancialGoalSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true
    },
    goalName: {
      type: String,
      required: [true, 'Goal name is required'],
      trim: true,
      minlength: [2, 'Goal name must be at least 2 characters'],
      maxlength: [100, 'Goal name cannot exceed 100 characters']
    },
    category: {
      type: String,
      enum: GOAL_CATEGORIES,
      default: 'Custom Financial Goals',
      required: true
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: ''
    },
    currentCost: {
      type: Number,
      required: [true, 'Current estimated cost is required'],
      min: [100, 'Current estimated cost must be at least ₹100']
    },
    currentSavings: {
      type: Number,
      min: 0,
      default: 0
    },
    existingInvestmentAmount: {
      type: Number,
      min: 0,
      default: 0
    },
    targetDate: {
      type: Date,
      required: true
    },
    durationYears: {
      type: Number,
      required: true,
      min: 0,
      max: 50
    },
    expectedInflation: {
      type: Number,
      required: true,
      min: 0,
      max: 30,
      default: 6
    },
    expectedReturn: {
      type: Number,
      required: true,
      min: 0,
      max: 50,
      default: 12
    },
    monthlyBudget: {
      type: Number,
      min: 0,
      default: 0
    },
    strategy: {
      type: String,
      enum: GOAL_STRATEGIES,
      default: 'regular'
    },
    stepUpPercentage: {
      type: Number,
      min: 0,
      max: 100,
      default: 0
    },
    contributionTiming: {
      type: String,
      enum: CONTRIBUTION_TIMINGS,
      default: 'beginning'
    },
    status: {
      type: String,
      enum: GOAL_STATUSES,
      default: 'active',
      index: true
    },
    progressLogs: {
      type: [ProgressLogSchema],
      default: []
    },
    linkedSipPlanIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SipPlan'
      }
    ],
    // Deterministic backend-calculated snapshot
    calculatedSnapshot: {
      futureTargetAmount: { type: Number, min: 0, default: 0 },
      requiredMonthlySip: { type: Number, min: 0, default: 0 },
      projectedCorpusWithBudget: { type: Number, min: 0, default: 0 },
      shortfallWithBudget: { type: Number, min: 0, default: 0 },
      isFeasible: { type: Boolean, default: false },
      goalCompletionPct: { type: Number, min: 0, max: 100, default: 0 },
      lastCalculatedAt: { type: Date, default: Date.now }
    }
  },
  {
    timestamps: true
  }
);

FinancialGoalSchema.index({ userId: 1, status: 1, updatedAt: -1 });
FinancialGoalSchema.index({ userId: 1, category: 1 });

module.exports =
  mongoose.models.FinancialGoal || mongoose.model('FinancialGoal', FinancialGoalSchema);
