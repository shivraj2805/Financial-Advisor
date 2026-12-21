const mongoose = require('mongoose');

const BudgetDecisionSchema = new mongoose.Schema(
  {
    category: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['suggested', 'accepted', 'edited', 'dismissed'],
      default: 'suggested'
    },
    customBudget: { type: Number, min: 0 },
    recommendedBudget: { type: Number, min: 0 },
    updatedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const SubscriptionDecisionSchema = new mongoose.Schema(
  {
    signatureKey: { type: String, required: true, trim: true },
    name: { type: String, trim: true },
    status: {
      type: String,
      enum: ['suspected', 'confirmed', 'dismissed'],
      default: 'suspected'
    },
    updatedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const AnomalyDecisionSchema = new mongoose.Schema(
  {
    transactionId: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['flagged', 'reviewed', 'dismissed'],
      default: 'flagged'
    },
    updatedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const ExpenseIntelligencePreferenceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true
    },
    budgetDecisions: {
      type: [BudgetDecisionSchema],
      default: []
    },
    subscriptionDecisions: {
      type: [SubscriptionDecisionSchema],
      default: []
    },
    anomalyDecisions: {
      type: [AnomalyDecisionSchema],
      default: []
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model(
  'ExpenseIntelligencePreference',
  ExpenseIntelligencePreferenceSchema
);
