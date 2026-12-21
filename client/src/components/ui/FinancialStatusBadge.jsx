import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Info,
  Clock
} from 'lucide-react';

const STATUS_STYLES = {
  success: {
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2
  },
  warning: {
    classes: 'bg-amber-50 text-amber-900 border-amber-200',
    Icon: AlertTriangle
  },
  danger: {
    classes: 'bg-red-50 text-red-800 border-red-200',
    Icon: AlertCircle
  },
  info: {
    classes: 'bg-blue-50 text-blue-800 border-blue-200',
    Icon: Info
  },
  neutral: {
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Clock
  }
};

/**
 * Accessible status badge pairing text with an explicit icon (never color-only).
 */
const FinancialStatusBadge = ({ status = 'neutral', label, className = '' }) => {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.neutral;
  const Icon = cfg.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${cfg.classes} ${className}`}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

export default FinancialStatusBadge;
