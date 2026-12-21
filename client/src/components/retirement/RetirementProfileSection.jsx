import React, { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  User,
  Wallet,
  Plus,
  Trash2,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  Info,
  CalendarClock,
  Flame
} from 'lucide-react';
import { formatINR, formatINRCompact } from '../../utils/sipCalculations';
import {
  FinancialFormSection,
  FinancialChartContainer,
  FinancialTooltip
} from '../ui';
import { FINADVISE_TOKENS } from '../../theme/designTokens';

const ASSET_OPTIONS = [
  { value: 'mutual_funds', label: 'Mutual Funds' },
  { value: 'epf', label: 'EPF' },
  { value: 'ppf', label: 'PPF' },
  { value: 'nps', label: 'NPS' },
  { value: 'fixed_deposit', label: 'Fixed Deposit (FD)' },
  { value: 'savings', label: 'Savings Balance' },
  { value: 'other', label: 'Other Retirement Assets' }
];

const LIFESTYLE_CARDS = [
  { id: 'basic', label: 'Basic Lifestyle', desc: '0.85× of current monthly expenses' },
  { id: 'comfortable', label: 'Comfortable', desc: '1.00× (Maintain current standard)' },
  { id: 'premium', label: 'Premium', desc: '1.35× (Upgraded travel & comfort)' },
  { id: 'custom', label: 'Custom Breakdown', desc: 'Use itemized monthly categories below' }
];

const EXPENSE_FIELDS = [
  { key: 'housing', label: 'Housing / Rent / Maintenance' },
  { key: 'healthcare', label: 'Healthcare (Escalates at Health Inflation)' },
  { key: 'food', label: 'Food & Household' },
  { key: 'transportation', label: 'Transportation' },
  { key: 'travel', label: 'Travel & Leisure' },
  { key: 'familyResponsibilities', label: 'Family Responsibilities' },
  { key: 'insurance', label: 'Health / Life Insurance' }
];

const RetirementProfileSection = ({
  profile,
  setProfile,
  calculation,
  calcError,
  loadingCalc,
  onCalculate
}) => {
  const [showExpenseBreakdown, setShowExpenseBreakdown] = useState(
    profile.lifestylePreset === 'custom'
  );

  const updateField = (field, value) => {
    setProfile((prev) => ({ ...prev, [field]: value }));
  };

  const addAssetRow = () => {
    setProfile((prev) => ({
      ...prev,
      existingAssets: [
        ...(prev.existingAssets || []),
        { assetType: 'mutual_funds', label: 'Equity / Debt Fund', currentValue: 0 }
      ]
    }));
  };

  const updateAssetRow = (idx, field, value) => {
    setProfile((prev) => ({
      ...prev,
      existingAssets: (prev.existingAssets || []).map((item, i) =>
        i === idx ? { ...item, [field]: value } : item
      )
    }));
  };

  const removeAssetRow = (idx) => {
    setProfile((prev) => ({
      ...prev,
      existingAssets: (prev.existingAssets || []).filter((_, i) => i !== idx)
    }));
  };

  const updateBreakdown = (key, value) => {
    setProfile((prev) => ({
      ...prev,
      lifestylePreset: 'custom',
      expenseBreakdown: {
        ...(prev.expenseBreakdown || {}),
        [key]: value
      }
    }));
  };

  const totalEnteredAssets = (profile.existingAssets || []).reduce(
    (sum, a) => sum + (Number(a.currentValue) || 0),
    0
  );

  return (
    <div className="space-y-5">
      {/* Sections 1 & 2: Personal Information + Retirement Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <FinancialFormSection
          stepNumber={1}
          title="Personal Information & Monthly Living Cost"
          description="Your starting age, current income, and baseline monthly living expenses."
          icon={User}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ret-current-age"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Current Age (18–85) *
              </label>
              <input
                id="ret-current-age"
                type="number"
                required
                placeholder="e.g. 25"
                value={profile.currentAge}
                onChange={(e) => updateField('currentAge', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="ret-monthly-expenses"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Current Monthly Expenses (₹) *
              </label>
              <input
                id="ret-monthly-expenses"
                type="number"
                required
                placeholder="e.g. 40000"
                value={profile.currentMonthlyExpenses}
                onChange={(e) => updateField('currentMonthlyExpenses', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-orange-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="ret-monthly-income"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Monthly Income (₹ Optional)
              </label>
              <input
                id="ret-monthly-income"
                type="number"
                placeholder="e.g. 80000"
                value={profile.currentMonthlyIncome}
                onChange={(e) => updateField('currentMonthlyIncome', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        </FinancialFormSection>

        <FinancialFormSection
          stepNumber={2}
          title="Retirement Timeline"
          description="Defines both how long investments compound and how many years your corpus must fund."
          icon={CalendarClock}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ret-retirement-age"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Retirement Age *
              </label>
              <input
                id="ret-retirement-age"
                type="number"
                required
                placeholder="e.g. 60"
                value={profile.retirementAge}
                onChange={(e) => updateField('retirementAge', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-emerald-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <div className="flex items-center gap-1 mb-1">
                <label
                  htmlFor="ret-life-expectancy"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Life Expectancy *
                </label>
                <FinancialTooltip text="Planning age through which your retirement corpus should sustain inflation-adjusted withdrawals." />
              </div>
              <input
                id="ret-life-expectancy"
                type="number"
                required
                placeholder="e.g. 85"
                value={profile.lifeExpectancy}
                onChange={(e) => updateField('lifeExpectancy', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-indigo-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        </FinancialFormSection>
      </div>

      {/* Sections 3 & 4: Inflation + Expected Returns & Timing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <FinancialFormSection
          stepNumber={3}
          title="Inflation Assumptions"
          description="General and healthcare cost escalation assumptions (user-adjustable)."
          icon={Flame}
          badge="Not guaranteed"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Expected Annual Inflation (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={profile.inflationRate}
                onChange={(e) => updateField('inflationRate', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-orange-700"
              />
            </div>
            <div>
              <div className="flex items-center gap-1 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Healthcare Inflation (% p.a.)
                </label>
                <FinancialTooltip text="Applied specifically to your itemized Healthcare expenses when Custom breakdown is active." />
              </div>
              <input
                type="number"
                step="0.5"
                value={profile.healthcareInflationRate}
                onChange={(e) => updateField('healthcareInflationRate', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-red-700"
              />
            </div>
          </div>
        </FinancialFormSection>

        <FinancialFormSection
          stepNumber={4}
          title="Expected Investment Returns & Timing"
          description="Pre-retirement compounding and conservative post-retirement drawdown rates."
          icon={TrendingUp}
          badge="Not guaranteed"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pre-Retirement Return (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={profile.preRetirementReturn}
                onChange={(e) => updateField('preRetirementReturn', e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Post-Retirement Return (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={profile.postRetirementReturn}
                onChange={(e) => updateField('postRetirementReturn', e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                SIP Timing
              </label>
              <select
                value={profile.contributionTiming}
                onChange={(e) => updateField('contributionTiming', e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs bg-white font-medium"
              >
                <option value="beginning">Beginning of Month</option>
                <option value="end">End of Month</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Withdrawal Timing
              </label>
              <select
                value={profile.withdrawalTiming}
                onChange={(e) => updateField('withdrawalTiming', e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs bg-white font-medium"
              >
                <option value="beginning">Beginning of Month</option>
                <option value="end">End of Month</option>
              </select>
            </div>
          </div>
        </FinancialFormSection>
      </div>

      {/* Section 5: Current Financial Position */}
      <FinancialFormSection
        stepNumber={5}
        title={`Current Financial Position (Assets: ${formatINR(totalEnteredAssets)})`}
        description="Enter your ongoing monthly retirement SIP and existing EPF, PPF, NPS, FD, or MF balances manually."
        icon={Wallet}
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="w-full sm:max-w-xs">
            <label
              htmlFor="ret-monthly-sip"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Current Ongoing Monthly SIP (₹ Optional)
            </label>
            <input
              id="ret-monthly-sip"
              type="number"
              value={profile.currentMonthlySIPContribution}
              onChange={(e) => updateField('currentMonthlySIPContribution', e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-blue-700"
              placeholder="e.g. 10000"
            />
          </div>

          <button
            type="button"
            onClick={addAssetRow}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Existing Asset
          </button>
        </div>

        {(profile.existingAssets || []).length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-dashed border-slate-300">
            No existing assets entered yet (counted as ₹0). Click <strong>Add Existing Asset</strong> to include EPF, PPF, NPS, or Mutual Funds.
          </p>
        ) : (
          <div className="space-y-2">
            {profile.existingAssets.map((asset, idx) => (
              <div
                key={asset._id || asset.id || `${asset.assetType}-${idx}`}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200"
              >
                <div className="sm:col-span-4">
                  <select
                    value={asset.assetType}
                    onChange={(e) => updateAssetRow(idx, 'assetType', e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white font-medium"
                  >
                    {ASSET_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="Label (optional)"
                    value={asset.label || ''}
                    onChange={(e) => updateAssetRow(idx, 'label', e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="number"
                    min="0"
                    placeholder="Current Value (₹)"
                    value={asset.currentValue}
                    onChange={(e) => updateAssetRow(idx, 'currentValue', e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white font-semibold"
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeAssetRow(idx)}
                    className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                    aria-label="Remove asset"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </FinancialFormSection>

      {/* Section 6: Retirement Lifestyle Assumptions */}
      <FinancialFormSection
        stepNumber={6}
        title="Retirement Lifestyle Assumptions"
        description="Choose a lifestyle multiplier or customize itemized monthly expense categories."
      >
        <div className="flex justify-end -mt-2">
          <button
            type="button"
            onClick={() => setShowExpenseBreakdown((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
          >
            {showExpenseBreakdown ? 'Hide Category Breakdown' : 'Customize Monthly Categories'}
            {showExpenseBreakdown ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {LIFESTYLE_CARDS.map((card) => {
            const selected = profile.lifestylePreset === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  updateField('lifestylePreset', card.id);
                  if (card.id === 'custom') setShowExpenseBreakdown(true);
                }}
                className={`text-left p-3.5 rounded-xl border transition-all ${
                  selected
                    ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-100 shadow-sm'
                    : 'border-slate-200 hover:border-emerald-300 bg-white'
                }`}
              >
                <p className="text-xs font-bold text-slate-900">{card.label}</p>
                <p className="text-[11px] text-slate-600 mt-0.5">{card.desc}</p>
              </button>
            );
          })}
        </div>

        {showExpenseBreakdown && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            {EXPENSE_FIELDS.map((f) => (
              <div key={f.key}>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {f.label} (₹/mo)
                </label>
                <input
                  type="number"
                  min="0"
                  value={profile.expenseBreakdown?.[f.key] ?? 0}
                  onChange={(e) => updateBreakdown(f.key, e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-medium"
                />
              </div>
            ))}
          </div>
        )}
      </FinancialFormSection>

      {/* Calculate Submit Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50/80 border border-emerald-200 rounded-xl p-4">
        <p className="text-xs sm:text-sm text-slate-700">
          {calculation
            ? 'Showing deterministic backend calculation based on your entered inputs.'
            : 'Enter your personal age, retirement age, life expectancy, and monthly expenses, then click Calculate.'}
        </p>
        <button
          type="button"
          onClick={onCalculate}
          disabled={loadingCalc}
          className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-300 text-white rounded-xl text-sm font-bold shadow-sm transition-colors"
        >
          {loadingCalc ? 'Calculating...' : 'Calculate Retirement Plan'}
        </button>
      </div>

      {/* D. Corpus & Expense Charts */}
      {!calcError && calculation && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <FinancialChartContainer
            title="Retirement Corpus Accumulation Path"
            subtitle={`Annuity PV over ${calculation.retirementDuration} retirement years (${calculation.inputs.withdrawalTiming}-of-month withdrawals)`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={calculation.accumulationSchedule}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={FINADVISE_TOKENS.charts.gridStroke}
                />
                <XAxis dataKey="ageLabel" tick={FINADVISE_TOKENS.charts.axisTick} minTickGap={24} />
                <YAxis
                  width={78}
                  tickFormatter={formatINRCompact}
                  tick={FINADVISE_TOKENS.charts.axisTick}
                />
                <Tooltip
                  formatter={(val) => formatINR(val)}
                  contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="projectedCorpusOnRequiredPlan"
                  stroke={FINADVISE_TOKENS.charts.target}
                  fill={FINADVISE_TOKENS.charts.targetLight}
                  name="Required Corpus Path"
                />
                <Area
                  type="monotone"
                  dataKey="existingAssetsValue"
                  stroke={FINADVISE_TOKENS.charts.invested}
                  fill={FINADVISE_TOKENS.charts.investedLight}
                  name="Existing Assets Growth"
                />
                <Area
                  type="monotone"
                  dataKey="realPurchasingPowerOnRequiredPlan"
                  stroke={FINADVISE_TOKENS.charts.returns}
                  fill={FINADVISE_TOKENS.charts.returnsLight}
                  name="Real Purchasing Power"
                />
              </AreaChart>
            </ResponsiveContainer>
          </FinancialChartContainer>

          <FinancialChartContainer
            title={`Inflation-Adjusted Monthly Expenses Until Age ${calculation.inputs.retirementAge}`}
            subtitle={`Today's ${formatINR(calculation.effectiveExpensesToday.totalMonthly)}/mo grows to ${formatINR(calculation.futureMonthlyExpense)}/mo @ ${calculation.inputs.inflationRate}% inflation`}
            footerNote="Nominal future expenses reflect compounding inflation; real purchasing power remains equivalent to today's basket."
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={calculation.expenseProjectionSeries}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={FINADVISE_TOKENS.charts.gridStroke}
                />
                <XAxis dataKey="ageLabel" tick={FINADVISE_TOKENS.charts.axisTick} minTickGap={24} />
                <YAxis
                  width={78}
                  tickFormatter={formatINRCompact}
                  tick={FINADVISE_TOKENS.charts.axisTick}
                />
                <Tooltip
                  formatter={(val) => formatINR(val)}
                  contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                />
                <Legend />
                <Bar
                  dataKey="monthlyExpense"
                  fill={FINADVISE_TOKENS.charts.target}
                  name="Monthly Expense (Nominal ₹)"
                />
              </BarChart>
            </ResponsiveContainer>
          </FinancialChartContainer>
        </div>
      )}
    </div>
  );
};

export default RetirementProfileSection;
