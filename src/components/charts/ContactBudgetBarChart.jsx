import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronsDown,
  ListTree,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import {
  UNASSIGNED_CONTACT,
  UNASSIGNED_PROJECT,
} from '../../hooks/useProjectBudgetContactChart';

// Exact series colors matching the Power BI specification & ATECH visual harmony
const SERIES_CONFIG = [
  {
    key: 'totalSalesOrder',
    labelKey: 'budget.chartLegendSo',
    color: '#669BBC',
  },
  {
    key: 'invoicesTotal',
    labelKey: 'budget.chartLegendInv',
    color: '#C1121F',
  },
  {
    key: 'paymentAmount',
    labelKey: 'budget.chartLegendPay',
    color: '#559C61',
  },
];

function formatCompactAxis(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '0';
  if (val === 0) return '0';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1e9) {
    const n = abs / 1e9;
    return `${sign}${n >= 10 || Number.isInteger(n) ? Math.round(n) : n.toFixed(1)}B`;
  }
  if (abs >= 1e6) {
    const n = abs / 1e6;
    return `${sign}${n >= 10 || Number.isInteger(n) ? Math.round(n) : n.toFixed(1)}M`;
  }
  if (abs >= 1e3) {
    const n = abs / 1e3;
    return `${sign}${n >= 10 || Number.isInteger(n) ? Math.round(n) : n.toFixed(1)}K`;
  }
  return `${sign}${Math.round(abs)}`;
}

function formatFullNumber(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '0.00';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function truncateText(text, maxLen) {
  const str = String(text || '');
  if (str.length <= maxLen) return str;
  return `${str.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function CustomYAxisTick({
  x,
  y,
  payload,
  rowMap,
  viewMode,
  isRowDimmed,
  onClickRow,
  tickColor,
  primaryColor,
  fontFamily,
  maxChars,
}) {
  const row = rowMap.get(payload?.value);
  if (!row) return null;

  const dimmed = isRowDimmed ? isRowDimmed(row) : false;
  const opacity = dimmed ? 0.35 : 1;

  const handleClick = () => {
    if (onClickRow) onClickRow(row);
  };

  if (viewMode === 'expanded') {
    const line1 = truncateText(row.displayContact, maxChars);
    const line2 = truncateText(row.displayProject, maxChars + 2);
    return (
      <g
        transform={`translate(${x},${y})`}
        onClick={handleClick}
        style={{ cursor: onClickRow ? 'pointer' : 'default' }}
      >
        <title>{`${row.displayContact} — ${row.displayProject}`}</title>
        <text
          x={-8}
          y={-5}
          textAnchor="end"
          fill={primaryColor}
          fillOpacity={opacity}
          fontSize={11}
          fontWeight={600}
          style={{ fontFamily, unicodeBidi: 'plaintext' }}
        >
          {line1}
        </text>
        <text
          x={-8}
          y={10}
          textAnchor="end"
          fill={tickColor}
          fillOpacity={opacity}
          fontSize={10.5}
          style={{ fontFamily, unicodeBidi: 'plaintext' }}
        >
          {line2}
        </text>
      </g>
    );
  }

  const label = truncateText(row.displayLabel, maxChars);
  return (
    <g
      transform={`translate(${x},${y})`}
      onClick={handleClick}
      style={{ cursor: onClickRow ? 'pointer' : 'default' }}
    >
      <title>{row.displayLabel}</title>
      <text
        x={-8}
        y={4}
        textAnchor="end"
        fill={primaryColor}
        fillOpacity={opacity}
        fontSize={11.5}
        fontWeight={dimmed ? 400 : 600}
        style={{ fontFamily, unicodeBidi: 'plaintext' }}
      >
        {label}
      </text>
    </g>
  );
}

function CustomTooltip({ active, payload, t, isRtl, viewMode, drilledContact }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const showSecondaryProject =
    viewMode === 'expanded' || Boolean(drilledContact);
  const showSecondaryContact = viewMode === 'projects' && item.displayContact;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="max-w-xs rounded-lg border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95"
    >
      <div className="mb-2 border-b border-slate-100 pb-1.5 dark:border-slate-800">
        <p className="font-semibold text-slate-900 dark:text-slate-100" dir="auto">
          {viewMode === 'projects' || drilledContact
            ? item.displayProject
            : item.displayContact}
        </p>
        {showSecondaryProject && (
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400" dir="auto">
            {drilledContact ? item.displayContact : item.displayProject}
          </p>
        )}
        {showSecondaryContact && (
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400" dir="auto">
            {item.displayContact}
          </p>
        )}
        {viewMode === 'contacts' && !drilledContact && item.projectCount > 0 && (
          <p className="mt-0.5 text-[11px] text-indigo-600 dark:text-indigo-400">
            {t('budget.chartProjectCount', { count: item.projectCount })}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        {SERIES_CONFIG.map((series) => (
          <div
            key={series.key}
            className="flex items-center justify-between gap-5"
          >
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: series.color }}
              />
              {t(series.labelKey)}
            </span>
            <span
              className="tabular-nums font-semibold text-slate-900 dark:text-slate-100"
              dir="ltr"
            >
              {formatFullNumber(item[series.key])}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ContactBudgetBarChart({
  byContact = [],
  byProject = [],
  byContactProject = [],
  selectedContactFilter = 'All',
  selectedCustomer = null,
  selectedProject = null,
  onSelectCustomer,
  onSelectProject,
  loading = false,
  error = null,
  expandedWidth = false,
  onToggleExpandWidth,
}) {
  const { t, isRtl } = useLanguage();
  const { isDark } = useTheme();

  // Power BI hierarchy modes:
  // - 'contacts' (Level 1: contact_name — click cross-filters, or drills down when Drill Mode is on)
  // - 'projects' (Level 2: all project_name — Power BI ↓↓)
  // - 'expanded' (Hierarchy expanded: contact_name + project_name — Power BI ↓̄↓)
  const [viewMode, setViewMode] = useState('contacts');
  const [drilledContact, setDrilledContact] = useState(null);
  const [drillMode, setDrillMode] = useState(false);
  const [hiddenSeries, setHiddenSeries] = useState(() => new Set());

  // Reset single-customer drill-down if the top filter bar changes
  useEffect(() => {
    setDrilledContact(null);
  }, [selectedContactFilter]);

  const formatContactName = (raw) =>
    raw === UNASSIGNED_CONTACT ? t('budget.unassignedContact') : raw;
  const formatProjectName = (raw) =>
    raw === UNASSIGNED_PROJECT ? t('budget.unassignedProject') : raw;

  const { chartRows, rowMap } = useMemo(() => {
    let source = [];

    if (drilledContact) {
      source = byContactProject
        .filter((row) => row.contactName === drilledContact)
        .map((row) => ({
          rowId: row.key,
          rawContactName: row.contactName,
          rawProjectName: row.projectName,
          displayContact: formatContactName(row.contactName),
          displayProject: formatProjectName(row.projectName),
          displayLabel: formatProjectName(row.projectName),
          totalSalesOrder: row.totalSalesOrder,
          invoicesTotal: row.invoicesTotal,
          paymentAmount: row.paymentAmount,
        }));
    } else if (viewMode === 'contacts') {
      source = byContact.map((row) => ({
        rowId: row.key,
        rawContactName: row.contactName,
        rawProjectName: '',
        projectCount: row.projectCount,
        displayContact: formatContactName(row.contactName),
        displayProject: '',
        displayLabel: formatContactName(row.contactName),
        totalSalesOrder: row.totalSalesOrder,
        invoicesTotal: row.invoicesTotal,
        paymentAmount: row.paymentAmount,
      }));
    } else if (viewMode === 'projects') {
      source = byProject.map((row) => ({
        rowId: row.key,
        rawContactName: row.contactName,
        rawProjectName: row.projectName,
        displayContact: formatContactName(row.contactName),
        displayProject: formatProjectName(row.projectName),
        displayLabel: formatProjectName(row.projectName),
        totalSalesOrder: row.totalSalesOrder,
        invoicesTotal: row.invoicesTotal,
        paymentAmount: row.paymentAmount,
      }));
    } else {
      source = byContactProject.map((row) => ({
        rowId: row.key,
        rawContactName: row.contactName,
        rawProjectName: row.projectName,
        displayContact: formatContactName(row.contactName),
        displayProject: formatProjectName(row.projectName),
        displayLabel: `${formatContactName(row.contactName)} — ${formatProjectName(row.projectName)}`,
        totalSalesOrder: row.totalSalesOrder,
        invoicesTotal: row.invoicesTotal,
        paymentAmount: row.paymentAmount,
      }));
    }

    const map = new Map(source.map((r) => [r.rowId, r]));
    return { chartRows: source, rowMap: map };
  }, [byContact, byProject, byContactProject, viewMode, drilledContact, t]);

  const toggleSeries = (key) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else if (next.size < SERIES_CONFIG.length - 1) {
        next.add(key);
      }
      return next;
    });
  };

  const handleDrillIntoContact = (rawContactName) => {
    if (!rawContactName) return;
    setDrilledContact(rawContactName);
    setViewMode('contacts');
  };

  const handleRowClick = (clicked) => {
    if (!clicked) return;
    if (viewMode === 'contacts' && !drilledContact) {
      if (drillMode) {
        handleDrillIntoContact(clicked.rawContactName);
        return;
      }
      if (onSelectCustomer && clicked.rawContactName) {
        onSelectCustomer(clicked.rawContactName, clicked.displayContact);
      }
      return;
    }
    if (onSelectProject && clicked.rawProjectName) {
      onSelectProject(clicked.rawProjectName, clicked.displayProject);
    }
  };

  const isRowDimmed = (row) => {
    if (!row) return false;
    if (viewMode === 'contacts' && !drilledContact) {
      return Boolean(selectedCustomer) && row.rawContactName !== selectedCustomer;
    }
    if (selectedProject) {
      return row.rawProjectName !== selectedProject;
    }
    if (selectedCustomer) {
      return row.rawContactName !== selectedCustomer;
    }
    return false;
  };

  const handleDrillUp = () => {
    if (drilledContact) {
      setDrilledContact(null);
      return;
    }
    if (viewMode !== 'contacts') {
      setViewMode('contacts');
    }
  };

  const canDrillUp = Boolean(drilledContact) || viewMode !== 'contacts';
  const isInteractive = Boolean(onSelectCustomer || onSelectProject || drillMode);

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const primaryLabelColor = isDark ? '#e2e8f0' : '#334155';
  const chartFontFamily = isRtl
    ? "'Cairo', 'Inter', ui-sans-serif, system-ui, sans-serif"
    : "'Inter', ui-sans-serif, system-ui, sans-serif";

  const visibleSeriesCount = SERIES_CONFIG.length - hiddenSeries.size;
  const rowHeight = viewMode === 'expanded' && !drilledContact ? 64 : 54;
  const chartHeight = Math.max(300, chartRows.length * rowHeight + 36);
  const yAxisWidth = expandedWidth ? 210 : 155;
  const yAxisMaxChars = expandedWidth ? 30 : 20;

  const activeSubtitle = drilledContact
    ? t('budget.chartDrilledSub', { contact: formatContactName(drilledContact) })
    : viewMode === 'projects'
      ? t('budget.chartProjectsSub')
      : viewMode === 'expanded'
        ? t('budget.chartExpandedSub')
        : t('budget.chartContactSub');

  const btnBase =
    'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors';
  const btnActive =
    'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500';
  const btnIdle =
    'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';
  const btnDisabled = 'cursor-not-allowed opacity-40';

  return (
    <article
      className={`flex flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${
        expandedWidth ? 'lg:col-span-2' : ''
      }`}
    >
      {/* Card Header + Power BI Hierarchy Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {t('budget.chartContactTitle')}
            </h3>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t('budget.liveChartBadge')}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {activeSubtitle}
          </p>
        </div>

        {/* Hierarchy Drill Controls (matching Power BI ↑ / ↓ / ↓↓ / ↓̄↓) */}
        <div className="flex flex-wrap items-center gap-1.5 self-start">
          <div
            role="group"
            aria-label={t('budget.chartHierarchyLabel')}
            className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50/80 p-0.5 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <button
              type="button"
              onClick={handleDrillUp}
              disabled={!canDrillUp}
              title={t('budget.chartDrillUp')}
              aria-label={t('budget.chartDrillUp')}
              className={`${btnBase} ${canDrillUp ? btnIdle : btnDisabled}`}
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (viewMode === 'contacts' && !drilledContact) {
                  setDrillMode((prev) => !prev);
                } else {
                  setDrilledContact(null);
                  setViewMode('contacts');
                }
              }}
              title={
                viewMode === 'contacts' && !drilledContact
                  ? drillMode
                    ? t('crossFilter.drillModeOn')
                    : t('crossFilter.drillModeOff')
                  : t('budget.chartModeContactsTip')
              }
              className={`${btnBase} cursor-pointer ${
                viewMode === 'contacts' && !drilledContact
                  ? drillMode
                    ? 'bg-amber-600 text-white shadow-xs dark:bg-amber-500'
                    : btnActive
                  : btnIdle
              }`}
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>{t('budget.chartModeContacts')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDrilledContact(null);
                setViewMode('projects');
              }}
              title={t('budget.chartModeProjectsTip')}
              className={`${btnBase} ${
                viewMode === 'projects' && !drilledContact ? btnActive : btnIdle
              }`}
            >
              <ChevronsDown className="h-3.5 w-3.5" />
              <span>{t('budget.chartModeProjects')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDrilledContact(null);
                setViewMode('expanded');
              }}
              title={t('budget.chartModeExpandedTip')}
              className={`${btnBase} ${
                viewMode === 'expanded' && !drilledContact ? btnActive : btnIdle
              }`}
            >
              <ListTree className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('budget.chartModeExpanded')}</span>
            </button>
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
              className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 lg:inline-flex dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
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

      {/* Drilled-Down Breadcrumb */}
      {drilledContact && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-indigo-200/70 bg-indigo-50/60 px-3 py-1.5 text-xs dark:border-indigo-500/20 dark:bg-indigo-950/30">
          <button
            type="button"
            onClick={() => setDrilledContact(null)}
            className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {t('budget.chartModeContacts')}
          </button>
          <span className="text-slate-400">/</span>
          <span className="truncate font-semibold text-slate-800 dark:text-slate-100" dir="auto">
            {formatContactName(drilledContact)}
          </span>
          <span className="ms-auto shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
            {t('budget.chartProjectCount', { count: chartRows.length })}
          </span>
        </div>
      )}

      {/* Legend (Exact colors from Power BI: #669BBC, #C1121F, #559C61) */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          {SERIES_CONFIG.map((series) => {
            const isHidden = hiddenSeries.has(series.key);
            return (
              <button
                key={series.key}
                type="button"
                onClick={() => toggleSeries(series.key)}
                className={`inline-flex items-center gap-1.5 transition-opacity ${
                  isHidden
                    ? 'text-slate-400 line-through opacity-50 dark:text-slate-500'
                    : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: series.color }}
                />
                <span>{t(series.labelKey)}</span>
              </button>
            );
          })}
        </div>

        {!loading && chartRows.length > 0 && (
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            {viewMode === 'contacts' && !drilledContact && drillMode
              ? t('budget.chartDrillHint')
              : t('crossFilter.clickHint')}
          </span>
        )}
      </div>

      {/* Chart Area */}
      <div className="mt-3">
        {loading ? (
          <div className="h-80 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
        ) : error && chartRows.length === 0 ? (
          <div className="flex h-80 items-center justify-center px-4 text-center text-xs text-rose-500 dark:text-rose-400">
            {error}
          </div>
        ) : chartRows.length === 0 ? (
          <div className="flex h-80 items-center justify-center px-4 text-center text-xs text-slate-400 dark:text-slate-500">
            {t('builder.noData')}
          </div>
        ) : (
          <div
            className="max-h-[460px] w-full overflow-y-auto pe-1"
            dir="ltr"
            style={{ fontFamily: chartFontFamily }}
          >
            <div style={{ width: '100%', height: `${chartHeight}px` }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartRows}
                  layout="vertical"
                  margin={{ top: 8, right: 20, bottom: 8, left: 4 }}
                  barGap={3}
                  barCategoryGap={visibleSeriesCount === 3 ? '20%' : '26%'}
                  onClick={(state) => {
                    if (!isInteractive) return;
                    const byLabel =
                      state?.activeLabel !== undefined
                        ? rowMap.get(String(state.activeLabel))
                        : null;
                    const idx = Number(state?.activeTooltipIndex);
                    const byIdx =
                      Number.isInteger(idx) && idx >= 0 ? chartRows[idx] : null;
                    const clicked = byLabel || byIdx;
                    if (clicked) handleRowClick(clicked);
                  }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke={gridColor}
                  />
                  <XAxis
                    type="number"
                    orientation="top"
                    tickFormatter={formatCompactAxis}
                    tick={{
                      fill: tickColor,
                      fontSize: 11,
                      fontFamily: chartFontFamily,
                    }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="rowId"
                    width={yAxisWidth}
                    interval={0}
                    axisLine={false}
                    tickLine={false}
                    tick={
                      <CustomYAxisTick
                        rowMap={rowMap}
                        viewMode={drilledContact ? 'projects' : viewMode}
                        isRowDimmed={isRowDimmed}
                        onClickRow={isInteractive ? handleRowClick : undefined}
                        tickColor={tickColor}
                        primaryColor={primaryLabelColor}
                        fontFamily={chartFontFamily}
                        maxChars={yAxisMaxChars}
                      />
                    }
                  />
                  <Tooltip
                    content={
                      <CustomTooltip
                        t={t}
                        isRtl={isRtl}
                        viewMode={viewMode}
                        drilledContact={drilledContact}
                      />
                    }
                    cursor={{
                      fill: isDark
                        ? 'rgba(148,163,184,0.08)'
                        : 'rgba(15,23,42,0.04)',
                    }}
                  />

                  {SERIES_CONFIG.map(
                    (series) =>
                      !hiddenSeries.has(series.key) && (
                        <Bar
                          key={series.key}
                          dataKey={series.key}
                          name={t(series.labelKey)}
                          fill={series.color}
                          radius={[0, 4, 4, 0]}
                          barSize={11}
                          cursor={isInteractive ? 'pointer' : 'default'}
                          onClick={(barData, idx) => {
                            if (!isInteractive) return;
                            const clicked = barData?.payload || chartRows[idx];
                            if (clicked) handleRowClick(clicked);
                          }}
                        >
                          {chartRows.map((row) => (
                            <Cell
                              key={`${series.key}-${row.rowId}`}
                              fill={series.color}
                              fillOpacity={isRowDimmed(row) ? 0.3 : 1}
                              cursor={isInteractive ? 'pointer' : 'default'}
                            />
                          ))}
                        </Bar>
                      )
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
