import React, { useState } from 'react';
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
import {
  BookmarkPlus,
  Trash2,
  Pencil,
  Check,
  X,
  FolderOpen,
  GitCompare,
  Lock,
  Link2
} from 'lucide-react';
import { formatINR, formatINRCompact } from '../../utils/sipCalculations';
import { FinancialEmptyState, FinancialLoadingSkeleton } from '../ui';

const PLAN_TYPE_LABELS = {
  regular: 'Regular SIP',
  stepup: 'Step-up SIP',
  target: 'Target SIP',
  inflation: 'Inflation Goal'
};

const SavedSipPlansSection = ({
  isAuthenticated,
  plans,
  loading,
  saving,
  activePlanType,
  canSaveActivePlan = true,
  activeValidationError = '',
  onSaveCurrentPlan,
  onLoadPlan,
  onUpdatePlan,
  onDeletePlan,
  onComparePlans,
  comparedPlansData,
  comparing
}) => {
  const [planName, setPlanName] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  if (!isAuthenticated) {
    return (
      <div className="bg-white border border-blue-100 rounded-xl p-8 text-center space-y-3 shadow-sm">
        <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-semibold text-gray-800">
          Sign in to Save &amp; Manage SIP Plans
        </h3>
        <p className="text-sm text-gray-600 max-w-md mx-auto">
          Your saved SIP plans are securely stored in your account so you can revisit, edit, delete, and compare them anytime.
        </p>
        <div className="pt-2">
          <a
            href="/login"
            className="inline-flex items-center px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition-colors"
          >
            Login to Save Plans
          </a>
        </div>
      </div>
    );
  }

  const handleSaveSubmit = async (e) => {
    e.preventDefault();
    if (!planName.trim()) return;
    const saved = await onSaveCurrentPlan({
      name: planName.trim(),
      notes: planNotes.trim()
    });
    if (saved) {
      setPlanName('');
      setPlanNotes('');
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const startEdit = (plan) => {
    setEditingId(plan._id);
    setEditName(plan.name);
    setEditNotes(plan.notes || '');
  };

  const submitEdit = async (id) => {
    if (!editName.trim()) return;
    await onUpdatePlan(id, {
      name: editName.trim(),
      notes: editNotes.trim()
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      {/* Save Current Plan Form */}
      <form
        onSubmit={handleSaveSubmit}
        className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-blue-900 font-semibold">
            <BookmarkPlus className="w-5 h-5 text-blue-600" />
            <span>Save Active {PLAN_TYPE_LABELS[activePlanType] || 'SIP'} Plan</span>
          </div>
          <span className="text-xs text-blue-700 bg-white px-2.5 py-1 rounded-full border border-blue-200">
            Active Mode: {PLAN_TYPE_LABELS[activePlanType] || 'Regular SIP'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            required
            maxLength={100}
            placeholder="Plan name (e.g. Retirement 2040, Child Education)"
            value={planName}
            onChange={(e) => setPlanName(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
          />
          <input
            type="text"
            maxLength={500}
            placeholder="Optional notes (e.g. Nifty 50 Index + 10% step-up)"
            value={planNotes}
            onChange={(e) => setPlanNotes(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
          />
          <button
            type="submit"
            disabled={saving || !planName.trim() || !canSaveActivePlan}
            title={!canSaveActivePlan ? activeValidationError : ''}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
          >
            {saving ? 'Saving...' : 'Save Current Plan'}
          </button>
        </div>
        {!canSaveActivePlan && activeValidationError && (
          <p className="text-xs font-medium text-red-700">{activeValidationError}</p>
        )}
      </form>

      {/* Saved Plans List */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-gray-800">
              Your Saved SIP Plans ({plans.length})
            </h3>
            <p className="text-xs text-gray-500">
              Select 2 or more plans to compare them side by side, or load any plan into the calculator.
            </p>
          </div>
          <button
            type="button"
            disabled={selectedIds.length < 2 || comparing}
            onClick={() => onComparePlans(selectedIds)}
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 text-white px-3.5 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <GitCompare className="w-4 h-4" />
            {comparing
              ? 'Comparing...'
              : `Compare Selected (${selectedIds.length})`}
          </button>
        </div>

        {loading ? (
          <FinancialLoadingSkeleton variant="cards" count={2} />
        ) : plans.length === 0 ? (
          <FinancialEmptyState
            icon={BookmarkPlus}
            title="No Saved SIP Plans Yet"
            description="Give your current configuration a name above and click Save Current Plan to track or compare scenarios later."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {plans.map((plan) => {
              const isEditing = editingId === plan._id;
              const isSelected = selectedIds.includes(plan._id);
              const summary = plan.calculatedSummary || {};

              return (
                <div
                  key={plan._id}
                  className={`border rounded-xl p-4 space-y-3 transition-all ${
                    isSelected
                      ? 'border-emerald-400 bg-emerald-50/30 shadow-sm'
                      : 'border-gray-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(plan._id)}
                        aria-label={`Select ${plan.name} for comparison`}
                        className="mt-1 h-4 w-4 accent-emerald-600 cursor-pointer"
                      />
                      <div>
                        {isEditing ? (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="px-2 py-1 border rounded text-sm font-semibold w-full"
                            />
                            <input
                              type="text"
                              value={editNotes}
                              placeholder="Notes"
                              onChange={(e) => setEditNotes(e.target.value)}
                              className="px-2 py-1 border rounded text-xs w-full"
                            />
                          </div>
                        ) : (
                          <>
                            <h4 className="font-semibold text-gray-900">{plan.name}</h4>
                            {plan.notes && (
                              <p className="text-xs text-gray-500 mt-0.5">{plan.notes}</p>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-semibold whitespace-nowrap">
                        {PLAN_TYPE_LABELS[plan.planType] || plan.planType}
                      </span>
                      {plan.planType === 'stepup' && plan.inputs?.stepUpValue > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                          +{plan.inputs.stepUpType === 'fixed' ? formatINR(plan.inputs.stepUpValue) : `${plan.inputs.stepUpValue}%`}/yr
                        </span>
                      )}
                      {plan.linkedGoalId && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                          <Link2 className="w-2.5 h-2.5" aria-hidden="true" />
                          Linked Goal
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-gray-50 rounded-lg p-2.5 text-center">
                    <div>
                      <p className="text-[11px] text-gray-500">Monthly SIP</p>
                      <p className="text-xs sm:text-sm font-semibold text-gray-800">
                        {formatINR(summary.requiredMonthlySip ?? plan.inputs?.monthlyInvestment)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-gray-500">Duration / Rate</p>
                      <p className="text-xs sm:text-sm font-semibold text-gray-800">
                        {plan.inputs?.years}y @ {plan.inputs?.annualReturn ?? plan.inputs?.expectedReturn}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-gray-500">Projected Corpus</p>
                      <p className="text-xs sm:text-sm font-bold text-blue-700">
                        {formatINR(summary.maturityValue)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => onLoadPlan(plan)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Load &amp; Edit Inputs
                    </button>
                    <div className="flex items-center gap-1.5">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            onClick={() => submitEdit(plan._id)}
                            className="p-1.5 text-green-600 hover:bg-green-50 rounded"
                            title="Save"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1.5 text-gray-500 hover:bg-gray-100 rounded"
                            title="Cancel"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(plan)}
                            className="p-1.5 text-amber-600 hover:bg-amber-50 rounded"
                            title="Rename / edit notes"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedIds((prev) => prev.filter((id) => id !== plan._id));
                              onDeletePlan(plan._id);
                            }}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded"
                            title="Delete plan"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Saved Plans Side-by-Side Comparison Results */}
      {comparedPlansData && comparedPlansData.scenarios?.length >= 2 && (
        <div className="bg-white border border-emerald-200 rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h4 className="text-base font-semibold text-gray-800">
              Saved Plans Side-by-Side Comparison
            </h4>
            <span className="text-xs text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full font-medium">
              Highest Corpus: {comparedPlansData.summary?.highestMaturityLabel} (
              {formatINR(comparedPlansData.summary?.highestMaturityValue)})
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-100 text-gray-700">
                  <th className="p-2 text-left">Plan Name</th>
                  <th className="p-2 text-right">Monthly SIP</th>
                  <th className="p-2 text-center">Years</th>
                  <th className="p-2 text-center">Return</th>
                  <th className="p-2 text-right">Total Invested</th>
                  <th className="p-2 text-right">Estimated Returns</th>
                  <th className="p-2 text-right">Maturity Value</th>
                  <th className="p-2 text-center">Multiple</th>
                </tr>
              </thead>
              <tbody>
                {comparedPlansData.scenarios.map((item) => (
                  <tr key={item.id} className="border-b">
                    <td className="p-2 font-medium text-gray-900">{item.label}</td>
                    <td className="p-2 text-right">{formatINR(item.monthlyInvestment)}</td>
                    <td className="p-2 text-center">{item.years} Yr</td>
                    <td className="p-2 text-center">{item.annualReturn}%</td>
                    <td className="p-2 text-right text-blue-700">{formatINR(item.totalInvested)}</td>
                    <td className="p-2 text-right text-green-700">{formatINR(item.totalInterest)}</td>
                    <td className="p-2 text-right font-bold text-gray-900">
                      {formatINR(item.maturityValue)}
                    </td>
                    <td className="p-2 text-center font-semibold text-purple-700">
                      {item.returnsMultiple.toFixed(2)}x
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparedPlansData.scenarios}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis width={78} tickFormatter={formatINRCompact} />
                <Tooltip formatter={(value) => formatINR(value)} />
                <Legend />
                <Bar dataKey="totalInvested" stackId="a" fill="#2563EB" name="Total Invested" />
                <Bar dataKey="totalInterest" stackId="a" fill="#10B981" name="Estimated Returns" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};

export default SavedSipPlansSection;
