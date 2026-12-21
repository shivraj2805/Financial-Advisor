import React from 'react';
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
import { Target, TrendingUp, Flame, ShieldCheck, AlertCircle } from 'lucide-react';
import { formatINR, formatINRCompact } from '../../utils/sipCalculations';
import { FinancialMetricCard, FinancialChartContainer } from '../ui';
import { FINADVISE_TOKENS } from '../../theme/designTokens';

const GoalPlannerSection = ({
  mode, // 'target' | 'inflation'
  targetInputs,
  setTargetInputs,
  targetResult,
  targetValidation,
  inflationInputs,
  setInflationInputs,
  inflationResult,
  inflationValidation,
  contributionTiming,
  onSaveGoalPlan,
  onAskInsights
}) => {
  const isInflation = mode === 'inflation';

  if (!isInflation) {
    const isValid = targetValidation?.valid !== false && Boolean(targetResult);

    return (
      <div className="space-y-6">
        {!isValid ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm font-medium"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Invalid Target SIP Input</p>
              <p>{targetValidation?.message || 'Please enter valid numbers within allowed limits.'}</p>
            </div>
          </div>
        ) : (
          <div className="bg-gradient-to-r from-indigo-50 to-blue-50 border border-blue-200 rounded-xl p-6 text-center">
            <div className="inline-flex items-center gap-2 text-blue-700 font-semibold mb-1">
              <Target className="w-5 h-5" />
              <span>Required Monthly SIP</span>
            </div>
            <p className="text-3xl sm:text-4xl font-bold text-blue-700">
              {formatINR(targetResult.requiredMonthlySip)}
              <span className="text-base font-medium text-blue-500"> / month</span>
            </p>
            <p className="text-sm text-gray-600 mt-2">
              To reach <strong>{formatINR(targetInputs.targetCorpus)}</strong> in{' '}
              <strong>{targetInputs.years} years</strong> at{' '}
              <strong>{targetInputs.annualReturn}% p.a.</strong> (
              {contributionTiming === 'beginning' ? 'beginning of month' : 'end of month'})
            </p>
            {targetResult.isAlreadyCovered && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-green-700 bg-green-100 px-3 py-1 rounded-full">
                <ShieldCheck className="w-4 h-4" />
                Your existing savings alone are projected to reach{' '}
                {formatINR(targetResult.futureValueOfExistingSavings)}!
              </p>
            )}
          </div>
        )}

        {/* Target SIP Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
            <label className="text-sm font-semibold text-gray-700">Target Corpus (₹)</label>
            <input
              type="number"
              step="50000"
              value={targetInputs.targetCorpus}
              onChange={(e) =>
                setTargetInputs({ ...targetInputs, targetCorpus: e.target.value })
              }
              className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold text-blue-700 ${
                targetValidation?.errors?.targetCorpus ? 'border-red-400 bg-red-50' : ''
              }`}
            />
            <input
              type="range"
              min="100000"
              max="50000000"
              step="100000"
              value={Math.min(50000000, Math.max(100000, Number(targetInputs.targetCorpus) || 100000))}
              onChange={(e) =>
                setTargetInputs({ ...targetInputs, targetCorpus: Number(e.target.value) })
              }
              className="w-full h-2 bg-blue-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
            <label className="text-sm font-semibold text-gray-700">Duration (Years: 1–50)</label>
            <input
              type="number"
              value={targetInputs.years}
              onChange={(e) => setTargetInputs({ ...targetInputs, years: e.target.value })}
              className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold text-green-700 ${
                targetValidation?.errors?.years ? 'border-red-400 bg-red-50' : ''
              }`}
            />
            <input
              type="range"
              min="1"
              max="40"
              step="1"
              value={Math.min(40, Math.max(1, Number(targetInputs.years) || 1))}
              onChange={(e) => setTargetInputs({ ...targetInputs, years: Number(e.target.value) })}
              className="w-full h-2 bg-green-200 rounded-lg appearance-none cursor-pointer accent-green-600"
            />
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
            <label className="text-sm font-semibold text-gray-700">Expected Return (% p.a.)</label>
            <input
              type="number"
              step="0.5"
              value={targetInputs.annualReturn}
              onChange={(e) =>
                setTargetInputs({ ...targetInputs, annualReturn: e.target.value })
              }
              className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold text-purple-700 ${
                targetValidation?.errors?.annualReturn ? 'border-red-400 bg-red-50' : ''
              }`}
            />
            <input
              type="range"
              min="0"
              max="25"
              step="0.5"
              value={Math.min(25, Math.max(0, Number(targetInputs.annualReturn) || 0))}
              onChange={(e) =>
                setTargetInputs({ ...targetInputs, annualReturn: Number(e.target.value) })
              }
              className="w-full h-2 bg-purple-200 rounded-lg appearance-none cursor-pointer accent-purple-600"
            />
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
            <label className="text-sm font-semibold text-gray-700">Existing Savings (Optional ₹)</label>
            <input
              type="number"
              step="10000"
              value={targetInputs.existingSavings}
              onChange={(e) =>
                setTargetInputs({ ...targetInputs, existingSavings: e.target.value })
              }
              className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold text-amber-700 ${
                targetValidation?.errors?.existingSavings ? 'border-red-400 bg-red-50' : ''
              }`}
            />
            <input
              type="range"
              min="0"
              max="5000000"
              step="25000"
              value={Math.min(5000000, Math.max(0, Number(targetInputs.existingSavings) || 0))}
              onChange={(e) =>
                setTargetInputs({ ...targetInputs, existingSavings: Number(e.target.value) })
              }
              className="w-full h-2 bg-amber-200 rounded-lg appearance-none cursor-pointer accent-amber-600"
            />
          </div>
        </div>

        {isValid && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <FinancialMetricCard
                label="Total SIP Contribution"
                value={formatINR(targetResult.totalSipInvested)}
                tone="info"
                badge="Principal"
              />
              <FinancialMetricCard
                label="Existing Savings Future Value"
                value={formatINR(targetResult.futureValueOfExistingSavings)}
                tone="warning"
                badge="Starting Assets"
              />
              <FinancialMetricCard
                label="Estimated Wealth Gain"
                value={formatINR(targetResult.estimatedReturns)}
                tone="primary"
                badge="Growth"
              />
              <FinancialMetricCard
                label="Projected Goal Corpus"
                value={formatINR(targetResult.projectedCorpus)}
                tone="accent"
                badge="Target"
              />
            </div>

            <FinancialChartContainer
              title="Target Goal Accumulation Path"
              subtitle="Cumulative SIP contributions plus compounding returns toward your target corpus"
              actions={
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onAskInsights}
                    className="text-xs bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 rounded-lg font-semibold"
                  >
                    Explain with Gemini AI
                  </button>
                  <button
                    type="button"
                    onClick={onSaveGoalPlan}
                    className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-semibold"
                  >
                    Save Target Plan
                  </button>
                </div>
              }
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={targetResult.yearlyBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
                  <XAxis dataKey="yearLabel" tick={FINADVISE_TOKENS.charts.axisTick} minTickGap={20} />
                  <YAxis width={78} tickFormatter={formatINRCompact} tick={FINADVISE_TOKENS.charts.axisTick} />
                  <Tooltip
                    formatter={(value) => formatINR(value)}
                    contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area
                    type="monotone"
                    dataKey="cumulativeInvested"
                    stackId="1"
                    stroke={FINADVISE_TOKENS.charts.invested}
                    fill={FINADVISE_TOKENS.charts.investedLight}
                    name="Total Invested"
                  />
                  <Area
                    type="monotone"
                    dataKey="estimatedReturns"
                    stackId="1"
                    stroke={FINADVISE_TOKENS.charts.returns}
                    fill={FINADVISE_TOKENS.charts.returnsLight}
                    name="Estimated Returns"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </FinancialChartContainer>
          </>
        )}
      </div>
    );
  }

  // Inflation-Adjusted Planning Mode
  const isInflationValid = inflationValidation?.valid !== false && Boolean(inflationResult);

  return (
    <div className="space-y-6">
      {!isInflationValid ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm font-medium"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Invalid Inflation Goal Input</p>
            <p>
              {inflationValidation?.message || 'Please enter valid numbers within allowed limits.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 text-center">
            <p className="text-xs uppercase tracking-wide font-semibold text-emerald-700">
              Today&apos;s Purchasing Power (Real Cost)
            </p>
            <p className="text-2xl sm:text-3xl font-bold text-emerald-800 mt-1">
              {formatINR(inflationResult.todaysPurchasingPower)}
            </p>
            <p className="text-xs text-emerald-700 mt-1">
              What the goal costs in today&apos;s rupees
            </p>
          </div>

          <div className="bg-orange-50 border border-orange-200 rounded-xl p-5 text-center">
            <div className="inline-flex items-center gap-1 text-xs uppercase tracking-wide font-semibold text-orange-700">
              <Flame className="w-3.5 h-3.5" />
              <span>Future Nominal Cost ({inflationInputs.years} Yrs)</span>
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-orange-700 mt-1">
              {formatINR(inflationResult.futureGoalCost)}
            </p>
            <p className="text-xs text-orange-700 mt-1">
              +{formatINR(inflationResult.inflationImpactAmount)} due to{' '}
              {inflationInputs.expectedInflation}% p.a. inflation (
              {inflationResult.inflationMultiplier}x)
            </p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 text-center">
            <div className="inline-flex items-center gap-1 text-xs uppercase tracking-wide font-semibold text-blue-700">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Required Monthly SIP (Inflation-Adjusted)</span>
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-blue-700 mt-1">
              {formatINR(inflationResult.requiredMonthlySip)}
              <span className="text-sm font-medium"> / mo</span>
            </p>
            <p className="text-xs text-blue-700 mt-1">
              Without inflation: {formatINR(inflationResult.requiredMonthlySipWithoutInflation)}/mo
              (+{formatINR(inflationResult.extraMonthlySipDueToInflation)}/mo extra)
            </p>
          </div>
        </div>
      )}

      {/* Inflation Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          <label className="text-xs font-semibold text-gray-700">
            Current Goal Cost (Today&apos;s ₹)
          </label>
          <input
            type="number"
            step="50000"
            value={inflationInputs.currentGoalCost}
            onChange={(e) =>
              setInflationInputs({ ...inflationInputs, currentGoalCost: e.target.value })
            }
            className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold text-emerald-700 ${
              inflationValidation?.errors?.currentGoalCost ? 'border-red-400 bg-red-50' : ''
            }`}
          />
          <input
            type="range"
            min="100000"
            max="20000000"
            step="50000"
            value={Math.min(20000000, Math.max(100000, Number(inflationInputs.currentGoalCost) || 100000))}
            onChange={(e) =>
              setInflationInputs({ ...inflationInputs, currentGoalCost: Number(e.target.value) })
            }
            className="w-full h-2 bg-emerald-200 rounded-lg appearance-none cursor-pointer accent-emerald-600"
          />
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          <label className="text-xs font-semibold text-gray-700">
            Expected Inflation (% p.a., 0–30)
          </label>
          <input
            type="number"
            step="0.5"
            value={inflationInputs.expectedInflation}
            onChange={(e) =>
              setInflationInputs({ ...inflationInputs, expectedInflation: e.target.value })
            }
            className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold text-orange-700 ${
              inflationValidation?.errors?.expectedInflation ? 'border-red-400 bg-red-50' : ''
            }`}
          />
          <input
            type="range"
            min="0"
            max="15"
            step="0.5"
            value={Math.min(15, Math.max(0, Number(inflationInputs.expectedInflation) || 0))}
            onChange={(e) =>
              setInflationInputs({ ...inflationInputs, expectedInflation: Number(e.target.value) })
            }
            className="w-full h-2 bg-orange-200 rounded-lg appearance-none cursor-pointer accent-orange-600"
          />
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          <label className="text-xs font-semibold text-gray-700">Years Until Goal (1–50)</label>
          <input
            type="number"
            value={inflationInputs.years}
            onChange={(e) => setInflationInputs({ ...inflationInputs, years: e.target.value })}
            className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold text-blue-700 ${
              inflationValidation?.errors?.years ? 'border-red-400 bg-red-50' : ''
            }`}
          />
          <input
            type="range"
            min="1"
            max="40"
            step="1"
            value={Math.min(40, Math.max(1, Number(inflationInputs.years) || 1))}
            onChange={(e) =>
              setInflationInputs({ ...inflationInputs, years: Number(e.target.value) })
            }
            className="w-full h-2 bg-blue-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          <label className="text-xs font-semibold text-gray-700">Expected Return (% p.a.)</label>
          <input
            type="number"
            step="0.5"
            value={inflationInputs.expectedReturn}
            onChange={(e) =>
              setInflationInputs({ ...inflationInputs, expectedReturn: e.target.value })
            }
            className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold text-purple-700 ${
              inflationValidation?.errors?.expectedReturn ? 'border-red-400 bg-red-50' : ''
            }`}
          />
          <input
            type="range"
            min="0"
            max="25"
            step="0.5"
            value={Math.min(25, Math.max(0, Number(inflationInputs.expectedReturn) || 0))}
            onChange={(e) =>
              setInflationInputs({ ...inflationInputs, expectedReturn: Number(e.target.value) })
            }
            className="w-full h-2 bg-purple-200 rounded-lg appearance-none cursor-pointer accent-purple-600"
          />
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          <label className="text-xs font-semibold text-gray-700">Existing Savings (Optional ₹)</label>
          <input
            type="number"
            step="10000"
            value={inflationInputs.existingSavings}
            onChange={(e) =>
              setInflationInputs({ ...inflationInputs, existingSavings: e.target.value })
            }
            className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold text-gray-700 ${
              inflationValidation?.errors?.existingSavings ? 'border-red-400 bg-red-50' : ''
            }`}
          />
          {isInflationValid && (
            <p className="text-xs text-gray-500 pt-1">
              Real Return (inflation-adjusted):{' '}
              <strong
                className={inflationResult.realAnnualReturn >= 0 ? 'text-green-700' : 'text-red-600'}
              >
                {inflationResult.realAnnualReturn}% p.a.
              </strong>
            </p>
          )}
        </div>
      </div>

      {isInflationValid && (
        <FinancialChartContainer
          title="Future Nominal Corpus vs. Today's Purchasing Power"
          subtitle="Compares nominal portfolio value against its inflation-adjusted value in today's money."
          actions={
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onAskInsights}
                className="text-xs bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 rounded-lg font-semibold"
              >
                Explain with Gemini AI
              </button>
              <button
                type="button"
                onClick={onSaveGoalPlan}
                className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-semibold"
              >
                Save Inflation Plan
              </button>
            </div>
          }
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={inflationResult.yearlyBreakdown}>
              <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
              <XAxis dataKey="yearLabel" tick={FINADVISE_TOKENS.charts.axisTick} minTickGap={20} />
              <YAxis width={78} tickFormatter={formatINRCompact} tick={FINADVISE_TOKENS.charts.axisTick} />
              <Tooltip
                formatter={(value) => formatINR(value)}
                contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="corpusValue" fill={FINADVISE_TOKENS.charts.invested} name="Projected Nominal Corpus" />
              <Bar
                dataKey="realPurchasingPower"
                fill={FINADVISE_TOKENS.charts.returns}
                name="Today's Purchasing Power (Real)"
              />
              <Bar dataKey="nominalGoalAtYear" fill={FINADVISE_TOKENS.charts.target} name="Inflated Goal Cost" />
            </BarChart>
          </ResponsiveContainer>
        </FinancialChartContainer>
      )}
    </div>
  );
};

export default GoalPlannerSection;
