import { useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Coins,
  CreditCard,
  DollarSign,
  FileSpreadsheet,
  Layers,
  Percent,
  PieChart,
  Receipt,
  RefreshCw,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import KpiCard from '../components/ui/KpiCard';
import { useLanguage } from '../context/LanguageContext';
import { useProjectBudgetKpis } from '../hooks/useProjectBudgetKpis';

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
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatPercent(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(2)}%`;
}

export default function ProjectBudget() {
  const { t } = useLanguage();
  // UI-only filter states (to be wired to Supabase later)
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [contactName, setContactName] = useState('All');

  const { kpis, loading, error, refetch } = useProjectBudgetKpis();

  const hasFilters = dateFrom !== '' || dateTo !== '' || contactName !== 'All';
  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setContactName('All');
  };

  const salesGroupCards = [
    {
      title: t('kpi.totalSoPrice'),
      value: formatCompact(kpis.totalSoPrice),
      valueTitle: formatFull(kpis.totalSoPrice),
      change: kpis.totalSoCount.toLocaleString(),
      changeLabel: t('kpi.soRecordsLabel'),
      trend: 'neutral',
      accent: 'default',
      icon: DollarSign,
    },
    {
      title: t('kpi.creditNote'),
      value: formatCompact(kpis.totalCreditNotes),
      valueTitle: formatFull(kpis.totalCreditNotes),
      change: kpis.totalCreditNotesCount.toLocaleString(),
      changeLabel: t('kpi.creditNotesRecordsLabel'),
      trend: 'neutral',
      accent: 'default',
      icon: Receipt,
    },
    {
      title: t('budget.kpiSoUninvoiced'),
      value: formatCompact(kpis.soUninvoiced),
      valueTitle: formatFull(kpis.soUninvoiced),
      accent: 'warning',
      icon: AlertCircle,
    },
    {
      title: t('budget.kpiSoUncollected'),
      value: formatCompact(kpis.soUncollected),
      valueTitle: formatFull(kpis.soUncollected),
      accent: 'negative',
      icon: CreditCard,
    },
    {
      title: t('budget.kpiTotalInvoices'),
      value: formatCompact(kpis.totalInvoices),
      valueTitle: formatFull(kpis.totalInvoices),
      accent: 'default',
      icon: FileSpreadsheet,
    },
    {
      title: t('budget.kpiCollectedAmount'),
      value: formatCompact(kpis.collectedAmount),
      valueTitle: formatFull(kpis.collectedAmount),
      accent: 'positive',
      icon: CheckCircle2,
    },
    {
      title: t('budget.kpiAdvancedPayment'),
      value: formatCompact(kpis.advancedPayment),
      valueTitle: formatFull(kpis.advancedPayment),
      accent: 'positive',
      icon: Wallet,
    },
  ];

  const costsGroupCards = [
    {
      title: t('budget.kpiDirectCogs'),
      value: formatCompact(kpis.directCogs),
      valueTitle: formatFull(kpis.directCogs),
      accent: 'negative',
      icon: Layers,
    },
    {
      title: t('budget.kpiInventoryCogs'),
      value: formatCompact(kpis.inventoryCogs),
      valueTitle: formatFull(kpis.inventoryCogs),
      accent: 'warning',
      icon: Layers,
    },
    {
      title: t('budget.kpiTotalCogs'),
      value: formatCompact(kpis.totalCogs),
      valueTitle: formatFull(kpis.totalCogs),
      accent: 'negative',
      icon: TrendingDown,
    },
    {
      title: t('budget.kpiCogsPercent'),
      value: formatPercent(kpis.cogsPercent),
      accent: 'warning',
      icon: Percent,
    },
    {
      title: t('budget.kpiTotalExp'),
      value: formatCompact(kpis.totalExp),
      valueTitle: formatFull(kpis.totalExp),
      accent: 'negative',
      icon: Coins,
    },
    {
      title: t('budget.kpiDirectExp'),
      value: formatCompact(kpis.directExp),
      valueTitle: formatFull(kpis.directExp),
      accent: 'warning',
      icon: Receipt,
    },
    {
      title: t('budget.kpiIndirectExp'),
      value: formatCompact(kpis.indirectExp),
      valueTitle: formatFull(kpis.indirectExp),
      accent: 'warning',
      icon: Receipt,
    },
  ];

  const profitGroupCards = [
    {
      title: t('budget.kpiGrossProfit'),
      value: formatCompact(kpis.grossProfit),
      valueTitle: formatFull(kpis.grossProfit),
      accent: kpis.grossProfit !== null && kpis.grossProfit < 0 ? 'negative' : 'positive',
      icon: TrendingUp,
    },
    {
      title: t('budget.kpiOperatingProfit'),
      value: formatCompact(kpis.operatingProfit),
      valueTitle: formatFull(kpis.operatingProfit),
      accent:
        kpis.operatingProfit !== null && kpis.operatingProfit < 0
          ? 'negative'
          : 'positive',
      icon: TrendingUp,
    },
    {
      title: t('budget.kpiNetProfit'),
      value: formatCompact(kpis.netProfit),
      valueTitle: formatFull(kpis.netProfit),
      accent: kpis.netProfit !== null && kpis.netProfit < 0 ? 'negative' : 'positive',
      icon: PieChart,
    },
    {
      title: t('budget.kpiTaxes'),
      value: formatCompact(kpis.taxes),
      valueTitle: formatFull(kpis.taxes),
      accent: 'warning',
      icon: DollarSign,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {t('budget.title')}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{t('budget.subtitle')}</span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t('budget.liveBadge')}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={refetch}
          disabled={loading}
          className="inline-flex h-9 items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:self-auto dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {t('dashboard.refresh')}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Top Filter Bar (UI-Only) */}
      <section
        className="flex flex-wrap items-center gap-3 border-y border-slate-200 py-4 dark:border-slate-800"
        aria-label={t('budget.filters')}
      >
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <SlidersHorizontal className="h-4 w-4 text-indigo-500" />
          {t('budget.filters')}
        </span>

        <div className="flex items-center gap-2">
          <label
            htmlFor="budget-date-from"
            className="text-xs text-slate-500 dark:text-slate-400"
          >
            {t('financial.dateFrom')}
          </label>
          <input
            id="budget-date-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="budget-date-to"
            className="text-xs text-slate-500 dark:text-slate-400"
          >
            {t('financial.dateTo')}
          </label>
          <input
            id="budget-date-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <label className="sr-only" htmlFor="budget-contact-name">
          {t('budget.allContacts')}
        </label>
        <select
          id="budget-contact-name"
          value={contactName}
          onChange={(e) => setContactName(e.target.value)}
          className="h-9 min-w-[200px] rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="All">{t('budget.allContacts')}</option>
        </select>

        <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
          {t('budget.uiOnlyBadge')}
        </span>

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

      {/* Group 1: Sales & Collections (7 cards) */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
          {t('budget.groupSales')}
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {salesGroupCards.map((card) => (
            <KpiCard key={card.title} {...card} loading={loading} />
          ))}
        </div>
      </section>

      {/* Group 2: Costs & Expenses (7 cards) */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
          {t('budget.groupCosts')}
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {costsGroupCards.map((card) => (
            <KpiCard key={card.title} {...card} loading={loading} />
          ))}
        </div>
      </section>

      {/* Group 3: Profitability & Taxes (4 cards) */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
          {t('budget.groupProfit')}
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {profitGroupCards.map((card) => (
            <KpiCard key={card.title} {...card} loading={loading} />
          ))}
        </div>
      </section>

      {/* Middle Section (2 Columns): UI-Only Chart Placeholders */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: Horizontal Clustered Bar Chart Placeholder */}
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {t('budget.chartContactTitle')}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t('budget.chartContactSub')}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              {t('budget.uiOnlyBadge')}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
              {t('budget.chartLegendSo')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-teal-500" />
              {t('budget.chartLegendInv')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              {t('budget.chartLegendPay')}
            </span>
          </div>

          <div className="mt-4 flex h-56 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/50 p-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
            <BarChart3 className="h-8 w-8 text-slate-400 dark:text-slate-500" />
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {t('budget.chartPlaceholderNote')}
            </p>
          </div>
        </article>

        {/* Right: Line Chart Placeholder */}
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {t('budget.chartRunningTitle')}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t('budget.chartRunningSub')}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              {t('budget.uiOnlyBadge')}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
              {t('budget.chartLegendRunSo')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              {t('budget.chartLegendRunInv')}
            </span>
          </div>

          <div className="mt-4 flex h-56 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/50 p-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
            <TrendingUp className="h-8 w-8 text-slate-400 dark:text-slate-500" />
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {t('budget.chartPlaceholderNote')}
            </p>
          </div>
        </article>
      </section>

      {/* Bottom Section (2 Columns): UI-Only Table Placeholders */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: Projects Summary Table UI */}
        <article className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {t('budget.projectsTableTitle')}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t('budget.projectsTableSub')}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              {t('budget.uiOnlyBadge')}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-4 py-3 text-start">project_name</th>
                  <th className="px-4 py-3 text-end">Total SO +T</th>
                  <th className="px-4 py-3 text-end">Total SO</th>
                  <th className="px-4 py-3 text-end">total invoices</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-10 text-center text-xs text-slate-400 dark:text-slate-500"
                  >
                    {t('budget.tableEmptyNote')}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/80 font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                  <td className="px-4 py-3 text-start">{t('budget.totalRow')}</td>
                  <td className="tabular-nums px-4 py-3 text-end">—</td>
                  <td className="tabular-nums px-4 py-3 text-end">—</td>
                  <td className="tabular-nums px-4 py-3 text-end">—</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </article>

        {/* Right: Invoices Overdue Table UI */}
        <article className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {t('budget.overdueTableTitle')}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t('budget.overdueTableSub')}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              {t('budget.uiOnlyBadge')}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-3 py-3 text-start">Date</th>
                  <th className="px-3 py-3 text-start">status</th>
                  <th className="px-3 py-3 text-end">invoice total</th>
                  <th className="px-3 py-3 text-end">Collected</th>
                  <th className="px-3 py-3 text-end">balance</th>
                  <th className="px-3 py-3 text-start">Overdue</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-xs text-slate-400 dark:text-slate-500"
                  >
                    {t('budget.tableEmptyNote')}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/80 font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                  <td className="px-3 py-3 text-start">{t('budget.totalRow')}</td>
                  <td className="px-3 py-3 text-start">—</td>
                  <td className="tabular-nums px-3 py-3 text-end">—</td>
                  <td className="tabular-nums px-3 py-3 text-end">—</td>
                  <td className="tabular-nums px-3 py-3 text-end">—</td>
                  <td className="px-3 py-3 text-start">—</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </article>
      </section>
    </div>
  );
}
