import { useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  DollarSign,
  Package,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import KpiCard from '../components/ui/KpiCard';
import { useLanguage } from '../context/LanguageContext';

export default function Inventory() {
  const { t } = useLanguage();
  const [warehouseFilter, setWarehouseFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const hasFilters =
    warehouseFilter !== 'All' ||
    categoryFilter !== 'All' ||
    statusFilter !== 'All';

  const clearFilters = () => {
    setWarehouseFilter('All');
    setCategoryFilter('All');
    setStatusFilter('All');
  };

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
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
              {t('inventory.readyBadge')}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('dashboard.refresh')}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <section
        className="flex flex-wrap items-center gap-3 border-y border-slate-200 py-4 dark:border-slate-800"
        aria-label={t('inventory.filters')}
      >
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <SlidersHorizontal className="h-4 w-4 text-indigo-500" />
          {t('inventory.filters')}
        </span>

        <label className="sr-only" htmlFor="inventory-warehouse">
          {t('inventory.colWarehouse')}
        </label>
        <select
          id="inventory-warehouse"
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="All">{t('inventory.allWarehouses')}</option>
        </select>

        <label className="sr-only" htmlFor="inventory-category">
          {t('inventory.allCategories')}
        </label>
        <select
          id="inventory-category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="All">{t('inventory.allCategories')}</option>
        </select>

        <label className="sr-only" htmlFor="inventory-status">
          {t('inventory.colStatus')}
        </label>
        <select
          id="inventory-status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="All">{t('inventory.allStatuses')}</option>
          <option value="in_stock">{t('inventory.statusInStock')}</option>
          <option value="low_stock">{t('inventory.statusLowStock')}</option>
          <option value="out_of_stock">{t('inventory.statusOutOfStock')}</option>
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {t('builder.clearFilters')}
          </button>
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
