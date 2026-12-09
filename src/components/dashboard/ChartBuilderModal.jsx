import { useEffect, useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { METRIC_CATEGORIES } from '../../hooks/useDashboardData';

const DEFAULTS = {
  title: '', source_table: '', x_field: '', y_field: '',
  aggregation: 'sum', chart_type: 'bar', color: 'indigo', size: 'half', filter_category: 'All',
};

const input = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
const label = 'mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200';

function pickDefaultFields(columns = [], aggregation = 'sum') {
  const firstDimension = columns.find((col) => !col.isNumeric)?.name || columns[0]?.name || '';
  const numericCols = columns.filter((col) => col.isNumeric);
  const firstMeasure = (aggregation === 'count' ? columns[0]?.name : numericCols[0]?.name) || columns[0]?.name || '';
  return { x_field: firstDimension, y_field: firstMeasure };
}

export default function ChartBuilderModal({
  open,
  initialData,
  sources = {},
  sourcesLoading = false,
  sourcesError = null,
  saving,
  onClose,
  onSubmit,
}) {
  const { t } = useLanguage();
  const [form, setForm] = useState(DEFAULTS);
  const [error, setError] = useState('');

  const tableNames = useMemo(() => Object.keys(sources), [sources]);

  useEffect(() => {
    if (!open) return;
    if (initialData) {
      setForm({ ...DEFAULTS, ...initialData });
    } else {
      const defaultTable = tableNames.includes('dashboard_metrics')
        ? 'dashboard_metrics'
        : (tableNames[0] || '');
      const defaults = pickDefaultFields(sources[defaultTable] || [], DEFAULTS.aggregation);
      setForm({ ...DEFAULTS, source_table: defaultTable, ...defaults });
    }
    setError('');
  }, [open, initialData, tableNames, sources]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape' && !saving) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  const currentColumns = useMemo(() => sources[form.source_table] || [], [sources, form.source_table]);
  const numericColumns = useMemo(() => currentColumns.filter((col) => col.isNumeric), [currentColumns]);
  const yOptions = useMemo(() => {
    if (form.aggregation === 'count' || numericColumns.length === 0) return currentColumns;
    return numericColumns;
  }, [form.aggregation, currentColumns, numericColumns]);

  if (!open) return null;

  const update = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleTableChange = (nextTable) => {
    const defaults = pickDefaultFields(sources[nextTable] || [], form.aggregation);
    setForm((prev) => ({
      ...prev,
      source_table: nextTable,
      ...defaults,
      filter_category: nextTable === 'dashboard_metrics' ? prev.filter_category : 'All',
    }));
  };

  const handleAggregationChange = (nextAggregation) => {
    const nextYValid = nextAggregation === 'count' || numericColumns.length === 0 ||
      numericColumns.some((col) => col.name === form.y_field);
    setForm((prev) => ({
      ...prev,
      aggregation: nextAggregation,
      y_field: nextYValid ? prev.y_field : (numericColumns[0]?.name || prev.y_field),
    }));
  };

  const formatColLabel = (col) => (col.labelKey ? t(col.labelKey) : `${col.name} (${col.type})`);

  async function submit(event) {
    event.preventDefault();
    setError('');
    const result = await onSubmit(form);
    if (result?.error) { setError(result.error.message); return; }
    onClose();
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" role="presentation">
    <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-sm" onClick={saving ? undefined : onClose} />
    <div role="dialog" aria-modal="true" aria-labelledby="chart-builder-title" className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-7 dark:border-slate-800 dark:bg-slate-950">
      <div className="mb-6 flex items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div><h2 id="chart-builder-title" className="text-xl font-semibold text-slate-900 dark:text-white">{t(initialData ? 'builder.editChart' : 'builder.addChart')}</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('builder.description')}</p></div>
        <button type="button" onClick={onClose} aria-label={t('form.cancel')} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
      </div>
      <form onSubmit={submit} className="space-y-5">
        <div><label htmlFor="chart-title" className={label}>{t('builder.title')}</label><input id="chart-title" autoFocus maxLength={100} value={form.title} onChange={(e) => update('title', e.target.value)} placeholder={t('builder.titlePlaceholder')} className={input} /></div>
        <div>
          <label htmlFor="chart-source" className={label}>{t('builder.source')}</label>
          <select id="chart-source" value={form.source_table} onChange={(e) => handleTableChange(e.target.value)} disabled={sourcesLoading || tableNames.length === 0} className={input}>
            {sourcesLoading && <option value="">{t('builder.loadingSources')}</option>}
            {!sourcesLoading && tableNames.length === 0 && <option value="">{t('builder.noSources')}</option>}
            {tableNames.map((tableName) => <option key={tableName} value={tableName}>{tableName}</option>)}
          </select>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('builder.sourceNote')}</p>
          {sourcesError && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{sourcesError}</p>}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="chart-x" className={label}>{t('builder.dimension')}</label>
            <select id="chart-x" value={form.x_field} onChange={(e) => update('x_field', e.target.value)} disabled={currentColumns.length === 0} className={input}>
              {currentColumns.map((col) => <option key={col.name} value={col.name}>{formatColLabel(col)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="chart-y" className={label}>{t('builder.measure')}</label>
            <select id="chart-y" value={form.y_field} onChange={(e) => update('y_field', e.target.value)} disabled={yOptions.length === 0} className={input}>
              {yOptions.map((col) => <option key={col.name} value={col.name}>{formatColLabel(col)}</option>)}
            </select>
          </div>
          <div><label htmlFor="chart-aggregation" className={label}>{t('builder.aggregation')}</label><select id="chart-aggregation" value={form.aggregation} onChange={(e) => handleAggregationChange(e.target.value)} className={input}>{['sum', 'avg', 'count'].map((value) => <option value={value} key={value}>{t(`builder.${value}`)}</option>)}</select></div>
          <div><label htmlFor="chart-type" className={label}>{t('builder.chartType')}</label><select id="chart-type" value={form.chart_type} onChange={(e) => update('chart_type', e.target.value)} className={input}>{['bar', 'line', 'area', 'pie'].map((value) => <option value={value} key={value}>{t(`builder.${value}`)}</option>)}</select></div>
          <div><label htmlFor="chart-color" className={label}>{t('builder.color')}</label><select id="chart-color" value={form.color} onChange={(e) => update('color', e.target.value)} className={input}>{['indigo', 'teal', 'amber', 'rose'].map((value) => <option value={value} key={value}>{t(`builder.${value}`)}</option>)}</select></div>
          <div><label htmlFor="chart-size" className={label}>{t('builder.size')}</label><select id="chart-size" value={form.size} onChange={(e) => update('size', e.target.value)} className={input}>{['half', 'full'].map((value) => <option value={value} key={value}>{t(`builder.${value}`)}</option>)}</select></div>
          {form.source_table === 'dashboard_metrics' && (
            <div><label htmlFor="chart-filter" className={label}>{t('builder.localFilter')}</label><select id="chart-filter" value={form.filter_category} onChange={(e) => update('filter_category', e.target.value)} className={input}><option value="All">{t('builder.noFilter')}</option>{METRIC_CATEGORIES.map((value) => <option value={value} key={value}>{t(`category.${value}`)}</option>)}</select></div>
          )}
        </div>
        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-5 dark:border-slate-800">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200">{t('form.cancel')}</button>
          <button type="submit" disabled={saving || !form.source_table || !form.x_field || !form.y_field} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"><Plus className="h-4 w-4" />{saving ? t('common.loading') : t(initialData ? 'builder.saveChanges' : 'builder.saveChart')}</button>
        </div>
      </form>
    </div>
  </div>;
}
