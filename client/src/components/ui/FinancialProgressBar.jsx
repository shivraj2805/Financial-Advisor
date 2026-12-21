import React from 'react';

const FILL_CLASSES = {
  emerald: 'bg-emerald-600',
  blue: 'bg-blue-600',
  orange: 'bg-orange-500',
  purple: 'bg-purple-600'
};

/**
 * Accessible percentage funding / completion bar.
 */
const FinancialProgressBar = ({
  value = 0,
  label = 'Progress',
  rightLabel,
  color = 'emerald',
  height = 'h-2'
}) => {
  const numeric = Number(value) || 0;
  const clamped = Math.min(100, Math.max(0, numeric));
  const fillClass = FILL_CLASSES[color] || FILL_CLASSES.emerald;

  return (
    <div className="space-y-1">
      {(label || rightLabel) && (
        <div className="flex items-center justify-between text-[11px] text-slate-600">
          <span>{label}</span>
          <span className="font-semibold text-slate-800 tabular-nums">
            {rightLabel ?? `${clamped}%`}
          </span>
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped)}
        className={`w-full ${height} bg-slate-200/80 rounded-full overflow-hidden`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${fillClass}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};

export default FinancialProgressBar;
