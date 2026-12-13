import { Filter, RotateCcw, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

/**
 * Compact Power BI-style active cross-filter chip strip.
 * Renders only when at least one cross-filter chip is active.
 */
export default function CrossFilterBar({
  entries = [],
  onRemove,
  onClearAll,
  className = '',
}) {
  const { t } = useLanguage();

  if (!entries || entries.length === 0) return null;

  return (
    <div
      role="region"
      aria-label={t('crossFilter.activeLabel')}
      className={`flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-2.5 text-xs dark:border-indigo-500/30 dark:bg-indigo-950/35 ${className}`}
    >
      <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 dark:text-indigo-300">
        <Filter className="h-3.5 w-3.5" />
        {t('crossFilter.activeLabel')}:
      </span>

      <div className="flex flex-wrap items-center gap-1.5">
        {entries.map((entry) => (
          <span
            key={entry.key}
            className="inline-flex max-w-[260px] items-center gap-1.5 rounded-full border border-indigo-300/80 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-900 shadow-2xs dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-100"
          >
            <span className="shrink-0 text-slate-500 dark:text-slate-400">
              {entry.dimensionLabel}:
            </span>
            <span className="truncate font-semibold" dir="auto" title={String(entry.label)}>
              {entry.label}
            </span>
            <button
              type="button"
              onClick={() => onRemove?.(entry.key)}
              aria-label={t('crossFilter.removeChip', {
                label: `${entry.dimensionLabel}: ${entry.label}`,
              })}
              className="ms-0.5 inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-indigo-500 transition-colors hover:bg-indigo-100 hover:text-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-500/20 dark:hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>

      {onClearAll && (
        <button
          type="button"
          onClick={onClearAll}
          className="ms-auto inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-100/70 dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
        >
          <RotateCcw className="h-3 w-3" />
          {t('crossFilter.clearAll')}
        </button>
      )}
    </div>
  );
}
