import { useMemo, useState } from 'react';
import {
  AlertCircle,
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
import ContactBudgetBarChart from '../components/charts/ContactBudgetBarChart';
import RunningBalanceLineChart from '../components/charts/RunningBalanceLineChart';
import InvoicesOverdueTable from '../components/dashboard/InvoicesOverdueTable';
import ProjectsSummaryTable from '../components/dashboard/ProjectsSummaryTable';
import CrossFilterBar from '../components/ui/CrossFilterBar';
import KpiCard from '../components/ui/KpiCard';
import { useCrossFilter } from '../context/CrossFilterContext';
import { useLanguage } from '../context/LanguageContext';
import { useProjectBudgetContactChart } from '../hooks/useProjectBudgetContactChart';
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
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [contactName, setContactName] = useState('All');
  const [expandContactChart, setExpandContactChart] = useState(false);
  const [expandRunningChart, setExpandRunningChart] = useState(false);
  const [expandProjectsTable, setExpandProjectsTable] = useState(false);
  const [expandOverdueTable, setExpandOverdueTable] = useState(false);

  const crossFilter = useCrossFilter('budget');
  const customerEntry = crossFilter.getEntry('customer');
  const projectEntry = crossFilter.getEntry('project');
  const statusEntry = crossFilter.getEntry('status');
  const dateEntry = crossFilter.getEntry('date');

  const { kpis: globalKpis, loading, error, refetch } = useProjectBudgetKpis();
  const {
    contactList,
    byContact,
    byProject,
    byContactProject,
    runningBalanceSeries,
    lastMovementDate,
    projectsSummaryRows,
    invoicesOverdueRows,
    invoiceStatuses,
    filteredBudgetKpis,
    loading: chartLoading,
    error: chartError,
    refetch: refetchChart,
  } = useProjectBudgetContactChart({
    dateFrom,
    dateTo,
    contactName,
    selectedCustomer: customerEntry?.value ?? null,
    selectedCustomerSource: customerEntry?.source ?? null,
    selectedProject: projectEntry?.value ?? null,
    selectedProjectSource: projectEntry?.source ?? null,
    selectedStatus: statusEntry?.value ?? null,
    selectedStatusSource: statusEntry?.source ?? null,
    selectedDate: dateEntry?.value ?? null,
  });

  // Dynamically blend client-side filtered KPIs when any slicer or cross-filter is active
  const kpis = useMemo(() => {
    if (!filteredBudgetKpis) return globalKpis;
    return {
      ...globalKpis,
      ...filteredBudgetKpis,
    };
  }, [globalKpis, filteredBudgetKpis]);

  const isAnyLoading = loading || chartLoading;
  const handleRefreshAll = () => {
    refetch();
    refetchChart();
  };

  const hasFilters =
    dateFrom !== '' ||
    dateTo !== '' ||
    contactName !== 'All' ||
    crossFilter.hasActiveFilters;

  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setContactName('All');
    crossFilter.clearAll();
  };

  const handleSelectCustomer = (rawContact, displayLabel, source) => {
    crossFilter.toggle('customer', rawContact, {
      label: displayLabel || rawContact,
      dimensionLabel: t('crossFilter.dimCustomer'),
      source,
    });
  };

  const handleSelectProject = (rawProject, displayLabel, source) => {
    crossFilter.toggle('project', rawProject, {
      label: displayLabel || rawProject,
      dimensionLabel: t('crossFilter.dimProject'),
      source,
    });
  };

  const handleSelectStatus = (statusNorm, displayLabel, source) => {
    crossFilter.toggle('status', statusNorm, {
      label: displayLabel || statusNorm,
      dimensionLabel: t('crossFilter.dimStatus'),
      source,
    });
  };

  const handleSelectDate = (isoDate, displayLabel) => {
    crossFilter.toggle('date', isoDate, {
      label: displayLabel || isoDate,
      dimensionLabel: t('crossFilter.dimDate'),
      source: 'runningBalance',
    });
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
            {crossFilter.hasActiveFilters && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                {t('crossFilter.filteredBadge')}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={isAnyLoading}
          className="inline-flex h-9 items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:self-auto dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isAnyLoading ? 'animate-spin' : ''}`} />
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
          className="h-9 min-w-[200px] max-w-[280px] rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="All">{t('budget.allContacts')}</option>
          {contactList.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>

        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
          {t('budget.chartFiltersBadge')}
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

      <CrossFilterBar
        entries={crossFilter.activeEntries}
        onRemove={crossFilter.clear}
        onClearAll={crossFilter.clearAll}
      />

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

      {/* Middle Section (2 Columns): Live Budget Analytics Charts */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: Live Horizontal Clustered Bar Chart (contact_name -> project_name) */}
        <ContactBudgetBarChart
          byContact={byContact}
          byProject={byProject}
          byContactProject={byContactProject}
          selectedContactFilter={contactName}
          selectedCustomer={customerEntry?.value ?? null}
          selectedProject={projectEntry?.value ?? null}
          onSelectCustomer={(raw, label) =>
            handleSelectCustomer(raw, label, 'contactChart')
          }
          onSelectProject={(raw, label) =>
            handleSelectProject(raw, label, 'contactChart')
          }
          loading={chartLoading}
          error={chartError}
          expandedWidth={expandContactChart}
          onToggleExpandWidth={() => setExpandContactChart((prev) => !prev)}
        />

        {/* Right: Live Running Balance Stepped Line Chart (SO vs. Invoices over Query1 (2)[Date]) */}
        <RunningBalanceLineChart
          data={runningBalanceSeries}
          lastMovementDate={lastMovementDate}
          selectedDate={dateEntry?.value ?? null}
          onSelectDate={handleSelectDate}
          loading={chartLoading}
          error={chartError}
          expandedWidth={expandRunningChart}
          onToggleExpandWidth={() => setExpandRunningChart((prev) => !prev)}
        />
      </section>

      {/* Bottom Section (2 Columns): Live Projects Summary & Invoices Overdue Tables */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: Live Projects Summary Table (7 Columns) */}
        <ProjectsSummaryTable
          rows={projectsSummaryRows}
          selectedProject={projectEntry?.value ?? null}
          onSelectProject={(projectName) =>
            handleSelectProject(projectName, projectName, 'projectsTable')
          }
          loading={chartLoading}
          error={chartError}
          expandedWidth={expandProjectsTable}
          onToggleExpandWidth={() => setExpandProjectsTable((prev) => !prev)}
        />

        {/* Right: Live Invoices Overdue Table (8 Columns) */}
        <InvoicesOverdueTable
          rows={invoicesOverdueRows}
          statuses={invoiceStatuses}
          selectedCustomer={customerEntry?.value ?? null}
          selectedStatus={statusEntry?.value ?? null}
          onSelectCustomer={(raw, label) =>
            handleSelectCustomer(raw, label, 'invoicesTable')
          }
          onSelectStatus={(statusNorm, label) =>
            handleSelectStatus(statusNorm, label, 'invoicesTable')
          }
          loading={chartLoading}
          error={chartError}
          expandedWidth={expandOverdueTable}
          onToggleExpandWidth={() => setExpandOverdueTable((prev) => !prev)}
        />
      </section>
    </div>
  );
}
