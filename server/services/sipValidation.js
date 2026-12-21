/**
 * Canonical SIP Planner Validation Schema & Validators (Backend).
 * Must remain strictly identical to client/src/utils/sipValidation.js.
 */

const SIP_VALIDATION_RULES = Object.freeze({
  monthlyInvestment: { min: 0, max: 10000000, label: 'Monthly investment' },
  initialMonthlyInvestment: { min: 0, max: 10000000, label: 'Initial monthly investment' },
  years: { min: 1, max: 50, integer: true, label: 'Investment duration (years)' },
  annualReturn: { min: 0, max: 50, label: 'Expected annual return (%)' },
  stepUpPercentage: { min: 0, max: 100, label: 'Annual step-up (%)' },
  stepUpFixed: { min: 0, max: 1000000, label: 'Annual step-up amount (₹)' },
  targetCorpus: { min: 1, max: 10000000000, label: 'Target corpus' },
  existingSavings: { min: 0, max: 10000000000, label: 'Existing savings' },
  currentGoalCost: { min: 1, max: 10000000000, label: 'Current goal cost' },
  expectedInflation: { min: 0, max: 30, label: 'Expected inflation (%)' },
  contributionTiming: ['beginning', 'end'],
  stepUpType: ['percentage', 'fixed'],
  planTypes: ['regular', 'stepup', 'target', 'inflation']
});

function parseStrictNumber(value) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') {
    return NaN;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

function validateNumericField(value, rule) {
  const num = parseStrictNumber(value);
  if (!Number.isFinite(num)) {
    return { valid: false, error: `${rule.label} must be a valid number` };
  }
  if (rule.integer && !Number.isInteger(num)) {
    return { valid: false, error: `${rule.label} must be a whole number` };
  }
  if (num < rule.min || num > rule.max) {
    return {
      valid: false,
      error: `${rule.label} must be between ${rule.min} and ${rule.max}`
    };
  }
  return { valid: true, value: num };
}

function validateTiming(timing = 'beginning') {
  if (!SIP_VALIDATION_RULES.contributionTiming.includes(timing)) {
    return {
      valid: false,
      error: `Contribution timing must be one of: ${SIP_VALIDATION_RULES.contributionTiming.join(', ')}`
    };
  }
  return { valid: true, value: timing };
}

function validateRegularInputs(inputs = {}) {
  const errors = {};
  const m = validateNumericField(inputs.monthlyInvestment, SIP_VALIDATION_RULES.monthlyInvestment);
  if (!m.valid) errors.monthlyInvestment = m.error;

  const r = validateNumericField(inputs.annualReturn, SIP_VALIDATION_RULES.annualReturn);
  if (!r.valid) errors.annualReturn = r.error;

  const y = validateNumericField(inputs.years, SIP_VALIDATION_RULES.years);
  if (!y.valid) errors.years = y.error;

  const t = validateTiming(inputs.contributionTiming ?? 'beginning');
  if (!t.valid) errors.contributionTiming = t.error;

  const errorMessages = Object.values(errors);
  return {
    valid: errorMessages.length === 0,
    errors,
    message: errorMessages[0] || '',
    sanitized:
      errorMessages.length === 0
        ? {
            monthlyInvestment: m.value,
            annualReturn: r.value,
            years: y.value,
            contributionTiming: t.value
          }
        : null
  };
}

function validateStepUpInputs(inputs = {}) {
  const errors = {};
  const p0Input =
    inputs.initialMonthlyInvestment !== undefined
      ? inputs.initialMonthlyInvestment
      : inputs.monthlyInvestment;

  const p0 = validateNumericField(p0Input, SIP_VALIDATION_RULES.initialMonthlyInvestment);
  if (!p0.valid) errors.initialMonthlyInvestment = p0.error;

  const r = validateNumericField(inputs.annualReturn, SIP_VALIDATION_RULES.annualReturn);
  if (!r.valid) errors.annualReturn = r.error;

  const y = validateNumericField(inputs.years, SIP_VALIDATION_RULES.years);
  if (!y.valid) errors.years = y.error;

  const stepUpType = inputs.stepUpType ?? 'percentage';
  if (!SIP_VALIDATION_RULES.stepUpType.includes(stepUpType)) {
    errors.stepUpType = `Step-up type must be one of: ${SIP_VALIDATION_RULES.stepUpType.join(', ')}`;
  }

  const stepRule =
    stepUpType === 'fixed'
      ? SIP_VALIDATION_RULES.stepUpFixed
      : SIP_VALIDATION_RULES.stepUpPercentage;
  const stepVal = validateNumericField(inputs.stepUpValue ?? 0, stepRule);
  if (!stepVal.valid) errors.stepUpValue = stepVal.error;

  const t = validateTiming(inputs.contributionTiming ?? 'beginning');
  if (!t.valid) errors.contributionTiming = t.error;

  const errorMessages = Object.values(errors);
  return {
    valid: errorMessages.length === 0,
    errors,
    message: errorMessages[0] || '',
    sanitized:
      errorMessages.length === 0
        ? {
            initialMonthlyInvestment: p0.value,
            annualReturn: r.value,
            years: y.value,
            stepUpType,
            stepUpValue: stepVal.value,
            contributionTiming: t.value
          }
        : null
  };
}

function validateTargetInputs(inputs = {}) {
  const errors = {};
  const tc = validateNumericField(inputs.targetCorpus, SIP_VALIDATION_RULES.targetCorpus);
  if (!tc.valid) errors.targetCorpus = tc.error;

  const y = validateNumericField(inputs.years, SIP_VALIDATION_RULES.years);
  if (!y.valid) errors.years = y.error;

  const r = validateNumericField(inputs.annualReturn, SIP_VALIDATION_RULES.annualReturn);
  if (!r.valid) errors.annualReturn = r.error;

  const s = validateNumericField(inputs.existingSavings ?? 0, SIP_VALIDATION_RULES.existingSavings);
  if (!s.valid) errors.existingSavings = s.error;

  const t = validateTiming(inputs.contributionTiming ?? 'beginning');
  if (!t.valid) errors.contributionTiming = t.error;

  const errorMessages = Object.values(errors);
  return {
    valid: errorMessages.length === 0,
    errors,
    message: errorMessages[0] || '',
    sanitized:
      errorMessages.length === 0
        ? {
            targetCorpus: tc.value,
            years: y.value,
            annualReturn: r.value,
            existingSavings: s.value,
            contributionTiming: t.value
          }
        : null
  };
}

function validateInflationInputs(inputs = {}) {
  const errors = {};
  const cost = validateNumericField(inputs.currentGoalCost, SIP_VALIDATION_RULES.currentGoalCost);
  if (!cost.valid) errors.currentGoalCost = cost.error;

  const inf = validateNumericField(inputs.expectedInflation, SIP_VALIDATION_RULES.expectedInflation);
  if (!inf.valid) errors.expectedInflation = inf.error;

  const y = validateNumericField(inputs.years, SIP_VALIDATION_RULES.years);
  if (!y.valid) errors.years = y.error;

  const r = validateNumericField(inputs.expectedReturn, SIP_VALIDATION_RULES.annualReturn);
  if (!r.valid) errors.expectedReturn = r.error;

  const s = validateNumericField(inputs.existingSavings ?? 0, SIP_VALIDATION_RULES.existingSavings);
  if (!s.valid) errors.existingSavings = s.error;

  const t = validateTiming(inputs.contributionTiming ?? 'beginning');
  if (!t.valid) errors.contributionTiming = t.error;

  const errorMessages = Object.values(errors);
  return {
    valid: errorMessages.length === 0,
    errors,
    message: errorMessages[0] || '',
    sanitized:
      errorMessages.length === 0
        ? {
            currentGoalCost: cost.value,
            expectedInflation: inf.value,
            years: y.value,
            expectedReturn: r.value,
            existingSavings: s.value,
            contributionTiming: t.value
          }
        : null
  };
}

function validateScenarioInputs(scenario = {}) {
  const stepUpVal = parseStrictNumber(scenario.stepUpValue ?? 0);
  const hasStepUpField = scenario.stepUpValue !== undefined && scenario.stepUpValue !== '' && stepUpVal !== 0;

  if (hasStepUpField || Number.isNaN(stepUpVal)) {
    return validateStepUpInputs({
      initialMonthlyInvestment:
        scenario.monthlyInvestment ?? scenario.initialMonthlyInvestment,
      annualReturn: scenario.annualReturn ?? scenario.expectedReturn,
      years: scenario.years ?? scenario.period,
      stepUpType:
        scenario.stepUpType && scenario.stepUpType !== 'none'
          ? scenario.stepUpType
          : 'percentage',
      stepUpValue: scenario.stepUpValue ?? 0,
      contributionTiming: scenario.contributionTiming ?? 'beginning'
    });
  }

  return validateRegularInputs({
    monthlyInvestment:
      scenario.monthlyInvestment ?? scenario.initialMonthlyInvestment,
    annualReturn: scenario.annualReturn ?? scenario.expectedReturn,
    years: scenario.years ?? scenario.period,
    contributionTiming: scenario.contributionTiming ?? 'beginning'
  });
}

function validatePlanPayload(planType = 'regular', inputs = {}) {
  if (!SIP_VALIDATION_RULES.planTypes.includes(planType)) {
    return {
      valid: false,
      errors: { planType: `Unsupported planType: ${planType}` },
      message: `Unsupported planType: ${planType}`,
      sanitized: null
    };
  }
  switch (planType) {
    case 'regular':
      return validateRegularInputs(inputs);
    case 'stepup':
      return validateStepUpInputs(inputs);
    case 'target':
      return validateTargetInputs(inputs);
    case 'inflation':
      return validateInflationInputs(inputs);
    default:
      return {
        valid: false,
        errors: { planType: `Unsupported planType: ${planType}` },
        message: `Unsupported planType: ${planType}`,
        sanitized: null
      };
  }
}

module.exports = {
  SIP_VALIDATION_RULES,
  parseStrictNumber,
  validateNumericField,
  validateTiming,
  validateRegularInputs,
  validateStepUpInputs,
  validateTargetInputs,
  validateInflationInputs,
  validateScenarioInputs,
  validatePlanPayload
};
