import React from 'react';
import {
  Eye,
  GitCompare,
  Calculator,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  AlertTriangle,
  CheckCircle2
} from 'lucide-react';
import { formatINR } from '../../utils/sipCalculations';

function formatReturnMetric(val) {
  if (val === null || val === undefined) {
    return <span className="text-gray-400 font-normal">Insufficient Data</span>;
  }
  const color = val >= 0 ? 'text-emerald-700' : 'text-red-600';
  return (
    <span className={`font-semibold ${color}`}>
      {val > 0 ? `+${val}%` : `${val}%`}
    </span>
  );
}

function isNavStale(latestNAVDate) {
  if (!latestNAVDate) return true;
  const ageDays = (Date.now() - new Date(latestNAVDate).getTime()) / (24 * 60 * 60 * 1000);
  return ageDays > 5;
}

const MutualFundCard = ({
  fund,
  matchItem = null,
  isCompared = false,
  isWatchlisted = false,
  onViewDetails,
  onToggleCompare,
  onCalculateSip,
  onToggleWatchlist
}) => {
  const scheme = matchItem ? matchItem.scheme : fund;
  const returns = matchItem ? matchItem.performanceSummary : fund.returns || {};
  const riskMetrics = matchItem ? matchItem.performanceSummary : fund.riskMetrics || {};
  const historicalSip = matchItem?.historicalSip || fund.historicalSip || null;
  const reasons = fund.availabilityReasons || {};
  const riskProfile = matchItem?.riskProfile || fund.riskProfile || null;
  const isVerifiedRisk = Boolean(scheme.riskometer || riskProfile?.verified);
  const riskLabelDisplay = scheme.riskometer || riskProfile?.label || 'N/A';
  const disclosureUpdatedStr = scheme.disclosureUpdatedAt
    ? new Date(scheme.disclosureUpdatedAt).toISOString().slice(0, 10)
    : null;

  const latestNavStr =
    scheme.latestNAV !== null && scheme.latestNAV !== undefined
      ? `₹${Number(scheme.latestNAV).toLocaleString('en-IN', { maximumFractionDigits: 4 })}`
      : 'Unavailable';

  const latestDateStr = scheme.latestNAVDate
    ? new Date(scheme.latestNAVDate).toISOString().slice(0, 10)
    : 'Unavailable';

  const stale = isNavStale(scheme.latestNAVDate);

  const officialSiteUrl =
    scheme.officialUrl && /^https?:\/\//i.test(scheme.officialUrl)
      ? scheme.officialUrl
      : 'https://www.amfiindia.com';

  return (
    <div className="bg-white border border-gray-200 hover:border-blue-300 rounded-xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-4 transition-all">
      <div className="space-y-3">
        {/* Top Header + Match Score */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
                #{scheme.schemeCode}
              </span>
              {scheme.planType && (
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    scheme.planType === 'Direct'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-blue-100 text-blue-800'
                  }`}
                >
                  {scheme.planType}
                </span>
              )}
              {scheme.optionType && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                  {scheme.optionType}
                </span>
              )}
              {scheme.category && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                  {scheme.category}
                  {scheme.subCategory ? ` · ${scheme.subCategory}` : ''}
                </span>
              )}
              {riskLabelDisplay !== 'N/A' && (
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    isVerifiedRisk
                      ? 'bg-teal-100 text-teal-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                  title={riskLabelDisplay}
                >
                  {isVerifiedRisk ? 'Verified Riskometer' : 'Estimated Risk'}
                </span>
              )}
            </div>

            <h4 className="text-base font-bold text-gray-900 leading-snug">
              {scheme.schemeName}
            </h4>
            <p className="text-xs text-gray-600">
              AMC:{' '}
              <span className="font-semibold text-gray-800">
                {scheme.canonicalFundHouse || scheme.fundHouse || 'Unavailable'}
              </span>
              {scheme.fundHouse &&
                scheme.canonicalFundHouse &&
                scheme.fundHouse !== scheme.canonicalFundHouse && (
                  <span className="text-gray-400 ml-1">({scheme.fundHouse})</span>
                )}
            </p>
          </div>

          {matchItem && (
            <div className="text-right shrink-0 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
              <p className="text-[10px] uppercase font-semibold text-blue-700">Match Score</p>
              <p className="text-lg font-extrabold text-blue-800">
                {Math.round(matchItem.matchingScore)}
                <span className="text-xs font-normal text-blue-600">/100</span>
              </p>
            </div>
          )}
        </div>

        {/* NAV + Stale Disclosure */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-50 rounded-lg px-3 py-2 text-xs">
          <div>
            <span className="text-gray-500">Latest NAV: </span>
            <strong className="text-gray-900 text-sm">{latestNavStr}</strong>
            <span className="text-gray-500 ml-1.5">({latestDateStr})</span>
          </div>
          {stale ? (
            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              Stale / Sync Needed
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Synced ({scheme.dataSource || 'mfnav.in'})
            </span>
          )}
        </div>

        {/* Returns & Risk Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          <div
            className="bg-blue-50/50 rounded-lg p-2"
            title={reasons.oneYearCAGR || '1-Year trailing CAGR from stored NAV history'}
          >
            <span className="text-gray-500 block">1Y Return</span>
            {formatReturnMetric(returns?.oneYearCAGR ?? returns?.oneYear)}
          </div>
          <div
            className="bg-blue-50/50 rounded-lg p-2"
            title={reasons.threeYearsCAGR || '3-Year trailing CAGR from stored NAV history'}
          >
            <span className="text-gray-500 block">3Y CAGR</span>
            {formatReturnMetric(returns?.threeYearsCAGR)}
          </div>
          <div
            className="bg-blue-50/50 rounded-lg p-2"
            title={reasons.fiveYearsCAGR || '5-Year trailing CAGR from stored NAV history'}
          >
            <span className="text-gray-500 block">5Y CAGR</span>
            {formatReturnMetric(returns?.fiveYearsCAGR)}
          </div>
          <div
            className="bg-purple-50/60 rounded-lg p-2"
            title={reasons.sipXirr || 'Annualized XIRR from monthly historical SIP simulation'}
          >
            <span className="text-gray-500 block">Hist. SIP XIRR</span>
            {historicalSip?.xirrPct !== undefined && historicalSip?.xirrPct !== null ? (
              <span className="font-semibold text-purple-800">
                {historicalSip.xirrPct}% ({historicalSip.period})
              </span>
            ) : (
              <span className="text-gray-400">Insufficient Data</span>
            )}
          </div>
          <div
            className="bg-amber-50/60 rounded-lg p-2"
            title={reasons.volatility || 'Annualized daily return volatility (sqrt(252))'}
          >
            <span className="text-gray-500 block">Volatility</span>
            {riskMetrics?.annualizedVolatilityPct !== null &&
            riskMetrics?.annualizedVolatilityPct !== undefined ? (
              <span className="font-semibold text-amber-900">
                {riskMetrics.annualizedVolatilityPct}%
              </span>
            ) : (
              <span className="text-gray-400">Insufficient Data</span>
            )}
          </div>
          <div
            className="bg-red-50/50 rounded-lg p-2"
            title={reasons.maxDrawdown || 'Worst historical peak-to-trough decline'}
          >
            <span className="text-gray-500 block">Max Drawdown</span>
            {riskMetrics?.maxDrawdownPct !== null &&
            riskMetrics?.maxDrawdownPct !== undefined ? (
              <span className="font-semibold text-red-700">
                {riskMetrics.maxDrawdownPct}%
              </span>
            ) : (
              <span className="text-gray-400">Insufficient Data</span>
            )}
          </div>
        </div>

        {(fund.observationsCount !== undefined && fund.observationsCount < 2) && (
          <p className="text-[11px] text-gray-500">
            Insufficient historical NAV data ({fund.observationsCount} snapshot stored) to compute CAGR, SIP XIRR, volatility, or drawdown.
          </p>
        )}

        {/* Disclosures Row (N/A if unverified — never fabricated) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] border-t border-gray-100 pt-2.5 text-gray-600">
          <div>
            <span className="text-gray-400 block">Expense Ratio</span>
            <strong className="text-gray-800">
              {scheme.expenseRatio !== null && scheme.expenseRatio !== undefined
                ? `${scheme.expenseRatio}%`
                : 'N/A'}
            </strong>
          </div>
          <div>
            <span className="text-gray-400 block">Min SIP</span>
            <strong className="text-gray-800">
              {scheme.minimumSip !== null && scheme.minimumSip !== undefined
                ? formatINR(scheme.minimumSip)
                : 'N/A'}
            </strong>
          </div>
          <div>
            <span className="text-gray-400 block">AUM</span>
            <strong className="text-gray-800">
              {scheme.aumCrores !== null && scheme.aumCrores !== undefined
                ? `₹${scheme.aumCrores.toLocaleString('en-IN')} Cr`
                : 'N/A'}
            </strong>
          </div>
          <div>
            <span className="text-gray-400 block">
              {isVerifiedRisk ? 'Verified Riskometer' : 'Risk Profile'}
            </span>
            <strong className="text-gray-800" title={riskLabelDisplay}>
              {scheme.riskometer || (riskProfile?.label ? riskProfile.label : 'N/A')}
            </strong>
          </div>
          <div>
            <span className="text-gray-400 block">Benchmark</span>
            <strong className="text-gray-800">{scheme.benchmark || 'N/A'}</strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-gray-500">
          <span>
            Historical Coverage:{' '}
            <strong>
              {fund.observationsCount ?? matchItem?.performanceSummary?.observationsCount ?? 0} obs
            </strong>
            {scheme.historyCoverage?.has5YHistory
              ? ' (5Y+)'
              : scheme.historyCoverage?.has3YHistory
                ? ' (3Y+)'
                : scheme.historyCoverage?.has1YHistory
                  ? ' (1Y+)'
                  : ''}
          </span>
          <span>
            Metadata Freshness:{' '}
            <strong>
              {disclosureUpdatedStr
                ? `${disclosureUpdatedStr} (${scheme.disclosureSource || 'AMC/AMFI'})`
                : 'NAV feed only'}
            </strong>
          </span>
        </div>

        {/* Match Explanation & Score Reduction Factors in Personalized mode */}
        {(matchItem?.matchReasons?.length > 0 || matchItem?.factorsReducingScore?.length > 0) && (
          <div className="bg-blue-50/70 border border-blue-100 rounded-lg p-2.5 text-[11px] text-blue-900 space-y-1.5">
            {matchItem?.matchReasons?.length > 0 && (
              <div>
                <p className="font-semibold">Why recommended:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {matchItem.matchReasons.slice(0, 3).map((reason, i) => (
                    <li key={i}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}
            {matchItem?.factorsReducingScore?.length > 0 && (
              <div className="text-amber-900">
                <p className="font-semibold">Factors reducing score:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {matchItem.factorsReducingScore.slice(0, 3).map((factor, i) => (
                    <li key={i}>{factor}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
        <button
          type="button"
          onClick={() => onViewDetails(scheme.schemeCode)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
        >
          <Eye className="w-3.5 h-3.5" />
          View Details
        </button>

        <button
          type="button"
          onClick={() => onCalculateSip(scheme, historicalSip)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
        >
          <Calculator className="w-3.5 h-3.5" />
          Calculate SIP
        </button>

        <button
          type="button"
          onClick={() => onToggleCompare(scheme)}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
            isCompared
              ? 'bg-purple-600 text-white border-purple-600'
              : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-50'
          }`}
        >
          <GitCompare className="w-3.5 h-3.5" />
          {isCompared ? 'Compared' : 'Compare'}
        </button>

        <button
          type="button"
          onClick={() => onToggleWatchlist(scheme)}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
            isWatchlisted
              ? 'bg-amber-100 text-amber-800 border-amber-300'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
          }`}
        >
          {isWatchlisted ? (
            <BookmarkCheck className="w-3.5 h-3.5" />
          ) : (
            <Bookmark className="w-3.5 h-3.5" />
          )}
          {isWatchlisted ? 'Watchlisted' : 'Watchlist'}
        </button>

        <a
          href={officialSiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-600 hover:text-blue-700 ml-auto"
          title={
            scheme.officialUrl
              ? 'Official AMC disclosure website'
              : 'Official AMFI portal (AMC URL not disclosed in NAV feed)'
          }
        >
          <ExternalLink className="w-3.5 h-3.5" />
          {scheme.officialUrl ? 'Official AMC' : 'AMFI Portal'}
        </a>
      </div>
    </div>
  );
};

export default MutualFundCard;
