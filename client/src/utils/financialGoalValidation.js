/**
 * Frontend Validation Schema & Helpers for Financial Goal Planner.
 * Mirrors server/services/financialGoalValidationService.js identically.
 */

export const GOAL_CATEGORIES = [
  'Buying a House',
  'Buying a Car',
  'Higher Education',
  'Marriage',
  'International Travel',
  'Emergency Fund',
  'Business Startup',
  'Retirement-related personal goals',
  'Custom Financial Goals'
];

export const GOAL_STRATEGIES = ['regular', 'stepup'];
export const GOAL_STATUSES = ['active', 'completed', 'archived'];
export const CONTRIBUTION_TIMINGS = ['beginning', 'end'];

export const GOAL_VALIDATION_RULES = {
  goalName: { minLen: 2, maxLen: 100 },
  description: { maxLen: 500 },
  currentCost: { min: 100, max: 10000000000, label: 'Current estimated cost' },
  currentSavings: { min: 0, max: 10000000000, label: 'Current savings allocated' },
  existingInvestmentAmount: { min: 0, max: 10000000000, label: 'Existing investment amount' },
  durationYears: { min: 1 / 12, max: 50, label: 'Investment duration (years)' },
  expectedInflation: { min: 0, max: 30, label: 'Expected annual inflation (%)' },
  expectedReturn: { min: 0, max: 50, label: 'Expected annual return (%)' },
  monthlyBudget: { min: 0, max: 10000000, label: 'Monthly investment budget' },
  stepUpPercentage: { min: 0, max: 100, label: 'Annual SIP step-up (%)' }
};

function parseStrictNumber(value) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') {
    return NaN;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

function validateNumberRange(value, rule) {
  const num = parseStrictNumber(value);
  if (!Number.isFinite(num)) {
    return { valid: false, error: `${rule.label} must be a valid number` };
  }
  if (num < rule.min || num > rule.max) {
    return {
      valid: false,
      error: `${rule.label} must be between ${rule.min} and ${rule.max}`
    };
  }
  return { valid: true, value: num };
}

export function validateGoalForm(raw = {}, { horizonMode = 'duration' } = {}) {
  const errors = {};

  const goalName = typeof raw.goalName === 'string' ? raw.goalName.trim() : '';
  if (
    goalName.length < GOAL_VALIDATION_RULES.goalName.minLen ||
    goalName.length > GOAL_VALIDATION_RULES.goalName.maxLen
  ) {
    errors.goalName = `Goal name must be between ${GOAL_VALIDATION_RULES.goalName.minLen} and ${GOAL_VALIDATION_RULES.goalName.maxLen} characters`;
  }

  const category = raw.category || 'Custom Financial Goals';
  if (!GOAL_CATEGORIES.includes(category)) {
    errors.category = 'Select a valid goal category';
  }

  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  if (description.length > GOAL_VALIDATION_RULES.description.maxLen) {
    errors.description = `Goal description cannot exceed ${GOAL_VALIDATION_RULES.description.maxLen} characters`;
  }

  const costRes = validateNumberRange(raw.currentCost, GOAL_VALIDATION_RULES.currentCost);
  if (!costRes.valid) errors.currentCost = costRes.error;

  const savingsRes = validateNumberRange(
    raw.currentSavings === '' ? 0 : raw.currentSavings ?? 0,
    GOAL_VALIDATION_RULES.currentSavings
  );
  if (!savingsRes.valid) errors.currentSavings = savingsRes.error;

  const existingInvRes = validateNumberRange(
    raw.existingInvestmentAmount === '' ? 0 : raw.existingInvestmentAmount ?? 0,
    GOAL_VALIDATION_RULES.existingInvestmentAmount
  );
  if (!existingInvRes.valid) errors.existingInvestmentAmount = existingInvRes.error;

  let resolvedDurationYears;
  let resolvedTargetDate;

  if (horizonMode === 'date') {
    const rawDate = raw.targetDate;
    if (!rawDate) {
      errors.targetDate = 'Target completion date is required';
    } else {
      const parsed = new Date(rawDate);
      const now = new Date();
      if (Number.isNaN(parsed.getTime())) {
        errors.targetDate = 'Target completion date must be valid';
      } else if (parsed.getTime() <= now.getTime()) {
        errors.targetDate = 'Target completion date must be in the future';
      } else {
        const diffYears = (parsed.getTime() - now.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
        if (diffYears > 50) {
          errors.targetDate = 'Target completion date cannot exceed 50 years in the future';
        } else {
          resolvedTargetDate = rawDate;
        }
      }
    }
  } else {
    const durRes = validateNumberRange(raw.durationYears, GOAL_VALIDATION_RULES.durationYears);
    if (!durRes.valid) {
      errors.durationYears = durRes.error;
    } else {
      resolvedDurationYears = durRes.value;
    }
  }

  const infRes = validateNumberRange(
    raw.expectedInflation === '' ? 6 : raw.expectedInflation,
    GOAL_VALIDATION_RULES.expectedInflation
  );
  if (!infRes.valid) errors.expectedInflation = infRes.error;

  const retRes = validateNumberRange(
    raw.expectedReturn === '' ? 12 : raw.expectedReturn,
    GOAL_VALIDATION_RULES.expectedReturn
  );
  if (!retRes.valid) errors.expectedReturn = retRes.error;

  const budRes = validateNumberRange(
    raw.monthlyBudget === '' ? 0 : raw.monthlyBudget ?? 0,
    GOAL_VALIDATION_RULES.monthlyBudget
  );
  if (!budRes.valid) errors.monthlyBudget = budRes.error;

  const strategy = raw.strategy || 'regular';
  if (!GOAL_STRATEGIES.includes(strategy)) {
    errors.strategy = 'Select either Regular or Step-Up SIP strategy';
  }

  const stepVal =
    strategy === 'stepup'
      ? raw.stepUpPercentage === ''
        ? 10
        : raw.stepUpPercentage ?? 10
      : 0;
  const stepRes = validateNumberRange(stepVal, GOAL_VALIDATION_RULES.stepUpPercentage);
  if (!stepRes.valid) errors.stepUpPercentage = stepRes.error;

  const timing = raw.contributionTiming || 'beginning';
  if (!CONTRIBUTION_TIMINGS.includes(timing)) {
    errors.contributionTiming = 'Invalid contribution timing';
  }

  const messages = Object.values(errors);
  return {
    valid: messages.length === 0,
    errors,
    message: messages[0] || '',
    sanitized:
      messages.length === 0
        ? {
            goalName,
            category,
            description,
            currentCost: costRes.value,
            currentSavings: savingsRes.value,
            existingInvestmentAmount: existingInvRes.value,
            ...(horizonMode === 'date'
              ? { targetDate: resolvedTargetDate }
              : { durationYears: resolvedDurationYears }),
            expectedInflation: infRes.value,
            expectedReturn: retRes.value,
            monthlyBudget: budRes.value,
            strategy,
            stepUpPercentage: strategy === 'stepup' ? stepRes.value : 0,
            contributionTiming: timing
          }
        : null
  };
}
