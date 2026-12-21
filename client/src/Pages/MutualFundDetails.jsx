import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  ArrowLeft,
  Calculator,
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldAlert
} from 'lucide-react';
import NavBar from '../components/NavBar';
import { mutualFundApi } from '../services/mutualFundApi';
import AiFundAssistantPanel from '../components/mutualFunds/AiFundAssistantPanel';
import { formatINR, formatINRCompact } from '../utils/sipCalculations';

function fmtPct(v) {
  if (v === null || v === undefined) return 'Unavailable';
  return `${v > 0 ? '+' : ''}${v}%`;
}

const MutualFundDetails = ({
  schemeCodeProp = null,
  onBack = null,
  onCalculateSip = null,
  preferences = null
}) => {
  const params = useParams();
  const navigate = useNavigate();
  const schemeCode = schemeCodeProp || params.schemeCode;
  const isEmbedded = Boolean(schemeCodeProp);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fundData, setFundData] = useState(null);
  const [navHistory, setNavHistory] = useState([]);

  // Historical SIP simulator state
  const [sipAmount, setSipAmount] = useState(preferences?.monthlyInvestment || 5000);
  const [sipStartDate, setSipStartDate] = useState('');
  const [sipEndDate, setSipEndDate] = useState('');
  const [sipTiming, setSipTiming] = useState('beginning');
  const [sipSimLoading, setSipSimLoading] = useState(false);
  const [sipSimData, setSipSimData] = useState(null);

  useEffect(() => {
    if (!schemeCode) return;
    let active = true;

    const loadFund = async () => {
      setLoading(true);
      setError('');
      try {
        const [detailRes, histRes] = await Promise.all([
          mutualFundApi.getFundDetails(schemeCode),
          mutualFundApi.getNavHistory(schemeCode, { limit: 500, sortOrder: 'asc' })
        ]);

        if (!active) return;
        if (detailRes.success) {
          setFundData(detailRes.data);
          const perf = detailRes.data.performance;
          if (perf?.firstStoredNAVDate && perf?.latestNAVDate) {
            setSipStartDate(perf.firstStoredNAVDate);
            setSipEndDate(perf.latestNAVDate);
          }
        }
        if (histRes.success) {
          setNavHistory(histRes.data || []);
        }
      } catch (err) {
        if (active) {
          setError(err.response?.data?.error || 'Failed to load mutual fund details');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadFund();
    return () => {
      active = false;
    };
  }, [schemeCode]);

  const runHistoricalSip = async (e) => {
    if (e) e.preventDefault();
    setSipSimLoading(true);
    try {
      const res = await mutualFundApi.simulateHistoricalSip({
        schemeCode,
        monthlyAmount: Number(sipAmount) || 5000,
        startDate: sipStartDate || undefined,
        endDate: sipEndDate || undefined,
        contributionTiming: sipTiming
      });
      if (res.success) {
        setSipSimData(res.data);
      }
    } catch (err) {
      setSipSimData({
        simulation: {
          available: false,
          reason: err.response?.data?.error || 'Simulation failed'
        },
        presetPeriods: []
      });
    } finally {
      setSipSimLoading(false);
    }
  };

  useEffect(() => {
    if (fundData?.performance?.observationsCount >= 2) {
      runHistoricalSip();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fundData?.schemeCode]);

  const handleCalculateSipClick = () => {
    const presetList = sipSimData?.presetPeriods || fundData?.presetHistoricalSips || [];
    const bestPreset =
      presetList.find((p) => p.period === '5Y' && p.available) ||
      presetList.find((p) => p.period === '3Y' && p.available) ||
      presetList.find((p) => p.period === '1Y' && p.available) ||
      null;

    if (onCalculateSip) {
      onCalculateSip(fundData, bestPreset, Number(sipAmount) || 5000);
    } else {
      navigate('/ppf', {
        state: {
          openCalculator: 'sip',
          fundContext: {
            schemeCode: fundData.schemeCode,
            schemeName: fundData.schemeName,
            latestNAV: fundData.latestNAV,
            latestNAVDate: fundData.latestNAVDate,
            dataSource: fundData.dataSource,
            historicalSip: bestPreset
          },
          monthlyInvestment: Number(sipAmount) || 5000
        }
      });
    }
  };

  const content = (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => (onBack ? onBack() : navigate('/mutual-funds'))}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Mutual Fund Discovery
        </button>

        {fundData && (
          <button
            type="button"
            onClick={handleCalculateSipClick}
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-semibold shadow-sm"
          >
            <Calculator className="w-4 h-4" />
            Calculate Future SIP with FinAdvise Planner
          </button>
        )}
      </div>

      {loading && (
        <div className="bg-white rounded-xl p-10 text-center text-gray-500 border">
          Loading verified mutual fund analytics...
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-6">
          {error}
        </div>
      )}

      {!loading && !error && fundData && (
        <>
          {/* 1. Overview */}
          <div className="bg-white border border-blue-100 rounded-xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap gap-2">
                  <span className="text-xs font-mono bg-gray-100 px-2.5 py-0.5 rounded">
                    Scheme Code: {fundData.schemeCode}
                  </span>
                  {fundData.planType && (
                    <span className="text-xs font-semibold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full">
                      {fundData.planType} Plan
                    </span>
                  )}
                  {fundData.optionType && (
                    <span className="text-xs font-semibold bg-purple-100 text-purple-800 px-2.5 py-0.5 rounded-full">
                      {fundData.optionType}
                    </span>
                  )}
                  {fundData.category && (
                    <span className="text-xs bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full">
                      {fundData.category}
                      {fundData.subCategory ? ` · ${fundData.subCategory}` : ''}
                    </span>
                  )}
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-gray-900">
                  {fundData.schemeName}
                </h1>
                <p className="text-sm text-gray-600">
                  AMC: <strong>{fundData.fundHouse || 'Unavailable'}</strong>
                </p>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-3 text-right shrink-0">
                <span className="text-xs text-blue-700 font-medium block">Latest Verified NAV</span>
                <span className="text-2xl font-bold text-blue-900">
                  {fundData.latestNAV !== null ? `₹${fundData.latestNAV}` : 'Unavailable'}
                </span>
                <span className="text-xs text-blue-700 block">
                  Date: {fundData.dataFreshness?.isoDate || 'Unavailable'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-gray-50 rounded-lg px-3 py-2">
              <span className="inline-flex items-center gap-1.5 text-gray-700">
                {fundData.dataFreshness?.isStale ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                )}
                Source: <strong>{fundData.dataSource || 'mfnav.in'}</strong> · Stored NAV range:{' '}
                <strong>
                  {fundData.performance?.firstStoredNAVDate || 'N/A'} to{' '}
                  {fundData.performance?.latestNAVDate || 'N/A'}
                </strong>{' '}
                ({fundData.performance?.observationsCount || 0} business-day observations)
              </span>
              <span className="text-gray-500">
                Past performance does not guarantee future results.
              </span>
            </div>
          </div>

          {/* 2. Historical Performance */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-800">2. Historical Performance</h2>
              <span className="text-xs text-gray-500">
                CAGR = (End NAV / Start NAV)^(365.25 / Days) - 1 · Self-computed from MongoDB NAV history
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-center text-xs">
              {[
                { label: '1M Return', val: fundData.performance?.returns?.oneMonth },
                { label: '3M Return', val: fundData.performance?.returns?.threeMonths },
                { label: '6M Return', val: fundData.performance?.returns?.sixMonths },
                { label: '1Y CAGR', val: fundData.performance?.returns?.oneYearCAGR },
                { label: '3Y CAGR', val: fundData.performance?.returns?.threeYearsCAGR },
                { label: '5Y CAGR', val: fundData.performance?.returns?.fiveYearsCAGR },
                { label: '10Y CAGR', val: fundData.performance?.returns?.tenYearsCAGR },
                { label: 'Since 1st NAV', val: fundData.performance?.returns?.sinceFirstStoredNAV }
              ].map((item) => (
                <div key={item.label} className="bg-gray-50 border border-gray-100 rounded-lg p-3">
                  <span className="text-gray-500 block mb-1">{item.label}</span>
                  <span
                    className={`text-sm font-bold ${
                      item.val === null || item.val === undefined
                        ? 'text-gray-400 font-normal'
                        : item.val >= 0
                          ? 'text-emerald-700'
                          : 'text-red-600'
                    }`}
                  >
                    {fmtPct(item.val)}
                  </span>
                </div>
              ))}
            </div>
            {fundData.performance?.availabilityReasons && (
              <div className="text-[11px] text-gray-500 flex flex-wrap gap-3">
                {['oneYearCAGR', 'threeYearsCAGR', 'fiveYearsCAGR', 'tenYearsCAGR']
                  .filter((k) => fundData.performance.availabilityReasons[k])
                  .map((k) => (
                    <span key={k}>• {fundData.performance.availabilityReasons[k]}</span>
                  ))}
              </div>
            )}
          </div>

          {/* 3. NAV History Chart */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-800">3. NAV History</h2>
              <span className="text-xs text-gray-500">
                Dataset: {fundData.performance?.firstStoredNAVDate || 'Unavailable'} to{' '}
                {fundData.performance?.latestNAVDate || 'Unavailable'} · Source:{' '}
                {fundData.dataSource || 'mfnav.in'}
              </span>
            </div>

            {navHistory.length < 2 ? (
              <p className="text-sm text-gray-500 py-6 text-center bg-gray-50 rounded-lg">
                Insufficient historical NAV records stored to plot NAV chart (run historical backfill for this scheme).
              </p>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={navHistory}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="navDate" tick={{ fontSize: 11 }} />
                    <YAxis domain={['auto', 'auto']} tickFormatter={(v) => `₹${v}`} />
                    <Tooltip formatter={(v) => `₹${v}`} />
                    <Area
                      type="monotone"
                      dataKey="nav"
                      stroke="#2563EB"
                      fill="#93C5FD"
                      name="NAV (₹)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 4. Historical SIP Calculator */}
          <div className="bg-white border border-emerald-200 rounded-xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-gray-800">
                  4. Historical SIP Performance Simulator
                </h2>
                <p className="text-xs text-gray-600">
                  Simulates actual monthly unit allotment using historical NAVs. Holiday dates shift to the next available business-day NAV (within 10 days).
                </p>
              </div>
              <span className="text-xs bg-purple-50 text-purple-800 px-2.5 py-1 rounded-full font-medium">
                XIRR = Cashflow Annualized Return (≠ Point-to-Point CAGR)
              </span>
            </div>

            <form
              onSubmit={runHistoricalSip}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end bg-emerald-50/60 p-4 rounded-xl border border-emerald-100"
            >
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Monthly SIP (₹)
                </label>
                <input
                  type="number"
                  min="100"
                  step="any"
                  value={sipAmount}
                  onChange={(e) => setSipAmount(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Start Date</label>
                <input
                  type="date"
                  value={sipStartDate}
                  onChange={(e) => setSipStartDate(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">End Date</label>
                <input
                  type="date"
                  value={sipEndDate}
                  onChange={(e) => setSipEndDate(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Timing</label>
                <select
                  value={sipTiming}
                  onChange={(e) => setSipTiming(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                >
                  <option value="beginning">Beginning of Month</option>
                  <option value="end">End of Month</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={sipSimLoading}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-semibold"
              >
                {sipSimLoading ? 'Simulating...' : 'Run Historical SIP'}
              </button>
            </form>

            {/* Preset Period Cards (1Y, 3Y, 5Y, 10Y) */}
            {sipSimData?.presetPeriods?.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {sipSimData.presetPeriods.map((p) => (
                  <div key={p.period} className="border border-gray-200 rounded-lg p-3 text-xs bg-gray-50">
                    <div className="font-bold text-gray-800 mb-1">{p.period} Historical SIP</div>
                    {p.available ? (
                      <div className="space-y-0.5">
                        <div>Invested: {formatINR(p.totalInvested)}</div>
                        <div>
                          Final Value: <strong className="text-emerald-700">{formatINR(p.finalCorpus)}</strong>
                        </div>
                        <div>
                          SIP XIRR: <strong className="text-purple-700">{fmtPct(p.xirrPct)}</strong>
                        </div>
                      </div>
                    ) : (
                      <span className="text-gray-400">{p.reason}</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Simulation Output + Growth Chart */}
            {sipSimData?.simulation?.available ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  <div className="bg-blue-50 p-3 rounded-lg">
                    <span className="text-blue-700 block">Total Invested</span>
                    <strong className="text-sm text-blue-900">
                      {formatINR(sipSimData.simulation.summary.totalInvested)}
                    </strong>
                  </div>
                  <div className="bg-emerald-50 p-3 rounded-lg">
                    <span className="text-emerald-700 block">Final Corpus</span>
                    <strong className="text-sm text-emerald-900">
                      {formatINR(sipSimData.simulation.summary.finalCorpus)}
                    </strong>
                  </div>
                  <div className="bg-purple-50 p-3 rounded-lg">
                    <span className="text-purple-700 block">SIP XIRR (Annualized)</span>
                    <strong className="text-sm text-purple-900">
                      {fmtPct(sipSimData.simulation.summary.xirrPct)}
                    </strong>
                  </div>
                  <div className="bg-gray-50 p-3 rounded-lg">
                    <span className="text-gray-600 block">Absolute Return</span>
                    <strong className="text-sm text-gray-900">
                      {fmtPct(sipSimData.simulation.summary.absoluteReturnPct)}
                    </strong>
                  </div>
                  <div className="bg-gray-50 p-3 rounded-lg">
                    <span className="text-gray-600 block">Total Units</span>
                    <strong className="text-sm text-gray-900">
                      {sipSimData.simulation.summary.totalUnits}
                    </strong>
                  </div>
                  <div className="bg-gray-50 p-3 rounded-lg">
                    <span className="text-gray-600 block">Final NAV</span>
                    <strong className="text-sm text-gray-900">
                      ₹{sipSimData.simulation.summary.finalNAV} (
                      {sipSimData.simulation.summary.finalNAVDate})
                    </strong>
                  </div>
                </div>

                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={sipSimData.simulation.installments}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="navDate" tick={{ fontSize: 11 }} />
                      <YAxis width={78} tickFormatter={formatINRCompact} />
                      <Tooltip formatter={(v) => formatINR(v)} />
                      <Legend />
                      <Area
                        type="monotone"
                        dataKey="cumulativeInvested"
                        stroke="#2563EB"
                        fill="#BFDBFE"
                        name="Amount Invested"
                      />
                      <Area
                        type="monotone"
                        dataKey="portfolioValue"
                        stroke="#10B981"
                        fill="#A7F3D0"
                        name="Portfolio Value"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              sipSimData?.simulation && (
                <p className="text-xs text-gray-500 bg-gray-50 p-3 rounded-lg">
                  {sipSimData.simulation.reason}
                </p>
              )
            )}
          </div>

          {/* 5. Risk Analysis (Rolling Returns + Drawdown Charts) */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4 shadow-sm">
            <h2 className="text-lg font-bold text-gray-800">5. Risk Analysis &amp; Drawdown</h2>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="bg-amber-50 p-3 rounded-lg">
                <span className="text-amber-800 block">Annualized Volatility</span>
                <strong className="text-sm">
                  {fmtPct(fundData.performance?.riskMetrics?.annualizedVolatilityPct)}
                </strong>
              </div>
              <div className="bg-amber-50 p-3 rounded-lg">
                <span className="text-amber-800 block">Daily Std Dev</span>
                <strong className="text-sm">
                  {fmtPct(fundData.performance?.riskMetrics?.dailyStdDevPct)}
                </strong>
              </div>
              <div className="bg-red-50 p-3 rounded-lg">
                <span className="text-red-800 block">Max Drawdown</span>
                <strong className="text-sm">
                  {fmtPct(fundData.performance?.riskMetrics?.maxDrawdownPct)}
                </strong>
              </div>
              <div className="bg-gray-50 p-3 rounded-lg">
                <span className="text-gray-600 block">Negative Months</span>
                <strong className="text-sm">
                  {fundData.performance?.negativeReturnPeriods?.totalMonths > 0
                    ? `${fundData.performance.negativeReturnPeriods.negativeMonths}/${fundData.performance.negativeReturnPeriods.totalMonths} (${fundData.performance.negativeReturnPeriods.negativeMonthsPct}%)`
                    : 'Unavailable'}
                </strong>
              </div>
              <div className="bg-blue-50 p-3 rounded-lg">
                <span className="text-blue-800 block">Consistency Score</span>
                <strong className="text-sm">
                  {fundData.performance?.riskMetrics?.historicalConsistencyScore !== null &&
                  fundData.performance?.riskMetrics?.historicalConsistencyScore !== undefined
                    ? `${fundData.performance.riskMetrics.historicalConsistencyScore}/100`
                    : 'Unavailable'}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Drawdown Chart */}
              <div className="border border-gray-100 rounded-xl p-3 space-y-2">
                <h4 className="text-xs font-semibold text-gray-700">Historical Drawdown (%)</h4>
                {fundData.performance?.drawdownSeries?.length >= 2 ? (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={fundData.performance.drawdownSeries}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="navDate" tick={{ fontSize: 10 }} />
                        <YAxis tickFormatter={(v) => `${v}%`} />
                        <Tooltip formatter={(v) => `${v}%`} />
                        <Area
                          type="monotone"
                          dataKey="drawdownPct"
                          stroke="#EF4444"
                          fill="#FECACA"
                          name="Drawdown (%)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 py-8 text-center">Insufficient history</p>
                )}
              </div>

              {/* Rolling 1Y Returns Chart */}
              <div className="border border-gray-100 rounded-xl p-3 space-y-2">
                <h4 className="text-xs font-semibold text-gray-700">1-Year Rolling Returns (%)</h4>
                {fundData.performance?.rollingReturns?.oneYear?.series?.length > 0 ? (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={fundData.performance.rollingReturns.oneYear.series}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="endDate" tick={{ fontSize: 10 }} />
                        <YAxis tickFormatter={(v) => `${v}%`} />
                        <Tooltip formatter={(v) => `${v}%`} />
                        <Line
                          type="monotone"
                          dataKey="cagrPct"
                          stroke="#8B5CF6"
                          strokeWidth={2}
                          dot={false}
                          name="1Y Rolling CAGR"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 py-8 text-center">
                    Requires at least 1 year of stored NAV history
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 6, 7 & 8. Expense Ratio, Benchmark Comparison & Scheme Information */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* 6. Expense Ratio */}
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-2 shadow-sm">
              <h2 className="text-base font-bold text-gray-800">6. Expense Ratio &amp; Disclosures</h2>
              <div className="text-sm space-y-1.5 text-gray-700">
                <div>
                  Expense Ratio:{' '}
                  <strong>
                    {fundData.expenseRatio !== null && fundData.expenseRatio !== undefined
                      ? `${fundData.expenseRatio}%`
                      : 'Unavailable (not provided by NAV feed)'}
                  </strong>
                </div>
                <div>
                  SEBI Riskometer: <strong>{fundData.riskometer || 'Unavailable'}</strong>
                </div>
                <div>
                  AUM:{' '}
                  <strong>
                    {fundData.aumCrores !== null && fundData.aumCrores !== undefined
                      ? `₹${fundData.aumCrores} Cr`
                      : 'Unavailable'}
                  </strong>
                </div>
                <div>
                  Minimum SIP:{' '}
                  <strong>
                    {fundData.minimumSip !== null && fundData.minimumSip !== undefined
                      ? formatINR(fundData.minimumSip)
                      : 'Unavailable'}
                  </strong>
                </div>
              </div>
            </div>

            {/* 7. Benchmark Comparison */}
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-2 shadow-sm">
              <h2 className="text-base font-bold text-gray-800">7. Benchmark Comparison</h2>
              {fundData.performance?.benchmarkComparison?.available ? (
                <div className="text-sm space-y-1 text-gray-700">
                  <div>
                    Benchmark: <strong>{fundData.performance.benchmarkComparison.benchmarkName}</strong>
                  </div>
                  <div>
                    1Y Excess Return:{' '}
                    <strong>
                      {fmtPct(fundData.performance.benchmarkComparison.excessReturns?.oneYear)}
                    </strong>
                  </div>
                  <div>
                    3Y Excess CAGR:{' '}
                    <strong>
                      {fmtPct(fundData.performance.benchmarkComparison.excessReturns?.threeYearsCAGR)}
                    </strong>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-gray-600 bg-gray-50 border border-dashed border-gray-200 rounded-lg p-3 flex items-start gap-2">
                  <Info className="w-4 h-4 text-gray-400 shrink-0 mt-0.5" />
                  <span>
                    {fundData.performance?.benchmarkComparison?.reason ||
                      'Verified benchmark NAV history unavailable.'}
                  </span>
                </div>
              )}
            </div>

            {/* 8. Scheme Information */}
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-2 shadow-sm">
              <h2 className="text-base font-bold text-gray-800">8. Scheme Information</h2>
              <div className="text-xs space-y-1.5 text-gray-700">
                <div>
                  ISIN: <strong className="font-mono">{fundData.isin || 'Unavailable'}</strong>
                </div>
                <div>
                  ISIN Reinvest:{' '}
                  <strong className="font-mono">{fundData.isinReinvest || 'Unavailable'}</strong>
                </div>
                <div>
                  Last Synced:{' '}
                  <strong>
                    {fundData.lastSyncedAt
                      ? new Date(fundData.lastSyncedAt).toISOString().slice(0, 10)
                      : 'Unavailable'}
                  </strong>
                </div>
                {fundData.previousSchemeNames?.length > 0 && (
                  <div>
                    Previous Name(s):{' '}
                    <span className="text-gray-600">
                      {fundData.previousSchemeNames.map((p) => p.name).join('; ')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 9. Gemini AI Explanation */}
          <AiFundAssistantPanel
            schemeCode={fundData.schemeCode}
            schemeName={fundData.schemeName}
            preferences={preferences}
          />

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Mutual fund investments are subject to market risks. Read all scheme-related documents carefully. FinAdvise provides educational analysis of verified historical NAVs and is not a SEBI-registered investment adviser.
            </span>
          </div>
        </>
      )}
    </div>
  );

  if (isEmbedded) {
    return content;
  }

  return (
    <>
      <NavBar />
      <div className="mx-auto p-4 sm:p-6 bg-gradient-to-tr from-blue-300 to-blue-50 min-h-screen">
        <div className="max-w-7xl mx-auto mt-16 bg-white/90 rounded-xl shadow-lg p-4 sm:p-6">
          {content}
        </div>
      </div>
    </>
  );
};

export default MutualFundDetails;
