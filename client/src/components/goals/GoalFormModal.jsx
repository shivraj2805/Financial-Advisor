import React, { useState, useEffect } from 'react';
import { X, AlertCircle, Save, Calculator } from 'lucide-react';
import {
  GOAL_CATEGORIES,
  validateGoalForm
} from '../../utils/financialGoalValidation';
import { FinancialFormSection, FinancialTooltip } from '../ui';

const DEFAULT_FORM = {
  goalName: '',
  category: 'Buying a House',
  description: '',
  currentCost: '',
  currentSavings: '0',
  existingInvestmentAmount: '0',
  durationYears: '5',
  targetDate: '',
  expectedInflation: '6',
  expectedReturn: '12',
  monthlyBudget: '',
  strategy: 'regular',
  stepUpPercentage: '10',
  contributionTiming: 'beginning'
};

const GoalFormModal = ({
  isOpen,
  editingGoal,
  submitting,
  isAuthenticated,
  onClose,
  onSubmit
}) => {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [horizonMode, setHorizonMode] = useState('duration');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (editingGoal) {
      const isoDate = editingGoal.targetDate
        ? new Date(editingGoal.targetDate).toISOString().slice(0, 10)
        : '';
      setForm({
        goalName: editingGoal.goalName || '',
        category: editingGoal.category || 'Custom Financial Goals',
        description: editingGoal.description || '',
        currentCost: String(editingGoal.currentCost ?? ''),
        currentSavings: String(editingGoal.currentSavings ?? 0),
        existingInvestmentAmount: String(editingGoal.existingInvestmentAmount ?? 0),
        durationYears: String(editingGoal.durationYears ?? 5),
        targetDate: isoDate,
        expectedInflation: String(editingGoal.expectedInflation ?? 6),
        expectedReturn: String(editingGoal.expectedReturn ?? 12),
        monthlyBudget: String(editingGoal.monthlyBudget ?? 0),
        strategy: editingGoal.strategy || 'regular',
        stepUpPercentage: String(editingGoal.stepUpPercentage ?? 10),
        contributionTiming: editingGoal.contributionTiming || 'beginning'
      });
      setHorizonMode('duration');
    } else {
      setForm(DEFAULT_FORM);
      setHorizonMode('duration');
    }
    setFieldErrors({});
    setFormError('');
  }, [editingGoal, isOpen]);

  if (!isOpen) return null;

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validation = validateGoalForm(form, { horizonMode });
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setFormError(validation.message);
      return;
    }
    setFieldErrors({});
    setFormError('');
    await onSubmit(validation.sanitized);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-modal-title"
    >
      <div className="bg-slate-50 rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-hidden flex flex-col border border-slate-200">
        <div className="bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between shrink-0">
          <div>
            <h3 id="goal-modal-title" className="text-lg font-bold text-slate-900">
              {editingGoal
                ? `Edit Goal: ${editingGoal.goalName}`
                : isAuthenticated
                  ? 'Create New Financial Goal'
                  : 'Calculate Financial Goal (Guest Mode)'}
            </h3>
            <p className="text-xs text-slate-500">
              Structured 6-step setup — all targets and SIP figures are computed deterministically by the backend.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close goal form"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs sm:text-sm font-medium"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* 1. Goal Information */}
          <FinancialFormSection
            stepNumber={1}
            title="Goal Information"
            description="Name, category, and optional personal notes."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="goal-name-input" className="block text-xs font-semibold text-slate-700 mb-1">
                  Goal Name *
                </label>
                <input
                  id="goal-name-input"
                  type="text"
                  maxLength={100}
                  placeholder="e.g. Home Downpayment"
                  value={form.goalName}
                  onChange={(e) => updateField('goalName', e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm bg-white ${
                    fieldErrors.goalName ? 'border-red-400 bg-red-50' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.goalName && (
                  <p className="text-[11px] text-red-600 mt-1">{fieldErrors.goalName}</p>
                )}
              </div>

              <div>
                <label htmlFor="goal-category-select" className="block text-xs font-semibold text-slate-700 mb-1">
                  Goal Category *
                </label>
                <select
                  id="goal-category-select"
                  value={form.category}
                  onChange={(e) => updateField('category', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  {GOAL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="goal-description" className="block text-xs font-semibold text-slate-700 mb-1">
                Goal Notes / Description (Optional)
              </label>
              <textarea
                id="goal-description"
                rows={2}
                maxLength={500}
                placeholder="Any milestones, priority notes, or funding plan..."
                value={form.description}
                onChange={(e) => updateField('description', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              />
            </div>
          </FinancialFormSection>

          {/* 2 & 3: Financial Target + Timeline */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FinancialFormSection
              stepNumber={2}
              title="Financial Target"
              description="Estimated cost if purchased in today's rupees."
            >
              <div>
                <label htmlFor="goal-current-cost" className="block text-xs font-semibold text-slate-700 mb-1">
                  Current Estimated Cost (₹) *
                </label>
                <input
                  id="goal-current-cost"
                  type="number"
                  min="100"
                  step="any"
                  placeholder="e.g. 1500000"
                  value={form.currentCost}
                  onChange={(e) => updateField('currentCost', e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold bg-white ${
                    fieldErrors.currentCost ? 'border-red-400 bg-red-50' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.currentCost && (
                  <p className="text-[11px] text-red-600 mt-1">{fieldErrors.currentCost}</p>
                )}
              </div>
            </FinancialFormSection>

            <FinancialFormSection
              stepNumber={3}
              title="Timeline"
              description="Specify years or an exact completion date."
            >
              <div className="space-y-2">
                <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setHorizonMode('duration')}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      horizonMode === 'duration' ? 'bg-emerald-700 text-white' : 'text-slate-700'
                    }`}
                  >
                    Duration (Years)
                  </button>
                  <button
                    type="button"
                    onClick={() => setHorizonMode('date')}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      horizonMode === 'date' ? 'bg-emerald-700 text-white' : 'text-slate-700'
                    }`}
                  >
                    Target Date
                  </button>
                </div>

                {horizonMode === 'duration' ? (
                  <div>
                    <label htmlFor="goal-duration-years" className="block text-xs font-semibold text-slate-700 mb-1">
                      Investment Duration (Years) *
                    </label>
                    <input
                      id="goal-duration-years"
                      type="number"
                      min="0.08"
                      max="50"
                      step="any"
                      value={form.durationYears}
                      onChange={(e) => updateField('durationYears', e.target.value)}
                      className={`w-full px-3 py-2 border rounded-lg text-sm bg-white ${
                        fieldErrors.durationYears ? 'border-red-400 bg-red-50' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.durationYears && (
                      <p className="text-[11px] text-red-600 mt-1">{fieldErrors.durationYears}</p>
                    )}
                  </div>
                ) : (
                  <div>
                    <label htmlFor="goal-target-date" className="block text-xs font-semibold text-slate-700 mb-1">
                      Target Completion Date *
                    </label>
                    <input
                      id="goal-target-date"
                      type="date"
                      value={form.targetDate}
                      onChange={(e) => updateField('targetDate', e.target.value)}
                      className={`w-full px-3 py-2 border rounded-lg text-sm bg-white ${
                        fieldErrors.targetDate ? 'border-red-400 bg-red-50' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.targetDate && (
                      <p className="text-[11px] text-red-600 mt-1">{fieldErrors.targetDate}</p>
                    )}
                  </div>
                )}
              </div>
            </FinancialFormSection>
          </div>

          {/* 4 & 5: Existing Capital + Monthly Budget */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FinancialFormSection
              stepNumber={4}
              title="Existing Savings & Investments"
              description="Counted once as your starting capital."
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="goal-current-savings" className="block text-xs font-semibold text-slate-700 mb-1">
                    Current Savings (₹)
                  </label>
                  <input
                    id="goal-current-savings"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={form.currentSavings}
                    onChange={(e) => updateField('currentSavings', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-lg text-sm bg-white ${
                      fieldErrors.currentSavings ? 'border-red-400 bg-red-50' : 'border-slate-300'
                    }`}
                  />
                  {fieldErrors.currentSavings && (
                    <p className="text-[11px] text-red-600 mt-1">{fieldErrors.currentSavings}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="goal-existing-investment" className="block text-xs font-semibold text-slate-700 mb-1">
                    Existing Investments (₹)
                  </label>
                  <input
                    id="goal-existing-investment"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={form.existingInvestmentAmount}
                    onChange={(e) => updateField('existingInvestmentAmount', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-lg text-sm bg-white ${
                      fieldErrors.existingInvestmentAmount
                        ? 'border-red-400 bg-red-50'
                        : 'border-slate-300'
                    }`}
                  />
                  {fieldErrors.existingInvestmentAmount && (
                    <p className="text-[11px] text-red-600 mt-1">
                      {fieldErrors.existingInvestmentAmount}
                    </p>
                  )}
                </div>
              </div>
            </FinancialFormSection>

            <FinancialFormSection
              stepNumber={5}
              title="Monthly Budget"
              description="Used to evaluate goal feasibility and shortfalls."
            >
              <div>
                <label htmlFor="goal-monthly-budget" className="block text-xs font-semibold text-slate-700 mb-1">
                  Monthly Budget (₹)
                </label>
                <input
                  id="goal-monthly-budget"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="e.g. 15000"
                  value={form.monthlyBudget}
                  onChange={(e) => updateField('monthlyBudget', e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm bg-white font-semibold ${
                    fieldErrors.monthlyBudget ? 'border-red-400 bg-red-50' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.monthlyBudget && (
                  <p className="text-[11px] text-red-600 mt-1">{fieldErrors.monthlyBudget}</p>
                )}
              </div>
            </FinancialFormSection>
          </div>

          {/* 6: Investment Assumptions */}
          <FinancialFormSection
            stepNumber={6}
            title="Investment Assumptions"
            description="Illustrative inflation, expected returns, SIP timing, and annual step-up rate."
            badge="User-adjustable"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label htmlFor="goal-inflation" className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <span>Inflation (%)</span>
                  <FinancialTooltip text="Escalates today's goal cost annually until target completion." />
                </label>
                <input
                  id="goal-inflation"
                  type="number"
                  min="0"
                  max="30"
                  step="any"
                  value={form.expectedInflation}
                  onChange={(e) => updateField('expectedInflation', e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm bg-white ${
                    fieldErrors.expectedInflation ? 'border-red-400 bg-red-50' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.expectedInflation && (
                  <p className="text-[11px] text-red-600 mt-1">{fieldErrors.expectedInflation}</p>
                )}
              </div>

              <div>
                <label htmlFor="goal-return" className="block text-xs font-semibold text-slate-700 mb-1">
                  Return (% p.a.)
                </label>
                <input
                  id="goal-return"
                  type="number"
                  min="0"
                  max="50"
                  step="any"
                  value={form.expectedReturn}
                  onChange={(e) => updateField('expectedReturn', e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm bg-white ${
                    fieldErrors.expectedReturn ? 'border-red-400 bg-red-50' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.expectedReturn && (
                  <p className="text-[11px] text-red-600 mt-1">{fieldErrors.expectedReturn}</p>
                )}
              </div>

              <div>
                <label htmlFor="goal-strategy" className="block text-xs font-semibold text-slate-700 mb-1">
                  SIP Strategy
                </label>
                <select
                  id="goal-strategy"
                  value={form.strategy}
                  onChange={(e) => updateField('strategy', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="regular">Regular Flat SIP</option>
                  <option value="stepup">Annual Step-Up SIP</option>
                </select>
              </div>

              <div>
                <label htmlFor="goal-stepup" className="block text-xs font-semibold text-slate-700 mb-1">
                  Step-Up (%)
                </label>
                <input
                  id="goal-stepup"
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  disabled={form.strategy !== 'stepup'}
                  value={form.strategy === 'stepup' ? form.stepUpPercentage : '0'}
                  onChange={(e) => updateField('stepUpPercentage', e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm ${
                    form.strategy !== 'stepup'
                      ? 'bg-slate-100 text-slate-400 border-slate-200'
                      : fieldErrors.stepUpPercentage
                        ? 'border-red-400 bg-red-50'
                        : 'border-slate-300 bg-white'
                  }`}
                />
                {fieldErrors.stepUpPercentage && (
                  <p className="text-[11px] text-red-600 mt-1">{fieldErrors.stepUpPercentage}</p>
                )}
              </div>

              <div>
                <label htmlFor="goal-timing" className="block text-xs font-semibold text-slate-700 mb-1">
                  SIP Timing
                </label>
                <select
                  id="goal-timing"
                  value={form.contributionTiming}
                  onChange={(e) => updateField('contributionTiming', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="beginning">Beginning of Month</option>
                  <option value="end">End of Month</option>
                </select>
              </div>
            </div>
          </FinancialFormSection>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 border border-slate-300 bg-white hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-300 text-white shadow-sm"
            >
              {isAuthenticated ? <Save className="w-4 h-4" /> : <Calculator className="w-4 h-4" />}
              {submitting
                ? 'Saving...'
                : editingGoal
                  ? 'Save Goal Changes'
                  : isAuthenticated
                    ? 'Save & Calculate Goal'
                    : 'Calculate Goal Preview'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default GoalFormModal;
