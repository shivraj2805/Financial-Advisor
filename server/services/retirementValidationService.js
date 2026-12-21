/**
 * Canonical deterministic validation schemas & sanitizers for the Retirement Planner.
 */

const ASSET_TYPES = new Set([
  'mutual_funds',
  'epf',
  'ppf',
  'nps',
  'fixed_deposit',
  'savings',
  'other'
]);

const LIFESTYLE_PRESETS = new Set(['basic', 'comfortable', 'premium', 'custom']);
const TIMING_MODES = new Set(['beginning', 'end']);
const STEPUP_TYPES = new Set(['percentage', 'fixed']);

function parseStrictNumber(value) {
  if (
    value === '' ||
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'object'
  ) {
    return NaN;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

function createValidationError(message, fieldErrors = {}) {
  const err = new Error(message);
  err.statusCode = 400;
  err.fieldErrors = fieldErrors;
  return err;
}

function validateBoundedNumber(value, { min, max, integer = false, label }) {
  const num = parseStrictNumber(value);
  if (!Number.isFinite(num)) {
    return { valid: false, error: `${label} must be a valid number` };
  }
  if (integer && !Number.isInteger(num)) {
    return { valid: false, error: `${label} must be a whole number` };
  }
  if (num < min || num > max) {
    return { valid: false, error: `${label} must be between ${min} and ${max}` };
  }
  return { valid: true, value: num };
}

function sanitizeExistingAssets(rawAssets, fallbackExistingSavings = 0) {
  if (Array.isArray(rawAssets) && rawAssets.length > 0) {
    if (rawAssets.length > 50) {
      return { valid: false, error: 'At most 50 existing asset entries are supported' };
    }
    const sanitized = [];
    for (let i = 0; i < rawAssets.length; i += 1) {
      const item = rawAssets[i] || {};
      const assetType = ASSET_TYPES.has(item.assetType) ? item.assetType : 'other';
      const valCheck = validateBoundedNumber(item.currentValue ?? 0, {
        min: 0,
        max: 10000000000,
        label: `Asset #${i + 1} value`
      });
      if (!valCheck.valid) {
        return { valid: false, error: valCheck.error };
      }
      sanitized.push({
        assetType,
        label: typeof item.label === 'string' ? item.label.trim().slice(0, 80) : '',
        currentValue: valCheck.value
      });
    }
    return {
      valid: true,
      assets: sanitized,
      totalExistingAssets: sanitized.reduce((sum, a) => sum + a.currentValue, 0)
    };
  }

  const fallbackCheck = validateBoundedNumber(fallbackExistingSavings ?? 0, {
    min: 0,
    max: 10000000000,
    label: 'Existing retirement savings'
  });
  if (!fallbackCheck.valid) {
    return { valid: false, error: fallbackCheck.error };
  }

  return {
    valid: true,
    assets:
      fallbackCheck.value > 0
        ? [{ assetType: 'other', label: 'Existing Savings', currentValue: fallbackCheck.value }]
        : [],
    totalExistingAssets: fallbackCheck.value
  };
}

function sanitizeExpenseBreakdown(raw = {}) {
  const keys = [
    'housing',
    'healthcare',
    'food',
    'transportation',
    'travel',
    'familyResponsibilities',
    'insurance'
  ];
  const out = {};
  let total = 0;
  for (const key of keys) {
    const rawVal = raw?.[key] ?? 0;
    const check = validateBoundedNumber(rawVal, {
      min: 0,
      max: 10000000,
      label: `Expense (${key})`
    });
    if (!check.valid) return { valid: false, error: check.error };
    out[key] = check.value;
    total += check.value;
  }
  return { valid: true, breakdown: out, itemizedTotal: total };
}

function validateRetirementProfile(raw = {}) {
  const errors = {};

  const currentAge = validateBoundedNumber(raw.currentAge ?? 25, {
    min: 18,
    max: 85,
    integer: true,
    label: 'Current age'
  });
  if (!currentAge.valid) errors.currentAge = currentAge.error;

  const retirementAge = validateBoundedNumber(raw.retirementAge ?? 60, {
    min: 25,
    max: 95,
    integer: true,
    label: 'Retirement age'
  });
  if (!retirementAge.valid) errors.retirementAge = retirementAge.error;

  const lifeExpectancy = validateBoundedNumber(raw.lifeExpectancy ?? 85, {
    min: 40,
    max: 110,
    integer: true,
    label: 'Life expectancy'
  });
  if (!lifeExpectancy.valid) errors.lifeExpectancy = lifeExpectancy.error;

  if (currentAge.valid && retirementAge.valid && retirementAge.value <= currentAge.value) {
    errors.retirementAge = 'Retirement age must be greater than current age';
  }
  if (
    retirementAge.valid &&
    lifeExpectancy.valid &&
    lifeExpectancy.value <= retirementAge.value
  ) {
    errors.lifeExpectancy = 'Life expectancy must be greater than retirement age';
  }

  const currentMonthlyIncome = validateBoundedNumber(raw.currentMonthlyIncome ?? 0, {
    min: 0,
    max: 100000000,
    label: 'Current monthly income'
  });
  if (!currentMonthlyIncome.valid) errors.currentMonthlyIncome = currentMonthlyIncome.error;

  const currentMonthlyExpenses = validateBoundedNumber(raw.currentMonthlyExpenses ?? 40000, {
    min: 1000,
    max: 50000000,
    label: 'Current monthly expenses'
  });
  if (!currentMonthlyExpenses.valid) errors.currentMonthlyExpenses = currentMonthlyExpenses.error;

  const inflationRate = validateBoundedNumber(raw.inflationRate ?? raw.expectedInflation ?? 6, {
    min: 0,
    max: 20,
    label: 'Expected annual inflation (%)'
  });
  if (!inflationRate.valid) errors.inflationRate = inflationRate.error;

  const healthcareInflationRate = validateBoundedNumber(
    raw.healthcareInflationRate ?? raw.inflationRate ?? 8,
    {
      min: 0,
      max: 25,
      label: 'Healthcare inflation (%)'
    }
  );
  if (!healthcareInflationRate.valid) {
    errors.healthcareInflationRate = healthcareInflationRate.error;
  }

  const preRetirementReturn = validateBoundedNumber(raw.preRetirementReturn ?? 12, {
    min: 0,
    max: 30,
    label: 'Pre-retirement expected return (%)'
  });
  if (!preRetirementReturn.valid) errors.preRetirementReturn = preRetirementReturn.error;

  const postRetirementReturn = validateBoundedNumber(raw.postRetirementReturn ?? 8, {
    min: 0,
    max: 25,
    label: 'Post-retirement expected return (%)'
  });
  if (!postRetirementReturn.valid) errors.postRetirementReturn = postRetirementReturn.error;

  const lifestylePreset = LIFESTYLE_PRESETS.has(raw.lifestylePreset)
    ? raw.lifestylePreset
    : 'comfortable';

  const contributionTiming = raw.contributionTiming ?? 'beginning';
  if (!TIMING_MODES.has(contributionTiming)) {
    errors.contributionTiming = 'Contribution timing must be beginning or end';
  }

  const withdrawalTiming = raw.withdrawalTiming ?? 'beginning';
  if (!TIMING_MODES.has(withdrawalTiming)) {
    errors.withdrawalTiming = 'Withdrawal timing must be beginning or end';
  }

  const stepUpEnabled = Boolean(raw.stepUpEnabled);
  const stepUpType = raw.stepUpType ?? 'percentage';
  if (!STEPUP_TYPES.has(stepUpType)) {
    errors.stepUpType = 'Step-up type must be percentage or fixed';
  }
  const stepUpMax = stepUpType === 'fixed' ? 1000000 : 100;
  const stepUpValue = validateBoundedNumber(raw.stepUpValue ?? (stepUpEnabled ? 10 : 0), {
    min: 0,
    max: stepUpMax,
    label: stepUpType === 'fixed' ? 'Annual SIP step-up (₹)' : 'Annual SIP step-up (%)'
  });
  if (!stepUpValue.valid) errors.stepUpValue = stepUpValue.error;

  const currentMonthlySIPContribution = validateBoundedNumber(
    raw.currentMonthlySIPContribution ?? raw.monthlyInvestment ?? 0,
    {
      min: 0,
      max: 10000000,
      label: 'Current monthly SIP contribution'
    }
  );
  if (!currentMonthlySIPContribution.valid) {
    errors.currentMonthlySIPContribution = currentMonthlySIPContribution.error;
  }

  const assetsCheck = sanitizeExistingAssets(raw.existingAssets, raw.existingSavings ?? 0);
  if (!assetsCheck.valid) errors.existingAssets = assetsCheck.error;

  const breakdownCheck = sanitizeExpenseBreakdown(raw.expenseBreakdown || {});
  if (!breakdownCheck.valid) errors.expenseBreakdown = breakdownCheck.error;

  const messages = Object.values(errors);
  if (messages.length > 0) {
    return { valid: false, errors, message: messages[0], sanitized: null };
  }

  return {
    valid: true,
    errors: {},
    message: '',
    sanitized: {
      currentAge: currentAge.value,
      retirementAge: retirementAge.value,
      lifeExpectancy: lifeExpectancy.value,
      currentMonthlyIncome: currentMonthlyIncome.value,
      currentMonthlyExpenses: currentMonthlyExpenses.value,
      lifestylePreset,
      expenseBreakdown: breakdownCheck.breakdown,
      itemizedExpenseTotal: breakdownCheck.itemizedTotal,
      inflationRate: inflationRate.value,
      healthcareInflationRate: healthcareInflationRate.value,
      preRetirementReturn: preRetirementReturn.value,
      postRetirementReturn: postRetirementReturn.value,
      contributionTiming,
      withdrawalTiming,
      stepUpEnabled,
      stepUpType,
      stepUpValue: stepUpValue.value,
      currentMonthlySIPContribution: currentMonthlySIPContribution.value,
      existingAssets: assetsCheck.assets,
      totalExistingAssets: assetsCheck.totalExistingAssets
    }
  };
}

function validateWithdrawalInputs(raw = {}) {
  const errors = {};
  const startingCorpus = validateBoundedNumber(raw.startingCorpus, {
    min: 0,
    max: 100000000000,
    label: 'Starting retirement corpus'
  });
  if (!startingCorpus.valid) errors.startingCorpus = startingCorpus.error;

  const monthlyWithdrawal = validateBoundedNumber(raw.monthlyWithdrawal, {
    min: 0,
    max: 100000000,
    label: 'Monthly withdrawal'
  });
  if (!monthlyWithdrawal.valid) errors.monthlyWithdrawal = monthlyWithdrawal.error;

  const expectedReturn = validateBoundedNumber(raw.expectedReturn ?? raw.postRetirementReturn ?? 8, {
    min: 0,
    max: 25,
    label: 'Post-retirement expected return (%)'
  });
  if (!expectedReturn.valid) errors.expectedReturn = expectedReturn.error;

  const annualWithdrawalIncrease = validateBoundedNumber(
    raw.annualWithdrawalIncrease ?? raw.inflationRate ?? 6,
    {
      min: 0,
      max: 25,
      label: 'Annual withdrawal increase (%)'
    }
  );
  if (!annualWithdrawalIncrease.valid) {
    errors.annualWithdrawalIncrease = annualWithdrawalIncrease.error;
  }

  const inflationRate = validateBoundedNumber(raw.inflationRate ?? annualWithdrawalIncrease.value ?? 6, {
    min: 0,
    max: 20,
    label: 'Expected inflation (%)'
  });
  if (!inflationRate.valid) errors.inflationRate = inflationRate.error;

  const retirementDuration = validateBoundedNumber(raw.retirementDuration ?? 25, {
    min: 1,
    max: 70,
    integer: true,
    label: 'Retirement duration (years)'
  });
  if (!retirementDuration.valid) errors.retirementDuration = retirementDuration.error;

  const retirementAge = validateBoundedNumber(raw.retirementAge ?? 60, {
    min: 25,
    max: 95,
    integer: true,
    label: 'Retirement age'
  });
  if (!retirementAge.valid) errors.retirementAge = retirementAge.error;

  const withdrawalTiming = raw.withdrawalTiming ?? 'beginning';
  if (!TIMING_MODES.has(withdrawalTiming)) {
    errors.withdrawalTiming = 'Withdrawal timing must be beginning or end';
  }

  const messages = Object.values(errors);
  if (messages.length > 0) {
    return { valid: false, errors, message: messages[0], sanitized: null };
  }

  return {
    valid: true,
    errors: {},
    message: '',
    sanitized: {
      startingCorpus: startingCorpus.value,
      monthlyWithdrawal: monthlyWithdrawal.value,
      expectedReturn: expectedReturn.value,
      annualWithdrawalIncrease: annualWithdrawalIncrease.value,
      inflationRate: inflationRate.value,
      retirementDuration: retirementDuration.value,
      retirementAge: retirementAge.value,
      withdrawalTiming
    }
  };
}

module.exports = {
  ASSET_TYPES,
  LIFESTYLE_PRESETS,
  TIMING_MODES,
  parseStrictNumber,
  createValidationError,
  validateRetirementProfile,
  validateWithdrawalInputs
};
