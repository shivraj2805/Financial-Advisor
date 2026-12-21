import React, { useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { GitCompare, Play, Plus, Trash2, AlertCircle } from 'lucide-react';
import { formatINR, formatINRCompact } from '../../utils/sipCalculations';
import { financialGoalApi } from '../../services/financialGoalApi';
import {
  FinancialChartContainer,
  FinancialStatusBadge,
  FinancialInsightCard
} from '../ui';
import { FINADVISE_TOKENS } from '../../theme/designTokens';

const buildDefaultScenarios = (goalInputs) => [
  {
    id: 'conservative',
    label: 'Conservative (8% p.a.)',
    expectedReturn: 8,
    expectedInflation: goalInputs?.expectedInflation ?? 6,
    monthlyBudget: goalInputs?.monthlyBudget ?? 0
  },
  {
    id: 'moderate',
    label: 'Moderate (10% p.a.)',
    expectedReturn: 10,
    expectedInflation: goalInputs?.expectedInflation ?? 6,
    monthlyBudget: goalInputs?.monthlyBudget ?? 0
  },
  {
    id: 'aggressive',
    label: 'Aggressive (12% p.a.)',
    expectedReturn: 12,
    expectedInflation: goalInputs?.expectedInflation ?? 6,
    monthlyBudget: goalInputs?.monthlyBudget ?? 0
  }
];

const GoalScenarioSimulator = ({ goalInputs, savedGoalId }) => {
  const [scenarios, setScenarios] = useState(() => buildDefaultScenarios(goalInputs));
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runSimulation = async (scenarioList = scenarios) => {
    if (!goalInputs) return;
    setLoading(true);
    setError('');
    try {
      const payload = scenarioList.map((s) => ({
        id: s.id,
        label: s.label,
        expectedReturn: Number(s.expectedReturn),
        ...(s.expectedInflation !== '' && s.expectedInflation !== undefined
          ? { expectedInflation: Number(s.expectedInflation) }
          : {}),
        ...(s.monthlyBudget !== '' && s.monthlyBudget !== undefined
          ? { monthlyBudget: Number(s.monthlyBudget) }
          : {})
      }));
      const res = savedGoalId
        ? await financialGoalApi.getSavedGoalScenarios(savedGoalId, payload)
        : await financialGoalApi.calculateScenariosStateless(goalInputs, payload);
      if (res?.success) {
        setResult(res.data);
      } else {
        setError(res?.error || 'Could not compute scenarios.');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to run backend scenario simulation.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (goalInputs) {
      const next = buildDefaultScenarios(goalInputs);
      setScenarios(next);
      runSimulation(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedGoalId, goalInputs?.currentCost, goalInputs?.expectedInflation, goalInputs?.durationYears, goalInputs?.monthlyBudget]);

  const updateScenario = (idx, field, val) => {
    setScenarios((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: val } : s)));
  };

  const addScenario = () => {
    if (scenarios.length >= 6) return;
    setScenarios((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        label: `Custom Scenario ${prev.length + 1}`,
        expectedReturn: 11,
        expectedInflation: goalInputs?.expectedInflation ?? 6,
        monthlyBudget: goalInputs?.monthlyBudget ?? 0
      }
    ]);
  };

  const removeScenario = (idx) => {
    if (scenarios.length <= 1) return;
    setScenarios((prev) => prev.filter((_, i) => i !== idx));
  };

  if (!goalInputs) {
    return (
      <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-8 text-center text-sm text-slate-600">
        Select or calculate a goal first to compare Conservative, Moderate, and Aggressive scenarios.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <GitCompare className="w-5 h-5 text-blue-600" />
              Goal Scenario Simulator (Conservative / Moderate / Aggressive / Custom)
            </h3>
            <p className="text-xs text-slate-500">
              Adjust assumed return %, inflation %, and monthly budget per scenario — computed deterministically on the backend.
            </p>
          </div>
          <div className="flex gap-2">
            {scenarios.length < 6 && (
              <button
                type="button"
                onClick={addScenario}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Custom Scenario
              </button>
            )}
            <button
              type="button"
              onClick={() => runSimulation(scenarios)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-300 text-white"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? 'Running...' : 'Simulate Scenarios'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {scenarios.map((sc, idx) => (
            <div key={sc.id} className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  maxLength={60}
                  value={sc.label}
                  onChange={(e) => updateScenario(idx, 'label', e.target.value)}
                  className="w-full px-2.5 py-1 border border-slate-300 rounded-md text-xs font-bold bg-white"
                />
                {scenarios.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeScenario(idx)}
                    aria-label={`Remove ${sc.label}`}
                    className="p-1 text-slate-500 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <label className="text-slate-600 block mb-0.5 font-medium">Return %</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    step="any"
                    value={sc.expectedReturn}
                    onChange={(e) => updateScenario(idx, 'expectedReturn', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs font-semibold bg-white"
                  />
                </div>
                <div>
                  <label className="text-slate-600 block mb-0.5 font-medium">Inflation %</label>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    step="any"
                    value={sc.expectedInflation ?? ''}
                    onChange={(e) => updateScenario(idx, 'expectedInflation', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs font-semibold bg-white"
                  />
                </div>
                <div>
                  <label className="text-slate-600 block mb-0.5 font-medium">Budget ₹</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={sc.monthlyBudget ?? ''}
                    onChange={(e) => updateScenario(idx, 'monthlyBudget', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs font-semibold bg-white"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {error && (
          <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-xs font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {result?.scenarios?.length > 0 && (
        <>
          <FinancialChartContainer
            title="Required Target vs. Budget Corpus Across Scenarios"
            subtitle="Shows sensitivity to return rate, inflation, and monthly commitment changes"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={result.scenarios}>
                <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
                <XAxis dataKey="label" tick={FINADVISE_TOKENS.charts.axisTick} />
                <YAxis width={78} tickFormatter={formatINRCompact} tick={FINADVISE_TOKENS.charts.axisTick} />
                <Tooltip
                  formatter={(val) => formatINR(val)}
                  contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                />
                <Legend />
                <Bar
                  dataKey="projectedCorpusWithBudget"
                  fill={FINADVISE_TOKENS.charts.returns}
                  name="Projected Corpus (at Budget)"
                />
                <Bar
                  dataKey="futureGoalAmount"
                  fill={FINADVISE_TOKENS.charts.target}
                  name="Future Goal Target"
                />
              </BarChart>
            </ResponsiveContainer>
          </FinancialChartContainer>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Scenario</th>
                    <th className="px-4 py-3">Return / Inf</th>
                    <th className="px-4 py-3">Future Target</th>
                    <th className="px-4 py-3">Required SIP/mo</th>
                    <th className="px-4 py-3">Total Invested</th>
                    <th className="px-4 py-3">Est. Returns</th>
                    <th className="px-4 py-3">Feasibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.scenarios.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{row.label}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {row.expectedReturn}% ret · {row.expectedInflation}% inf
                      </td>
                      <td className="px-4 py-3 tabular-nums">{formatINR(row.futureGoalAmount)}</td>
                      <td className="px-4 py-3 font-bold text-blue-700 tabular-nums">
                        {formatINR(row.requiredMonthlySip)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">{formatINRCompact(row.totalInvestment)}</td>
                      <td className="px-4 py-3 text-emerald-700 tabular-nums">
                        {formatINRCompact(row.estimatedInvestmentReturns)}
                      </td>
                      <td className="px-4 py-3">
                        <FinancialStatusBadge
                          status={row.isFeasible ? 'success' : 'warning'}
                          label={
                            row.isFeasible
                              ? 'Feasible'
                              : `Short ${formatINRCompact(row.shortfallWithBudget)}`
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="p-3 bg-slate-50 border-t border-slate-100">
              <FinancialInsightCard tone="warning">{result.assumptionDisclaimer}</FinancialInsightCard>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default GoalScenarioSimulator;
