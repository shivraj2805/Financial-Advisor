import React, { useState } from 'react';
import { SlidersHorizontal, ChevronDown, ChevronUp, Sparkles, Building2, X } from 'lucide-react';

function parseStrictInputNumber(val) {
  if (val === null || val === undefined || typeof val === 'boolean') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function validateFinderInputs(preferences = {}) {
  const errors = {};

  const monthly = parseStrictInputNumber(preferences.monthlyInvestment);
  if (monthly === null || monthly < 500) {
    errors.monthlyInvestment = 'Monthly SIP budget must be at least ₹500.';
  } else if (monthly > 10000000) {
    errors.monthlyInvestment = 'Monthly SIP budget must not exceed ₹1,00,00,000.';
  }

  const returnMin = parseStrictInputNumber(preferences.expectedReturnMin);
  const returnMax = parseStrictInputNumber(preferences.expectedReturnMax);

  if (returnMin === null || returnMin < 1 || returnMin > 100) {
    errors.expectedReturnMin = 'Minimum expected return must be between 1% and 100%.';
  }
  if (returnMax === null || returnMax < 1 || returnMax > 100) {
    errors.expectedReturnMax = 'Maximum expected return must be between 1% and 100%.';
  }
  if (
    returnMin !== null &&
    returnMax !== null &&
    returnMin >= 1 &&
    returnMin <= 100 &&
    returnMax >= 1 &&
    returnMax <= 100 &&
    returnMin > returnMax
  ) {
    errors.expectedReturnRange = 'Minimum expected return cannot exceed maximum expected return.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    parsed: {
      monthlyInvestment: monthly,
      expectedReturnMin: returnMin,
      expectedReturnMax: returnMax
    }
  };
}

const PersonalizedFinderForm = ({
  preferences,
  setPreferences,
  availableAmcs = [],
  onFindMatches,
  loading
}) => {
  const [showOptional, setShowOptional] = useState(false);
  const [showAmcPicker, setShowAmcPicker] = useState(false);
  const [amcSearch, setAmcSearch] = useState('');

  const selectedAmcs = Array.isArray(preferences.amcs) ? preferences.amcs : [];
  const validation = validateFinderInputs(preferences);

  const toggleAmc = (amcName) => {
    const next = selectedAmcs.includes(amcName)
      ? selectedAmcs.filter((a) => a !== amcName)
      : [...selectedAmcs, amcName];
    setPreferences({ ...preferences, amcs: next });
  };

  const filteredAmcs = availableAmcs.filter((item) =>
    item.name.toLowerCase().includes(amcSearch.trim().toLowerCase())
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validation.isValid) {
      return;
    }
    onFindMatches({
      ...preferences,
      monthlyInvestment: validation.parsed.monthlyInvestment,
      expectedReturnMin: validation.parsed.expectedReturnMin,
      expectedReturnMax: validation.parsed.expectedReturnMax
    });
  };

  const monthlyError = validation.errors.monthlyInvestment || '';
  const returnErrors = [
    validation.errors.expectedReturnMin,
    validation.errors.expectedReturnMax,
    validation.errors.expectedReturnRange
  ].filter(Boolean);
  const hasReturnError = returnErrors.length > 0;

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="bg-gradient-to-br from-blue-50 via-white to-emerald-50 border border-blue-200 rounded-xl p-4 sm:p-5 space-y-4 shadow-sm"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-gray-800 flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-blue-600" />
            Personalized Mutual Fund Finder
          </h3>
          <p className="text-xs text-gray-600">
            Evaluates all eligible schemes across all registered Indian AMCs in MongoDB with risk-first ranking and AMC diversification.
          </p>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          {loading ? 'Matching Funds...' : 'Find Matching Funds'}
        </button>
      </div>

      {/* Required Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label
            htmlFor="monthly-sip-budget"
            className="block text-xs font-semibold text-gray-700 mb-1"
          >
            Monthly SIP Budget (₹) *
          </label>
          <input
            id="monthly-sip-budget"
            type="number"
            min="500"
            max="10000000"
            step="any"
            required
            aria-invalid={Boolean(monthlyError)}
            value={preferences.monthlyInvestment}
            onChange={(e) => {
              setPreferences({
                ...preferences,
                monthlyInvestment: e.target.value
              });
            }}
            className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold ${
              monthlyError
                ? 'border-red-400 bg-red-50 text-red-700'
                : 'border-gray-300 bg-white text-blue-800'
            }`}
          />
          {monthlyError && (
            <p role="alert" className="text-xs text-red-600 mt-1 font-medium">
              {monthlyError}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Expected Return Range (% p.a., educational) *
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min="1"
              max="100"
              step="any"
              required
              aria-label="Minimum expected return %"
              aria-invalid={Boolean(
                validation.errors.expectedReturnMin || validation.errors.expectedReturnRange
              )}
              value={preferences.expectedReturnMin}
              onChange={(e) =>
                setPreferences({ ...preferences, expectedReturnMin: e.target.value })
              }
              className={`w-full px-2.5 py-2 border rounded-lg text-sm ${
                validation.errors.expectedReturnMin || validation.errors.expectedReturnRange
                  ? 'border-red-400 bg-red-50 text-red-700'
                  : 'border-gray-300 bg-white'
              }`}
              placeholder="Min %"
            />
            <input
              type="number"
              min="1"
              max="100"
              step="any"
              required
              aria-label="Maximum expected return %"
              aria-invalid={Boolean(
                validation.errors.expectedReturnMax || validation.errors.expectedReturnRange
              )}
              value={preferences.expectedReturnMax}
              onChange={(e) =>
                setPreferences({ ...preferences, expectedReturnMax: e.target.value })
              }
              className={`w-full px-2.5 py-2 border rounded-lg text-sm ${
                validation.errors.expectedReturnMax || validation.errors.expectedReturnRange
                  ? 'border-red-400 bg-red-50 text-red-700'
                  : 'border-gray-300 bg-white'
              }`}
              placeholder="Max %"
            />
          </div>
          {hasReturnError && (
            <div role="alert" className="text-xs text-red-600 mt-1 font-medium space-y-0.5">
              {returnErrors.map((msg) => (
                <p key={msg}>{msg}</p>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Investment Duration (Years) *
          </label>
          <input
            type="number"
            min="1"
            max="50"
            required
            value={preferences.horizonYears}
            onChange={(e) =>
              setPreferences({
                ...preferences,
                horizonYears: Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1)))
              })
            }
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white font-semibold"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Risk Appetite *
          </label>
          <select
            value={preferences.riskAppetite}
            onChange={(e) => setPreferences({ ...preferences, riskAppetite: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white font-medium"
          >
            <option value="conservative">Conservative (Low Risk)</option>
            <option value="moderate">Moderate (Balanced)</option>
            <option value="balanced">Moderately High</option>
            <option value="aggressive">Aggressive (High Equity Risk)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Fund Category *
          </label>
          <select
            value={preferences.category}
            onChange={(e) => setPreferences({ ...preferences, category: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
          >
            <option value="all">All Categories</option>
            <option value="equity">Equity</option>
            <option value="debt">Debt</option>
            <option value="hybrid">Hybrid</option>
            <option value="arbitrage">Arbitrage</option>
            <option value="index">Index Funds</option>
            <option value="elss">ELSS (Tax Saver)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Plan Type *
          </label>
          <select
            value={preferences.planType}
            onChange={(e) => setPreferences({ ...preferences, planType: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
          >
            <option value="all">All Plans (Direct &amp; Regular)</option>
            <option value="Direct">Direct Plan Only</option>
            <option value="Regular">Regular Plan Only</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Option Preference *
          </label>
          <select
            value={preferences.optionType}
            onChange={(e) => setPreferences({ ...preferences, optionType: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
          >
            <option value="all">All Options</option>
            <option value="Growth">Growth</option>
            <option value="IDCW">IDCW (Dividend)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            AMC Diversification
          </label>
          <select
            aria-label="AMC diversification cap"
            value={preferences.maxPerAmc === null ? 'unlimited' : String(preferences.maxPerAmc ?? 2)}
            onChange={(e) =>
              setPreferences({
                ...preferences,
                maxPerAmc: e.target.value === 'unlimited' ? null : Number(e.target.value)
              })
            }
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
          >
            <option value="1">Max 1 per AMC (High Diversity)</option>
            <option value="2">Max 2 per AMC (Recommended)</option>
            <option value="3">Max 3 per AMC</option>
            <option value="unlimited">No per-AMC cap</option>
          </select>
        </div>
      </div>

      {/* Multi-Select AMC Filter */}
      <div className="bg-white border border-blue-100 rounded-lg p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowAmcPicker((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 hover:text-blue-950"
          >
            <Building2 className="w-4 h-4 text-blue-600" />
            <span>
              Filter by AMC (Fund House):{' '}
              {selectedAmcs.length === 0
                ? `All AMCs (${availableAmcs.length || 'synced'} available)`
                : `${selectedAmcs.length} selected`}
            </span>
            {showAmcPicker ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          <div className="flex items-center gap-2">
            {selectedAmcs.length > 0 && (
              <button
                type="button"
                onClick={() => setPreferences({ ...preferences, amcs: [] })}
                className="text-xs text-red-600 hover:underline font-medium"
              >
                View All AMCs
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowOptional((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1 border border-gray-200 rounded-md text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              {showOptional ? 'Hide Optional Context' : 'Optional Profile'}
            </button>
          </div>
        </div>

        {selectedAmcs.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedAmcs.map((amc) => (
              <span
                key={amc}
                className="inline-flex items-center gap-1 bg-blue-100 text-blue-900 text-xs font-medium px-2.5 py-0.5 rounded-full"
              >
                {amc}
                <button
                  type="button"
                  onClick={() => toggleAmc(amc)}
                  aria-label={`Remove ${amc}`}
                  className="hover:text-red-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {showAmcPicker && (
          <div className="pt-2 border-t border-gray-100 space-y-2">
            <input
              type="text"
              placeholder="Search AMC (e.g. HDFC, SBI, Bandhan, JioBlackRock, ICICI, Axis)..."
              value={amcSearch}
              onChange={(e) => setAmcSearch(e.target.value)}
              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs"
            />
            {filteredAmcs.length === 0 ? (
              <p className="text-xs text-gray-500">
                No matching AMCs found in current database.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-1">
                {filteredAmcs.map((item) => {
                  const checked = selectedAmcs.includes(item.name);
                  return (
                    <label
                      key={item.name}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer ${
                        checked
                          ? 'bg-blue-50 border-blue-400 text-blue-900 font-semibold'
                          : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAmc(item.name)}
                          className="accent-blue-600"
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="text-[10px] text-gray-500 shrink-0">
                        {item.count}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {showOptional && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-blue-100">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Age (Optional)
            </label>
            <input
              type="number"
              min="18"
              max="100"
              placeholder="e.g. 28"
              value={preferences.age || ''}
              onChange={(e) => setPreferences({ ...preferences, age: e.target.value })}
              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Investment Experience (Optional)
            </label>
            <select
              value={preferences.experience || ''}
              onChange={(e) => setPreferences({ ...preferences, experience: e.target.value })}
              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
            >
              <option value="">Prefer not to specify</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="experienced">Experienced</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Financial Goal (Optional)
            </label>
            <input
              type="text"
              maxLength={80}
              placeholder="e.g. Wealth Creation, Retirement"
              value={preferences.financialGoal || ''}
              onChange={(e) => setPreferences({ ...preferences, financialGoal: e.target.value })}
              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
            />
          </div>
        </div>
      )}

      <p className="text-[11px] text-gray-500">
        Educational profile matching only — not SEBI-registered investment advice. Risk compatibility strictly takes priority over return ranking and AMC diversification.
      </p>
    </form>
  );
};

export default PersonalizedFinderForm;
