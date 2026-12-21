/**
 * Canonical Validation Schema & Helpers for FinAdvise Financial Goal Planner.
 * Enforces identical bounds, enums, date checks, and numeric rules across controllers and UI.
 */

const GOAL_CATEGORIES = Object.freeze([
  'Buying a House',
  'Buying a Car',
  'Higher Education',
  'Marriage',
  'International Travel',
  'Emergency Fund',
  'Business Startup',
  'Retirement-related personal goals',
  'Custom Financial Goals'
]);

const GOAL_STRATEGIES = Object.freeze(['regular', 'stepup']);
const GOAL_STATUSES = Object.freeze(['active', 'completed', 'archived']);
const CONTRIBUTION_TIMINGS = Object.freeze(['beginning', 'end']);

const GOAL_VALIDATION_RULES = Object.freeze({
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
});

function createValidationError(message, fieldErrors = {}) {
  const err = new Error(message);
  err.statusCode = 400;
  err.fieldErrors = fieldErrors;
  return err;
}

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

/**
 * Resolves duration in months & fractional years from either targetDate or investmentDuration / durationYears.
 * Prevents invalid past dates, NaN, and durations outside [1 month, 50 years].
 */
function resolveDurationInputs(
  inputs = {},
  referenceNow = new Date(),
  { allowExpired = false } = {}
) {
  const now = referenceNow instanceof Date && !Number.isNaN(referenceNow.getTime())
    ? referenceNow
    : new Date();

  const rawTargetDate = inputs.targetDate;
  const rawDuration = inputs.durationYears ?? inputs.investmentDuration;

  const hasTargetDate =
    rawTargetDate !== undefined && rawTargetDate !== null && String(rawTargetDate).trim() !== '';
  const hasDuration =
    rawDuration !== undefined && rawDuration !== null && String(rawDuration).trim() !== '';

  if (hasTargetDate) {
    const parsedDate = new Date(rawTargetDate);
    if (Number.isNaN(parsedDate.getTime())) {
      return {
        valid: false,
        field: 'targetDate',
        error: 'Target completion date must be a valid date'
      };
    }

    const diffMs = parsedDate.getTime() - now.getTime();
    if (diffMs <= 0) {
      if (!allowExpired) {
        return {
          valid: false,
          field: 'targetDate',
          error: 'Target completion date must be in the future'
        };
      }
      return {
        valid: true,
        targetDate: parsedDate,
        durationYears: 0,
        totalMonths: 0,
        isExpired: true
      };
    }

    const exactYears = diffMs / (365.25 * 24 * 60 * 60 * 1000);
    const months = Math.max(1, Math.round(exactYears * 12));
    if (months > 600) {
      return {
        valid: false,
        field: 'targetDate',
        error: 'Target completion date cannot be more than 50 years in the future'
      };
    }

    const normalizedYears = Number((months / 12).toFixed(4));
    return {
      valid: true,
      targetDate: parsedDate,
      durationYears: normalizedYears,
      totalMonths: months,
      isExpired: false
    };
  }

  if (hasDuration) {
    const dCheck = validateNumberRange(rawDuration, GOAL_VALIDATION_RULES.durationYears);
    if (!dCheck.valid) {
      return { valid: false, field: 'durationYears', error: dCheck.error };
    }
    const totalMonths = Math.max(1, Math.round(dCheck.value * 12));
    if (totalMonths > 600) {
      return {
        valid: false,
        field: 'durationYears',
        error: 'Investment duration cannot exceed 50 years (600 months)'
      };
    }
    const computedDate = new Date(now.getTime());
    computedDate.setUTCMonth(computedDate.getUTCMonth() + totalMonths);
    return {
      valid: true,
      targetDate: computedDate,
      durationYears: Number((totalMonths / 12).toFixed(4)),
      totalMonths,
      isExpired: false
    };
  }

  return {
    valid: false,
    field: 'durationYears',
    error: 'Provide either a future target completion date or investment duration (years)'
  };
}

function validateFinancialGoalInputs(
  raw = {},
  { requireMeta = true, referenceDate, allowExpired = false } = {}
) {
  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      errors: { form: 'Goal payload must be an object' },
      message: 'Goal payload must be an object',
      sanitized: null
    };
  }

  const errors = {};

  const goalName = typeof raw.goalName === 'string' ? raw.goalName.trim() : '';
  if (requireMeta) {
    if (
      goalName.length < GOAL_VALIDATION_RULES.goalName.minLen ||
      goalName.length > GOAL_VALIDATION_RULES.goalName.maxLen
    ) {
      errors.goalName = `Goal name must be between ${GOAL_VALIDATION_RULES.goalName.minLen} and ${GOAL_VALIDATION_RULES.goalName.maxLen} characters`;
    }
  } else if (goalName && goalName.length > GOAL_VALIDATION_RULES.goalName.maxLen) {
    errors.goalName = `Goal name cannot exceed ${GOAL_VALIDATION_RULES.goalName.maxLen} characters`;
  }

  const category = raw.category || 'Custom Financial Goals';
  if (!GOAL_CATEGORIES.includes(category)) {
    errors.category = `Goal category must be one of the supported categories`;
  }

  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  if (description.length > GOAL_VALIDATION_RULES.description.maxLen) {
    errors.description = `Goal description cannot exceed ${GOAL_VALIDATION_RULES.description.maxLen} characters`;
  }

  const costRes = validateNumberRange(raw.currentCost, GOAL_VALIDATION_RULES.currentCost);
  if (!costRes.valid) errors.currentCost = costRes.error;

  const savingsRes = validateNumberRange(
    raw.currentSavings ?? 0,
    GOAL_VALIDATION_RULES.currentSavings
  );
  if (!savingsRes.valid) errors.currentSavings = savingsRes.error;

  const existingInvRes = validateNumberRange(
    raw.existingInvestmentAmount ?? 0,
    GOAL_VALIDATION_RULES.existingInvestmentAmount
  );
  if (!existingInvRes.valid) errors.existingInvestmentAmount = existingInvRes.error;

  const durationRes = resolveDurationInputs(raw, referenceDate, { allowExpired });
  if (!durationRes.valid) {
    errors[durationRes.field] = durationRes.error;
  }

  const inflationRes = validateNumberRange(
    raw.expectedInflation ?? 6,
    GOAL_VALIDATION_RULES.expectedInflation
  );
  if (!inflationRes.valid) errors.expectedInflation = inflationRes.error;

  const returnRes = validateNumberRange(
    raw.expectedReturn ?? 12,
    GOAL_VALIDATION_RULES.expectedReturn
  );
  if (!returnRes.valid) errors.expectedReturn = returnRes.error;

  const budgetRes = validateNumberRange(
    raw.monthlyBudget ?? 0,
    GOAL_VALIDATION_RULES.monthlyBudget
  );
  if (!budgetRes.valid) errors.monthlyBudget = budgetRes.error;

  const strategy = raw.strategy || 'regular';
  if (!GOAL_STRATEGIES.includes(strategy)) {
    errors.strategy = `Investment strategy must be one of: ${GOAL_STRATEGIES.join(', ')}`;
  }

  const stepUpRaw = strategy === 'stepup' ? (raw.stepUpPercentage ?? 10) : (raw.stepUpPercentage ?? 0);
  const stepUpRes = validateNumberRange(stepUpRaw, GOAL_VALIDATION_RULES.stepUpPercentage);
  if (!stepUpRes.valid) errors.stepUpPercentage = stepUpRes.error;

  const contributionTiming = raw.contributionTiming || 'beginning';
  if (!CONTRIBUTION_TIMINGS.includes(contributionTiming)) {
    errors.contributionTiming = `Contribution timing must be one of: ${CONTRIBUTION_TIMINGS.join(', ')}`;
  }

  const status = raw.status || 'active';
  if (!GOAL_STATUSES.includes(status)) {
    errors.status = `Status must be one of: ${GOAL_STATUSES.join(', ')}`;
  }

  const messages = Object.values(errors);
  return {
    valid: messages.length === 0,
    errors,
    message: messages[0] || '',
    sanitized:
      messages.length === 0
        ? {
            goalName: goalName || 'Illustrative Financial Goal',
            category,
            description,
            currentCost: costRes.value,
            currentSavings: savingsRes.value,
            existingInvestmentAmount: existingInvRes.value,
            targetDate: durationRes.targetDate,
            durationYears: durationRes.durationYears,
            totalMonths: durationRes.totalMonths,
            isExpired: Boolean(durationRes.isExpired),
            expectedInflation: inflationRes.value,
            expectedReturn: returnRes.value,
            monthlyBudget: budgetRes.value,
            strategy,
            stepUpPercentage: strategy === 'stepup' ? stepUpRes.value : 0,
            contributionTiming,
            status
          }
        : null
  };
}

function validateGoalScenariosInput(scenarios = []) {
  if (!Array.isArray(scenarios) || scenarios.length === 0) {
    return {
      valid: false,
      error: 'At least 1 scenario is required for comparison',
      sanitized: null
    };
  }
  if (scenarios.length > 6) {
    return {
      valid: false,
      error: 'You can compare up to 6 scenarios at once',
      sanitized: null
    };
  }

  const sanitized = [];
  for (let i = 0; i < scenarios.length; i += 1) {
    const s = scenarios[i] || {};
    const label =
      typeof s.label === 'string' && s.label.trim()
        ? s.label.trim().slice(0, 60)
        : `Scenario ${i + 1}`;

    const retRes = validateNumberRange(s.expectedReturn, GOAL_VALIDATION_RULES.expectedReturn);
    if (!retRes.valid) {
      return { valid: false, error: `${label}: ${retRes.error}`, sanitized: null };
    }

    const infRes =
      s.expectedInflation !== undefined
        ? validateNumberRange(s.expectedInflation, GOAL_VALIDATION_RULES.expectedInflation)
        : { valid: true, value: undefined };
    if (!infRes.valid) {
      return { valid: false, error: `${label}: ${infRes.error}`, sanitized: null };
    }

    const stepRes =
      s.stepUpPercentage !== undefined
        ? validateNumberRange(s.stepUpPercentage, GOAL_VALIDATION_RULES.stepUpPercentage)
        : { valid: true, value: undefined };
    if (!stepRes.valid) {
      return { valid: false, error: `${label}: ${stepRes.error}`, sanitized: null };
    }

    const budgetRes =
      s.monthlyBudget !== undefined
        ? validateNumberRange(s.monthlyBudget, GOAL_VALIDATION_RULES.monthlyBudget)
        : { valid: true, value: undefined };
    if (!budgetRes.valid) {
      return { valid: false, error: `${label}: ${budgetRes.error}`, sanitized: null };
    }

    sanitized.push({
      id: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 40) : `scenario-${i + 1}`,
      label,
      expectedReturn: retRes.value,
      expectedInflation: infRes.value,
      stepUpPercentage: stepRes.value,
      monthlyBudget: budgetRes.value
    });
  }

  return { valid: true, error: '', sanitized };
}

function validateProgressUpdateInput(raw = {}) {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Progress update payload must be an object', sanitized: null };
  }

  const errors = {};
  const hasAddedContribution =
    raw.addedContribution !== undefined && raw.addedContribution !== null && raw.addedContribution !== '';
  const hasCurrentSavings =
    raw.currentSavings !== undefined && raw.currentSavings !== null && raw.currentSavings !== '';
  const hasExistingInv =
    raw.existingInvestmentAmount !== undefined &&
    raw.existingInvestmentAmount !== null &&
    raw.existingInvestmentAmount !== '';

  if (!hasAddedContribution && !hasCurrentSavings && !hasExistingInv && !raw.status) {
    return {
      valid: false,
      error: 'Provide addedContribution, currentSavings, existingInvestmentAmount, or status to update',
      sanitized: null
    };
  }

  if (hasAddedContribution && hasCurrentSavings) {
    return {
      valid: false,
      errors: {
        addedContribution:
          'Cannot combine addedContribution and absolute currentSavings in the same request'
      },
      error: 'Cannot combine addedContribution and absolute currentSavings in the same request',
      sanitized: null
    };
  }

  let addedContribution;
  if (hasAddedContribution) {
    const num = parseStrictNumber(raw.addedContribution);
    if (!Number.isFinite(num) || num <= 0 || num > 10000000000) {
      errors.addedContribution =
        'Added contribution must be greater than 0 and at most 10000000000';
    } else {
      addedContribution = num;
    }
  }

  let currentSavings;
  if (hasCurrentSavings) {
    const res = validateNumberRange(raw.currentSavings, GOAL_VALIDATION_RULES.currentSavings);
    if (!res.valid) errors.currentSavings = res.error;
    else currentSavings = res.value;
  }

  let existingInvestmentAmount;
  if (hasExistingInv) {
    const res = validateNumberRange(
      raw.existingInvestmentAmount,
      GOAL_VALIDATION_RULES.existingInvestmentAmount
    );
    if (!res.valid) errors.existingInvestmentAmount = res.error;
    else existingInvestmentAmount = res.value;
  }

  if (raw.status !== undefined && !GOAL_STATUSES.includes(raw.status)) {
    errors.status = `Status must be one of: ${GOAL_STATUSES.join(', ')}`;
  }

  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 200) : '';
  const clientRequestId =
    typeof raw.clientRequestId === 'string' && raw.clientRequestId.trim()
      ? raw.clientRequestId.trim().slice(0, 100)
      : null;
  const messages = Object.values(errors);

  return {
    valid: messages.length === 0,
    errors,
    error: messages[0] || '',
    sanitized:
      messages.length === 0
        ? {
            addedContribution,
            currentSavings,
            existingInvestmentAmount,
            status: raw.status,
            note,
            clientRequestId
          }
        : null
  };
}

module.exports = {
  GOAL_CATEGORIES,
  GOAL_STRATEGIES,
  GOAL_STATUSES,
  CONTRIBUTION_TIMINGS,
  GOAL_VALIDATION_RULES,
  createValidationError,
  parseStrictNumber,
  resolveDurationInputs,
  validateFinancialGoalInputs,
  validateGoalScenariosInput,
  validateProgressUpdateInput
};
