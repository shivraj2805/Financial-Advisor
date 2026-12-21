import React, { useState, useEffect, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Sparkles,
  GitCompare,
  Bookmark,
  Compass,
  Clock,
  AlertCircle,
  RefreshCw,
  ShieldAlert
} from 'lucide-react';
import { toast } from 'react-toastify';
import NavBar from '../components/NavBar';
import AuthContext from '../Authorisation/AuthProvider';
import { mutualFundApi } from '../services/mutualFundApi';
import PersonalizedFinderForm from '../components/mutualFunds/PersonalizedFinderForm';
import MutualFundCard from '../components/mutualFunds/MutualFundCard';
import FundComparisonPanel from '../components/mutualFunds/FundComparisonPanel';
import WatchlistPanel from '../components/mutualFunds/WatchlistPanel';
import MutualFundDetails from './MutualFundDetails';

const SUB_TABS = [
  { id: 'browse', label: 'Browse & Search', icon: Compass },
  { id: 'matches', label: 'Personalized Matches', icon: Sparkles },
  { id: 'compare', label: 'Compare Funds', icon: GitCompare },
  { id: 'watchlist', label: 'Watchlist', icon: Bookmark }
];

const MutualFundDiscovery = ({
  embedded = false,
  initialMonthlySip = 5000,
  onSelectFundForSip = null
}) => {
  const auth = useContext(AuthContext) || {};
  const isAuthenticated = Boolean(auth.isAuthenticated);
  const navigate = useNavigate();

  const [subTab, setSubTab] = useState('browse');
  const [selectedDetailCode, setSelectedDetailCode] = useState(null);

  // Browse & Search filters
  const [searchQuery, setSearchQuery] = useState('');
  const [amcFilter, setAmcFilter] = useState('');
  const [category, setCategory] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [planType, setPlanType] = useState('');
  const [optionType, setOptionType] = useState('');
  const [riskometer, setRiskometer] = useState('');
  const [hasHistoryOnly, setHasHistoryOnly] = useState(false);
  const [sortBy, setSortBy] = useState('schemeName');
  const [sortOrder, setSortOrder] = useState('asc');
  const [page, setPage] = useState(1);

  const [funds, setFunds] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [catalogSummary, setCatalogSummary] = useState(null);
  const [coverageReport, setCoverageReport] = useState(null);
  const [availableAmcs, setAvailableAmcs] = useState([]);
  const [availableSubCategories, setAvailableSubCategories] = useState([]);
  const [dataFreshness, setDataFreshness] = useState(null);
  const [loadingFunds, setLoadingFunds] = useState(false);
  const [fundsError, setFundsError] = useState('');

  // Personalized Matcher state
  const [preferences, setPreferences] = useState({
    monthlyInvestment: initialMonthlySip || 5000,
    expectedReturnMin: 10,
    expectedReturnMax: 15,
    horizonYears: 10,
    riskAppetite: 'moderate',
    category: 'all',
    planType: 'all',
    optionType: 'all',
    amcs: [],
    maxPerAmc: 2,
    age: '',
    experience: '',
    financialGoal: ''
  });
  const [recommendations, setRecommendations] = useState(null);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [matchesError, setMatchesError] = useState('');

  // Comparison state (up to 5 schemes)
  const [compareSchemes, setCompareSchemes] = useState([]);
  const [compareSipAmount, setCompareSipAmount] = useState(initialMonthlySip || 5000);
  const [comparisonData, setComparisonData] = useState(null);
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [compareError, setCompareError] = useState('');

  // Watchlist state
  const [watchlist, setWatchlist] = useState([]);
  const [loadingWatchlist, setLoadingWatchlist] = useState(false);

  const fetchFunds = useCallback(async () => {
    setLoadingFunds(true);
    setFundsError('');
    try {
      const res = await mutualFundApi.listFunds({
        page,
        limit: 12,
        search: searchQuery.trim() || undefined,
        amc: amcFilter || undefined,
        category: category || undefined,
        subCategory: subCategory || undefined,
        planType: planType || undefined,
        optionType: optionType || undefined,
        riskometer: riskometer || undefined,
        hasHistory: hasHistoryOnly ? 'true' : undefined,
        sortBy,
        sortOrder
      });
      if (res.success) {
        setFunds(res.data || []);
        setPagination(res.pagination || { page: 1, totalPages: 1, total: 0 });
        setCatalogSummary(res.catalogSummary || null);
        setDataFreshness(res.dataFreshness || null);
      } else {
        setFundsError(res.error || 'Mutual fund API returned an error.');
      }
    } catch (err) {
      setFundsError(
        err.response?.data?.error ||
          'Mutual fund API unavailable. Make sure the backend server is running.'
      );
    } finally {
      setLoadingFunds(false);
    }
  }, [page, searchQuery, amcFilter, category, subCategory, planType, optionType, riskometer, hasHistoryOnly, sortBy, sortOrder]);

  const clearAllFilters = () => {
    setSearchQuery('');
    setAmcFilter('');
    setCategory('');
    setSubCategory('');
    setPlanType('');
    setOptionType('');
    setRiskometer('');
    setHasHistoryOnly(false);
    setSortBy('schemeName');
    setSortOrder('asc');
    setPage(1);
  };

  useEffect(() => {
    fetchFunds();
  }, [fetchFunds]);

  useEffect(() => {
    let active = true;
    if (typeof mutualFundApi.getSubCategories === 'function') {
      mutualFundApi
        .getSubCategories(category)
        .then((res) => {
          if (active && res?.success) setAvailableSubCategories(res.data || []);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [category]);

  useEffect(() => {
    let active = true;
    if (typeof mutualFundApi.getCoverageReport === 'function') {
      mutualFundApi
        .getCoverageReport()
        .then((res) => {
          if (active && res?.success) setCoverageReport(res.data);
        })
        .catch(() => {});
    }
    if (typeof mutualFundApi.getAmcs === 'function') {
      mutualFundApi
        .getAmcs()
        .then((res) => {
          if (active && res?.success) setAvailableAmcs(res.data || []);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  const fetchWatchlist = useCallback(async () => {
    if (!isAuthenticated) {
      setWatchlist([]);
      return;
    }
    setLoadingWatchlist(true);
    try {
      const res = await mutualFundApi.getWatchlist();
      if (res.success) {
        setWatchlist(res.data || []);
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not load watchlist');
    } finally {
      setLoadingWatchlist(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchWatchlist();
  }, [fetchWatchlist]);

  const handleFindMatches = async (prefs) => {
    setLoadingMatches(true);
    setMatchesError('');
    try {
      const res = await mutualFundApi.getRecommendations(prefs);
      if (res.success) {
        setRecommendations(res.data);
        setSubTab('matches');
      }
    } catch (err) {
      setMatchesError(err.response?.data?.error || 'Failed to compute personalized matches');
    } finally {
      setLoadingMatches(false);
    }
  };

  const handleToggleCompare = (scheme) => {
    setCompareSchemes((prev) => {
      const exists = prev.some((s) => s.schemeCode === scheme.schemeCode);
      if (exists) {
        return prev.filter((s) => s.schemeCode !== scheme.schemeCode);
      }
      if (prev.length >= 5) {
        toast.info('You can compare up to 5 mutual fund schemes at once');
        return prev;
      }
      return [...prev, scheme];
    });
  };

  const handleRunComparison = async (codesOverride = null) => {
    const codes = Array.isArray(codesOverride)
      ? codesOverride
      : compareSchemes.map((s) => s.schemeCode);
    if (codes.length < 2) return;

    setLoadingCompare(true);
    setCompareError('');
    try {
      const res = await mutualFundApi.compareFunds(codes, compareSipAmount);
      if (res.success) {
        setComparisonData(res.data);
        setSubTab('compare');
      }
    } catch (err) {
      setCompareError(err.response?.data?.error || 'Failed to compare schemes');
    } finally {
      setLoadingCompare(false);
    }
  };

  const handleToggleWatchlist = async (scheme) => {
    if (!isAuthenticated) {
      toast.info('Please sign in to save schemes to your watchlist');
      setSubTab('watchlist');
      return;
    }

    const exists = watchlist.some((w) => w.schemeCode === scheme.schemeCode);
    try {
      if (exists) {
        await mutualFundApi.removeFromWatchlist(scheme.schemeCode);
        setWatchlist((prev) => prev.filter((w) => w.schemeCode !== scheme.schemeCode));
        toast.info('Removed from watchlist');
      } else {
        await mutualFundApi.addToWatchlist({
          schemeCode: scheme.schemeCode,
          targetMonthlySip: preferences.monthlyInvestment || 5000
        });
        await fetchWatchlist();
        toast.success(`Added ${scheme.schemeName.slice(0, 30)} to watchlist`);
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Watchlist update failed');
    }
  };

  const handleUpdateWatchlistNotes = async (schemeCode, notes) => {
    try {
      await mutualFundApi.addToWatchlist({ schemeCode, notes });
      setWatchlist((prev) =>
        prev.map((w) => (w.schemeCode === schemeCode ? { ...w, notes } : w))
      );
      toast.success('Watchlist note saved');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update note');
    }
  };

  const handleCalculateSip = (scheme, historicalSip = null, amountOverride = null) => {
    const sipAmt = amountOverride || preferences.monthlyInvestment || 5000;
    const payload = {
      scheme: {
        schemeCode: scheme.schemeCode,
        schemeName: scheme.schemeName,
        latestNAV: scheme.latestNAV,
        latestNAVDate: scheme.latestNAVDate,
        dataSource: scheme.dataSource,
        historicalSip
      },
      monthlyInvestment: sipAmt,
      durationYears: preferences.horizonYears || 10
    };

    if (onSelectFundForSip) {
      onSelectFundForSip(payload);
    } else {
      navigate('/ppf', {
        state: {
          openCalculator: 'sip',
          fundContext: payload.scheme,
          monthlyInvestment: payload.monthlyInvestment,
          durationYears: payload.durationYears
        }
      });
    }
  };

  const handleViewDetails = (schemeCode) => {
    if (embedded) {
      setSelectedDetailCode(schemeCode);
    } else {
      navigate(`/mutual-funds/${schemeCode}`);
    }
  };

  if (embedded && selectedDetailCode) {
    return (
      <MutualFundDetails
        schemeCodeProp={selectedDetailCode}
        preferences={preferences}
        onBack={() => setSelectedDetailCode(null)}
        onCalculateSip={handleCalculateSip}
      />
    );
  }

  const watchlistedCodes = new Set(watchlist.map((w) => w.schemeCode));
  const comparedCodes = new Set(compareSchemes.map((c) => c.schemeCode));

  const body = (
    <div className="space-y-6">
      {/* Header & Freshness Banner */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-blue-100 pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-gray-800">
            Discover Indian Mutual Funds
          </h2>
          <p className="text-xs sm:text-sm text-gray-600">
            Explore real AMFI/mfnav.in schemes stored in MongoDB, compute historical CAGR &amp; SIP XIRR, compare funds, and ask Gemini AI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
          <Clock className="w-4 h-4 text-blue-600" />
          <span>
            Latest NAV Date:{' '}
            <strong>{dataFreshness?.latestNavDate || 'Not synced yet'}</strong>
            {dataFreshness?.lastSuccessfulSynchronization
              ? ` · Updated ${new Date(dataFreshness.lastSuccessfulSynchronization).toLocaleDateString('en-IN')}`
              : ''}
          </span>
          {(dataFreshness?.syncStatus === 'partial' || dataFreshness?.incompletePagination) && (
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold">
              Partial Sync
            </span>
          )}
          {dataFreshness?.syncStatus === 'failed' && (
            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold">
              Sync Failed
            </span>
          )}
          {dataFreshness?.syncStatus === 'success' && !dataFreshness?.incompletePagination && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
              Synced
            </span>
          )}
        </div>
      </div>

      {(dataFreshness?.syncStatus === 'partial' || dataFreshness?.incompletePagination) ? (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              <strong>Sync Incomplete:</strong> The latest NAV synchronization is marked partial (provider pagination was incomplete). Existing stored schemes remain available below.
            </span>
          </div>
          {coverageReport && (
            <span className="font-medium text-amber-950">
              Historical Coverage: {coverageReport.schemesWithMultiDayHistory} multi-day · 1Y: {coverageReport.coverageCounts?.with1YHistory || 0} · 3Y: {coverageReport.coverageCounts?.with3YHistory || 0} · 5Y: {coverageReport.coverageCounts?.with5YHistory || 0}
            </span>
          )}
        </div>
      ) : (
        (catalogSummary || coverageReport) && (
          <div className="bg-emerald-50/70 border border-emerald-200 text-emerald-950 rounded-xl px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Catalog Synced:</strong>{' '}
              {(catalogSummary?.totalSchemesInDb ?? 0).toLocaleString('en-IN')} schemes stored in MongoDB
              {dataFreshness?.dataSource ? ` (${dataFreshness.dataSource})` : ''}
            </span>
            {coverageReport && (
              <span className="font-medium">
                Historical Coverage: {coverageReport.schemesWithMultiDayHistory} multi-day · 1Y: {coverageReport.coverageCounts?.with1YHistory || 0} · 3Y: {coverageReport.coverageCounts?.with3YHistory || 0} · 5Y: {coverageReport.coverageCounts?.with5YHistory || 0}
              </span>
            )}
          </div>
        )
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 bg-gray-100 p-1.5 rounded-xl">
        {SUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                active
                  ? 'bg-white text-blue-700 shadow-sm border border-blue-100'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
              {t.id === 'compare' && compareSchemes.length > 0 && (
                <span className="bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded-full text-[10px]">
                  {compareSchemes.length}
                </span>
              )}
              {t.id === 'watchlist' && watchlist.length > 0 && (
                <span className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full text-[10px]">
                  {watchlist.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* BROWSE & SEARCH */}
      {subTab === 'browse' && (
        <div className="space-y-5">
          {/* Search & Filters Bar */}
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <div className="md:col-span-2 relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search by scheme name, AMC, ISIN, or scheme code..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                />
              </div>

              <select
                aria-label="Filter by AMC"
                value={amcFilter}
                onChange={(e) => {
                  setAmcFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="">All AMCs ({availableAmcs.length || 'All'})</option>
                {availableAmcs.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name} ({a.count})
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setSubCategory('');
                  setPage(1);
                }}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="">All Categories</option>
                <option value="Equity">Equity</option>
                <option value="Debt">Debt</option>
                <option value="Hybrid">Hybrid</option>
                <option value="Solution Oriented">Solution Oriented</option>
                <option value="index">Index Funds</option>
                <option value="elss">ELSS (Tax Saver)</option>
              </select>

              <select
                aria-label="Filter by subcategory"
                value={subCategory}
                onChange={(e) => {
                  setSubCategory(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="">All Subcategories</option>
                {availableSubCategories.map((sc) => (
                  <option key={sc.name} value={sc.name}>
                    {sc.name} ({sc.count})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-center text-xs">
              <select
                aria-label="Filter by plan type"
                value={planType}
                onChange={(e) => {
                  setPlanType(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-2 border border-gray-300 rounded-lg bg-white"
              >
                <option value="">Direct &amp; Regular</option>
                <option value="Direct">Direct Plan</option>
                <option value="Regular">Regular Plan</option>
              </select>
              <select
                aria-label="Filter by option type"
                value={optionType}
                onChange={(e) => {
                  setOptionType(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-2 border border-gray-300 rounded-lg bg-white"
              >
                <option value="">Growth &amp; IDCW</option>
                <option value="Growth">Growth</option>
                <option value="IDCW">IDCW</option>
              </select>

              <select
                aria-label="Filter by riskometer"
                value={riskometer}
                onChange={(e) => {
                  setRiskometer(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-2 border border-gray-300 rounded-lg bg-white"
              >
                <option value="">All Riskometer Levels</option>
                <option value="Low">Low</option>
                <option value="Low to Moderate">Low to Moderate</option>
                <option value="Moderate">Moderate</option>
                <option value="Moderately High">Moderately High</option>
                <option value="High">High</option>
                <option value="Very High">Very High</option>
              </select>

              <select
                aria-label="Sort mutual funds"
                value={`${sortBy}:${sortOrder}`}
                onChange={(e) => {
                  const [sb, so] = e.target.value.split(':');
                  setSortBy(sb);
                  setSortOrder(so);
                  setPage(1);
                }}
                className="px-2.5 py-2 border border-gray-300 rounded-lg bg-white"
              >
                <option value="schemeName:asc">Name (A → Z)</option>
                <option value="schemeName:desc">Name (Z → A)</option>
                <option value="latestNAV:desc">Latest NAV (High → Low)</option>
                <option value="latestNAV:asc">Latest NAV (Low → High)</option>
                <option value="dayChangePercentage:desc">Day Change (% High → Low)</option>
                <option value="latestNAVDate:desc">Latest NAV Date</option>
              </select>

              <label className="inline-flex items-center gap-1.5 text-gray-700 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasHistoryOnly}
                  onChange={(e) => {
                    setHasHistoryOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="accent-blue-600"
                />
                <span>With Stored History Only</span>
              </label>

              <button
                type="button"
                onClick={fetchFunds}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 font-medium"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingFunds ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {fundsError && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{fundsError}</span>
            </div>
          )}

          {loadingFunds ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-56 bg-gray-100 animate-pulse rounded-xl border border-gray-200"
                />
              ))}
            </div>
          ) : funds.length === 0 ? (
            <div className="bg-gray-50 border border-dashed border-gray-200 rounded-xl p-8 text-center space-y-3">
              {fundsError ? (
                <p className="font-semibold text-red-700">Unable to reach Mutual Fund API</p>
              ) : catalogSummary && catalogSummary.totalSchemesInDb === 0 ? (
                <>
                  <p className="font-semibold text-gray-700">
                    Mutual fund database is currently empty
                  </p>
                  <p className="text-xs text-gray-500 max-w-lg mx-auto">
                    No schemes have been synchronized yet. Run{' '}
                    <code className="bg-gray-200 px-1.5 py-0.5 rounded">
                      node scripts/syncMutualFunds.js --verify-amfi
                    </code>{' '}
                    in the server directory to ingest verified AMFI/mfnav.in schemes.
                  </p>
                </>
              ) : hasHistoryOnly ? (
                <>
                  <p className="font-semibold text-gray-700">
                    Schemes are synced ({catalogSummary?.totalSchemesInDb ?? 'available'}), but none match with multi-day NAV history
                  </p>
                  <p className="text-xs text-gray-500 max-w-lg mx-auto">
                    Historical CAGR &amp; SIP XIRR require at least 2 days of NAV history. Disable &ldquo;With Stored History Only&rdquo; to browse all synced schemes, or run historical backfill.
                  </p>
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold"
                  >
                    Show All Synced Schemes
                  </button>
                </>
              ) : (
                <>
                  <p className="font-semibold text-gray-700">
                    No schemes match your selected search or filters
                  </p>
                  <p className="text-xs text-gray-500 max-w-lg mx-auto">
                    {catalogSummary?.totalSchemesInDb
                      ? `${catalogSummary.totalSchemesInDb.toLocaleString('en-IN')} schemes are stored in MongoDB. Try clearing one or more filters.`
                      : 'Try adjusting your search query or filters.'}
                  </p>
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold"
                  >
                    Clear All Filters
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {funds.map((fund) => (
                  <MutualFundCard
                    key={fund.schemeCode}
                    fund={fund}
                    isCompared={comparedCodes.has(fund.schemeCode)}
                    isWatchlisted={watchlistedCodes.has(fund.schemeCode)}
                    onViewDetails={handleViewDetails}
                    onToggleCompare={handleToggleCompare}
                    onCalculateSip={handleCalculateSip}
                    onToggleWatchlist={handleToggleWatchlist}
                  />
                ))}
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between pt-2 text-xs sm:text-sm text-gray-600">
                <span>
                  Page <strong>{pagination.page}</strong> of{' '}
                  <strong>{pagination.totalPages}</strong> ({pagination.total} schemes)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 border rounded-lg bg-white disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 border rounded-lg bg-white disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* PERSONALIZED MATCHES */}
      {subTab === 'matches' && (
        <div className="space-y-6">
          <PersonalizedFinderForm
            preferences={preferences}
            setPreferences={setPreferences}
            availableAmcs={availableAmcs}
            onFindMatches={handleFindMatches}
            loading={loadingMatches}
          />

          {matchesError && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">
              {matchesError}
            </div>
          )}

          {recommendations && (
            <div className="space-y-6">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900 space-y-1">
                <div>{recommendations.methodologyNotice}</div>
                {recommendations.diversification && (
                  <div className="font-semibold">
                    Evaluated {recommendations.totalEvaluated} eligible schemes across{' '}
                    {recommendations.diversification.uniqueAmcsEvaluated} AMCs · Showing{' '}
                    {recommendations.diversification.uniqueAmcsInResults} distinct AMCs in results
                  </div>
                )}
              </div>

              {[
                { key: 'strongMatches', title: 'Strong Profile Matches', badge: 'bg-emerald-100 text-emerald-800' },
                { key: 'otherCompatible', title: 'Other Compatible Schemes', badge: 'bg-blue-100 text-blue-800' },
                { key: 'higherRiskAlternatives', title: 'Higher-Risk Alternatives (Exceeds Selected Risk Appetite)', badge: 'bg-orange-100 text-orange-800' },
                { key: 'lowerRiskAlternatives', title: 'Lower-Risk Alternatives', badge: 'bg-gray-100 text-gray-800' }
              ].map((bucket) => {
                const items = recommendations.buckets?.[bucket.key] || [];
                if (items.length === 0) return null;
                return (
                  <div key={bucket.key} className="space-y-3">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-gray-800">{bucket.title}</h3>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${bucket.badge}`}>
                        {items.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {items.map((item) => (
                        <MutualFundCard
                          key={item.scheme.schemeCode}
                          fund={item.scheme}
                          matchItem={item}
                          isCompared={comparedCodes.has(item.scheme.schemeCode)}
                          isWatchlisted={watchlistedCodes.has(item.scheme.schemeCode)}
                          onViewDetails={handleViewDetails}
                          onToggleCompare={handleToggleCompare}
                          onCalculateSip={handleCalculateSip}
                          onToggleWatchlist={handleToggleWatchlist}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* COMPARE FUNDS */}
      {subTab === 'compare' && (
        <FundComparisonPanel
          comparisonData={comparisonData}
          selectedSchemes={compareSchemes}
          loading={loadingCompare}
          error={compareError}
          monthlySipAmount={compareSipAmount}
          onChangeMonthlySip={setCompareSipAmount}
          onRunComparison={() => handleRunComparison()}
          onRemoveScheme={(code) =>
            setCompareSchemes((prev) => prev.filter((s) => s.schemeCode !== code))
          }
          onClearAll={() => {
            setCompareSchemes([]);
            setComparisonData(null);
          }}
          onCalculateSip={handleCalculateSip}
        />
      )}

      {/* WATCHLIST */}
      {subTab === 'watchlist' && (
        <WatchlistPanel
          isAuthenticated={isAuthenticated}
          items={watchlist}
          loading={loadingWatchlist}
          onViewDetails={handleViewDetails}
          onCalculateSip={handleCalculateSip}
          onUpdateNotes={handleUpdateWatchlistNotes}
          onRemove={async (code) => {
            await mutualFundApi.removeFromWatchlist(code);
            setWatchlist((prev) => prev.filter((w) => w.schemeCode !== code));
            toast.info('Removed from watchlist');
          }}
          onCompareSelected={(codes) => {
            const matchedSchemes = watchlist
              .filter((w) => codes.includes(w.schemeCode) && w.scheme)
              .map((w) => w.scheme);
            setCompareSchemes(matchedSchemes);
            handleRunComparison(codes);
          }}
        />
      )}

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-900 flex items-start gap-2">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          Mutual fund investments are subject to market risks. Historical returns and SIP XIRR reflect past NAV movements only and do not guarantee future performance.
        </span>
      </div>
    </div>
  );

  if (embedded) {
    return body;
  }

  return (
    <>
      <NavBar />
      <div className="mx-auto p-4 sm:p-6 bg-gradient-to-tr from-blue-300 to-blue-50 min-h-screen">
        <div className="max-w-7xl mx-auto mt-16 bg-white/95 rounded-xl shadow-lg p-4 sm:p-6">
          {body}
        </div>
      </div>
    </>
  );
};

export default MutualFundDiscovery;
