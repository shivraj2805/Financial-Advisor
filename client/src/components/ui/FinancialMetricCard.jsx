import React from 'react';
import { FINADVISE_TOKENS } from '../../theme/designTokens';
import FinancialTooltip from './FinancialTooltip';

/**
 * Shared KPI / Metric Card distinguishing user inputs vs deterministic outputs,
 * actual saved capital vs projected wealth, with crisp Indian currency hierarchy.
 */
const FinancialMetricCard = ({
  label,
  value,
  subtext,
  tone = 'neutral',
  badge,
  tooltipText,
  icon: Icon,
  testId,
  hero = false,
  className = '',
  children
}) => {
  const t = FINADVISE_TOKENS.tones[tone] || FINADVISE_TOKENS.tones.neutral;

  return (
    <div
      className={`rounded-xl border p-4 transition-shadow hover:shadow-sm ${t.wrapper} ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
        <div className="flex items-start gap-1.5 min-w-0">
          {Icon && <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${t.label}`} aria-hidden="true" />}
          <span
            className={`text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide leading-tight break-words ${t.label}`}
          >
            {label}
          </span>
          {tooltipText && <FinancialTooltip label={label} text={tooltipText} />}
        </div>

        {badge && (
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${t.badge}`}
          >
            {badge}
          </span>
        )}
      </div>

      <p
        data-testid={testId}
        className={`font-extrabold tracking-tight tabular-nums ${t.value} ${
          hero ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-xl'
        }`}
      >
        {value}
      </p>

      {subtext && <p className={`text-[11px] mt-1 leading-snug ${t.subtext}`}>{subtext}</p>}

      {children && <div className="mt-2.5">{children}</div>}
    </div>
  );
};

export default FinancialMetricCard;
