import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

const ACCENT_CARD_STYLES = {
  default:
    'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700',
  positive:
    'border-emerald-200/80 bg-white hover:border-emerald-300 dark:border-emerald-500/25 dark:bg-slate-900 dark:hover:border-emerald-500/40',
  negative:
    'border-rose-200/80 bg-white hover:border-rose-300 dark:border-rose-500/25 dark:bg-slate-900 dark:hover:border-rose-500/40',
  warning:
    'border-amber-200/80 bg-white hover:border-amber-300 dark:border-amber-500/25 dark:bg-slate-900 dark:hover:border-amber-500/40',
  highlight:
    'border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/40 dark:border-indigo-500/30 dark:from-slate-900 dark:to-indigo-950/25',
};

const ACCENT_ICON_STYLES = {
  default:
    'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300',
  positive:
    'border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-400',
  negative:
    'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400',
  warning:
    'border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-400',
  highlight:
    'border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/10 dark:text-indigo-400',
};

export default function KpiCard({
  title,
  value,
  valueTitle,
  change,
  changeLabel,
  trend = 'up', // 'up' | 'down' | 'neutral'
  accent = 'default', // 'default' | 'positive' | 'negative' | 'warning' | 'highlight'
  icon: Icon,
  loading = false,
  className = '',
}) {
  const { t } = useLanguage();
  const resolvedChangeLabel = changeLabel ?? t('kpi.vsLastPeriod');

  const trendStyles = {
    up: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400',
    down: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400',
    neutral: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  };

  const TrendIcon =
    trend === 'up' ? ArrowUpRight : trend === 'down' ? ArrowDownRight : Minus;

  return (
    <div
      className={`group rounded-xl border p-5 transition-colors ${ACCENT_CARD_STYLES[accent] || ACCENT_CARD_STYLES.default} ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
          {title}
        </span>
        {Icon && (
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${ACCENT_ICON_STYLES[accent] || ACCENT_ICON_STYLES.default}`}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
      </div>

      <div className="mt-3">
        {loading ? (
          <div className="h-8 w-28 animate-pulse rounded-md bg-slate-200 dark:bg-slate-800" />
        ) : (
          <div
            title={valueTitle}
            className="tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50"
          >
            {value}
          </div>
        )}
      </div>

      {change !== undefined && (
        <div className="mt-3 flex items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-medium ${trendStyles[trend] || trendStyles.neutral}`}
          >
            <TrendIcon className="h-3 w-3" />
            {change}
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            {resolvedChangeLabel}
          </span>
        </div>
      )}
    </div>
  );
}
