import { useEffect, useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line,
  LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import AdminOnly from '../auth/AdminOnly';
import { useCrossFilter } from '../../context/CrossFilterContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { CHART_FIELDS } from '../../hooks/useChartConfigurations';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

const PALETTE = {
  indigo: ['#1F5A93', '#2F7CC4', '#63B0DD', '#9CC7E4'],
  teal: ['#0d9488', '#2dd4bf', '#5eead4', '#99f6e4'],
  amber: ['#d97706', '#f59e0b', '#fbbf24', '#fcd34d'],
  rose: ['#e11d48', '#fb7185', '#fda4af', '#fecdd3'],
};

export default function ConfigurableChart({
  chart,
  metrics,
  refreshTick = 0,
  onEdit,
  onDelete,
  selectedValue = null,
  onSelectValue,
  crossFilterScope = null,
}) {
  const { t, isRtl } = useLanguage();
  const { isDark } = useTheme();
  const scopedCrossFilter = useCrossFilter(crossFilterScope || '__configurable_noop__');
  const colors = PALETTE[chart.color] || PALETTE.indigo;
  const isBuiltinMetrics = chart.source_table === 'dashboard_metrics';

  const [remoteRows, setRemoteRows] = useState([]);
  const [tableLoading, setTableLoading] = useState(!isBuiltinMetrics);
  const [tableError, setTableError] = useState(null);

  useEffect(() => {
    let active = true;
    if (isBuiltinMetrics || !isSupabaseConfigured || !supabase) {
      setRemoteRows([]);
      setTableLoading(false);
      setTableError(null);
      return () => { active = false; };
    }

    async function loadTableRows() {
      setTableLoading(true);
      setTableError(null);
      try {
        const PAGE_SIZE = 1000;
        const selectCols = Array.from(new Set([chart.x_field, chart.y_field]))
          .map((col) => `"${col}"`)
          .join(',');
        const collected = [];
        let from = 0;

        while (true) {
          const { data, error } = await supabase
            .from(chart.source_table)
            .select(selectCols)
            .range(from, from + PAGE_SIZE - 1);

          if (error) throw error;
          const batch = data || [];
          collected.push(...batch);
          if (batch.length < PAGE_SIZE) break;
          from += PAGE_SIZE;
        }

        if (active) setRemoteRows(collected);
      } catch (err) {
        if (active) {
          setTableError(err?.message || `Unable to load ${chart.source_table}`);
          setRemoteRows([]);
        }
      } finally {
        if (active) setTableLoading(false);
      }
    }

    loadTableRows();
    return () => { active = false; };
  }, [isBuiltinMetrics, chart.source_table, chart.x_field, chart.y_field, refreshTick]);

  const label = (value) => (
    isBuiltinMetrics ? t(`${chart.x_field}.${value}`, undefined, String(value)) : String(value)
  );
  const measureLabel = isBuiltinMetrics && CHART_FIELDS[chart.y_field]
    ? t(CHART_FIELDS[chart.y_field].label)
    : chart.y_field;
  const xAxisLabel = isBuiltinMetrics && CHART_FIELDS[chart.x_field]
    ? t(CHART_FIELDS[chart.x_field].label)
    : chart.x_field;
  const title = chart.title || `${measureLabel} / ${xAxisLabel}`;

  const data = useMemo(() => {
    const grouped = new Map();
    const rawRows = isBuiltinMetrics ? metrics : remoteRows;
    const source = isBuiltinMetrics && chart.filter_category !== 'All'
      ? rawRows.filter((row) => row.category === chart.filter_category)
      : rawRows;

    for (const row of source) {
      const key = row?.[chart.x_field];
      if (key == null || String(key).trim() === '') continue;

      if (chart.aggregation === 'count') {
        if (chart.y_field !== chart.x_field && row?.[chart.y_field] == null) continue;
        const current = grouped.get(key) || { key, total: 0, count: 0 };
        current.count += 1;
        grouped.set(key, current);
        continue;
      }

      const rawValue = row?.[chart.y_field];
      if (rawValue == null || rawValue === '') continue;
      const numericValue = Number(rawValue);
      if (!Number.isFinite(numericValue)) continue;

      const current = grouped.get(key) || { key, total: 0, count: 0 };
      current.total += numericValue;
      current.count += 1;
      grouped.set(key, current);
    }

    const results = Array.from(grouped.values()).map((item) => ({
      name: item.key,
      value: chart.aggregation === 'count' ? item.count
        : chart.aggregation === 'avg' ? Number((item.total / item.count).toFixed(2)) : item.total,
    }));

    if (isBuiltinMetrics && chart.x_field === 'month') {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      results.sort((a, b) => months.indexOf(a.name) - months.indexOf(b.name));
    } else {
      results.sort((a, b) => b.value - a.value);
    }
    return results;
  }, [isBuiltinMetrics, metrics, remoteRows, chart]);

  const activeSelection = useMemo(() => {
    if (selectedValue !== null && selectedValue !== undefined) return selectedValue;
    if (crossFilterScope) return scopedCrossFilter.getValue(chart.x_field);
    return null;
  }, [selectedValue, crossFilterScope, scopedCrossFilter, chart.x_field]);

  const activeNorm =
    activeSelection !== null && activeSelection !== undefined
      ? String(activeSelection).trim().toLowerCase()
      : null;

  const isInteractive = Boolean(onSelectValue || crossFilterScope);

  const handleSelectItem = (item) => {
    if (!isInteractive || !item || item.name === null || item.name === undefined) return;
    const displayLabel = label(item.name);
    if (onSelectValue) {
      onSelectValue(item.name, displayLabel, chart.x_field);
      return;
    }
    if (crossFilterScope) {
      scopedCrossFilter.toggle(chart.x_field, item.name, {
        label: displayLabel,
        dimensionLabel: xAxisLabel,
        source: `configurable:${chart.id || chart.x_field}`,
      });
    }
  };

  const handleChartClick = (state) => {
    if (!isInteractive || !state) return;
    if (state.activeLabel !== undefined && state.activeLabel !== null) {
      const target = String(state.activeLabel).trim().toLowerCase();
      const matched = data.find(
        (d) => String(d.name ?? '').trim().toLowerCase() === target
      );
      if (matched) {
        handleSelectItem(matched);
        return;
      }
    }
    const idx = Number(state.activeTooltipIndex);
    if (Number.isInteger(idx) && idx >= 0 && idx < data.length) {
      handleSelectItem(data[idx]);
    }
  };

  const selectedEntry = useMemo(() => {
    if (!activeNorm) return null;
    return (
      data.find((d) => String(d.name ?? '').trim().toLowerCase() === activeNorm) || null
    );
  }, [data, activeNorm]);

  const renderInteractiveDot = (dotProps) => {
    const { cx, cy, payload, index } = dotProps;
    if (cx === undefined || cy === undefined) return null;
    const isSelected = Boolean(
      activeNorm && String(payload?.name ?? '').trim().toLowerCase() === activeNorm
    );
    const isDimmed = Boolean(activeNorm && !isSelected);
    return (
      <circle
        key={`dot-${index}`}
        cx={cx}
        cy={cy}
        r={isSelected ? 6 : 3.5}
        fill={colors[0]}
        fillOpacity={isDimmed ? 0.3 : 1}
        stroke={isSelected ? '#ffffff' : colors[0]}
        strokeWidth={isSelected ? 2 : 1}
        style={{ cursor: isInteractive ? 'pointer' : 'default' }}
        onClick={(e) => {
          e.stopPropagation();
          handleSelectItem(payload);
        }}
      />
    );
  };

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const tooltip = <Tooltip cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)', stroke: gridColor }} content={({ active, payload, label: tooltipLabel }) => active && payload?.length ? <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900" dir={isRtl ? 'rtl' : 'ltr'}>
    <p className="font-semibold text-slate-900 dark:text-white">{label(tooltipLabel ?? payload[0]?.payload?.name)}</p>
    <p className="mt-1 text-slate-600 dark:text-slate-300" dir="auto">{measureLabel}: {Number(payload[0].value).toLocaleString()}</p>
  </div> : null} />;

  const cartesian = <>
    <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={gridColor} />
    <XAxis dataKey="name" tickFormatter={label} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} interval={data.length > 12 ? 'preserveStartEnd' : 0} />
    <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} width={52} tickFormatter={(value) => value >= 1000 ? `${Math.round(value / 1000)}k` : value} />
    {tooltip}
    <Legend verticalAlign="top" align={isRtl ? 'left' : 'right'} iconType="circle" wrapperStyle={{ fontSize: '12px', paddingBottom: 12 }} />
  </>;

  return <article className={`min-w-0 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${chart.size === 'full' ? 'lg:col-span-2' : ''}`}>
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0"><h4 className="truncate text-base font-semibold text-slate-900 dark:text-white">{title}</h4><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{chart.source_table} · {t(`builder.${chart.aggregation}`)} · {measureLabel} · {t(`builder.${chart.chart_type}`)}</p></div>
      <AdminOnly><div className="flex shrink-0 gap-1">
        <button type="button" onClick={onEdit} aria-label={t('builder.editChart')} className="rounded-md p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-slate-800"><Pencil className="h-4 w-4" /></button>
        <button type="button" onClick={onDelete} aria-label={t('builder.deleteChart')} className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-slate-800"><Trash2 className="h-4 w-4" /></button>
      </div></AdminOnly>
    </div>
    {tableLoading ? <div className="flex h-64 items-center justify-center text-sm text-slate-500">{t('common.loading')}</div>
      : tableError ? <div className="flex h-64 items-center justify-center text-center text-sm text-rose-600 dark:text-rose-400">{tableError}</div>
      : data.length === 0 ? <div className="flex h-64 items-center justify-center text-sm text-slate-500">{t('builder.noData')}</div>
      : <div className={`h-64 w-full ${isInteractive ? 'cursor-pointer' : ''}`} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        {chart.chart_type === 'pie' ? (
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="45%"
              innerRadius={48}
              outerRadius={80}
              strokeWidth={0}
              paddingAngle={2}
              onClick={(sliceData, idx) => handleSelectItem(sliceData?.payload || data[idx])}
              className={isInteractive ? 'cursor-pointer' : undefined}
            >
              {data.map((item, index) => {
                const isSelected = Boolean(
                  activeNorm && String(item.name ?? '').trim().toLowerCase() === activeNorm
                );
                const isDimmed = Boolean(activeNorm && !isSelected);
                return (
                  <Cell
                    key={item.name}
                    fill={colors[index % colors.length]}
                    fillOpacity={isDimmed ? 0.3 : 1}
                    stroke={isSelected ? '#ffffff' : 'none'}
                    strokeWidth={isSelected ? 2 : 0}
                    cursor={isInteractive ? 'pointer' : 'default'}
                  />
                );
              })}
            </Pie>
            {tooltip}
            <Legend verticalAlign="bottom" iconType="circle" formatter={(value) => label(value)} wrapperStyle={{ fontSize: 12 }} />
          </PieChart>
        ) : chart.chart_type === 'area' ? (
          <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} onClick={handleChartClick}>
            {cartesian}
            {selectedEntry && (
              <ReferenceLine x={selectedEntry.name} stroke={colors[0]} strokeDasharray="3 3" strokeOpacity={0.6} />
            )}
            <Area
              dataKey="value"
              name={measureLabel}
              stroke={colors[0]}
              fill={colors[0]}
              fillOpacity={0.14}
              strokeWidth={2}
              dot={renderInteractiveDot}
              activeDot={{ r: 6, cursor: isInteractive ? 'pointer' : 'default' }}
            />
          </AreaChart>
        ) : chart.chart_type === 'line' ? (
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} onClick={handleChartClick}>
            {cartesian}
            {selectedEntry && (
              <ReferenceLine x={selectedEntry.name} stroke={colors[0]} strokeDasharray="3 3" strokeOpacity={0.6} />
            )}
            <Line
              dataKey="value"
              name={measureLabel}
              stroke={colors[0]}
              strokeWidth={2.5}
              dot={renderInteractiveDot}
              activeDot={{ r: 6, cursor: isInteractive ? 'pointer' : 'default' }}
            />
          </LineChart>
        ) : (
          <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} onClick={handleChartClick}>
            {cartesian}
            <Bar
              dataKey="value"
              name={measureLabel}
              fill={colors[0]}
              radius={[5, 5, 0, 0]}
              maxBarSize={48}
              cursor={isInteractive ? 'pointer' : 'default'}
              onClick={(barData, idx) => handleSelectItem(barData?.payload || data[idx])}
            >
              {data.map((item) => {
                const isSelected = Boolean(
                  activeNorm && String(item.name ?? '').trim().toLowerCase() === activeNorm
                );
                const isDimmed = Boolean(activeNorm && !isSelected);
                return (
                  <Cell
                    key={item.name}
                    fill={colors[0]}
                    fillOpacity={isDimmed ? 0.3 : 1}
                    cursor={isInteractive ? 'pointer' : 'default'}
                  />
                );
              })}
            </Bar>
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>}
  </article>;
}
