import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import FinancialTooltip from './FinancialTooltip';

const PLANNER_LINKS = [
  { id: 'sip', label: 'SIP Planner', to: '/sip' },
  { id: 'retirement', label: 'Retirement', to: '/retirement' },
  { id: 'goals', label: 'Goals', to: '/goals' }
];

/**
 * Unified FinAdvise planner header with breadcrumb, cross-planner navigation pills,
 * clear title/subtitle, optional educational tooltip, and right action slot.
 */
const FinancialPageHeader = ({
  title,
  subtitle,
  tooltipText,
  activePlanner, // 'sip' | 'retirement' | 'goals'
  badgeLabel,
  actions
}) => {
  const navigate = useNavigate();

  return (
    <header className="border-b border-slate-200/80 pb-5 space-y-4">
      {/* Breadcrumb + Quick Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <button
            type="button"
            onClick={() => navigate('/ppf')}
            className="hover:text-emerald-700 font-medium focus:outline-none focus:underline"
          >
            CalcPro
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-slate-700">{title}</span>
          {badgeLabel && (
            <span className="ml-1 inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap shrink-0 bg-emerald-50 text-emerald-800 border border-emerald-200">
              {badgeLabel}
            </span>
          )}
        </nav>

        <nav aria-label="Switch financial planner" className="flex flex-wrap items-center gap-1.5">
          {PLANNER_LINKS.map((item) => {
            const isCurrent = item.id === activePlanner;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.to, item.state ? { state: item.state } : undefined)}
                aria-current={isCurrent ? 'page' : undefined}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                  isCurrent
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:text-emerald-800'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Title & Action Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-snug">
            <span>{title}</span>
            {tooltipText && (
              <span className="inline-block ml-1.5 align-middle">
                <FinancialTooltip label={`About ${title}`} text={tooltipText} />
              </span>
            )}
          </h1>
          {subtitle && (
            <p className="text-xs sm:text-sm text-slate-600 max-w-3xl leading-relaxed">{subtitle}</p>
          )}
        </div>

        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  );
};

export default FinancialPageHeader;
