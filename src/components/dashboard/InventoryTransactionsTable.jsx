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

function formatQty(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatMoney(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getDownStatusBadgeClass(status) {
  switch (status) {
    case 'Dead Stock':
      return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300';
    case 'High-demand':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300';
    case 'Normal':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300';
    case 'Slow-moving':
      return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300';
    case 'Total In':
      return 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-300';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
  }
}

const DOWN_STATUS_LABEL_KEYS = {
  'Dead Stock': 'inventory.downStatus.dead_stock',
  'High-demand': 'inventory.downStatus.high_demand',
  Normal: 'inventory.downStatus.normal',
  'Slow-moving': 'inventory.downStatus.slow_moving',
  'Total In': 'inventory.downStatus.total_in',
};

function getTransactionBadgeClass(tx) {
  if (tx === 'in') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300';
  }
  if (tx === 'out') {
    return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300';
  }
  return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
}

function formatTransactionLabel(tx, txRaw, t) {
  if (!tx) return '—';
  const key = `inventory.tx.${tx}`;
  const translated = t(key, undefined, '');
  if (translated && translated !== key) return translated;
  return txRaw || tx;
}

const COLUMNS = [
  { key: 'itemName', labelKey: 'inventory.colTxItemName', align: 'start' },
  { key: 'date', labelKey: 'inventory.colTxDate', align: 'start' },
  { key: 'quantity', labelKey: 'inventory.colTxQty', align: 'end' },
  { key: 'itemPrice', labelKey: 'inventory.colTxItemPrice', align: 'end' },
  { key: 'totalWithEgp', labelKey: 'inventory.colTxTotalEgp', align: 'end' },
  { key: 'transaction', labelKey: 'inventory.colTxTransaction', align: 'start' },
  { key: 'downStatus', labelKey: 'inventory.colTxDownStatus', align: 'start' },
];

export default function InventoryTransactionsTable({
  rows = [],
  loading = false,
  error = null,
  expandedWidth = true,
  onToggleExpandWidth,
  selectedItem = null,
  selectedTransaction = null,
  selectedDownStatus = null,
  onSelectItem,
  onSelectTransaction,
  onSelectDownStatus,
}) {
  const { t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState('quantity');
  const [sortDir, setSortDir] = useState('desc');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_LIMIT);

  const selectedItemNorm = selectedItem
    ? String(selectedItem).trim().toLowerCase().replace(/\s+/g, ' ')
    : null;
  const selectedTxNorm = selectedTransaction
    ? String(selectedTransaction).trim().toLowerCase()
    : null;
  const selectedStatusNorm = selectedDownStatus
    ? String(selectedDownStatus).trim().toLowerCase().replace(/\s+/g, ' ')
    : null;
  const hasSelection = Boolean(
    selectedItemNorm || selectedTxNorm || selectedStatusNorm
  );

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(
        key === 'itemName' || key === 'transaction' || key === 'downStatus'
          ? 'asc'
          : 'desc'
      );
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? rows.filter(
          (r) =>
            r.itemName.toLowerCase().includes(q) ||
            r.date.includes(q) ||
            r.transaction.includes(q) ||
            r.downStatus.toLowerCase().includes(q)
        )
      : rows;

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (
        sortKey === 'quantity' ||
        sortKey === 'itemPrice' ||
        sortKey === 'totalWithEgp'
      ) {
        const diff = (Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0);
        if (Math.abs(diff) > 0.0001) return diff * dir;
        return b.date.localeCompare(a.date);
      }
      const cmp = String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''));
      if (cmp !== 0) return cmp * dir;
      return b.quantity - a.quantity;
    });
  }, [rows, searchQuery, sortKey, sortDir]);

  const totals = useMemo(() => {
    return filteredAndSorted.reduce(
      (acc, r) => {
        acc.quantity += Number(r.quantity) || 0;
        acc.itemPrice += Number(r.itemPrice) || 0;
        acc.totalWithEgp += Number(r.totalWithEgp) || 0;
        acc.hasItemPrice = acc.hasItemPrice || r.hasItemPrice;
        acc.hasTotalWithEgp = acc.hasTotalWithEgp || r.hasTotalWithEgp;
        return acc;
      },
      {
        quantity: 0,
        itemPrice: 0,
        totalWithEgp: 0,
        hasItemPrice: false,
        hasTotalWithEgp: false,
      }
    );
  }, [filteredAndSorted]);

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
        expandedWidth ? 'xl:col-span-12' : 'xl:col-span-8'
      }`}
    >
      {/* Card Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {t('inventory.txTableTitle')}
            </h3>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t('budget.liveChartBadge')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t('inventory.txTableSub')}
            {!loading && rows.length > 0 && (
              <span className="ms-2 font-medium text-slate-600 dark:text-slate-300">
                •{' '}
                {t('inventory.recordsShown', {
                  shown: filteredAndSorted.length.toLocaleString('en-US'),
                  total: rows.length.toLocaleString('en-US'),
                })}
              </span>
            )}
          </p>
        </div>

        {/* Search + Expand Width */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(INITIAL_LIMIT);
              }}
              placeholder={t('inventory.txSearchPlaceholder')}
              aria-label={t('inventory.txSearchPlaceholder')}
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
          <div className="max-h-[520px] flex-1 overflow-auto dark:[color-scheme:dark]">
            <table className="w-full min-w-[740px] border-collapse text-start text-xs">
              <thead className="sticky top-0 z-10">
                <tr className="bg-indigo-900 text-white dark:bg-indigo-950">
                  {COLUMNS.map((col, idx) => (
                    <th
                      key={col.key}
                      className={`whitespace-nowrap px-3.5 py-3 font-semibold ${
                        col.align === 'end' ? 'text-end' : 'text-start'
                      } ${
                        idx > 0
                          ? 'border-s border-indigo-800/70 dark:border-indigo-900/80'
                          : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className={`inline-flex items-center gap-1.5 hover:text-indigo-200 ${
                          col.align === 'end' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{t(col.labelKey)}</span>
                        {renderSortIcon(col.key)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {displayedRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={COLUMNS.length}
                      className="px-5 py-12 text-center text-xs text-slate-400 dark:text-slate-500"
                    >
                      {t('builder.noData')}
                    </td>
                  </tr>
                ) : (
                  displayedRows.map((row) => {
                    const downStatusLabel = t(
                      DOWN_STATUS_LABEL_KEYS[row.downStatus],
                      undefined,
                      row.downStatus
                    );
                    const txLabel = formatTransactionLabel(
                      row.transaction,
                      row.transactionRaw,
                      t
                    );
                    const rowItemNorm = String(row.itemName || '')
                      .trim()
                      .toLowerCase()
                      .replace(/\s+/g, ' ');
                    const rowCanonNorm = String(row.canonicalItemName || '')
                      .trim()
                      .toLowerCase()
                      .replace(/\s+/g, ' ');
                    const rowTxNorm = String(row.transaction || '').trim().toLowerCase();
                    const rowStatusNorm = String(row.downStatus || '')
                      .trim()
                      .toLowerCase()
                      .replace(/\s+/g, ' ');

                    const matchesItem =
                      !selectedItemNorm ||
                      rowItemNorm === selectedItemNorm ||
                      rowCanonNorm === selectedItemNorm;
                    const matchesTx = !selectedTxNorm || rowTxNorm === selectedTxNorm;
                    const matchesStatus =
                      !selectedStatusNorm || rowStatusNorm === selectedStatusNorm;
                    const isSelected =
                      hasSelection && matchesItem && matchesTx && matchesStatus;
                    const isDimmed = hasSelection && !isSelected;

                    return (
                      <tr
                        key={row.rowKey}
                        onClick={() =>
                          row.itemName &&
                          onSelectItem?.(row.canonicalItemName || row.itemName)
                        }
                        aria-selected={isSelected}
                        className={`transition-all ${
                          onSelectItem && row.itemName ? 'cursor-pointer' : ''
                        } ${
                          isSelected
                            ? 'bg-indigo-50/90 ring-1 ring-inset ring-indigo-300/80 dark:bg-indigo-950/60 dark:ring-indigo-500/40'
                            : 'odd:bg-white even:bg-slate-50/75 hover:bg-indigo-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-800/30 dark:hover:bg-indigo-950/30'
                        } ${isDimmed ? 'opacity-35 hover:opacity-80' : ''}`}
                      >
                        {/* Item Name */}
                        <td
                          className="max-w-[340px] px-4 py-2.5 text-start font-medium text-slate-800 dark:text-slate-100"
                          dir="auto"
                          title={row.itemName}
                        >
                          <div className="line-clamp-2 leading-snug">
                            {row.itemName || '—'}
                          </div>
                        </td>

                        {/* Date */}
                        <td
                          className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-start text-slate-600 dark:border-slate-800/80 dark:text-slate-300"
                          dir="ltr"
                        >
                          {row.date || '—'}
                        </td>

                        {/* Sum of Quantity */}
                        <td
                          className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-end font-semibold text-slate-800 dark:border-slate-800/80 dark:text-slate-100"
                          dir="ltr"
                        >
                          {formatQty(row.quantity)}
                        </td>

                        {/* Sum of Item Price */}
                        <td
                          className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-end text-slate-700 dark:border-slate-800/80 dark:text-slate-200"
                          dir="ltr"
                        >
                          {row.hasItemPrice ? formatMoney(row.itemPrice) : '—'}
                        </td>

                        {/* Sum of total with EGP */}
                        <td
                          className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-end font-medium text-slate-800 dark:border-slate-800/80 dark:text-slate-100"
                          dir="ltr"
                        >
                          {row.hasTotalWithEgp ? formatMoney(row.totalWithEgp) : '—'}
                        </td>

                        {/* transaction */}
                        <td className="whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-start dark:border-slate-800/80">
                          {row.transaction ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTransaction?.(row.transaction, txLabel);
                              }}
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium transition-all ${
                                onSelectTransaction
                                  ? 'cursor-pointer hover:ring-2 hover:ring-indigo-400/50'
                                  : ''
                              } ${
                                selectedTxNorm && rowTxNorm === selectedTxNorm
                                  ? 'ring-2 ring-indigo-500/70'
                                  : ''
                              } ${getTransactionBadgeClass(row.transaction)}`}
                            >
                              {txLabel}
                            </button>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          )}
                        </td>

                        {/* Down status */}
                        <td className="whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-start dark:border-slate-800/80">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectDownStatus?.(row.downStatus, downStatusLabel);
                            }}
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium transition-all ${
                              onSelectDownStatus
                                ? 'cursor-pointer hover:ring-2 hover:ring-indigo-400/50'
                                : ''
                            } ${
                              selectedStatusNorm && rowStatusNorm === selectedStatusNorm
                                ? 'ring-2 ring-indigo-500/70'
                                : ''
                            } ${getDownStatusBadgeClass(row.downStatus)}`}
                          >
                            {downStatusLabel}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              <tfoot className="sticky bottom-0 z-10">
                <tr className="bg-indigo-900 font-semibold text-white dark:bg-indigo-950">
                  <td className="whitespace-nowrap px-3.5 py-3 text-start">
                    {t('budget.totalRow')}
                  </td>
                  <td className="whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-start dark:border-indigo-900/80">
                    —
                  </td>
                  <td
                    className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-end dark:border-indigo-900/80"
                    dir="ltr"
                  >
                    {formatQty(totals.quantity)}
                  </td>
                  <td
                    className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-end dark:border-indigo-900/80"
                    dir="ltr"
                  >
                    {totals.hasItemPrice ? formatMoney(totals.itemPrice) : '—'}
                  </td>
                  <td
                    className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-end dark:border-indigo-900/80"
                    dir="ltr"
                  >
                    {totals.hasTotalWithEgp ? formatMoney(totals.totalWithEgp) : '—'}
                  </td>
                  <td className="whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-start dark:border-indigo-900/80">
                    —
                  </td>
                  <td className="whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-start dark:border-indigo-900/80">
                    —
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {hasMore && (
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
              <span className="text-slate-500 dark:text-slate-400">
                {t('inventory.recordsShown', {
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
