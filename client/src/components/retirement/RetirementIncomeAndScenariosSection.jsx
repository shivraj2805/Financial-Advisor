import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { CalendarClock, Banknote, GitBranch, Plus, Trash2, Sparkles } from 'lucide-react';
import { formatINR, formatINRCompact } from '../../utils/sipCalculations';
import {
  FinancialMetricCard,
  FinancialStatusBadge,
  FinancialChartContainer,
  FinancialInsightCard,
  FinancialEmptyState
} from '../ui';
import { FINADVISE_TOKENS } from '../../theme/designTokens';

const RetirementIncomeAndScenariosSection = ({
  mode, // 'ages' | 'income' | 'scenarios'
  ageComparison,
  withdrawalInputs,
  setWithdrawalInputs,
  withdrawalResult,
  withdrawalError,
  onSimulateWithdrawal,
  scenarios,
  setScenarios,
  scenarioResult,
  onCompareScenarios,
  hasCalculatedProfile = false,
  onSyncWithdrawalCorpusFromTarget
}) => {
  if (mode === 'ages') {
    const list = ageComparison?.comparisons || [];
    return (
      <div className="space-y-6">
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-xs sm:text-sm text-blue-900">
          <div className="flex items-center gap-2 font-bold mb-1">
            <CalendarClock className="w-4 h-4 text-blue-700" />
            <span>How Retiring Earlier vs Delaying Changes Your Plan</span>
          </div>
          <p className="text-xs text-blue-800">
            Retiring earlier leaves fewer compounding years AND increases the number of years in retirement that your corpus must fund. Delaying retirement even by 5 years both grows investments longer and lowers the required target corpus.
          </p>
        </div>

        {!hasCalculatedProfile || list.length === 0 ? (
          <FinancialEmptyState
            icon={CalendarClock}
            title="Calculate Profile to Compare Ages"
            description="Enter your profile details and click Calculate Retirement Plan first to compare earlier vs. delayed retirement ages."
          />
        ) : (
          <>
            <FinancialChartContainer
              title="Retirement Corpus & Required Monthly SIP Across Ages"
              subtitle="Comparing earlier vs. delayed retirement trade-offs on required corpus and current plan projection"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={list}>
                  <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
                  <XAxis dataKey="retirementAge" tickFormatter={(v) => `Age ${v}`} tick={FINADVISE_TOKENS.charts.axisTick} />
                  <YAxis width={78} tickFormatter={formatINRCompact} tick={FINADVISE_TOKENS.charts.axisTick} />
                  <Tooltip
                    labelFormatter={(v) => `Retire at Age ${v}`}
                    formatter={(val) => formatINR(val)}
                    contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                  />
                  <Legend />
                  <Bar dataKey="requiredCorpus" fill={FINADVISE_TOKENS.charts.target} name="Required Corpus" />
                  <Bar
                    dataKey="estimatedCorpusWithCurrentPlan"
                    fill={FINADVISE_TOKENS.charts.returns}
                    name="Projected Corpus (Current Assets + SIP)"
                  />
                </BarChart>
              </ResponsiveContainer>
            </FinancialChartContainer>

            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="bg-gray-50 text-gray-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-3">Retire Age</th>
                      <th className="px-4 py-3">Invest Yrs</th>
                      <th className="px-4 py-3">Future Exp/mo</th>
                      <th className="px-4 py-3">Required Corpus</th>
                      <th className="px-4 py-3">Projected Corpus</th>
                      <th className="px-4 py-3">Surplus / Shortfall</th>
                      <th className="px-4 py-3">Required SIP/mo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {list.map((row) => (
                      <tr
                        key={row.retirementAge}
                        className={row.isSelectedTargetAge ? 'bg-orange-50/70 font-semibold' : ''}
                      >
                        <td className="px-4 py-3">
                          Age {row.retirementAge}{' '}
                          {row.isSelectedTargetAge && (
                            <span className="ml-1 text-[10px] bg-orange-200 text-orange-900 px-1.5 py-0.5 rounded-full">
                              Target
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">{row.yearsAvailableToInvest} yrs</td>
                        <td className="px-4 py-3">{formatINR(row.futureMonthlyExpense)}</td>
                        <td className="px-4 py-3 text-orange-700 font-semibold">
                          {formatINR(row.requiredCorpus)}
                        </td>
                        <td className="px-4 py-3 text-blue-700">
                          {formatINR(row.estimatedCorpusWithCurrentPlan)}
                        </td>
                        <td
                          className={`px-4 py-3 font-semibold ${
                            row.corpusSurplusOrShortfall >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {row.corpusSurplusOrShortfall >= 0 ? '+' : ''}
                          {formatINR(row.corpusSurplusOrShortfall)}
                        </td>
                        <td className="px-4 py-3 text-emerald-700 font-semibold">
                          {formatINR(row.requiredMonthlySIP)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  if (mode === 'income') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-gray-800 flex items-center gap-2">
                <Banknote className="w-5 h-5 text-emerald-600" />
                Post-Retirement Monthly Income &amp; Corpus Depletion Planner
              </h3>
              <p className="text-xs text-gray-500">
                Simulate inflation-adjusted monthly withdrawals and check whether your corpus lasts through life expectancy.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {hasCalculatedProfile && (
                <button
                  type="button"
                  onClick={onSyncWithdrawalCorpusFromTarget}
                  className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold"
                >
                  Sync from Retirement Target
                </button>
              )}
              <button
                type="button"
                onClick={onSimulateWithdrawal}
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
              >
                Simulate Withdrawals
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Starting Corpus (₹)
              </label>
              <input
                type="number"
                placeholder="e.g. 25000000"
                value={withdrawalInputs.startingCorpus}
                onChange={(e) =>
                  setWithdrawalInputs({ ...withdrawalInputs, startingCorpus: e.target.value })
                }
                className="w-full px-3 py-2 border rounded-lg text-sm font-semibold text-blue-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Initial Monthly Withdrawal (₹)
              </label>
              <input
                type="number"
                placeholder="e.g. 150000"
                value={withdrawalInputs.monthlyWithdrawal}
                onChange={(e) =>
                  setWithdrawalInputs({ ...withdrawalInputs, monthlyWithdrawal: e.target.value })
                }
                className="w-full px-3 py-2 border rounded-lg text-sm font-semibold text-orange-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Expected Post-Retirement Return (% p.a.)
              </label>
              <input
                type="number"
                step="0.5"
                value={withdrawalInputs.expectedReturn}
                onChange={(e) =>
                  setWithdrawalInputs({ ...withdrawalInputs, expectedReturn: e.target.value })
                }
                className="w-full px-3 py-2 border rounded-lg text-sm font-semibold text-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Annual Withdrawal Increase (% Inflation)
              </label>
              <input
                type="number"
                step="0.5"
                value={withdrawalInputs.annualWithdrawalIncrease}
                onChange={(e) =>
                  setWithdrawalInputs({
                    ...withdrawalInputs,
                    annualWithdrawalIncrease: e.target.value,
                    inflationRate: e.target.value
                  })
                }
                className="w-full px-3 py-2 border rounded-lg text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Retirement Duration (Years)
              </label>
              <input
                type="number"
                placeholder="e.g. 25"
                value={withdrawalInputs.retirementDuration}
                onChange={(e) =>
                  setWithdrawalInputs({ ...withdrawalInputs, retirementDuration: e.target.value })
                }
                className="w-full px-3 py-2 border rounded-lg text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Withdrawal Timing
              </label>
              <select
                value={withdrawalInputs.withdrawalTiming}
                onChange={(e) =>
                  setWithdrawalInputs({ ...withdrawalInputs, withdrawalTiming: e.target.value })
                }
                className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
              >
                <option value="beginning">Beginning of Month</option>
                <option value="end">End of Month</option>
              </select>
            </div>
          </div>
        </div>

        {withdrawalError && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">
            {withdrawalError}
          </div>
        )}

        {withdrawalResult && !withdrawalError && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <FinancialMetricCard
                label="Initial Monthly / Annual Draw"
                value={`${formatINR(withdrawalResult.initialMonthlyWithdrawal)} / mo`}
                tone="info"
                badge="Year 1"
                subtext={`${formatINR(withdrawalResult.initialAnnualWithdrawal)} / yr (${withdrawalResult.initialAnnualWithdrawalRatePct}%)`}
              />
              <FinancialMetricCard
                label="Nominal vs Real Return"
                value={`${withdrawalResult.nominalReturnPct}% nominal`}
                tone="primary"
                badge="After Inflation"
                subtext={`Real return (@ ${withdrawalResult.inflationPct}% inf): ${withdrawalResult.realReturnPct}% p.a.`}
              />
              <FinancialMetricCard
                label="Corpus Exhaustion Check"
                value={
                  withdrawalResult.lastsThroughDuration
                    ? `Lasts Beyond Age ${withdrawalResult.lifeExpectancyAge}`
                    : `Exhausts at Age ${withdrawalResult.estimatedExhaustionAge}`
                }
                tone={withdrawalResult.lastsThroughDuration ? 'success' : 'danger'}
                badge={withdrawalResult.lastsThroughDuration ? 'Sustains' : 'Depletes Early'}
                subtext={
                  withdrawalResult.lastsThroughDuration
                    ? 'Corpus covers selected horizon'
                    : 'Lower withdrawal or boost corpus'
                }
              />
              <FinancialMetricCard
                label={`Ending Balance (Age ${withdrawalResult.lifeExpectancyAge})`}
                value={formatINR(withdrawalResult.endingCorpusBalance)}
                tone="accent"
                badge="Terminal"
                subtext={`Total Withdrawn: ${formatINRCompact(withdrawalResult.totalWithdrawn)}`}
              />
            </div>

            <FinancialChartContainer
              title="Year-Wise Retirement Corpus Depletion Chart"
              subtitle="Remaining nominal corpus vs. inflation-adjusted purchasing power in today's rupees"
              footerNote={withdrawalResult.complianceDisclaimer}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={withdrawalResult.yearlyDepletion}>
                  <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
                  <XAxis dataKey="ageLabel" tick={FINADVISE_TOKENS.charts.axisTick} minTickGap={20} />
                  <YAxis width={78} tickFormatter={formatINRCompact} tick={FINADVISE_TOKENS.charts.axisTick} />
                  <Tooltip
                    formatter={(val) => formatINR(val)}
                    contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                  />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="endingBalance"
                    stroke={FINADVISE_TOKENS.charts.invested}
                    fill={FINADVISE_TOKENS.charts.investedLight}
                    name="Remaining Corpus (Nominal ₹)"
                  />
                  <Area
                    type="monotone"
                    dataKey="realEndingBalance"
                    stroke={FINADVISE_TOKENS.charts.returns}
                    fill={FINADVISE_TOKENS.charts.returnsLight}
                    name="Remaining Corpus (Today's ₹)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </FinancialChartContainer>
          </>
        )}
      </div>
    );
  }

  // Scenarios Simulator
  const addCustomScenario = () => {
    setScenarios((prev) => [
      ...prev,
      {
        id: `sc-${Date.now()}`,
        scenarioName: `Scenario ${prev.length + 1}`,
        retirementAge: 60,
        inflationRate: 6,
        preRetirementReturn: 12,
        postRetirementReturn: 8,
        monthlyInvestment: 10000
      }
    ]);
  };

  const updateScenario = (idx, field, val) => {
    setScenarios((prev) =>
      prev.map((sc, i) => (i === idx ? { ...sc, [field]: val } : sc))
    );
  };

  const removeScenario = (idx) => {
    setScenarios((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-gray-800 flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-purple-600" />
              Retirement What-If Scenario Simulator
            </h3>
            <p className="text-xs text-gray-500">
              Add scenarios to compare how retirement age, inflation, returns, or monthly SIP affect your corpus.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setScenarios([
                  {
                    id: 'ret-cons',
                    scenarioName: 'Conservative (8%)',
                    retirementAge: 60,
                    inflationRate: 6,
                    preRetirementReturn: 8,
                    postRetirementReturn: 7,
                    monthlyInvestment: 15000
                  },
                  {
                    id: 'ret-mod',
                    scenarioName: 'Moderate (10%)',
                    retirementAge: 60,
                    inflationRate: 6,
                    preRetirementReturn: 10,
                    postRetirementReturn: 8,
                    monthlyInvestment: 15000
                  },
                  {
                    id: 'ret-agg',
                    scenarioName: 'Aggressive (12%)',
                    retirementAge: 60,
                    inflationRate: 6,
                    preRetirementReturn: 12,
                    postRetirementReturn: 8,
                    monthlyInvestment: 15000
                  }
                ])
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load 8% / 10% / 12% Presets
            </button>
            <button
              type="button"
              onClick={addCustomScenario}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Add Scenario
            </button>
            {scenarios.length > 0 && (
              <button
                type="button"
                onClick={onCompareScenarios}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
              >
                Compare Scenarios
              </button>
            )}
          </div>
        </div>

        {scenarios.length === 0 ? (
          <FinancialEmptyState
            icon={GitBranch}
            title="No What-If Scenarios Configured"
            description="Load illustrative Conservative (8%), Moderate (10%), and Aggressive (12%) presets or add a custom retirement scenario to evaluate readiness."
          />
        ) : (
          <div className="space-y-3">
            {scenarios.map((sc, idx) => (
            <div
              key={sc.id || idx}
              className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 items-end bg-slate-50 border border-slate-200 rounded-xl p-3"
            >
              <div className="col-span-2 md:col-span-1">
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Label</label>
                <input
                  type="text"
                  value={sc.scenarioName}
                  onChange={(e) => updateScenario(idx, 'scenarioName', e.target.value)}
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Retire Age</label>
                <input
                  type="number"
                  value={sc.retirementAge}
                  onChange={(e) => updateScenario(idx, 'retirementAge', Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Inflation %</label>
                <input
                  type="number"
                  step="0.5"
                  value={sc.inflationRate}
                  onChange={(e) => updateScenario(idx, 'inflationRate', Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Pre-Ret Return %</label>
                <input
                  type="number"
                  step="0.5"
                  value={sc.preRetirementReturn}
                  onChange={(e) =>
                    updateScenario(idx, 'preRetirementReturn', Number(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Monthly SIP (₹)</label>
                <input
                  type="number"
                  value={sc.monthlyInvestment}
                  onChange={(e) => updateScenario(idx, 'monthlyInvestment', Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white"
                />
              </div>
              <div className="flex justify-end">
                {scenarios.length > 0 && (
                  <button
                    type="button"
                    onClick={() => removeScenario(idx)}
                    className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                    aria-label="Delete scenario"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
          </div>
        )}
      </div>

      {scenarioResult?.scenarios?.length > 0 && (
        <div className="space-y-5">
          {/* Scenario Readiness Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {scenarioResult.scenarios.map((s) => {
              const ready = s.corpusGap >= 0;
              return (
                <div
                  key={s.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{s.scenarioName}</h4>
                      <p className="text-[11px] text-slate-500">
                        Retire {s.retirementAge} · {s.preRetirementReturn}% pre-ret · {s.inflationRate}% inf
                      </p>
                    </div>
                    <FinancialStatusBadge
                      status={ready ? 'success' : 'warning'}
                      label={ready ? 'Corpus Ready' : 'Shortfall'}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-lg p-2.5">
                    <div>
                      <span className="text-slate-500 block">Required Monthly SIP</span>
                      <strong className="text-emerald-700">{formatINR(s.requiredMonthlySIP)}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Estimated Corpus</span>
                      <strong className="text-blue-700">{formatINRCompact(s.projectedCorpus)}</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <FinancialInsightCard tone="warning">
            Scenario return rates and inflation figures are illustrative user-editable assumptions and are <strong>not guaranteed</strong> future investment outcomes.
          </FinancialInsightCard>

          <FinancialChartContainer
            title="Required vs. Projected Retirement Corpus by Scenario"
            subtitle="Side-by-side scenario comparison under selected return and inflation assumptions"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scenarioResult.chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
                <XAxis dataKey="scenarioName" tick={FINADVISE_TOKENS.charts.axisTick} />
                <YAxis width={78} tickFormatter={formatINRCompact} tick={FINADVISE_TOKENS.charts.axisTick} />
                <Tooltip
                  formatter={(val) => formatINR(val)}
                  contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                />
                <Legend />
                <Bar dataKey="requiredCorpus" fill={FINADVISE_TOKENS.charts.target} name="Required Corpus" />
                <Bar dataKey="projectedCorpus" fill={FINADVISE_TOKENS.charts.invested} name="Projected Corpus" />
              </BarChart>
            </ResponsiveContainer>
          </FinancialChartContainer>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5">Scenario</th>
                    <th className="px-3 py-2.5">Retire Age</th>
                    <th className="px-3 py-2.5">Inflation</th>
                    <th className="px-3 py-2.5">Pre-Ret Return</th>
                    <th className="px-3 py-2.5">Required Corpus</th>
                    <th className="px-3 py-2.5">Projected Corpus</th>
                    <th className="px-3 py-2.5">Gap / Surplus</th>
                    <th className="px-3 py-2.5">Req. Monthly SIP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scenarioResult.scenarios.map((s) => (
                    <tr key={s.id}>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{s.scenarioName}</td>
                      <td className="px-3 py-2.5">{s.retirementAge} yrs</td>
                      <td className="px-3 py-2.5">{s.inflationRate}%</td>
                      <td className="px-3 py-2.5">{s.preRetirementReturn}%</td>
                      <td className="px-3 py-2.5 text-orange-700 font-semibold">
                        {formatINR(s.requiredCorpus)}
                      </td>
                      <td className="px-3 py-2.5 text-blue-700 font-semibold">
                        {formatINR(s.projectedCorpus)}
                      </td>
                      <td
                        className={`px-3 py-2.5 font-semibold ${
                          s.corpusGap >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {s.corpusGap >= 0 ? '+' : ''}
                        {formatINR(s.corpusGap)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-emerald-700">
                        {formatINR(s.requiredMonthlySIP)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RetirementIncomeAndScenariosSection;
