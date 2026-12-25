import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { Plus, Pencil, Trash2, Check, X, ArrowUpRight, AlertCircle } from 'lucide-react';
import {
  evaluateScenario,
  buildComparisonTimeline,
  formatINR,
  formatINRCompact
} from '../../utils/sipCalculations';
import { validateScenarioInputs } from '../../utils/sipValidation';
import { FINADVISE_TOKENS } from '../../theme/designTokens';
import { FinancialChartContainer, FinancialEmptyState } from '../ui';

const LINE_COLORS = FINADVISE_TOKENS.charts.seriesPalette;

const ScenarioComparisonSection = ({
  scenarios,
  canAddCurrent = true,
  currentValidationError = '',
  onAddCurrentScenario,
  onAddCustomScenario,
  onUpdateScenario,
  onRemoveScenario,
  onApplyScenarioToCalculator
}) => {
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({});
  const [editError, setEditError] = useState('');
  const [chartType, setChartType] = useState('bar');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customError, setCustomError] = useState('');
  const [customDraft, setCustomDraft] = useState({
    label: '',
    monthlyInvestment: 10000,
    period: 15,
    expectedReturn: 12,
    stepUpValue: 0,
    stepUpType: 'percentage',
    contributionTiming: 'beginning'
  });

  const evaluatedScenarios = useMemo(
    () => scenarios.map((sc, idx) => evaluateScenario(sc, idx)),
    [scenarios]
  );

  const validScenarios = useMemo(
    () => evaluatedScenarios.filter((sc) => sc.isValid !== false),
    [evaluatedScenarios]
  );

  const timelineData = useMemo(
    () => buildComparisonTimeline(evaluatedScenarios),
    [evaluatedScenarios]
  );

  const startEditing = (scenario) => {
    setEditingId(scenario.id);
    setEditError('');
    setEditDraft({
      label: scenario.label,
      monthlyInvestment: scenario.monthlyInvestment,
      period: scenario.period,
      expectedReturn: scenario.expectedReturn,
      stepUpValue: scenario.stepUpValue || 0,
      stepUpType: scenario.stepUpType === 'fixed' ? 'fixed' : 'percentage',
      contributionTiming: scenario.contributionTiming || 'beginning'
    });
  };

  const saveEdit = (id) => {
    const validation = validateScenarioInputs(editDraft);
    if (!validation.valid) {
      setEditError(validation.message);
      return;
    }
    const sanitized = validation.sanitized;
    const isStepUp = sanitized.stepUpValue !== undefined && sanitized.stepUpValue > 0;
    onUpdateScenario(id, {
      label: editDraft.label?.trim() || 'Scenario',
      monthlyInvestment: isStepUp
        ? sanitized.initialMonthlyInvestment
        : sanitized.monthlyInvestment,
      period: sanitized.years,
      expectedReturn: sanitized.annualReturn,
      stepUpType: isStepUp ? sanitized.stepUpType : 'percentage',
      stepUpValue: isStepUp ? sanitized.stepUpValue : 0,
      contributionTiming: sanitized.contributionTiming
    });
    setEditError('');
    setEditingId(null);
  };

  const handleCreateCustom = (e) => {
    e.preventDefault();
    const validation = validateScenarioInputs(customDraft);
    if (!validation.valid) {
      setCustomError(validation.message);
      return;
    }
    const sanitized = validation.sanitized;
    const isStepUp = sanitized.stepUpValue !== undefined && sanitized.stepUpValue > 0;

    onAddCustomScenario({
      label: customDraft.label.trim() || `Scenario ${scenarios.length + 1}`,
      monthlyInvestment: isStepUp
        ? sanitized.initialMonthlyInvestment
        : sanitized.monthlyInvestment,
      period: sanitized.years,
      expectedReturn: sanitized.annualReturn,
      stepUpType: isStepUp ? sanitized.stepUpType : 'percentage',
      stepUpValue: isStepUp ? sanitized.stepUpValue : 0,
      contributionTiming: sanitized.contributionTiming
    });
    setCustomError('');
    setCustomDraft({
      label: '',
      monthlyInvestment: 10000,
      period: 15,
      expectedReturn: 12,
      stepUpValue: 0,
      stepUpType: 'percentage',
      contributionTiming: 'beginning'
    });
    setShowCustomForm(false);
  };

  return (
    <div className="bg-white border border-blue-100 rounded-xl p-4 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-gray-800">Scenario Comparison</h3>
          <p className="text-xs sm:text-sm text-gray-500">
            Compare multiple SIP amounts, durations, return rates, and step-up strategies side by side.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canAddCurrent}
            title={!canAddCurrent ? currentValidationError : 'Snapshot current calculator into comparison'}
            onClick={onAddCurrentScenario}
            className="inline-flex items-center gap-1.5 bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Scenario
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCustomForm((prev) => !prev);
              setCustomError('');
            }}
            className="inline-flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
          >
            {showCustomForm ? 'Close Form' : '+ Custom Scenario'}
          </button>
        </div>
      </div>

      {showCustomForm && (
        <form
          onSubmit={handleCreateCustom}
          className="bg-blue-50/70 border border-blue-200 rounded-lg p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Scenario Name</label>
              <input
                type="text"
                placeholder="e.g. Aggressive 15%"
                value={customDraft.label}
                onChange={(e) => setCustomDraft({ ...customDraft, label: e.target.value })}
                className="w-full px-2.5 py-1.5 text-sm border rounded-md bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Monthly SIP (₹)</label>
              <input
                type="number"
                step="500"
                value={customDraft.monthlyInvestment}
                onChange={(e) => {
                  setCustomError('');
                  setCustomDraft({ ...customDraft, monthlyInvestment: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 text-sm border rounded-md bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Years (1-50)</label>
              <input
                type="number"
                value={customDraft.period}
                onChange={(e) => {
                  setCustomError('');
                  setCustomDraft({ ...customDraft, period: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 text-sm border rounded-md bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Return % (0-50)</label>
              <input
                type="number"
                step="0.5"
                value={customDraft.expectedReturn}
                onChange={(e) => {
                  setCustomError('');
                  setCustomDraft({ ...customDraft, expectedReturn: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 text-sm border rounded-md bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Step-Up Type</label>
              <select
                value={customDraft.stepUpType}
                onChange={(e) => {
                  setCustomError('');
                  setCustomDraft({ ...customDraft, stepUpType: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 text-sm border rounded-md bg-white"
              >
                <option value="percentage">% Annual (0-100)</option>
                <option value="fixed">₹ Fixed Annual</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                {customDraft.stepUpType === 'fixed' ? 'Step-Up (₹)' : 'Step-Up (%)'}
              </label>
              <input
                type="number"
                step={customDraft.stepUpType === 'fixed' ? '500' : '1'}
                value={customDraft.stepUpValue}
                onChange={(e) => {
                  setCustomError('');
                  setCustomDraft({ ...customDraft, stepUpValue: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 text-sm border rounded-md bg-white"
              />
            </div>
            <button
              type="submit"
              className="bg-green-600 hover:bg-green-700 text-white px-4 py-1.5 rounded-md text-sm font-medium"
            >
              Save Scenario
            </button>
          </div>
          {customError && (
            <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{customError}</span>
            </div>
          )}
        </form>
      )}

      {editError && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{editError}</span>
        </div>
      )}

      {evaluatedScenarios.length === 0 ? (
        <FinancialEmptyState
          icon={Plus}
          title="No comparison scenarios yet"
          description="Click Add Scenario to snapshot your current sliders or create a custom scenario to compare maturity, duration, returns, and step-up strategies."
        />
      ) : (
        <>
          <div className="w-full max-w-full overflow-x-auto rounded-lg border border-gray-200">
            <table className="min-w-[680px] w-full text-sm">
              <thead>
                <tr className="bg-gray-100 text-gray-700">
                  <th className="p-2.5 text-left">Scenario</th>
                  <th className="p-2.5 text-right">Monthly Investment</th>
                  <th className="p-2.5 text-center">Time Period</th>
                  <th className="p-2.5 text-center">Return Rate</th>
                  <th className="p-2.5 text-center">Step-Up</th>
                  <th className="p-2.5 text-right">Total Invested</th>
                  <th className="p-2.5 text-right">Maturity Value</th>
                  <th className="p-2.5 text-center">Multiple</th>
                  <th className="p-2.5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {evaluatedScenarios.map((scenario) => {
                  const isEditing = editingId === scenario.id;
                  return (
                    <tr key={scenario.id} className="border-b hover:bg-blue-50/30">
                      <td className="p-2.5 font-medium text-gray-800">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editDraft.label}
                            onChange={(e) => setEditDraft({ ...editDraft, label: e.target.value })}
                            className="w-32 px-2 py-1 border rounded text-xs"
                          />
                        ) : (
                          scenario.label
                        )}
                      </td>
                      <td className="p-2.5 text-right">
                        {isEditing ? (
                          <input
                            type="number"
                            step="500"
                            value={editDraft.monthlyInvestment}
                            onChange={(e) => {
                              setEditError('');
                              setEditDraft({ ...editDraft, monthlyInvestment: e.target.value });
                            }}
                            className="w-24 px-2 py-1 border rounded text-xs text-right"
                          />
                        ) : (
                          formatINR(scenario.monthlyInvestment)
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        {isEditing ? (
                          <input
                            type="number"
                            value={editDraft.period}
                            onChange={(e) => {
                              setEditError('');
                              setEditDraft({ ...editDraft, period: e.target.value });
                            }}
                            className="w-16 px-2 py-1 border rounded text-xs text-center"
                          />
                        ) : (
                          `${scenario.period} Years`
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        {isEditing ? (
                          <input
                            type="number"
                            step="0.5"
                            value={editDraft.expectedReturn}
                            onChange={(e) => {
                              setEditError('');
                              setEditDraft({ ...editDraft, expectedReturn: e.target.value });
                            }}
                            className="w-16 px-2 py-1 border rounded text-xs text-center"
                          />
                        ) : (
                          `${scenario.expectedReturn}%`
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        {isEditing ? (
                          <div className="flex items-center justify-center gap-1">
                            <select
                              value={editDraft.stepUpType}
                              onChange={(e) => {
                                setEditError('');
                                setEditDraft({ ...editDraft, stepUpType: e.target.value });
                              }}
                              className="px-1 py-1 border rounded text-xs"
                            >
                              <option value="percentage">%</option>
                              <option value="fixed">₹</option>
                            </select>
                            <input
                              type="number"
                              value={editDraft.stepUpValue}
                              onChange={(e) => {
                                setEditError('');
                                setEditDraft({ ...editDraft, stepUpValue: e.target.value });
                              }}
                              className="w-16 px-2 py-1 border rounded text-xs text-center"
                            />
                          </div>
                        ) : scenario.stepUpValue > 0 ? (
                          <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs">
                            {scenario.stepUpType === 'fixed'
                              ? `+${formatINR(scenario.stepUpValue)}`
                              : `+${scenario.stepUpValue}%`}
                          </span>
                        ) : (
                          <span className="text-gray-400">Flat</span>
                        )}
                      </td>
                      <td className="p-2.5 text-right text-blue-700 font-medium">
                        {scenario.isValid === false ? '—' : formatINR(scenario.totalInvested)}
                      </td>
                      <td className="p-2.5 text-right font-bold text-green-700">
                        {scenario.isValid === false ? (
                          <span className="text-xs text-red-600 font-normal">
                            {scenario.validationError}
                          </span>
                        ) : (
                          formatINR(scenario.maturityValue)
                        )}
                      </td>
                      <td className="p-2.5 text-center font-semibold text-purple-700">
                        {scenario.isValid === false
                          ? '—'
                          : `${scenario.returnsMultiple.toFixed(2)}x`}
                      </td>
                      <td className="p-2.5">
                        <div className="flex items-center justify-center gap-1">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => saveEdit(scenario.id)}
                                title="Save changes"
                                className="p-1 text-green-600 hover:bg-green-50 rounded"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setEditError('');
                                }}
                                title="Cancel"
                                className="p-1 text-gray-500 hover:bg-gray-100 rounded"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              {onApplyScenarioToCalculator && scenario.isValid !== false && (
                                <button
                                  type="button"
                                  onClick={() => onApplyScenarioToCalculator(scenario)}
                                  title="Load into calculator"
                                  className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                                >
                                  <ArrowUpRight className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => startEditing(scenario)}
                                title="Edit scenario"
                                className="p-1 text-amber-600 hover:bg-amber-50 rounded"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveScenario(scenario.id)}
                                title="Delete scenario"
                                className="p-1 text-red-500 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {validScenarios.length > 0 && (
            <div className="pt-2">
              <FinancialChartContainer
                title="Interactive Scenario Comparison Chart"
                subtitle="Compare total invested capital vs. compounding returns or year-by-year accumulation across scenarios."
                actions={
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setChartType('bar')}
                      className={`px-3 py-1 rounded-md font-medium ${
                        chartType === 'bar'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Corpus Breakdown
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartType('line')}
                      className={`px-3 py-1 rounded-md font-medium ${
                        chartType === 'line'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Growth Trajectory
                    </button>
                  </div>
                }
              >
                <ResponsiveContainer width="100%" height="100%">
                  {chartType === 'bar' ? (
                    <BarChart data={validScenarios}>
                      <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
                      <XAxis dataKey="label" tick={FINADVISE_TOKENS.charts.axisTick} />
                      <YAxis width={80} tickFormatter={formatINRCompact} tick={FINADVISE_TOKENS.charts.axisTick} />
                      <Tooltip formatter={(value) => formatINR(value)} contentStyle={FINADVISE_TOKENS.charts.tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar
                        dataKey="totalInvested"
                        stackId="corpus"
                        fill={FINADVISE_TOKENS.charts.invested}
                        name="Total Invested"
                      />
                      <Bar
                        dataKey="totalInterest"
                        stackId="corpus"
                        fill={FINADVISE_TOKENS.charts.returns}
                        name="Estimated Returns"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  ) : (
                    <LineChart data={timelineData}>
                      <CartesianGrid strokeDasharray="3 3" stroke={FINADVISE_TOKENS.charts.gridStroke} />
                      <XAxis dataKey="yearLabel" tick={FINADVISE_TOKENS.charts.axisTick} />
                      <YAxis width={80} tickFormatter={formatINRCompact} tick={FINADVISE_TOKENS.charts.axisTick} />
                      <Tooltip
                        formatter={(value) => (value !== null ? formatINR(value) : '—')}
                        contentStyle={FINADVISE_TOKENS.charts.tooltipStyle}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      {evaluatedScenarios.map((scenario, idx) =>
                        scenario.isValid === false ? null : (
                          <Line
                            key={scenario.id}
                            type="monotone"
                            dataKey={`scenario_${idx}`}
                            name={scenario.label}
                            stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                            strokeWidth={2.5}
                            dot={false}
                            connectNulls={false}
                          />
                        )
                      )}
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </FinancialChartContainer>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ScenarioComparisonSection;
