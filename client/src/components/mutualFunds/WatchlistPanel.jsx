import React, { useState } from 'react';
import { Bookmark, Trash2, Eye, Calculator, GitCompare, Pencil, Check, Lock } from 'lucide-react';
import { formatINR } from '../../utils/sipCalculations';

const WatchlistPanel = ({
  isAuthenticated,
  items = [],
  loading,
  onViewDetails,
  onCalculateSip,
  onUpdateNotes,
  onRemove,
  onCompareSelected
}) => {
  const [editingCode, setEditingCode] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [selectedForCompare, setSelectedForCompare] = useState([]);

  if (!isAuthenticated) {
    return (
      <div className="bg-white border border-blue-100 rounded-xl p-8 text-center space-y-3 shadow-sm">
        <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-semibold text-gray-800">
          Sign in to Manage Your Mutual Fund Watchlist
        </h3>
        <p className="text-sm text-gray-600 max-w-md mx-auto">
          Save schemes, track daily updated NAVs and performance, record personal research notes, and compare watchlisted funds securely in your account.
        </p>
        <a
          href="/login"
          className="inline-flex items-center px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold"
        >
          Login to Open Watchlist
        </a>
      </div>
    );
  }

  const toggleSelect = (code) => {
    setSelectedForCompare((prev) =>
      prev.includes(code)
        ? prev.filter((c) => c !== code)
        : prev.length < 5
          ? [...prev, code]
          : prev
    );
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-6 space-y-4 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <Bookmark className="w-5 h-5 text-amber-500" />
            My Mutual Fund Watchlist ({items.length})
          </h3>
          <p className="text-xs text-gray-500">
            Select 2 to 5 watchlisted schemes to compare them side by side.
          </p>
        </div>

        <button
          type="button"
          disabled={selectedForCompare.length < 2}
          onClick={() => onCompareSelected(selectedForCompare)}
          className="inline-flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-300 text-white px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold"
        >
          <GitCompare className="w-4 h-4" />
          Compare Selected ({selectedForCompare.length})
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500 py-8 text-center">Loading your watchlist...</p>
      ) : items.length === 0 ? (
        <div className="bg-gray-50 border border-dashed border-gray-200 rounded-lg p-8 text-center text-sm text-gray-600">
          Your watchlist is empty. Click <strong>Watchlist</strong> on any fund in Discover to track it here.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => {
            const scheme = item.scheme || {
              schemeCode: item.schemeCode,
              schemeName: `Scheme #${item.schemeCode}`
            };
            const perf = item.performance || {};
            const isEditing = editingCode === item.schemeCode;

            return (
              <div
                key={item.schemeCode}
                className="border border-gray-200 rounded-xl p-4 space-y-3 bg-white"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedForCompare.includes(item.schemeCode)}
                      onChange={() => toggleSelect(item.schemeCode)}
                      aria-label={`Select ${scheme.schemeName} for comparison`}
                      className="mt-1 h-4 w-4 accent-purple-600"
                    />
                    <div>
                      <span className="text-[11px] font-mono text-gray-500">
                        #{scheme.schemeCode} · {scheme.planType || 'Unverified Plan'}
                      </span>
                      <h4 className="font-bold text-gray-900 text-sm">{scheme.schemeName}</h4>
                      <p className="text-xs text-gray-500">
                        Latest NAV:{' '}
                        <strong>
                          {scheme.latestNAV !== null && scheme.latestNAV !== undefined
                            ? `₹${scheme.latestNAV}`
                            : 'Unavailable'}
                        </strong>
                        {scheme.latestNAVDate
                          ? ` (${new Date(scheme.latestNAVDate).toISOString().slice(0, 10)})`
                          : ''}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 bg-gray-50 rounded-lg p-2 text-center text-xs">
                  <div>
                    <span className="text-gray-400 block">1Y CAGR</span>
                    <strong>
                      {perf.oneYearCAGR !== null && perf.oneYearCAGR !== undefined
                        ? `${perf.oneYearCAGR}%`
                        : 'Unavailable'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-gray-400 block">3Y CAGR</span>
                    <strong>
                      {perf.threeYearsCAGR !== null && perf.threeYearsCAGR !== undefined
                        ? `${perf.threeYearsCAGR}%`
                        : 'Unavailable'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-gray-400 block">Target SIP</span>
                    <strong>
                      {item.targetMonthlySip ? formatINR(item.targetMonthlySip) : '—'}
                    </strong>
                  </div>
                </div>

                <div className="text-xs">
                  {isEditing ? (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={500}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="Add your personal notes..."
                        className="flex-1 px-2.5 py-1 border rounded text-xs"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await onUpdateNotes(item.schemeCode, noteDraft);
                          setEditingCode(null);
                        }}
                        className="p-1.5 bg-green-600 text-white rounded"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-gray-600 bg-amber-50/50 px-2.5 py-1.5 rounded">
                      <span className="truncate">
                        {item.notes ? `Note: ${item.notes}` : 'No notes saved'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCode(item.schemeCode);
                          setNoteDraft(item.notes || '');
                        }}
                        className="text-amber-700 hover:text-amber-900 ml-2 shrink-0"
                        title="Edit notes"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-gray-100 text-xs">
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => onViewDetails(scheme.schemeCode)}
                      className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onCalculateSip(scheme)}
                      className="inline-flex items-center gap-1 text-emerald-600 font-semibold hover:underline"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      Calculate SIP
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedForCompare((prev) => prev.filter((c) => c !== item.schemeCode));
                      onRemove(item.schemeCode);
                    }}
                    className="inline-flex items-center gap-1 text-red-500 hover:text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default WatchlistPanel;
