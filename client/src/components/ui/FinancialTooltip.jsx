import React, { useState, useId } from 'react';
import { HelpCircle } from 'lucide-react';

/**
 * Accessible keyboard & hover tooltip for financial terminology.
 */
const FinancialTooltip = ({ label = 'More information', text }) => {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  if (!text) return null;

  return (
    <span className="relative inline-flex items-center align-middle">
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? tooltipId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex items-center justify-center p-0.5 rounded-full text-slate-400 hover:text-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
      >
        <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute z-50 bottom-full left-0 sm:left-1/2 sm:-translate-x-1/2 mb-2 w-52 sm:w-64 max-w-[calc(100vw-2.5rem)] rounded-lg bg-slate-900 text-white text-[11px] leading-relaxed px-3 py-2 shadow-lg pointer-events-none"
        >
          {text}
        </span>
      )}
    </span>
  );
};

export default FinancialTooltip;
