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

function formatAmount(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getStatusBadgeClass(statusNorm) {
  switch (statusNorm) {
    case 'overdue':
      return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300';
    case 'paid':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300';
    case 'partially_paid':
      return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300';
    case 'sent':
    case 'open':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
  }
}

function formatStatusLabel(statusNorm, rawStatus, t) {
  if (!statusNorm) return '—';
  const key = `budget.status.${statusNorm}`;
  const translated = t(key, undefined, '');
  if (translated && translated !== key) return translated;
  return rawStatus.replace(/_/g, ' ');
}

const COLUMNS = [
  { key: 'date', labelKey: 'budget.colInvDate', align: 'start' },
  { key: 'statusNorm', labelKey: 'budget.colInvStatus', align: 'start' },
  { key: 'invoiceTotal', labelKey: 'budget.colInvTotal', align: 'end' },
  { key: 'collected', labelKey: 'budget.colInvCollected', align: 'end' },
  { key: 'balance', labelKey: 'budget.colInvBalance', align: 'end' },
  { key: 'daysOverdue', labelKey: 'budget.colInvOverdue', align: 'end' },
  { key: 'customerName', labelKey: 'budget.colInvCustomer', align: 'start' },
  { key: 'invoiceNumber', labelKey: 'budget.colInvNumber', align: 'start' },
];

export default function InvoicesOverdueTable({
  rows = [],
  statuses = [],
  selectedCustomer = null,
  selectedStatus = null,
  onSelectCustomer,
  onSelectStatus,
  loading = false,
  error = null,
  expandedWidth = false,
  onToggleExpandWidth,
}) {
  const { t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortKey, setSortKey] = useState('daysOverdue');
  const [sortDir, setSortDir] = useState('desc');

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(
        key === 'customerName' || key === 'invoiceNumber' || key === 'statusNorm'
          ? 'asc'
          : 'desc'
      );
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (statusFilter !== 'All' && r.statusNorm !== statusFilter) return false;
      if (!q) return true;
      return (
        r.invoiceNumber.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.statusNorm.includes(q) ||
        r.date.includes(q)
      );
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === 'daysOverdue') {
        const aVal = a.daysOverdue;
        const bVal = b.daysOverdue;
        if (aVal === null && bVal === null) return b.date.localeCompare(a.date);
        if (aVal === null) return 1;
        if (bVal === null) return -1;
        if (aVal !== bVal) return (aVal - bVal) * dir;
        return b.date.localeCompare(a.date);
      }
      if (
        sortKey === 'invoiceTotal' ||
        sortKey === 'collected' ||
        sortKey === 'balance'
      ) {
        const diff = (Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0);
        if (Math.abs(diff) > 0.005) return diff * dir;
        return b.date.localeCompare(a.date);
      }
      const cmp = String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''));
      if (cmp !== 0) return cmp * dir;
      return b.date.localeCompare(a.date);
    });
  }, [rows, searchQuery, statusFilter, sortKey, sortDir]);

  const totals = useMemo(() => {
    return filteredAndSorted.reduce(
      (acc, r) => {
        acc.invoiceTotal += r.invoiceTotal;
        acc.collected += r.collected;
        acc.balance += r.balance;
        if (r.daysOverdue !== null) acc.overdueCount += 1;
        acc.hasCollected = acc.hasCollected || r.hasCollected;
        acc.hasBalance = acc.hasBalance || r.hasBalance;
        return acc;
      },
      {
        invoiceTotal: 0,
        collected: 0,
        balance: 0,
        overdueCount: 0,
        hasCollected: false,
        hasBalance: false,
      }
    );
  }, [filteredAndSorted]);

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
      className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
        expandedWidth ? 'lg:col-span-2' : ''
      }`}
    >
      {/* Card Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {t('budget.overdueTableTitle')}
            </h3>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t('budget.liveChartBadge')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t('budget.overdueTableSub')}
            {!loading && rows.length > 0 && (
              <span className="ms-2 font-medium text-slate-600 dark:text-slate-300">
                •{' '}
                {t('budget.invoicesCount', {
                  shown: filteredAndSorted.length,
                  total: rows.length,
                })}
              </span>
            )}
          </p>
        </div>

        {/* Status Filter + Search + Expand Width */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={t('budget.allStatuses')}
            className="h-8 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
          >
            <option value="All">{t('budget.allStatuses')}</option>
            {statuses.map((st) => (
              <option key={st} value={st}>
                {formatStatusLabel(st, st, t)}
              </option>
            ))}
          </select>

          <div className="relative flex-1 sm:w-44 sm:flex-none">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('budget.invoicesSearchPlaceholder')}
              aria-label={t('budget.invoicesSearchPlaceholder')}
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
              className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 lg:inline-flex dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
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
        <div className="max-h-[460px] overflow-auto">
          <table className="w-full min-w-[860px] border-collapse text-start text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-indigo-900 text-white dark:bg-indigo-950">
                {COLUMNS.map((col, idx) => (
                  <th
                    key={col.key}
                    className={`whitespace-nowrap px-3 py-3 font-semibold ${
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
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td
                    colSpan={COLUMNS.length}
                    className="px-4 py-12 text-center text-xs text-slate-400 dark:text-slate-500"
                  >
                    {t('builder.noData')}
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((row) => {
                  const hasCrossSelection = Boolean(selectedCustomer || selectedStatus);
                  const matchesCustomer =
                    !selectedCustomer || row.contactName === selectedCustomer;
                  const matchesStatus =
                    !selectedStatus || row.statusNorm === selectedStatus.toLowerCase();
                  const isSelected = hasCrossSelection && matchesCustomer && matchesStatus;
                  const isDimmed = hasCrossSelection && !isSelected;
                  return (
                  <tr
                    key={row.rowKey}
                    onClick={() => {
                      if (onSelectCustomer && row.contactName) {
                        onSelectCustomer(
                          row.contactName,
                          row.customerName || row.contactName
                        );
                      }
                    }}
                    className={`transition-all ${
                      onSelectCustomer ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'bg-indigo-50/90 ring-1 ring-inset ring-indigo-500/40 dark:bg-indigo-950/55 dark:ring-indigo-400/40'
                        : isDimmed
                          ? 'odd:bg-white even:bg-slate-50/75 opacity-35 hover:opacity-80 dark:odd:bg-slate-900 dark:even:bg-slate-800/30'
                          : 'odd:bg-white even:bg-slate-50/75 hover:bg-indigo-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-800/30 dark:hover:bg-indigo-950/30'
                    }`}
                  >
                    {/* Date */}
                    <td
                      className="tabular-nums whitespace-nowrap px-3 py-2.5 text-start text-slate-600 dark:text-slate-300"
                      dir="ltr"
                    >
                      {row.date || '—'}
                    </td>

                    {/* Status */}
                    <td className="whitespace-nowrap border-s border-slate-200/60 px-3 py-2.5 text-start dark:border-slate-800/80">
                      {row.status ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            if (!onSelectStatus) return;
                            e.stopPropagation();
                            onSelectStatus(
                              row.statusNorm,
                              formatStatusLabel(row.statusNorm, row.status, t)
                            );
                          }}
                          className={`inline-flex cursor-pointer items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize transition-opacity hover:opacity-85 ${getStatusBadgeClass(
                            row.statusNorm
                          )}`}
                        >
                          {formatStatusLabel(row.statusNorm, row.status, t)}
                        </button>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </td>

                    {/* Invoice Total */}
                    <td
                      className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3 py-2.5 text-end font-medium text-slate-800 dark:border-slate-800/80 dark:text-slate-100"
                      dir="ltr"
                    >
                      {formatAmount(row.invoiceTotal)}
                    </td>

                    {/* Collected (payment_made) */}
                    <td
                      className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3 py-2.5 text-end text-emerald-700 dark:border-slate-800/80 dark:text-emerald-400"
                      dir="ltr"
                    >
                      {row.hasCollected ? (
                        formatAmount(row.collected)
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </td>

                    {/* Balance */}
                    <td
                      className={`tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3 py-2.5 text-end dark:border-slate-800/80 ${
                        row.balance > 0.005
                          ? 'font-medium text-rose-600 dark:text-rose-400'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                      dir="ltr"
                    >
                      {row.hasBalance ? (
                        formatAmount(row.balance)
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </td>

                    {/* Overdue (Days_Overdue) */}
                    <td className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3 py-2.5 text-end dark:border-slate-800/80">
                      {row.daysOverdue !== null ? (
                        <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                          {t('budget.daysOverdueValue', { days: row.daysOverdue })}
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </td>

                    {/* Customer Name */}
                    <td
                      className="max-w-[200px] border-s border-slate-200/60 px-3 py-2.5 text-start text-slate-700 dark:border-slate-800/80 dark:text-slate-200"
                      dir="auto"
                      title={row.customerName}
                    >
                      <div className="truncate">{row.customerName || '—'}</div>
                    </td>

                    {/* Invoice Number */}
                    <td
                      className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3 py-2.5 text-start font-medium text-slate-700 dark:border-slate-800/80 dark:text-slate-200"
                      dir="ltr"
                    >
                      {row.invoiceNumber || '—'}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>

            <tfoot className="sticky bottom-0 z-10">
              <tr className="bg-indigo-900 font-semibold text-white dark:bg-indigo-950">
                <td className="whitespace-nowrap px-3 py-3 text-start">
                  {t('budget.totalRow')}
                </td>
                <td className="whitespace-nowrap border-s border-indigo-800/70 px-3 py-3 text-start text-[11px] font-normal text-indigo-200 dark:border-indigo-900/80">
                  {filteredAndSorted.length > 0
                    ? t('budget.overdueSummaryCount', { count: totals.overdueCount })
                    : '—'}
                </td>
                <td
                  className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3 py-3 text-end dark:border-indigo-900/80"
                  dir="ltr"
                >
                  {formatAmount(totals.invoiceTotal)}
                </td>
                <td
                  className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3 py-3 text-end dark:border-indigo-900/80"
                  dir="ltr"
                >
                  {totals.hasCollected ? formatAmount(totals.collected) : '—'}
                </td>
                <td
                  className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3 py-3 text-end dark:border-indigo-900/80"
                  dir="ltr"
                >
                  {totals.hasBalance ? formatAmount(totals.balance) : '—'}
                </td>
                <td className="whitespace-nowrap border-s border-indigo-800/70 px-3 py-3 text-end dark:border-indigo-900/80">
                  —
                </td>
                <td className="whitespace-nowrap border-s border-indigo-800/70 px-3 py-3 text-start dark:border-indigo-900/80">
                  —
                </td>
                <td className="whitespace-nowrap border-s border-indigo-800/70 px-3 py-3 text-start dark:border-indigo-900/80">
                  —
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </article>
  );
}
