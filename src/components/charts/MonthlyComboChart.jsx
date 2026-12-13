import { useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';

function formatMillionsAxis(val) {
  if (val === 0) return '0M';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  const millions = abs / 1e6;
  return `${sign}${millions >= 10 || Number.isInteger(millions) ? Math.round(millions) : millions.toFixed(1)}M`;
}

function HierarchicalMonthTick({ x, y, payload, dataMap, tickColor, yearColor }) {
  const item = dataMap.get(payload?.value);
  if (!item) return null;

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dx={-6}
        dy={4}
        textAnchor="end"
        transform="rotate(-90)"
        fill={tickColor}
        fontSize={10.5}
      >
        {item.monthName}
      </text>
      {item.showYear && (
        <text
          x={0}
          y={74}
          textAnchor="middle"
          fill={yearColor}
          fontSize={11}
          fontWeight={600}
        >
          {item.year}
        </text>
      )}
    </g>
  );
}

export default function MonthlyComboChart({
  data = [],
  loading = false,
  error = null,
  selectedMonthKey = null,
  highlightedSeries = null,
  onSelectMonth,
}) {
  const { t, isRtl } = useLanguage();
  const { isDark } = useTheme();

  const { enrichedData, dataMap, yearBoundaries } = useMemo(() => {
    const map = new Map();
    const boundaries = [];
    const countsByYear = new Map();

    for (const row of data) {
      countsByYear.set(row.year, (countsByYear.get(row.year) || 0) + 1);
    }

    const seenByYear = new Map();
    let lastYear = null;

    const list = data.map((row) => {
      const idxInYear = seenByYear.get(row.year) || 0;
      seenByYear.set(row.year, idxInYear + 1);
      const totalInYear = countsByYear.get(row.year) || 1;
      const showYear = idxInYear === Math.floor(totalInYear / 2);

      if (lastYear !== null && row.year !== lastYear) {
        boundaries.push(row.monthKey);
      }
      lastYear = row.year;

      const enriched = { ...row, showYear };
      map.set(row.monthKey, enriched);
      return enriched;
    });

    return { enrichedData: list, dataMap: map, yearBoundaries: boundaries };
  }, [data]);

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const yearColor = isDark ? '#e2e8f0' : '#1e293b';
  const zeroLineColor = isDark ? '#64748b' : '#94a3b8';

  const minChartWidth = Math.max(720, enrichedData.length * 36);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            {t('financial.monthlyComboTitle')}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t('financial.monthlyComboSub')}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="h-80 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
      ) : error ? (
        <div className="flex h-80 items-center justify-center px-4 text-center text-xs text-rose-500 dark:text-rose-400">
          {error}
        </div>
      ) : enrichedData.length === 0 ? (
        <div className="flex h-80 items-center justify-center text-xs text-slate-400">
          {t('builder.noData')}
        </div>
      ) : (
        <div className="w-full overflow-x-auto pb-2" dir="ltr">
          <div style={{ minWidth: `${minChartWidth}px`, height: '340px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={enrichedData}
                stackOffset="sign"
                margin={{ top: 14, right: 16, bottom: 32, left: 4 }}
                onClick={(state) => {
                  if (!onSelectMonth) return;
                  const byLabel =
                    state?.activeLabel !== undefined
                      ? dataMap.get(String(state.activeLabel))
                      : null;
                  const idx = Number(state?.activeTooltipIndex);
                  const byIdx =
                    Number.isInteger(idx) && idx >= 0 ? enrichedData[idx] : null;
                  const clicked = byLabel || byIdx;
                  if (clicked?.monthKey) onSelectMonth(clicked);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                <XAxis
                  dataKey="monthKey"
                  interval={0}
                  axisLine={false}
                  tickLine={false}
                  height={88}
                  tick={
                    <HierarchicalMonthTick
                      dataMap={dataMap}
                      tickColor={tickColor}
                      yearColor={yearColor}
                    />
                  }
                />
                <YAxis
                  tickFormatter={formatMillionsAxis}
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <ReferenceLine y={0} stroke={zeroLineColor} strokeWidth={1.25} />
                {yearBoundaries.map((key) => (
                  <ReferenceLine
                    key={key}
                    x={key}
                    stroke={gridColor}
                    strokeDasharray="4 4"
                  />
                ))}
                <Tooltip
                  cursor={{
                    fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)',
                  }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0]?.payload;
                    if (!item) return null;
                    return (
                      <div
                        dir={isRtl ? 'rtl' : 'ltr'}
                        className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900"
                      >
                        <p className="mb-2 font-semibold text-slate-900 dark:text-slate-100">
                          {item.monthName} {item.year}
                        </p>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-5">
                            <span className="inline-flex items-center gap-1.5 text-blue-400">
                              <span className="h-2 w-2 rounded-full bg-blue-600" />
                              Net Revenew 2
                            </span>
                            <span className="tabular-nums font-medium text-slate-800 dark:text-slate-200">
                              {Number(item.netRevenue2).toLocaleString('en-US', {
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-5">
                            <span className="inline-flex items-center gap-1.5 text-red-400">
                              <span className="h-2 w-2 rounded-full bg-red-800" />
                              exp1
                            </span>
                            <span className="tabular-nums font-medium text-slate-800 dark:text-slate-200">
                              {Number(item.exp1).toLocaleString('en-US', {
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-5 border-t border-slate-100 pt-1 dark:border-slate-800">
                            <span className="inline-flex items-center gap-1.5 text-amber-200">
                              <span className="h-2 w-2 rounded-full bg-[#F5E6C8]" />
                              net
                            </span>
                            <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
                              {Number(item.net).toLocaleString('en-US', {
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend
                  verticalAlign="top"
                  align="left"
                  iconType="circle"
                  wrapperStyle={{ fontSize: '12px', paddingBottom: 12 }}
                />
                <Bar
                  dataKey="netRevenue2"
                  name="Net Revenew 2"
                  stackId="combo"
                  fill="#2563eb"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={26}
                  cursor={onSelectMonth ? 'pointer' : 'default'}
                  onClick={(barData, idx) => {
                    if (!onSelectMonth) return;
                    const clicked = barData?.payload || enrichedData[idx];
                    if (clicked?.monthKey) onSelectMonth(clicked);
                  }}
                >
                  {enrichedData.map((entry) => {
                    const monthDimmed =
                      Boolean(selectedMonthKey) && entry.monthKey !== selectedMonthKey;
                    const seriesDimmed =
                      Boolean(highlightedSeries) && highlightedSeries !== 'revenue';
                    return (
                      <Cell
                        key={`rev-${entry.monthKey}`}
                        fill="#2563eb"
                        fillOpacity={monthDimmed || seriesDimmed ? 0.3 : 1}
                        cursor={onSelectMonth ? 'pointer' : 'default'}
                      />
                    );
                  })}
                </Bar>
                <Bar
                  dataKey="exp1"
                  name="exp1"
                  stackId="combo"
                  fill="#991b1b"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={26}
                  cursor={onSelectMonth ? 'pointer' : 'default'}
                  onClick={(barData, idx) => {
                    if (!onSelectMonth) return;
                    const clicked = barData?.payload || enrichedData[idx];
                    if (clicked?.monthKey) onSelectMonth(clicked);
                  }}
                >
                  {enrichedData.map((entry) => {
                    const monthDimmed =
                      Boolean(selectedMonthKey) && entry.monthKey !== selectedMonthKey;
                    const seriesDimmed =
                      Boolean(highlightedSeries) && highlightedSeries !== 'expense';
                    return (
                      <Cell
                        key={`exp-${entry.monthKey}`}
                        fill="#991b1b"
                        fillOpacity={monthDimmed || seriesDimmed ? 0.3 : 1}
                        cursor={onSelectMonth ? 'pointer' : 'default'}
                      />
                    );
                  })}
                </Bar>
                <Line
                  type="monotone"
                  dataKey="net"
                  name="net"
                  stroke="#F5E6C8"
                  strokeOpacity={
                    highlightedSeries && highlightedSeries !== 'net' ? 0.3 : 1
                  }
                  strokeWidth={2.5}
                  dot={(dotProps) => {
                    const { cx, cy, payload } = dotProps;
                    if (cx == null || cy == null) return null;
                    const isActive =
                      selectedMonthKey && payload?.monthKey === selectedMonthKey;
                    return (
                      <circle
                        key={`dot-${payload?.monthKey}`}
                        cx={cx}
                        cy={cy}
                        r={isActive ? 5.5 : 2.5}
                        fill="#F5E6C8"
                        fillOpacity={
                          selectedMonthKey && !isActive
                            ? 0.3
                            : highlightedSeries && highlightedSeries !== 'net'
                              ? 0.3
                              : 1
                        }
                        stroke={isActive ? '#2563eb' : 'none'}
                        strokeWidth={isActive ? 2 : 0}
                        style={{ cursor: onSelectMonth ? 'pointer' : 'default' }}
                      />
                    );
                  }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
