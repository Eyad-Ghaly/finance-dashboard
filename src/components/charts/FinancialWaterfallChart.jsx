import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';

function formatCompactAxis(val) {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}bn`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(0)}K`;
  return `${sign}${Math.round(abs)}`;
}

function formatBarLabel(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${Math.round(abs)}`;
}

export default function FinancialWaterfallChart({
  data = [],
  loading = false,
  selectedCategory = null,
  onSelectCategory,
}) {
  const { t, isRtl } = useLanguage();
  const { isDark } = useTheme();

  const chartData = useMemo(() => {
    let running = 0;
    return data.map((row) => {
      const lowerName = String(row.category || '').toLowerCase();
      const isTotal =
        Boolean(row.isTotal) ||
        lowerName === 'total' ||
        lowerName === 'net profit' ||
        lowerName === 'gross profit' ||
        lowerName === 'operating profit';

      if (isTotal) {
        const end = row.amount;
        return {
          name: row.category,
          amount: row.amount,
          label: formatBarLabel(row.amount),
          base: Math.min(0, end),
          size: Math.abs(end),
          color: end >= 0 ? '#34d399' : '#991b1b',
        };
      }

      const start = running;
      const end = running + row.amount;
      running = end;
      return {
        name: row.category,
        amount: row.amount,
        label: formatBarLabel(row.amount),
        base: Math.min(start, end),
        size: Math.abs(end - start),
        color: row.amount >= 0 ? '#4ade80' : '#991b1b',
      };
    });
  }, [data]);

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const labelColor = isDark ? '#e2e8f0' : '#334155';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            {t('financial.waterfallTitle')}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t('financial.waterfallSub')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-green-400" />
            {t('financial.waterfallIncrease')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-800" />
            {t('financial.waterfallDecrease')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            {t('financial.waterfallTotal')}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="h-64 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
      ) : chartData.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-xs text-slate-400">
          {t('builder.noData')}
        </div>
      ) : (
        <div className="h-64 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 22, right: 12, bottom: 8, left: 4 }}
              onClick={(state) => {
                if (!onSelectCategory) return;
                const label = state?.activeLabel;
                if (label !== undefined && label !== null) {
                  onSelectCategory(String(label));
                  return;
                }
                const idx = Number(state?.activeTooltipIndex);
                if (Number.isInteger(idx) && chartData[idx]) {
                  onSelectCategory(chartData[idx].name);
                }
              }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
              <XAxis
                dataKey="name"
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                interval={0}
              />
              <YAxis
                tickFormatter={formatCompactAxis}
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={52}
              />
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
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.name}
                      </p>
                      <p className="mt-1 tabular-nums text-slate-600 dark:text-slate-300">
                        {Number(item.amount).toLocaleString('en-US', {
                          maximumFractionDigits: 2,
                        })}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="base" stackId="waterfall" fill="transparent" isAnimationActive={false} />
              <Bar
                dataKey="size"
                stackId="waterfall"
                radius={[4, 4, 0, 0]}
                maxBarSize={64}
                cursor={onSelectCategory ? 'pointer' : 'default'}
                onClick={(barData, idx) => {
                  if (!onSelectCategory) return;
                  const entry = barData?.payload || chartData[idx];
                  if (entry?.name) onSelectCategory(entry.name);
                }}
              >
                {chartData.map((entry) => {
                  const isDimmed =
                    Boolean(selectedCategory) &&
                    selectedCategory.toLowerCase() !== entry.name.toLowerCase();
                  return (
                    <Cell
                      key={entry.name}
                      fill={entry.color}
                      fillOpacity={isDimmed ? 0.3 : 1}
                      cursor={onSelectCategory ? 'pointer' : 'default'}
                    />
                  );
                })}
                <LabelList
                  dataKey="label"
                  position="top"
                  fill={labelColor}
                  fontSize={11}
                  fontWeight={600}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
