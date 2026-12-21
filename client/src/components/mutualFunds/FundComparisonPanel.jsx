import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { X, Calculator, AlertCircle } from 'lucide-react';
import { formatINR, formatINRCompact } from '../../utils/sipCalculations';

const COLORS = ['#2563EB', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];

function fmtPct(v) {
  return v !== null && v !== undefined ? `${v}%` : 'Unavailable';
}

const FundComparisonPanel = ({
  comparisonData,
  selectedSchemes = [],
  loading,
  error,
  monthlySipAmount,
  onChangeMonthlySip,
  onRunComparison,
  onRemoveScheme,
  onClearAll,
  onCalculateSip
}) => {
  const schemes = comparisonData?.schemes || [];
  const windowInfo = comparisonData?.observationWindow || {};

  const returnBarData = schemes.map((s) => ({
    name: s.schemeName.slice(0, 18),
    '1Y CAGR': s.returns?.oneYearCAGR,
    '3Y CAGR': s.returns?.threeYearsCAGR,
    '5Y CAGR': s.returns?.fiveYearsCAGR,
    'SIP XIRR': s.historicalSip?.available ? s.historicalSip.xirrPct : null
  }));

  const riskBarData = schemes.map((s) => ({
    name: s.schemeName.slice(0, 18),
    'Volatility (%)': s.riskMetrics?.annualizedVolatilityPct,
    'Max Drawdown (%)':
      s.riskMetrics?.maxDrawdownPct !== null && s.riskMetrics?.maxDrawdownPct !== undefined
        ? Math.abs(s.riskMetrics.maxDrawdownPct)
        : null
  }));

  return (
    <div className="bg-white border border-purple-200 rounded-xl p-4 sm:p-6 space-y-5 shadow-sm">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-800">
            Mutual Fund Comparison ({selectedSchemes.length}/5 selected)
          </h3>
          <p className="text-xs text-gray-500">
            Compare up to 5 schemes over a consistent overlapping NAV observation window.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs bg-gray-50 border rounded-lg px-2.5 py-1.5">
            <span className="text-gray-600 font-medium">SIP ₹:</span>
            <input
              type="number"
              min="100"
              step="any"
              value={monthlySipAmount}
              onChange={(e) => onChangeMonthlySip(Number(e.target.value) || 5000)}
              className="w-20 bg-transparent font-semibold text-blue-700 focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={selectedSchemes.length < 2 || loading}
            onClick={onRunComparison}
            className="bg-purple-600 hover:bg-purple-700 disabled:bg-gray-300 text-white px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold"
          >
            {loading ? 'Comparing...' : 'Compare Selected'}
          </button>
          {selectedSchemes.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs text-gray-600 hover:text-red-600 px-2 py-1"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* Selected Scheme Chips */}
      {selectedSchemes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedSchemes.map((s) => (
            <span
              key={s.schemeCode}
              className="inline-flex items-center gap-1.5 bg-purple-50 border border-purple-200 text-purple-900 text-xs font-medium px-3 py-1 rounded-full"
            >
              <span>
                #{s.schemeCode} {s.schemeName.slice(0, 32)}
              </span>
              <button
                type="button"
                onClick={() => onRemoveScheme(s.schemeCode)}
                className="text-purple-500 hover:text-red-600"
                aria-label={`Remove ${s.schemeName}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-xs sm:text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {selectedSchemes.length < 2 && (
        <div className="bg-gray-50 border border-dashed border-gray-200 rounded-lg p-6 text-center text-sm text-gray-600">
          Click <strong>Compare</strong> on any 2 to 5 mutual funds from Discover or Watchlist to inspect side-by-side returns, risk, and SIP simulations.
        </div>
      )}

      {schemes.length >= 2 && (
        <div className="space-y-6">
          <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-xs text-blue-900 flex flex-wrap justify-between gap-2">
            <span>
              <strong>Consistent Observation Period:</strong>{' '}
              {windowInfo.consistentPeriodApplied
                ? `${windowInfo.commonStartDate} to ${windowInfo.commonEndDate}`
                : 'No common overlapping NAV window across all selected schemes'}
            </span>
            <span>All missing disclosures are shown as Unavailable.</span>
          </div>

          {/* Side-by-Side Comparison Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-gray-100 text-gray-700">
                  <th className="p-2.5 text-left border-b">Metric</th>
                  {schemes.map((s) => (
                    <th key={s.schemeCode} className="p-2.5 text-left border-b min-w-[160px]">
                      <div className="font-bold text-gray-900">{s.schemeName}</div>
                      <div className="text-[11px] font-normal text-gray-500">
                        #{s.schemeCode} · {s.planType || 'Unknown'}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b">
                  <td className="p-2.5 font-medium text-gray-600">AMC</td>
                  {schemes.map((s) => (
                    <td key={s.schemeCode} className="p-2.5">{s.fundHouse || 'Unavailable'}</td>
                  ))}
                </tr>
                <tr className="border-b">
                  <td className="p-2.5 font-medium text-gray-600">Category</td>
                  {schemes.map((s) => (
                    <td key={s.schemeCode} className="p-2.5">
                      {s.category || 'Unavailable'}
                      {s.subCategory ? ` (${s.subCategory})` : ''}
                    </td>
                  ))}
                </tr>
                <tr className="border-b">
                  <td className="p-2.5 font-medium text-gray-600">Latest NAV</td>
                  {schemes.map((s) => (
                    <td key={s.schemeCode} className="p-2.5 font-semibold">
                      {s.latestNAV !== null ? `₹${s.latestNAV} (${s.latestNAVDate})` : 'Unavailable'}
                    </td>
                  ))}
                </tr>
                <tr className="border-b">
                  <td className="p-2.5 font-medium text-gray-600">1Y / 3Y / 5Y CAGR</td>
                  {schemes.map((s) => (
                    <td key={s.schemeCode} className="p-2.5">
                      {fmtPct(s.returns?.oneYearCAGR)} / {fmtPct(s.returns?.threeYearsCAGR)} /{' '}
                      {fmtPct(s.returns?.fiveYearsCAGR)}
                    </td>
                  ))}
                </tr>
                <tr className="border-b bg-purple-50/30">
                  <td className="p-2.5 font-medium text-gray-700">
                    Historical SIP ({formatINR(comparisonData.monthlySipAmount)}/mo)
                  </td>
                  {schemes.map((s) => (
                    <td key={s.schemeCode} className="p-2.5">
                      {s.historicalSip?.available ? (
                        <div>
                          <div className="font-bold text-purple-800">
                            XIRR: {fmtPct(s.historicalSip.xirrPct)}
                          </div>
                          <div className="text-[11px] text-gray-600">
                            Corpus: {formatINR(s.historicalSip.finalCorpus)} (Invested:{' '}
                            {formatINR(s.historicalSip.totalInvested)})
                          </div>
                        </div>
                      ) : (
                        <span className="text-gray-400">Unavailable</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr className="border-b">
                  <td className="p-2.5 font-medium text-gray-600">Volatility / Max Drawdown</td>
                  {schemes.map((s) => (
                    <td key={s.schemeCode} className="p-2.5">
                      {fmtPct(s.riskMetrics?.annualizedVolatilityPct)} /{' '}
                      {fmtPct(s.riskMetrics?.maxDrawdownPct)}
                    </td>
                  ))}
                </tr>
                <tr className="border-b">
                  <td className="p-2.5 font-medium text-gray-600">Expense Ratio / AUM</td>
                  {schemes.map((s) => (
                    <td key={s.schemeCode} className="p-2.5">
                      {s.expenseRatio !== null ? `${s.expenseRatio}%` : 'Unavailable'} /{' '}
                      {s.aumCrores !== null ? `₹${s.aumCrores} Cr` : 'Unavailable'}
                    </td>
                  ))}
                </tr>
                <tr className="border-b">
                  <td className="p-2.5 font-medium text-gray-600">Riskometer / Benchmark</td>
                  {schemes.map((s) => (
                    <td key={s.schemeCode} className="p-2.5">
                      {s.riskometer || 'Unavailable'} / {s.benchmark || 'Unavailable'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-2.5 font-medium text-gray-600">SIP Planner</td>
                  {schemes.map((s) => (
                    <td key={s.schemeCode} className="p-2.5">
                      <button
                        type="button"
                        onClick={() => onCalculateSip(s, s.historicalSip)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900"
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        Calculate SIP
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Normalized NAV Chart */}
          {comparisonData.navComparisonSeries?.length > 0 && (
            <div className="bg-gray-50/70 border border-gray-200 rounded-xl p-4 space-y-2">
              <h4 className="text-sm font-semibold text-gray-800">
                Normalized NAV Growth Comparison (Rebased to 100 on {windowInfo.commonStartDate})
              </h4>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={comparisonData.navComparisonSeries}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    {schemes.map((s, idx) => (
                      <Line
                        key={s.schemeCode}
                        type="monotone"
                        dataKey={`idx_${s.schemeCode}`}
                        name={s.schemeName.slice(0, 24)}
                        stroke={COLORS[idx % COLORS.length]}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Returns & Risk Bar Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-gray-50/70 border border-gray-200 rounded-xl p-4 space-y-2">
              <h4 className="text-sm font-semibold text-gray-800">
                Historical Return &amp; SIP XIRR Comparison (%)
              </h4>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={returnBarData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => `${v}%`} />
                    <Tooltip formatter={(v) => (v !== null ? `${v}%` : 'Unavailable')} />
                    <Legend />
                    <Bar dataKey="1Y CAGR" fill="#2563EB" />
                    <Bar dataKey="3Y CAGR" fill="#10B981" />
                    <Bar dataKey="SIP XIRR" fill="#8B5CF6" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-gray-50/70 border border-gray-200 rounded-xl p-4 space-y-2">
              <h4 className="text-sm font-semibold text-gray-800">
                Risk Comparison: Volatility &amp; Max Drawdown Magnitude (%)
              </h4>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={riskBarData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => `${v}%`} />
                    <Tooltip formatter={(v) => (v !== null ? `${v}%` : 'Unavailable')} />
                    <Legend />
                    <Bar dataKey="Volatility (%)" fill="#F59E0B" />
                    <Bar dataKey="Max Drawdown (%)" fill="#EF4444" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FundComparisonPanel;
