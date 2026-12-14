import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Maximize2,
  Minimize2,
  Search,
  X,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

const INITIAL_LIMIT = 200;

function formatStock(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export default function InventoryItemsTable({
  rows = [],
  loading = false,
  error = null,
  expandedWidth = true,
  onToggleExpandWidth,
  selectedItem = null,
  onSelectItem,
}) {
  const { t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState('availableStock');
  const [sortDir, setSortDir] = useState('desc');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_LIMIT);

  const selectedNorm = selectedItem
    ? String(selectedItem).trim().toLowerCase().replace(/\s+/g, ' ')
    : null;

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'itemName' ? 'asc' : 'desc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? rows.filter((r) => r.itemName.toLowerCase().includes(q))
      : rows;

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === 'itemName') {
        return a.itemName.localeCompare(b.itemName) * dir;
      }
      const diff = (Number(a.availableStock) || 0) - (Number(b.availableStock) || 0);
      if (Math.abs(diff) > 0.0001) return diff * dir;
      return a.itemName.localeCompare(b.itemName);
    });
  }, [rows, searchQuery, sortKey, sortDir]);

  const totalAvailableStock = useMemo(
    () =>
      filteredAndSorted.reduce(
        (sum, r) => sum + (Number(r.availableStock) || 0),
        0
      ),
    [filteredAndSorted]
  );

  const displayedRows = useMemo(
    () => filteredAndSorted.slice(0, visibleLimit),
    [filteredAndSorted, visibleLimit]
  );

  const hasMore = filteredAndSorted.length > displayedRows.length;

  const renderSortIcon = (key) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3 w-3 shrink-0 opacity-45" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 shrink-0 text-indigo-200" />
    ) : (
      <ArrowDown className="h-3 w-3 shrink-0 text-indigo-200" />
    );
  };

  return (
    <article
      className={`flex w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
        expandedWidth ? 'xl:col-span-12' : 'xl:col-span-4'
      }`}
    >
      {/* Card Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {t('inventory.tableTitle')}
            </h3>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t('budget.liveChartBadge')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t('inventory.tableLiveSub')}
            {!loading && rows.length > 0 && (
              <span className="ms-2 font-medium text-slate-600 dark:text-slate-300">
                •{' '}
                {t('inventory.itemsCount', {
                  shown: filteredAndSorted.length.toLocaleString('en-US'),
                  total: rows.length.toLocaleString('en-US'),
                })}
              </span>
            )}
          </p>
        </div>

        {/* Search Input + Expand Width */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-52 sm:flex-none">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(INITIAL_LIMIT);
              }}
              placeholder={t('inventory.searchItemsPlaceholder')}
              aria-label={t('inventory.searchItemsPlaceholder')}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 pe-7 ps-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('common.dismiss')}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {onToggleExpandWidth && (
            <button
              type="button"
              onClick={onToggleExpandWidth}
              title={
                expandedWidth
                  ? t('budget.chartCollapseWidth')
                  : t('budget.chartExpandWidth')
              }
              aria-label={
                expandedWidth
                  ? t('budget.chartCollapseWidth')
                  : t('budget.chartExpandWidth')
              }
              className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 xl:inline-flex dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              {expandedWidth ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Table Body */}
      {loading ? (
        <div className="space-y-2.5 p-5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-9 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60"
            />
          ))}
        </div>
      ) : error && rows.length === 0 ? (
        <div className="flex h-60 items-center justify-center px-4 text-center text-xs text-rose-500 dark:text-rose-400">
          {error}
        </div>
      ) : (
        <>
          <div className="max-h-[460px] flex-1 overflow-auto dark:[color-scheme:dark]">
            <table className="w-full border-collapse text-start text-xs">
              <thead className="sticky top-0 z-10">
                <tr className="bg-indigo-900 text-white dark:bg-indigo-950">
                  <th className="whitespace-nowrap px-5 py-3 text-start font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort('itemName')}
                      className="inline-flex items-center gap-1.5 hover:text-indigo-200"
                    >
                      <span>{t('inventory.colItemName')}</span>
                      {renderSortIcon('itemName')}
                    </button>
                  </th>
                  <th className="w-48 whitespace-nowrap border-s border-indigo-800/70 px-5 py-3 text-end font-semibold dark:border-indigo-900/80">
                    <button
                      type="button"
                      onClick={() => handleSort('availableStock')}
                      className="inline-flex flex-row-reverse items-center gap-1.5 hover:text-indigo-200"
                    >
                      <span>{t('inventory.colAvailableStock')}</span>
                      {renderSortIcon('availableStock')}
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {displayedRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={2}
                      className="px-5 py-12 text-center text-xs text-slate-400 dark:text-slate-500"
                    >
                      {t('builder.noData')}
                    </td>
                  </tr>
                ) : (
                  displayedRows.map((row) => {
                    const rowNorm =
                      row.normName ||
                      String(row.itemName || '').trim().toLowerCase().replace(/\s+/g, ' ');
                    const isSelected = Boolean(selectedNorm && rowNorm === selectedNorm);
                    const isDimmed = Boolean(selectedNorm && !isSelected);
                    return (
                      <tr
                        key={row.itemName}
                        onClick={() => onSelectItem?.(row.itemName)}
                        aria-selected={isSelected}
                        className={`transition-all ${
                          onSelectItem ? 'cursor-pointer' : ''
                        } ${
                          isSelected
                            ? 'bg-indigo-50/90 ring-1 ring-inset ring-indigo-300/80 dark:bg-indigo-950/60 dark:ring-indigo-500/40'
                            : 'odd:bg-white even:bg-slate-50/75 hover:bg-indigo-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-800/30 dark:hover:bg-indigo-950/30'
                        } ${isDimmed ? 'opacity-35 hover:opacity-80' : ''}`}
                      >
                        <td
                          className="px-5 py-2.5 text-start font-medium text-slate-800 dark:text-slate-100"
                          dir="auto"
                        >
                          {row.itemName}
                        </td>
                        <td
                          className={`tabular-nums whitespace-nowrap border-s border-slate-200/60 px-5 py-2.5 text-end font-semibold dark:border-slate-800/80 ${
                            row.availableStock > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : row.availableStock < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-400 dark:text-slate-500'
                          }`}
                          dir="ltr"
                        >
                          {row.hasStock ? formatStock(row.availableStock) : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              <tfoot className="sticky bottom-0 z-10">
                <tr className="bg-indigo-900 font-semibold text-white dark:bg-indigo-950">
                  <td className="whitespace-nowrap px-5 py-3 text-start">
                    {t('budget.totalRow')}
                  </td>
                  <td
                    className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-5 py-3 text-end dark:border-indigo-900/80"
                    dir="ltr"
                  >
                    {formatStock(totalAvailableStock)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {hasMore && (
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
              <span className="text-slate-500 dark:text-slate-400">
                {t('inventory.itemsCount', {
                  shown: displayedRows.length.toLocaleString('en-US'),
                  total: filteredAndSorted.length.toLocaleString('en-US'),
                })}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + INITIAL_LIMIT)}
                  className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  {t('inventory.showMore')}
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleLimit(filteredAndSorted.length)}
                  className="font-medium text-slate-600 hover:underline dark:text-slate-300"
                >
                  {t('inventory.showAll')}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}
