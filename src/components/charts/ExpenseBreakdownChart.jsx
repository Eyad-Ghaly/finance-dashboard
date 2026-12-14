import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useLanguage } from '../../context/LanguageContext';

const COLORS = ['#1F5A93', '#2F7CC4', '#0d9488', '#d97706', '#e11d48'];

export default function ExpenseBreakdownChart({
  data = [],
  loading = false,
  selectedExpense = null,
  onSelectExpense,
}) {
  const { t, isRtl } = useLanguage();

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
          {t('financial.expenseChartTitle')}
        </h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {t('financial.expenseChartSub')}
        </p>
      </div>

      {loading ? (
        <div className="h-64 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
      ) : data.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-xs text-slate-400">
          {t('builder.noData')}
        </div>
      ) : (
        <div className="h-64 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="45%"
                innerRadius={48}
                outerRadius={78}
                paddingAngle={2}
                strokeWidth={0}
                cursor={onSelectExpense ? 'pointer' : 'default'}
                onClick={(sliceData, idx) => {
                  if (!onSelectExpense) return;
                  const entry = sliceData?.payload || data[idx];
                  if (entry?.name) onSelectExpense(entry.name);
                }}
              >
                {data.map((entry, idx) => {
                  const isDimmed =
                    Boolean(selectedExpense) &&
                    selectedExpense.toLowerCase() !== String(entry.name || '').toLowerCase();
                  return (
                    <Cell
                      key={entry.name}
                      fill={COLORS[idx % COLORS.length]}
                      fillOpacity={isDimmed ? 0.3 : 1}
                      cursor={onSelectExpense ? 'pointer' : 'default'}
                    />
                  );
                })}
              </Pie>
              <Tooltip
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
                        {Number(item.value).toLocaleString('en-US', {
                          maximumFractionDigits: 2,
                        })}
                      </p>
                    </div>
                  );
                }}
              />
              <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
