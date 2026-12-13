import { useMemo, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';

const MONTH_KEYS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

// Exact series colors sampled from the Power BI visual
const SERIES_CONFIG = [
  {
    key: 'runningSo',
    labelKey: 'budget.chartLegendRunSo',
    color: '#669BBC',
  },
  {
    key: 'runningInv',
    labelKey: 'budget.chartLegendRunInv',
    color: '#C1121F',
  },
];

function formatCompactAxis(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '0M';
  if (val === 0) return '0M';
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
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatMonthYearTick(ts, t) {
  if (!Number.isFinite(ts)) return '';
  const dt = new Date(ts);
  const monthKey = MONTH_KEYS[dt.getUTCMonth()] || 'Jan';
  const year = dt.getUTCFullYear();
  return `${t(`month.${monthKey}`, undefined, monthKey)} ${year}`;
}

function formatFullDateLabel(isoDate, t, isRtl) {
  if (!isoDate) return '';
  const [yStr, mStr, dStr] = String(isoDate).split('-');
  const year = Number(yStr);
  const monthIdx = (Number(mStr) || 1) - 1;
  const day = Number(dStr) || 1;
  const monthKey = MONTH_KEYS[monthIdx] || 'Jan';
  const monthLabel = t(`month.${monthKey}`, undefined, monthKey);
  return isRtl ? `${day} ${monthLabel} ${year}` : `${monthLabel} ${day}, ${year}`;
}

function buildCalendarTicks(minTs, maxTs) {
  if (!Number.isFinite(minTs) || !Number.isFinite(maxTs) || minTs >= maxTs) {
    return Number.isFinite(minTs) ? [minTs] : [];
  }

  const start = new Date(minTs);
  const end = new Date(maxTs);
  const totalMonths =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth());

  let stepMonths = 6;
  if (totalMonths <= 4) stepMonths = 1;
  else if (totalMonths <= 10) stepMonths = 2;
  else if (totalMonths <= 18) stepMonths = 3;
  else if (totalMonths <= 36) stepMonths = 6;
  else stepMonths = 12;

  const ticks = [];
  let y = start.getUTCFullYear();
  let m = Math.floor(start.getUTCMonth() / stepMonths) * stepMonths;

  while (true) {
    const tickTs = Date.UTC(y, m, 1);
    if (tickTs > maxTs) break;
    if (tickTs >= minTs) {
      ticks.push(tickTs);
    }
    m += stepMonths;
    while (m >= 12) {
      m -= 12;
      y += 1;
    }
  }

  if (ticks.length < 2) {
    return [minTs, maxTs];
  }
  return ticks;
}

function CustomTooltip({ active, payload, t, isRtl }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const visibleRows = SERIES_CONFIG.filter(
    (s) => item[s.key] !== null && item[s.key] !== undefined
  );
  if (visibleRows.length === 0) return null;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="rounded-lg border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95"
    >
      <p className="mb-2 border-b border-slate-100 pb-1.5 font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
        {formatFullDateLabel(item.date, t, isRtl)}
      </p>
      <div className="space-y-1.5">
        {visibleRows.map((series) => (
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

export default function RunningBalanceLineChart({
  data = [],
  lastMovementDate = null,
  selectedDate = null,
  onSelectDate,
  loading = false,
  error = null,
  expandedWidth = false,
  onToggleExpandWidth,
}) {
  const { t, isRtl } = useLanguage();
  const { isDark } = useTheme();
  const [hiddenSeries, setHiddenSeries] = useState(() => new Set());

  const { xTicks, hasNegative, selectedTs, tsMap } = useMemo(() => {
    if (!data.length) {
      return { xTicks: [], hasNegative: false, selectedTs: null, tsMap: new Map() };
    }
    const minTs = data[0].ts;
    const maxTs = data[data.length - 1].ts;
    const neg = data.some(
      (pt) =>
        (pt.runningSo !== null && pt.runningSo < 0) ||
        (pt.runningInv !== null && pt.runningInv < 0)
    );
    const map = new Map(data.map((pt) => [pt.ts, pt]));
    const matched = selectedDate ? data.find((pt) => pt.date === selectedDate) : null;
    return {
      xTicks: buildCalendarTicks(minTs, maxTs),
      hasNegative: neg,
      selectedTs: matched ? matched.ts : null,
      tsMap: map,
    };
  }, [data, selectedDate]);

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

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const cursorColor = isDark ? '#64748b' : '#94a3b8';
  const chartFontFamily = isRtl
    ? "'Cairo', 'Inter', ui-sans-serif, system-ui, sans-serif"
    : "'Inter', ui-sans-serif, system-ui, sans-serif";

  return (
    <article
      className={`flex flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${
        expandedWidth ? 'lg:col-span-2' : ''
      }`}
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {t('budget.chartRunningTitle')}
            </h3>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t('budget.liveChartBadge')}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('budget.chartRunningSub')}
          </p>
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

      {/* Legend (Exact colors from Power BI: #669BBC, #C1121F) + Last Movement Date */}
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

        {!loading && lastMovementDate && (
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            {t('budget.chartLastMovement', {
              date: formatFullDateLabel(lastMovementDate, t, isRtl),
            })}
          </span>
        )}
      </div>

      {/* Stepped Line Chart Area */}
      <div className="mt-4 flex-1">
        {loading ? (
          <div className="h-80 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
        ) : error && data.length === 0 ? (
          <div className="flex h-80 items-center justify-center px-4 text-center text-xs text-rose-500 dark:text-rose-400">
            {error}
          </div>
        ) : data.length === 0 ? (
          <div className="flex h-80 items-center justify-center px-4 text-center text-xs text-slate-400 dark:text-slate-500">
            {t('builder.noData')}
          </div>
        ) : (
          <div
            className="h-[380px] w-full"
            dir="ltr"
            style={{ fontFamily: chartFontFamily }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data}
                margin={{ top: 12, right: 20, bottom: 8, left: 6 }}
                style={{ cursor: onSelectDate ? 'pointer' : 'default' }}
                onClick={(state) => {
                  if (!onSelectDate) return;
                  const byTs =
                    state?.activeLabel !== undefined
                      ? tsMap.get(Number(state.activeLabel))
                      : null;
                  const idx = Number(state?.activeTooltipIndex);
                  const byIdx = Number.isInteger(idx) && idx >= 0 ? data[idx] : null;
                  const clicked = byTs || byIdx;
                  if (clicked?.date) {
                    onSelectDate(
                      clicked.date,
                      formatFullDateLabel(clicked.date, t, isRtl)
                    );
                  }
                }}
              >
                <CartesianGrid
                  strokeDasharray="2 4"
                  stroke={gridColor}
                />
                <XAxis
                  dataKey="ts"
                  type="number"
                  scale="time"
                  domain={['dataMin', 'dataMax']}
                  ticks={xTicks}
                  tickFormatter={(ts) => formatMonthYearTick(ts, t)}
                  tick={{
                    fill: tickColor,
                    fontSize: 11,
                    fontFamily: chartFontFamily,
                  }}
                  axisLine={false}
                  tickLine={false}
                  dy={6}
                />
                <YAxis
                  tickFormatter={formatCompactAxis}
                  tick={{
                    fill: tickColor,
                    fontSize: 11,
                    fontFamily: chartFontFamily,
                  }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                {hasNegative && (
                  <ReferenceLine
                    y={0}
                    stroke={cursorColor}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                )}
                {selectedTs !== null && (
                  <ReferenceLine
                    x={selectedTs}
                    stroke={isDark ? '#6296bc' : '#1f5a93'}
                    strokeWidth={2}
                    strokeDasharray="4 2"
                  />
                )}
                <Tooltip
                  content={<CustomTooltip t={t} isRtl={isRtl} />}
                  cursor={{ stroke: cursorColor, strokeWidth: 1 }}
                />

                {SERIES_CONFIG.map(
                  (series) =>
                    !hiddenSeries.has(series.key) && (
                      <Line
                        key={series.key}
                        type="stepAfter"
                        dataKey={series.key}
                        name={t(series.labelKey)}
                        stroke={series.color}
                        strokeWidth={2.25}
                        dot={
                          selectedDate
                            ? (dotProps) => {
                                const { cx, cy, payload } = dotProps;
                                if (
                                  cx == null ||
                                  cy == null ||
                                  payload?.date !== selectedDate ||
                                  payload?.[series.key] === null
                                ) {
                                  return null;
                                }
                                return (
                                  <circle
                                    key={`sel-${series.key}-${payload.date}`}
                                    cx={cx}
                                    cy={cy}
                                    r={5.5}
                                    fill={series.color}
                                    stroke={isDark ? '#0f172a' : '#ffffff'}
                                    strokeWidth={2}
                                  />
                                );
                              }
                            : false
                        }
                        activeDot={{
                          r: 4.5,
                          fill: series.color,
                          stroke: isDark ? '#0f172a' : '#ffffff',
                          strokeWidth: 1.5,
                          style: { cursor: onSelectDate ? 'pointer' : 'default' },
                        }}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    )
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </article>
  );
}
