import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Check,
  ChevronDown,
  DollarSign,
  Package,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import KpiCard from '../components/ui/KpiCard';
import { useLanguage } from '../context/LanguageContext';
import { useInventoryData } from '../hooks/useInventoryData';

const DOWN_STATUS_OPTIONS = [
  { value: 'Dead Stock', labelKey: 'inventory.downStatus.dead_stock', dotClass: 'bg-rose-600' },
  { value: 'High-demand', labelKey: 'inventory.downStatus.high_demand', dotClass: 'bg-emerald-600' },
  { value: 'Normal', labelKey: 'inventory.downStatus.normal', dotClass: 'bg-indigo-500' },
  { value: 'Slow-moving', labelKey: 'inventory.downStatus.slow_moving', dotClass: 'bg-amber-500' },
  { value: 'Total In', labelKey: 'inventory.downStatus.total_in', dotClass: 'bg-teal-500' },
];

export default function Inventory() {
  const { t } = useLanguage();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [downStatusFilter, setDownStatusFilter] = useState([]);
  const [downStatusOpen, setDownStatusOpen] = useState(false);
  const downStatusRef = useRef(null);

  const {
    rows,
    totalCount,
    statusCounts,
    loading,
    error,
    refetch,
  } = useInventoryData({
    dateFrom,
    dateTo,
    downStatuses: downStatusFilter,
  });

  useEffect(() => {
    if (!downStatusOpen) return;
    const handlePointerDown = (e) => {
      if (downStatusRef.current && !downStatusRef.current.contains(e.target)) {
        setDownStatusOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setDownStatusOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [downStatusOpen]);

  const toggleDownStatus = (value) => {
    setDownStatusFilter((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]
    );
  };

  const downStatusSummary =
    downStatusFilter.length === 0
      ? t('inventory.downStatusAll')
      : downStatusFilter.length === 1
        ? (() => {
            const opt = DOWN_STATUS_OPTIONS.find((o) => o.value === downStatusFilter[0]);
            return opt ? t(opt.labelKey) : downStatusFilter[0];
          })()
        : t('inventory.downStatusSelected', { count: downStatusFilter.length });

  const hasFilters =
    dateFrom !== '' ||
    dateTo !== '' ||
    downStatusFilter.length > 0;

  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setDownStatusFilter([]);
  };

  const hasLiveData = totalCount > 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {t('inventory.title')}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{t('inventory.subtitle')}</span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                hasLiveData
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                  : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300'
              }`}
            >
              {hasLiveData ? t('inventory.liveBadge') : t('inventory.readyBadge')}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={refetch}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('dashboard.refresh')}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Filter Bar (Date From/To + Down Status Multi-Select) */}
      <section
        className="flex flex-wrap items-center gap-3 border-y border-slate-200 py-4 dark:border-slate-800"
        aria-label={t('inventory.filters')}
      >
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <SlidersHorizontal className="h-4 w-4 text-indigo-500" />
          {t('inventory.filters')}
        </span>

        {/* Date From */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="inventory-date-from"
            className="text-xs text-slate-500 dark:text-slate-400"
          >
            {t('financial.dateFrom')}
          </label>
          <input
            id="inventory-date-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        {/* Date To */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="inventory-date-to"
            className="text-xs text-slate-500 dark:text-slate-400"
          >
            {t('financial.dateTo')}
          </label>
          <input
            id="inventory-date-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        {/* Down Status Multi-Select Checkbox Dropdown (T Item I DAX) */}
        <div ref={downStatusRef} className="relative">
          <button
            type="button"
            id="inventory-down-status"
            onClick={() => setDownStatusOpen((prev) => !prev)}
            aria-haspopup="listbox"
            aria-expanded={downStatusOpen}
            className={`inline-flex h-9 min-w-[205px] items-center justify-between gap-2 rounded-lg border px-3 text-xs transition-colors ${
              downStatusFilter.length > 0
                ? 'border-indigo-400 bg-indigo-50/60 text-indigo-900 dark:border-indigo-500/60 dark:bg-indigo-950/40 dark:text-indigo-100'
                : 'border-slate-200 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800/80'
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <span className="font-semibold text-slate-500 dark:text-slate-400">
                {t('inventory.downStatusLabel')}:
              </span>
              <span className="truncate font-medium">{downStatusSummary}</span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                downStatusOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {downStatusOpen && (
            <div
              role="listbox"
              aria-multiselectable="true"
              aria-label={t('inventory.downStatusLabel')}
              className="absolute start-0 z-30 mt-1.5 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {t('inventory.downStatusLabel')}
                </span>
                {downStatusFilter.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDownStatusFilter([])}
                    className="text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    {t('inventory.downStatusAll')}
                  </button>
                )}
              </div>

              <div className="p-1.5">
                {DOWN_STATUS_OPTIONS.map((option) => {
                  const checked = downStatusFilter.includes(option.value);
                  const count = statusCounts[option.value] ?? 0;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={checked}
                      onClick={() => toggleDownStatus(option.value)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-xs transition-colors ${
                        checked
                          ? 'bg-indigo-50/80 font-medium text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-100'
                          : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                          checked
                            ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                            : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3 stroke-[2.5]" />}
                      </span>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${option.dotClass}`}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {t(option.labelKey)}
                      </span>
                      {hasLiveData && (
                        <span
                          className="tabular-nums shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          dir="ltr"
                        >
                          {count.toLocaleString('en-US')}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Active Down Status Chips */}
        {downStatusFilter.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {downStatusFilter.map((val) => {
              const opt = DOWN_STATUS_OPTIONS.find((o) => o.value === val);
              return (
                <span
                  key={val}
                  className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                >
                  {opt && (
                    <span className={`h-1.5 w-1.5 rounded-full ${opt.dotClass}`} />
                  )}
                  <span>{opt ? t(opt.labelKey) : val}</span>
                  <button
                    type="button"
                    onClick={() => toggleDownStatus(val)}
                    aria-label={t('common.dismiss')}
                    className="text-indigo-500 hover:text-indigo-800 dark:text-indigo-300 dark:hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {t('builder.clearFilters')}
          </button>
        )}

        {!loading && hasLiveData && (
          <span className="ms-auto text-[11px] text-slate-500 dark:text-slate-400">
            {t('inventory.recordsShown', {
              shown: rows.length.toLocaleString('en-US'),
              total: totalCount.toLocaleString('en-US'),
            })}
          </span>
        )}
      </section>

      {/* Inventory KPI Placeholders */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title={t('inventory.kpiSkus')}
          value="0"
          change="0"
          changeLabel={t('inventory.awaitingTable')}
          trend="neutral"
          icon={Package}
        />
        <KpiCard
          title={t('inventory.kpiValue')}
          value="$0"
          change="0"
          changeLabel={t('inventory.awaitingTable')}
          trend="neutral"
          icon={DollarSign}
        />
        <KpiCard
          title={t('inventory.kpiLowStock')}
          value="0"
          change="0"
          changeLabel={t('inventory.awaitingTable')}
          trend="neutral"
          icon={AlertTriangle}
        />
        <KpiCard
          title={t('inventory.kpiOutOfStock')}
          value="0"
          change="0"
          changeLabel={t('inventory.awaitingTable')}
          trend="neutral"
          icon={Boxes}
        />
      </section>

      {/* Placeholder Inventory Table Ready for Supabase */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            {t('inventory.tableTitle')}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('inventory.tableSubtitle')}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                <th className="px-5 py-3 text-start">{t('inventory.colSku')}</th>
                <th className="px-4 py-3 text-start">{t('inventory.colItem')}</th>
                <th className="px-4 py-3 text-start">{t('inventory.colWarehouse')}</th>
                <th className="px-4 py-3 text-end">{t('inventory.colQty')}</th>
                <th className="px-4 py-3 text-end">{t('inventory.colUnitCost')}</th>
                <th className="px-4 py-3 text-start">{t('inventory.colStatus')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={6} className="px-5 py-12 text-center">
                  <div className="mx-auto max-w-md space-y-2">
                    <Package className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500" />
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      {t('inventory.emptyTitle')}
                    </p>
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {t('inventory.emptyDesc')}
                    </p>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
