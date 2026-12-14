import { useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useLanguage } from '../../context/LanguageContext';

const SLICE_COLORS = {
  'Schneider Electric': '#559C61',
  'Non Schneider': '#669BBC',
};

const SLICE_LABEL_KEYS = {
  'Schneider Electric': 'inventory.vendorSchneider',
  'Non Schneider': 'inventory.vendorNonSchneider',
};

function formatCompact(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${abs.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

function formatFull(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '0.00';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function CustomTooltip({ active, payload, total, t, isRtl }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  const pct = total > 0 ? (item.value / total) * 100 : 0;
  const color = SLICE_COLORS[item.key] || '#669BBC';
  const label = t(SLICE_LABEL_KEYS[item.key], undefined, item.name);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="rounded-lg border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95"
    >
      <div className="mb-1.5 flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
        <span>{label}</span>
      </div>
      <div className="flex items-center justify-between gap-5">
        <span className="text-slate-500 dark:text-slate-400">
          {t('inventory.vendorAmountLabel')}
        </span>
        <span
          className="tabular-nums font-semibold text-slate-900 dark:text-slate-100"
          dir="ltr"
        >
          {formatFull(item.value)}
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-5">
        <span className="text-slate-500 dark:text-slate-400">
          {t('inventory.vendorShareLabel')}
        </span>
        <span
          className="tabular-nums font-medium text-slate-700 dark:text-slate-200"
          dir="ltr"
        >
          {pct.toFixed(1)}%
        </span>
      </div>
    </div>
  );
}

export default function VendorCategoryPieChart({
  data = [],
  loading = false,
  error = null,
  selectedVendor = null,
  onSelectVendor,
}) {
  const { t, isRtl } = useLanguage();

  const total = useMemo(
    () => data.reduce((sum, item) => sum + (Number(item.value) || 0), 0),
    [data]
  );

  const selectedEntry = useMemo(() => {
    if (!selectedVendor) return null;
    const needle = String(selectedVendor).trim().toLowerCase();
    return (
      data.find((d) => String(d.key || '').trim().toLowerCase() === needle) || null
    );
  }, [data, selectedVendor]);

  const handleSelect = (entry) => {
    if (!onSelectVendor || !entry?.key) return;
    const label = t(SLICE_LABEL_KEYS[entry.key], undefined, entry.name);
    onSelectVendor(entry.key, label);
  };

  const chartFontFamily = isRtl
    ? "'Cairo', 'Inter', ui-sans-serif, system-ui, sans-serif"
    : "'Inter', ui-sans-serif, system-ui, sans-serif";

  const centerLabel = selectedEntry
    ? t(SLICE_LABEL_KEYS[selectedEntry.key], undefined, selectedEntry.name)
    : t('budget.totalRow');
  const centerValue = selectedEntry ? selectedEntry.value : total;

  return (
    <article className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {t('inventory.vendorChartTitle')}
            </h3>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t('budget.liveChartBadge')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t('inventory.vendorChartSub')}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="mt-4 h-56 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
      ) : error && data.length === 0 ? (
        <div className="mt-4 flex h-56 items-center justify-center px-4 text-center text-xs text-rose-500 dark:text-rose-400">
          {error}
        </div>
      ) : data.length === 0 ? (
        <div className="mt-4 flex h-56 items-center justify-center text-xs text-slate-400 dark:text-slate-500">
          {t('builder.noData')}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
          {/* Donut Chart */}
          <div
            className="relative h-56 w-full sm:col-span-6"
            dir="ltr"
            style={{ fontFamily: chartFontFamily }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={88}
                  paddingAngle={2}
                  strokeWidth={0}
                  onClick={(sliceData, idx) =>
                    handleSelect(sliceData?.payload || data[idx])
                  }
                  className={onSelectVendor ? 'cursor-pointer' : undefined}
                >
                  {data.map((entry) => {
                    const isSelected = Boolean(
                      selectedEntry && selectedEntry.key === entry.key
                    );
                    const isDimmed = Boolean(selectedEntry && !isSelected);
                    return (
                      <Cell
                        key={entry.key}
                        fill={SLICE_COLORS[entry.key] || '#669BBC'}
                        fillOpacity={isDimmed ? 0.3 : 1}
                        stroke={isSelected ? '#ffffff' : 'none'}
                        strokeWidth={isSelected ? 2 : 0}
                        cursor={onSelectVendor ? 'pointer' : 'default'}
                      />
                    );
                  })}
                </Pie>
                <Tooltip
                  content={<CustomTooltip total={total} t={t} isRtl={isRtl} />}
                />
              </PieChart>
            </ResponsiveContainer>

            {/* Center Total Readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <span className="max-w-full truncate text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {centerLabel}
              </span>
              <span
                className="tabular-nums text-sm font-bold text-slate-900 dark:text-slate-50"
                title={formatFull(centerValue)}
                dir="ltr"
              >
                {formatCompact(centerValue)}
              </span>
            </div>
          </div>

          {/* Breakdown Legend */}
          <div className="space-y-3 sm:col-span-6">
            {data.map((entry) => {
              const color = SLICE_COLORS[entry.key] || '#669BBC';
              const pct = total > 0 ? (entry.value / total) * 100 : 0;
              const label = t(SLICE_LABEL_KEYS[entry.key], undefined, entry.name);
              const isSelected = Boolean(
                selectedEntry && selectedEntry.key === entry.key
              );
              const isDimmed = Boolean(selectedEntry && !isSelected);
              return (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => handleSelect(entry)}
                  aria-pressed={isSelected}
                  className={`block w-full rounded-lg border p-3 text-start transition-all ${
                    onSelectVendor ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'border-indigo-400 bg-indigo-50/70 ring-1 ring-indigo-300/80 dark:border-indigo-500/60 dark:bg-indigo-950/40 dark:ring-indigo-500/40'
                      : 'border-slate-100 bg-slate-50/70 hover:border-indigo-200 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-950/20'
                  } ${isDimmed ? 'opacity-35 hover:opacity-80' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <span>{label}</span>
                    </span>
                    <span
                      className="tabular-nums rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 shadow-2xs dark:bg-slate-900 dark:text-slate-200"
                      dir="ltr"
                    >
                      {pct.toFixed(1)}%
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.max(0, pct))}%`,
                        backgroundColor: color,
                      }}
                    />
                  </div>

                  <p
                    className="mt-1.5 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300"
                    title={formatFull(entry.value)}
                    dir="ltr"
                  >
                    {formatFull(entry.value)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
}
