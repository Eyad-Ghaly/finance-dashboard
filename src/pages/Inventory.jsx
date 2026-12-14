import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Check,
  ChevronDown,
  DollarSign,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import VendorCategoryPieChart from '../components/charts/VendorCategoryPieChart';
import InventoryItemsTable from '../components/dashboard/InventoryItemsTable';
import InventoryTransactionsTable from '../components/dashboard/InventoryTransactionsTable';
import CrossFilterBar from '../components/ui/CrossFilterBar';
import KpiCard from '../components/ui/KpiCard';
import { useCrossFilter } from '../context/CrossFilterContext';
import { useLanguage } from '../context/LanguageContext';
import { useInventoryData } from '../hooks/useInventoryData';

function formatCompact(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(2)}K`;
  return `${sign}${abs.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

function formatFull(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return undefined;
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const DOWN_STATUS_OPTIONS = [
  { value: 'Dead Stock', labelKey: 'inventory.downStatus.dead_stock', dotClass: 'bg-rose-600' },
  { value: 'High-demand', labelKey: 'inventory.downStatus.high_demand', dotClass: 'bg-emerald-600' },
  { value: 'Normal', labelKey: 'inventory.downStatus.normal', dotClass: 'bg-indigo-500' },
  { value: 'Slow-moving', labelKey: 'inventory.downStatus.slow_moving', dotClass: 'bg-amber-500' },
  { value: 'Total In', labelKey: 'inventory.downStatus.total_in', dotClass: 'bg-teal-500' },
];

const DEFAULT_TRANSACTION_OPTIONS = [
  { value: 'in', label: 'in' },
  { value: 'out', label: 'out' },
];

const MAX_VISIBLE_ITEMS = 150;

function formatTransactionLabel(opt, t) {
  const key = `inventory.tx.${opt.value}`;
  const translated = t(key, undefined, '');
  if (translated && translated !== key) return translated;
  return opt.label || opt.value;
}

export default function Inventory() {
  const { t } = useLanguage();
  const {
    activeEntries: crossFilterEntries,
    hasActiveFilters: hasCrossFilters,
    getEntry: getCrossEntry,
    toggle: toggleCrossFilter,
    clear: clearCrossFilter,
    clearAll: clearAllCrossFilters,
  } = useCrossFilter('inventory');

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [downStatusFilter, setDownStatusFilter] = useState([]);
  const [transactionFilter, setTransactionFilter] = useState('All');
  const [itemNameFilter, setItemNameFilter] = useState('All');

  const [downStatusOpen, setDownStatusOpen] = useState(false);
  const [itemDropdownOpen, setItemDropdownOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState('');

  const downStatusRef = useRef(null);
  const itemDropdownRef = useRef(null);

  const vendorEntry = getCrossEntry('vendorCategory');
  const itemEntry = getCrossEntry('item');
  const downStatusEntry = getCrossEntry('downStatus');
  const txEntry = getCrossEntry('transaction');

  const selectedVendorCategory = vendorEntry?.value ?? null;
  const selectedItem = itemEntry?.value ?? null;
  const selectedItemSource = itemEntry?.source ?? null;
  const selectedDownStatus = downStatusEntry?.value ?? null;
  const selectedDownStatusSource = downStatusEntry?.source ?? null;
  const selectedTransaction = txEntry?.value ?? null;
  const selectedTransactionSource = txEntry?.source ?? null;

  const {
    rows,
    inventoryTransactionsRows,
    totalCount,
    transactionOptions,
    itemNameOptions,
    itemsStockRows,
    statusCounts,
    totalInventoryWithTax,
    totalInventoryWithTaxCount,
    inventoryBalance,
    inventoryBalanceCount,
    vendorCategorySeries,
    transactionsError,
    transactionsEmptyFromSupabase,
    loading,
    error,
    refetch,
  } = useInventoryData({
    dateFrom,
    dateTo,
    downStatuses: downStatusFilter,
    transaction: transactionFilter,
    itemName: itemNameFilter,
    selectedVendorCategory,
    selectedItem,
    selectedItemSource,
    selectedDownStatus,
    selectedDownStatusSource,
    selectedTransaction,
    selectedTransactionSource,
  });

  useEffect(() => {
    if (!downStatusOpen && !itemDropdownOpen) return;
    const handlePointerDown = (e) => {
      if (downStatusRef.current && !downStatusRef.current.contains(e.target)) {
        setDownStatusOpen(false);
      }
      if (itemDropdownRef.current && !itemDropdownRef.current.contains(e.target)) {
        setItemDropdownOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setDownStatusOpen(false);
        setItemDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [downStatusOpen, itemDropdownOpen]);

  const effectiveTransactions =
    transactionOptions.length > 0 ? transactionOptions : DEFAULT_TRANSACTION_OPTIONS;

  const filteredItemOptions = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const list = q
      ? itemNameOptions.filter((name) => name.toLowerCase().includes(q))
      : itemNameOptions;
    return list;
  }, [itemNameOptions, itemSearch]);

  const visibleItemOptions = useMemo(
    () => filteredItemOptions.slice(0, MAX_VISIBLE_ITEMS),
    [filteredItemOptions]
  );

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
    downStatusFilter.length > 0 ||
    transactionFilter !== 'All' ||
    itemNameFilter !== 'All' ||
    hasCrossFilters;

  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setDownStatusFilter([]);
    setTransactionFilter('All');
    setItemNameFilter('All');
    setItemSearch('');
    clearAllCrossFilters();
  };

  const handleSelectVendor = (vendorKey, label) => {
    toggleCrossFilter('vendorCategory', vendorKey, {
      label: label || vendorKey,
      dimensionLabel: t('crossFilter.dimVendor'),
      source: 'vendorPie',
    });
  };

  const handleSelectItemFromStock = (name) => {
    toggleCrossFilter('item', name, {
      label: name,
      dimensionLabel: t('crossFilter.dimItem'),
      source: 'itemsTable',
    });
  };

  const handleSelectItemFromTx = (name) => {
    toggleCrossFilter('item', name, {
      label: name,
      dimensionLabel: t('crossFilter.dimItem'),
      source: 'txTable',
    });
  };

  const handleSelectTxFromTable = (txValue, label) => {
    toggleCrossFilter('transaction', txValue, {
      label: label || txValue,
      dimensionLabel: t('crossFilter.dimTransaction'),
      source: 'txTable',
    });
  };

  const handleSelectDownStatusFromTable = (statusValue, label) => {
    toggleCrossFilter('downStatus', statusValue, {
      label: label || statusValue,
      dimensionLabel: t('crossFilter.dimDownStatus'),
      source: 'txTable',
    });
  };

  const hasLiveData = totalCount > 0 || itemNameOptions.length > 0;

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
            {hasCrossFilters && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                {t('crossFilter.filteredBadge')}
              </span>
            )}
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

      {/* Filter Bar (Date From/To + Down Status + Transaction + Item Name) */}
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
            onClick={() => {
              setItemDropdownOpen(false);
              setDownStatusOpen((prev) => !prev);
            }}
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

        {/* Transaction Filter (T Item I -> transaction) */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="inventory-transaction"
            className="text-xs font-medium text-slate-500 dark:text-slate-400"
          >
            {t('inventory.transactionLabel')}
          </label>
          <select
            id="inventory-transaction"
            value={transactionFilter}
            onChange={(e) => setTransactionFilter(e.target.value)}
            className={`h-9 min-w-[120px] rounded-lg border px-3 text-xs transition-colors ${
              transactionFilter !== 'All'
                ? 'border-indigo-400 bg-indigo-50/60 font-medium text-indigo-900 dark:border-indigo-500/60 dark:bg-indigo-950/40 dark:text-indigo-100'
                : 'border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
            }`}
          >
            <option value="All">{t('inventory.allTransactions')}</option>
            {effectiveTransactions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {formatTransactionLabel(opt, t)}
              </option>
            ))}
          </select>
        </div>

        {/* Item Name Searchable Dropdown (items -> item_name) */}
        <div ref={itemDropdownRef} className="relative">
          <button
            type="button"
            id="inventory-item-name"
            onClick={() => {
              setDownStatusOpen(false);
              setItemDropdownOpen((prev) => !prev);
            }}
            aria-haspopup="listbox"
            aria-expanded={itemDropdownOpen}
            title={itemNameFilter !== 'All' ? itemNameFilter : t('inventory.itemNameLabel')}
            className={`inline-flex h-9 min-w-[205px] max-w-[290px] items-center justify-between gap-2 rounded-lg border px-3 text-xs transition-colors ${
              itemNameFilter !== 'All'
                ? 'border-indigo-400 bg-indigo-50/60 text-indigo-900 dark:border-indigo-500/60 dark:bg-indigo-950/40 dark:text-indigo-100'
                : 'border-slate-200 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800/80'
            }`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="shrink-0 font-semibold text-slate-500 dark:text-slate-400">
                {t('inventory.itemNameLabel')}:
              </span>
              <span className="truncate font-medium" dir="auto">
                {itemNameFilter === 'All' ? t('inventory.allItems') : itemNameFilter}
              </span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                itemDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {itemDropdownOpen && (
            <div
              role="listbox"
              aria-label={t('inventory.itemNameLabel')}
              className="absolute start-0 z-30 mt-1.5 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="border-b border-slate-100 p-2 dark:border-slate-800">
                <div className="relative">
                  <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder={t('inventory.searchItemsPlaceholder')}
                    aria-label={t('inventory.searchItemsPlaceholder')}
                    autoFocus
                    className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/80 pe-7 ps-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                  />
                  {itemSearch && (
                    <button
                      type="button"
                      onClick={() => setItemSearch('')}
                      aria-label={t('common.dismiss')}
                      className="absolute end-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto p-1.5">
                <button
                  type="button"
                  role="option"
                  aria-selected={itemNameFilter === 'All'}
                  onClick={() => {
                    setItemNameFilter('All');
                    setItemDropdownOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors ${
                    itemNameFilter === 'All'
                      ? 'bg-indigo-50/80 font-semibold text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-100'
                      : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{t('inventory.allItems')}</span>
                  {itemNameFilter === 'All' && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  )}
                </button>

                {visibleItemOptions.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-slate-400 dark:text-slate-500">
                    {t('inventory.noMatchingItems')}
                  </div>
                ) : (
                  visibleItemOptions.map((name) => {
                    const selected = itemNameFilter === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        title={name}
                        onClick={() => {
                          setItemNameFilter(name);
                          setItemDropdownOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors ${
                          selected
                            ? 'bg-indigo-50/80 font-medium text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-100'
                            : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate" dir="auto">
                          {name}
                        </span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                        )}
                      </button>
                    );
                  })
                )}

                {filteredItemOptions.length > MAX_VISIBLE_ITEMS && (
                  <div className="border-t border-slate-100 px-2.5 py-1.5 text-center text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
                    {t('inventory.recordsShown', {
                      shown: MAX_VISIBLE_ITEMS.toLocaleString('en-US'),
                      total: filteredItemOptions.length.toLocaleString('en-US'),
                    })}
                  </div>
                )}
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

        {!loading && totalCount > 0 && (
          <span className="ms-auto text-[11px] text-slate-500 dark:text-slate-400">
            {t('inventory.recordsShown', {
              shown: rows.length.toLocaleString('en-US'),
              total: totalCount.toLocaleString('en-US'),
            })}
          </span>
        )}
      </section>

      {/* Active Cross-Filter Chips */}
      <CrossFilterBar
        entries={crossFilterEntries}
        onRemove={clearCrossFilter}
        onClearAll={clearAllCrossFilters}
      />

      {/* Top Overview Section: 2 Live KPI Cards (Start) + Vendor Category Donut Chart (End) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
          <KpiCard
            title={t('inventory.kpiTotalInventoryWithTax')}
            value={formatCompact(totalInventoryWithTax)}
            valueTitle={formatFull(totalInventoryWithTax)}
            change={
              totalInventoryWithTaxCount > 0
                ? totalInventoryWithTaxCount.toLocaleString('en-US')
                : undefined
            }
            changeLabel={t('inventory.kpiTotalInventoryWithTaxSub')}
            trend="neutral"
            accent="highlight"
            icon={DollarSign}
            loading={loading}
            className="flex flex-col justify-between border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/40 dark:border-indigo-500/30 dark:from-slate-900 dark:to-indigo-950/25"
          />
          <KpiCard
            title={t('inventory.kpiInventoryBalance')}
            value={formatCompact(inventoryBalance)}
            valueTitle={formatFull(inventoryBalance)}
            change={
              inventoryBalanceCount > 0
                ? inventoryBalanceCount.toLocaleString('en-US')
                : undefined
            }
            changeLabel={t('inventory.kpiInventoryBalanceSub')}
            trend="neutral"
            accent="positive"
            icon={Boxes}
            loading={loading}
            className="flex flex-col justify-between"
          />
        </div>

        <div className="lg:col-span-7">
          <VendorCategoryPieChart
            data={vendorCategorySeries}
            loading={loading}
            error={error}
            selectedVendor={selectedVendorCategory}
            onSelectVendor={handleSelectVendor}
          />
        </div>
      </section>

      {/* Bottom Section: Full-Width Stacked Tables (Movements & Down Status + Available Stock) */}
      <section className="space-y-5">
        <InventoryTransactionsTable
          rows={inventoryTransactionsRows}
          loading={loading}
          error={
            transactionsError ||
            error ||
            (transactionsEmptyFromSupabase ? t('inventory.txRlsHint') : null)
          }
          selectedItem={selectedItem}
          selectedTransaction={selectedTransaction}
          selectedDownStatus={selectedDownStatus}
          onSelectItem={handleSelectItemFromTx}
          onSelectTransaction={handleSelectTxFromTable}
          onSelectDownStatus={handleSelectDownStatusFromTable}
        />

        <InventoryItemsTable
          rows={itemsStockRows}
          loading={loading}
          error={error}
          selectedItem={selectedItem}
          onSelectItem={handleSelectItemFromStock}
        />
      </section>
    </div>
  );
}
