const mongoose = require('mongoose');

const RetirementScenarioSchema = new mongoose.Schema(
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
    scenarioName: {
      type: String,
      required: [true, 'Scenario name is required'],
      trim: true,
      maxlength: 100
    },
    retirementAge: { type: Number, required: true, min: 25, max: 95 },
    lifeExpectancy: { type: Number, min: 40, max: 110, default: 85 },
    inflationRate: { type: Number, required: true, min: 0, max: 20 },
    preRetirementReturn: { type: Number, required: true, min: 0, max: 30 },
    postRetirementReturn: { type: Number, required: true, min: 0, max: 25 },
    existingSavings: { type: Number, min: 0, default: 0 },
    monthlyInvestment: { type: Number, min: 0, default: 0 },
    projectedCorpus: { type: Number, min: 0, default: 0 },
    requiredCorpus: { type: Number, min: 0, default: 0 },
    corpusGap: { type: Number, default: 0 }
  },
  {
    timestamps: { createdAt: true, updatedAt: true }
  }
);

RetirementScenarioSchema.index({ userId: 1, retirementPlanId: 1, createdAt: -1 });

module.exports =
  mongoose.models.RetirementScenario ||
  mongoose.model('RetirementScenario', RetirementScenarioSchema);
