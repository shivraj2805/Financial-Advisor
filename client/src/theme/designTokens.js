/**
 * FinAdvise Unified FinTech Design Tokens
 * Shared across SIP Planner, Retirement Planner, and Financial Goal Planner.
 */

export const FINADVISE_TOKENS = {
  brand: {
    primary: 'emerald', // FinAdvise green signature
    secondary: 'blue',
    accent: 'indigo'
  },
  surfaces: {
    pageCanvas:
      'min-h-screen w-full max-w-full overflow-x-hidden bg-gradient-to-b from-slate-50 via-emerald-50/25 to-slate-50 pt-20 pb-28 px-3 sm:px-6',
    pageCanvasEmbedded:
      'min-h-screen w-full max-w-full overflow-x-hidden bg-gradient-to-b from-slate-50 via-emerald-50/25 to-slate-50 py-6 pb-24 px-3 sm:px-6',
    mainContainer:
      'max-w-7xl w-full min-w-0 overflow-x-hidden mx-auto bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/80 p-4 sm:p-6 lg:p-8 space-y-6',
    card: 'bg-white rounded-xl border border-slate-200/90 shadow-sm min-w-0 max-w-full',
    cardMuted: 'bg-slate-50/80 rounded-xl border border-slate-200/80 min-w-0 max-w-full',
    tabBar:
      'flex items-center gap-1.5 w-full max-w-full min-w-0 overflow-x-auto sm:flex-wrap no-scrollbar bg-slate-100/90 p-1.5 rounded-xl border border-slate-200/60'
  },
  tones: {
    neutral: {
      wrapper: 'bg-slate-50/80 border-slate-200',
      label: 'text-slate-600',
      value: 'text-slate-900',
      subtext: 'text-slate-500',
      badge: 'bg-slate-200/80 text-slate-700'
    },
    primary: {
      wrapper: 'bg-emerald-50/70 border-emerald-200',
      label: 'text-emerald-800',
      value: 'text-emerald-950',
      subtext: 'text-emerald-700',
      badge: 'bg-emerald-100 text-emerald-800'
    },
    info: {
      wrapper: 'bg-blue-50/70 border-blue-200',
      label: 'text-blue-800',
      value: 'text-blue-950',
      subtext: 'text-blue-700',
      badge: 'bg-blue-100 text-blue-800'
    },
    accent: {
      wrapper: 'bg-indigo-50/70 border-indigo-200',
      label: 'text-indigo-800',
      value: 'text-indigo-950',
      subtext: 'text-indigo-700',
      badge: 'bg-indigo-100 text-indigo-800'
    },
    warning: {
      wrapper: 'bg-amber-50/80 border-amber-200',
      label: 'text-amber-800',
      value: 'text-amber-950',
      subtext: 'text-amber-700',
      badge: 'bg-amber-100 text-amber-900'
    },
    danger: {
      wrapper: 'bg-red-50/80 border-red-200',
      label: 'text-red-800',
      value: 'text-red-950',
      subtext: 'text-red-700',
      badge: 'bg-red-100 text-red-800'
    },
    success: {
      wrapper: 'bg-teal-50/70 border-teal-200',
      label: 'text-teal-800',
      value: 'text-teal-950',
      subtext: 'text-teal-700',
      badge: 'bg-teal-100 text-teal-800'
    }
  },
  charts: {
    invested: '#2563EB', // Blue 600
    investedLight: '#DBEAFE',
    returns: '#059669', // Emerald 600
    returnsLight: '#D1FAE5',
    target: '#EA580C', // Orange 600
    targetLight: '#FFEDD5',
    stepUp: '#7C3AED', // Violet 600
    stepUpLight: '#EDE9FE',
    realValue: '#0D9488', // Teal 600
    gridStroke: '#E2E8F0',
    axisTick: { fontSize: 11, fill: '#475569' },
    tooltipStyle: {
      backgroundColor: '#FFFFFF',
      border: '1px solid #E2E8F0',
      borderRadius: '10px',
      boxShadow: '0 8px 20px -4px rgba(15, 23, 42, 0.12)',
      fontSize: '12px'
    },
    seriesPalette: ['#2563EB', '#059669', '#7C3AED', '#EA580C', '#0891B2', '#DB2777']
  }
};
