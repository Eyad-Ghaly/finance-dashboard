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

function renderCellAmount(val, hasVal) {
  if (!hasVal) {
    return <span className="text-slate-300 dark:text-slate-600">—</span>;
  }
  if (Math.abs(val) < 0.005) {
    return <span className="text-slate-400 dark:text-slate-500">0.00</span>;
  }
  return formatAmount(val);
}

const COLUMNS = [
  { key: 'projectName', labelKey: 'budget.colProjectName', align: 'start', isNumeric: false },
  { key: 'totalSoWithTax', labelKey: 'budget.colTotalSoWithTax', align: 'end', isNumeric: true },
  { key: 'totalSo', labelKey: 'budget.colTotalSo', align: 'end', isNumeric: true },
  { key: 'totalInvoices', labelKey: 'budget.colTotalInvoices', align: 'end', isNumeric: true },
  { key: 'soRemaining', labelKey: 'budget.colSoRemaining', align: 'end', isNumeric: true },
  { key: 'totalCollected', labelKey: 'budget.colTotalCollected', align: 'end', isNumeric: true },
  { key: 'totalCogs', labelKey: 'budget.colTotalCogs', align: 'end', isNumeric: true },
];

export default function ProjectsSummaryTable({
  rows = [],
  selectedProject = null,
  onSelectProject,
  loading = false,
  error = null,
  expandedWidth = false,
  onToggleExpandWidth,
}) {
  const { t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState('totalSoWithTax');
  const [sortDir, setSortDir] = useState('desc');

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'projectName' ? 'asc' : 'desc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? rows.filter(
          (r) =>
            r.projectName.toLowerCase().includes(q) ||
            (r.contactName && r.contactName.toLowerCase().includes(q))
        )
      : rows;

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === 'projectName') {
        return a.projectName.localeCompare(b.projectName) * dir;
      }
      const diff = (Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0);
      if (Math.abs(diff) > 0.005) return diff * dir;
      return a.projectName.localeCompare(b.projectName);
    });
  }, [rows, searchQuery, sortKey, sortDir]);

  const totals = useMemo(() => {
    return filteredAndSorted.reduce(
      (acc, r) => {
        acc.totalSoWithTax += r.totalSoWithTax;
        acc.totalSo += r.totalSo;
        acc.totalInvoices += r.totalInvoices;
        acc.soRemaining += r.soRemaining;
        acc.totalCollected += r.totalCollected;
        acc.totalCogs += r.totalCogs;
        acc.bCogs += r.bCogs;
        acc.inventoryJournalBalance += r.inventoryJournalBalance;
        acc.hasSoWithTax = acc.hasSoWithTax || r.hasSoWithTax;
        acc.hasSo = acc.hasSo || r.hasSo;
        acc.hasInvoices = acc.hasInvoices || r.hasInvoices;
        acc.hasSoRemaining = acc.hasSoRemaining || r.hasSoRemaining;
        acc.hasCollected = acc.hasCollected || r.hasCollected;
        acc.hasCogs = acc.hasCogs || r.hasCogs;
        return acc;
      },
      {
        totalSoWithTax: 0,
        totalSo: 0,
        totalInvoices: 0,
        soRemaining: 0,
        totalCollected: 0,
        totalCogs: 0,
        bCogs: 0,
        inventoryJournalBalance: 0,
        hasSoWithTax: false,
        hasSo: false,
        hasInvoices: false,
        hasSoRemaining: false,
        hasCollected: false,
        hasCogs: false,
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
              {t('budget.projectsTableTitle')}
            </h3>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t('budget.liveChartBadge')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t('budget.projectsTableSub')}
            {!loading && rows.length > 0 && (
              <span className="ms-2 font-medium text-slate-600 dark:text-slate-300">
                • {t('budget.projectsCount', { shown: filteredAndSorted.length, total: rows.length })}
              </span>
            )}
          </p>
        </div>

        {/* Search + Expand Width */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-52 sm:flex-none">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('budget.projectsSearchPlaceholder')}
              aria-label={t('budget.projectsSearchPlaceholder')}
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
          <table className="w-full min-w-[760px] border-collapse text-start text-xs">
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
                  const isSelected =
                    Boolean(selectedProject) && row.projectName === selectedProject;
                  const isDimmed = Boolean(selectedProject) && !isSelected;
                  return (
                  <tr
                    key={row.projectName}
                    onClick={() => onSelectProject?.(row.projectName)}
                    className={`transition-all ${
                      onSelectProject ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'bg-indigo-50/90 ring-1 ring-inset ring-indigo-500/40 dark:bg-indigo-950/55 dark:ring-indigo-400/40'
                        : isDimmed
                          ? 'odd:bg-white even:bg-slate-50/75 opacity-35 hover:opacity-80 dark:odd:bg-slate-900 dark:even:bg-slate-800/30'
                          : 'odd:bg-white even:bg-slate-50/75 hover:bg-indigo-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-800/30 dark:hover:bg-indigo-950/30'
                    }`}
                  >
                    <td
                      className="max-w-[260px] px-3.5 py-2.5 text-start font-medium text-slate-800 dark:text-slate-100"
                      dir="auto"
                      title={
                        row.contactName
                          ? `${row.projectName} (${row.contactName})`
                          : row.projectName
                      }
                    >
                      <div className="line-clamp-2 leading-snug">
                        {row.projectName}
                      </div>
                    </td>

                    <td
                      className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-end text-slate-700 dark:border-slate-800/80 dark:text-slate-200"
                      dir="ltr"
                    >
                      {renderCellAmount(row.totalSoWithTax, row.hasSoWithTax)}
                    </td>

                    <td
                      className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-end text-slate-700 dark:border-slate-800/80 dark:text-slate-200"
                      dir="ltr"
                    >
                      {renderCellAmount(row.totalSo, row.hasSo)}
                    </td>

                    <td
                      className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-end text-slate-700 dark:border-slate-800/80 dark:text-slate-200"
                      dir="ltr"
                    >
                      {renderCellAmount(row.totalInvoices, row.hasInvoices)}
                    </td>

                    <td
                      className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-end font-medium text-slate-800 dark:border-slate-800/80 dark:text-slate-100"
                      dir="ltr"
                    >
                      {renderCellAmount(row.soRemaining, row.hasSoRemaining)}
                    </td>

                    <td
                      className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-end text-emerald-700 dark:border-slate-800/80 dark:text-emerald-400"
                      dir="ltr"
                    >
                      {renderCellAmount(row.totalCollected, row.hasCollected)}
                    </td>

                    <td
                      className="tabular-nums whitespace-nowrap border-s border-slate-200/60 px-3.5 py-2.5 text-end text-slate-700 dark:border-slate-800/80 dark:text-slate-200"
                      dir="ltr"
                      title={
                        row.hasCogs
                          ? `B COGS: ${formatAmount(row.bCogs)} + Inventory Journal: ${formatAmount(row.inventoryJournalBalance)}`
                          : undefined
                      }
                    >
                      {renderCellAmount(row.totalCogs, row.hasCogs)}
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
                <td
                  className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-end dark:border-indigo-900/80"
                  dir="ltr"
                >
                  {totals.hasSoWithTax ? formatAmount(totals.totalSoWithTax) : '—'}
                </td>
                <td
                  className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-end dark:border-indigo-900/80"
                  dir="ltr"
                >
                  {totals.hasSo ? formatAmount(totals.totalSo) : '—'}
                </td>
                <td
                  className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-end dark:border-indigo-900/80"
                  dir="ltr"
                >
                  {totals.hasInvoices ? formatAmount(totals.totalInvoices) : '—'}
                </td>
                <td
                  className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-end dark:border-indigo-900/80"
                  dir="ltr"
                >
                  {totals.hasSoRemaining ? formatAmount(totals.soRemaining) : '—'}
                </td>
                <td
                  className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-end dark:border-indigo-900/80"
                  dir="ltr"
                >
                  {totals.hasCollected ? formatAmount(totals.totalCollected) : '—'}
                </td>
                <td
                  className="tabular-nums whitespace-nowrap border-s border-indigo-800/70 px-3.5 py-3 text-end dark:border-indigo-900/80"
                  dir="ltr"
                  title={
                    totals.hasCogs
                      ? `B COGS: ${formatAmount(totals.bCogs)} + Inventory Journal: ${formatAmount(totals.inventoryJournalBalance)}`
                      : undefined
                  }
                >
                  {totals.hasCogs ? formatAmount(totals.totalCogs) : '—'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </article>
  );
}
