import { useMemo, useState } from 'react';
import {
  Activity,
  Coins,
  CreditCard,
  DollarSign,
  Landmark,
  Layers,
  Percent,
  PieChart,
  Receipt,
  RefreshCw,
  Scale,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import ExpenseBreakdownChart from '../components/charts/ExpenseBreakdownChart';
import FinancialWaterfallChart from '../components/charts/FinancialWaterfallChart';
import MonthlyComboChart from '../components/charts/MonthlyComboChart';
import CrossFilterBar from '../components/ui/CrossFilterBar';
import KpiCard from '../components/ui/KpiCard';
import TargetGaugeCard from '../components/ui/TargetGaugeCard';
import { useCrossFilter } from '../context/CrossFilterContext';
import { useLanguage } from '../context/LanguageContext';
import { useFinancialKpis } from '../hooks/useFinancialKpis';

function formatCompactValue(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(2)}K`;
  return `${sign}${abs.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

function formatFullValue(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return undefined;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatRatio(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(2);
}

function formatPercent(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(2)}%`;
}

const HIGHLIGHT_CARD_CLASS =
  'border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/40 dark:border-indigo-500/30 dark:from-slate-900 dark:to-indigo-950/25';

export default function Dashboard() {
  const { t } = useLanguage();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const crossFilter = useCrossFilter('financial');

  const selectedMonthKey = crossFilter.getValue('month');
  const selectedWaterfall = crossFilter.getValue('waterfall');
  const selectedExpense = crossFilter.getValue('expense');

  const {
    kpis,
    waterfall,
    expenseBreakdown,
    monthlySeries,
    loading,
    expensesLoading,
    monthlyLoading,
    error,
    monthlyError,
    refetch,
  } = useFinancialKpis({ dateFrom, dateTo });

  const isAnyLoading = loading || expensesLoading || monthlyLoading;
  const hasFilters = dateFrom !== '' || dateTo !== '' || crossFilter.hasActiveFilters;

  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    crossFilter.clearAll();
  };

  // Client-side cross-filter recalculation when a specific month is selected on MonthlyComboChart
  const selectedMonthRow = useMemo(
    () =>
      selectedMonthKey
        ? monthlySeries.find((m) => m.monthKey === selectedMonthKey) || null
        : null,
    [monthlySeries, selectedMonthKey]
  );

  const effectiveKpis = useMemo(() => {
    if (!selectedMonthRow) return kpis;
    const monthNetRev = selectedMonthRow.netRevenue2;
    const monthCogs = selectedMonthRow.cogs;
    const monthExp = selectedMonthRow.expense2;
    const monthGrossProfit = monthNetRev - monthCogs;
    const monthNetProfit = selectedMonthRow.net;
    return {
      ...kpis,
      netRevenue: monthNetRev,
      cogs: monthCogs,
      expense: monthExp,
      grossProfit: monthGrossProfit,
      netProfit: monthNetProfit,
    };
  }, [kpis, selectedMonthRow]);

  const effectiveWaterfall = useMemo(() => {
    if (!selectedMonthRow) return waterfall;
    return [
      { category: 'Net Revenue', amount: selectedMonthRow.netRevenue2, isTotal: false },
      { category: 'Cost of Goods Sold', amount: -selectedMonthRow.cogs, isTotal: false },
      {
        category: 'Total Operating Expenses',
        amount: -selectedMonthRow.expense2,
        isTotal: false,
      },
      { category: 'Total', amount: selectedMonthRow.net, isTotal: true },
    ];
  }, [waterfall, selectedMonthRow]);

  const effectiveExpenseBreakdown = useMemo(() => {
    if (!selectedMonthRow) return expenseBreakdown;
    const list = [];
    if (Math.abs(selectedMonthRow.cogs) > 0.005) {
      list.push({ name: 'COGS Expenses', value: Math.abs(selectedMonthRow.cogs) });
    }
    if (Math.abs(selectedMonthRow.expense2) > 0.005) {
      list.push({ name: 'Operating Expenses', value: Math.abs(selectedMonthRow.expense2) });
    }
    return list;
  }, [expenseBreakdown, selectedMonthRow]);

  const highlightedMonthlySeries = useMemo(() => {
    if (selectedExpense) return 'expense';
    if (!selectedWaterfall) return null;
    const low = selectedWaterfall.toLowerCase();
    if (low.includes('revenue')) return 'revenue';
    if (low.includes('total') || low.includes('profit')) return 'net';
    return 'expense';
  }, [selectedWaterfall, selectedExpense]);

  const handleSelectMonth = (row) => {
    crossFilter.toggle('month', row.monthKey, {
      label: `${row.monthName} ${row.year}`,
      dimensionLabel: t('crossFilter.dimMonth'),
      source: 'monthlyCombo',
    });
  };

  const handleSelectWaterfall = (name) => {
    crossFilter.toggle('waterfall', name, {
      label: name,
      dimensionLabel: t('crossFilter.dimMetric'),
      source: 'waterfall',
    });
  };

  const handleSelectExpense = (name) => {
    crossFilter.toggle('expense', name, {
      label: name,
      dimensionLabel: t('crossFilter.dimExpense'),
      source: 'expenseBreakdown',
    });
  };

  const bottomGridCards = [
    {
      title: t('financial.kpiCurrentLiability'),
      value: effectiveKpis.currentLiability,
      icon: CreditCard,
    },
    {
      title: t('financial.kpiTotalAssets'),
      value: effectiveKpis.totalAssets,
      icon: Landmark,
    },
    {
      title: t('financial.kpiExpense'),
      value: effectiveKpis.expense,
      icon: Receipt,
    },
    {
      title: t('financial.kpiCogs'),
      value: effectiveKpis.cogs,
      icon: Layers,
    },
    {
      title: t('financial.kpiTotalDp'),
      value: effectiveKpis.totalDp,
      icon: Coins,
      cardLoading: loading || (monthlyLoading && effectiveKpis.totalDp === null),
    },
    {
      title: t('financial.kpiDpBalance'),
      value: effectiveKpis.dpBalance,
      icon: Wallet,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {t('financial.title')}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{t('financial.subtitle')}</span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t('financial.liveBadge')} (RPC)
            </span>
            {crossFilter.hasActiveFilters && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                {t('crossFilter.filteredBadge')}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={refetch}
            disabled={isAnyLoading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isAnyLoading ? 'animate-spin' : ''}`} />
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

      {/* Top Filter Bar */}
      <section
        className="flex flex-wrap items-center gap-3 border-y border-slate-200 py-4 dark:border-slate-800"
        aria-label={t('financial.filters')}
      >
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <SlidersHorizontal className="h-4 w-4 text-indigo-500" />
          {t('financial.filters')}
        </span>

        <div className="flex items-center gap-2">
          <label
            htmlFor="financial-date-from"
            className="text-xs text-slate-500 dark:text-slate-400"
          >
            {t('financial.dateFrom')}
          </label>
          <input
            id="financial-date-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="financial-date-to"
            className="text-xs text-slate-500 dark:text-slate-400"
          >
            {t('financial.dateTo')}
          </label>
          <input
            id="financial-date-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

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

      <CrossFilterBar
        entries={crossFilter.activeEntries}
        onRemove={crossFilter.clear}
        onClearAll={crossFilter.clearAll}
      />

      {/* Top Row (4 Cards): Ratios & 2026 Target Gauge */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title={t('financial.kpiQuickRatios')}
          value={formatRatio(kpis.quickRatio)}
          changeLabel={t('financial.kpiQuickRatiosSub')}
          change={formatCompactValue(kpis.pureCurrentAssets)}
          trend={
            kpis.quickRatio === null
              ? 'neutral'
              : kpis.quickRatio >= 1
                ? 'up'
                : 'down'
          }
          icon={Scale}
          loading={loading}
        />
        <KpiCard
          title={t('financial.kpiPerformance')}
          value={formatPercent(kpis.performance)}
          changeLabel={t('financial.kpiPerformanceSub')}
          change={formatCompactValue(kpis.netProfit)}
          trend={
            kpis.performance === null
              ? 'neutral'
              : kpis.performance >= 0
                ? 'up'
                : 'down'
          }
          icon={Percent}
          loading={loading}
        />
        <KpiCard
          title={t('financial.kpiCurrentRatios')}
          value={formatRatio(kpis.currentRatio)}
          changeLabel={t('financial.kpiCurrentRatiosSub')}
          change={formatCompactValue(kpis.currentAssets)}
          trend={
            kpis.currentRatio === null
              ? 'neutral'
              : kpis.currentRatio >= 1
                ? 'up'
                : 'down'
          }
          icon={Activity}
          loading={loading}
        />
        <TargetGaugeCard
          title={t('financial.kpi2026Target')}
          subtitle={t('financial.kpi2026TargetSub')}
          percentage={kpis.target2026Pct}
          loading={loading}
        />
      </section>

      {/* Middle Row (3 Highlighted KPI Cards) */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <KpiCard
          title={t('financial.kpiNetRevenue')}
          value={formatCompactValue(effectiveKpis.netRevenue)}
          valueTitle={formatFullValue(effectiveKpis.netRevenue)}
          accent="highlight"
          icon={DollarSign}
          loading={loading}
          className={HIGHLIGHT_CARD_CLASS}
        />
        <KpiCard
          title={t('financial.kpiGrossProfit')}
          value={formatCompactValue(effectiveKpis.grossProfit)}
          valueTitle={formatFullValue(effectiveKpis.grossProfit)}
          accent="highlight"
          icon={TrendingUp}
          loading={loading}
          className={HIGHLIGHT_CARD_CLASS}
        />
        <KpiCard
          title={t('financial.kpiNetProfit')}
          value={formatCompactValue(effectiveKpis.netProfit)}
          valueTitle={formatFullValue(effectiveKpis.netProfit)}
          accent="highlight"
          icon={PieChart}
          loading={loading}
          className={HIGHLIGHT_CARD_CLASS}
        />
      </section>

      {/* Bottom Summary Grid (2x3 Grid + Full-width Liquidity Card) */}
      <section className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bottomGridCards.map(({ title, value, icon, cardLoading }) => (
            <KpiCard
              key={title}
              title={title}
              value={formatCompactValue(value)}
              valueTitle={formatFullValue(value)}
              icon={icon}
              loading={cardLoading ?? loading}
            />
          ))}
        </div>

        <KpiCard
          title={t('financial.kpiLiquidity')}
          value={formatCompactValue(kpis.liquidity)}
          valueTitle={formatFullValue(kpis.liquidity)}
          change={formatCompactValue(kpis.liquidity)}
          changeLabel={t('financial.kpiLiquiditySub')}
          trend={kpis.liquidity !== null && kpis.liquidity >= 0 ? 'up' : 'down'}
          accent="highlight"
          icon={Wallet}
          loading={loading}
          className={HIGHLIGHT_CARD_CLASS}
        />
      </section>

      {/* Financial Analytics Charts (RPC-Powered + Monthly Fallback) */}
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
          {t('financial.chartsSectionTitle')}
        </h3>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-12 xl:col-span-7">
            <FinancialWaterfallChart
              data={effectiveWaterfall}
              loading={loading}
              selectedCategory={selectedWaterfall}
              onSelectCategory={handleSelectWaterfall}
            />
          </div>
          <div className="lg:col-span-12 xl:col-span-5">
            <ExpenseBreakdownChart
              data={effectiveExpenseBreakdown}
              loading={expensesLoading}
              selectedExpense={selectedExpense}
              onSelectExpense={handleSelectExpense}
            />
          </div>
          <div className="lg:col-span-12">
            <MonthlyComboChart
              data={monthlySeries}
              loading={monthlyLoading}
              error={monthlyError}
              selectedMonthKey={selectedMonthKey}
              highlightedSeries={highlightedMonthlySeries}
              onSelectMonth={handleSelectMonth}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
