import React from 'react';

export const FinancialSectionHeader = ({
  title,
  subtitle,
  icon: Icon,
  badge,
  actions
}) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
    <div className="flex items-start gap-2.5">
      {Icon && (
        <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-100 shrink-0">
          <Icon className="w-4 h-4" aria-hidden="true" />
        </div>
      )}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base sm:text-lg font-bold text-slate-900">{title}</h3>
          {badge && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              {badge}
            </span>
          )}
        </div>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const FinancialEmptyState = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  actionHref
}) => (
  <div className="bg-slate-50/70 border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-3">
    {Icon && (
      <div className="w-11 h-11 rounded-full bg-white border border-slate-200 shadow-sm flex items-center justify-center mx-auto text-emerald-700">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
    )}
    <div className="space-y-1 max-w-md mx-auto">
      <h4 className="text-sm sm:text-base font-bold text-slate-800">{title}</h4>
      {description && <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{description}</p>}
    </div>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 rounded-lg text-xs font-semibold shadow-sm"
      >
        {actionLabel}
      </button>
    )}
    {actionLabel && actionHref && !onAction && (
      <a
        href={actionHref}
        className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 rounded-lg text-xs font-semibold shadow-sm"
      >
        {actionLabel}
      </a>
    )}
  </div>
);

export const FinancialChartContainer = ({
  title,
  subtitle,
  actions,
  footerNote,
  heightClass = 'h-64 sm:h-72',
  children
}) => (
  <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
    </div>
    <div className={heightClass}>{children}</div>
    {footerNote && (
      <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-2">{footerNote}</p>
    )}
  </div>
);

export const FinancialFormSection = ({
  stepNumber,
  title,
  description,
  icon: Icon,
  badge,
  children
}) => (
  <section className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
    <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
      <div className="flex items-start gap-2.5">
        {stepNumber !== undefined ? (
          <span className="w-6 h-6 rounded-full bg-emerald-700 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
            {stepNumber}
          </span>
        ) : Icon ? (
          <Icon className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
        ) : null}
        <div>
          <h4 className="text-sm font-bold text-slate-900">{title}</h4>
          {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
        </div>
      </div>
      {badge && (
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
          {badge}
        </span>
      )}
    </div>
    {children}
  </section>
);

export const FinancialInsightCard = ({
  title,
  children,
  tone = 'info',
  icon: Icon
}) => {
  const palette =
    tone === 'warning'
      ? 'bg-amber-50/90 border-amber-200 text-amber-950'
      : tone === 'success'
        ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
        : 'bg-slate-50 border-slate-200 text-slate-800';

  return (
    <div className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed ${palette}`}>
      {Icon && <Icon className="w-4 h-4 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />}
      <div className="space-y-0.5">
        {title && <p className="font-bold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
};

export const FinancialLoadingSkeleton = ({ variant = 'cards', count = 3 }) => {
  if (variant === 'chart') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 animate-pulse">
        <div className="h-4 w-48 bg-slate-200 rounded" />
        <div className="h-64 bg-slate-100 rounded-lg" />
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-44 bg-slate-100 rounded-xl border border-slate-200/80 p-4 space-y-3"
        >
          <div className="h-3 w-24 bg-slate-200 rounded" />
          <div className="h-6 w-36 bg-slate-200 rounded" />
          <div className="h-16 bg-slate-200/60 rounded-lg" />
        </div>
      ))}
    </div>
  );
};
