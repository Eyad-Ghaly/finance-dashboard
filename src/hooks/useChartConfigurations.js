import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured, supabase, supabaseAnonKey, supabaseUrl } from '../lib/supabase';

export const CHART_FIELDS = {
  month: { kind: 'dimension', label: 'table.month' },
  category: { kind: 'dimension', label: 'table.category' },
  channel: { kind: 'dimension', label: 'table.channel' },
  revenue: { kind: 'measure', label: 'table.revenue' },
  expenses: { kind: 'measure', label: 'table.expenses' },
  orders: { kind: 'measure', label: 'table.orders' },
  active_users: { kind: 'measure', label: 'table.activeUsers' },
  conversion_rate: { kind: 'measure', label: 'table.convRate' },
};

const PREVIEW_SOURCES = {
  dashboard_metrics: Object.entries(CHART_FIELDS).map(([name, def]) => ({
    name,
    type: def.kind === 'measure' ? 'numeric' : 'text',
    isNumeric: def.kind === 'measure',
    labelKey: def.label,
  })),
};

const STORAGE_KEY = 'metricgrid_preview_charts';
const CHART_TYPES = ['bar', 'line', 'area', 'pie'];
const AGGREGATIONS = ['sum', 'avg', 'count'];
const COLORS = ['indigo', 'teal', 'amber', 'rose'];
const EXCLUDED_TABLES = new Set(['profiles', 'dashboard_charts']);
const NUMERIC_TYPES = new Set([
  'smallint', 'integer', 'bigint', 'decimal', 'numeric', 'real', 'double precision',
  'number', 'int2', 'int4', 'int8', 'float4', 'float8',
]);

function isNumericType(dataType) {
  const normalized = String(dataType || '').toLowerCase();
  return NUMERIC_TYPES.has(normalized) || normalized.includes('int') || normalized.includes('num') || normalized.includes('dec');
}

function groupRowsIntoSources(rows) {
  const grouped = {};
  for (const row of rows) {
    const tableName = row?.table_name;
    const columnName = row?.column_name;
    if (!tableName || !columnName || EXCLUDED_TABLES.has(tableName)) continue;
    if (!grouped[tableName]) grouped[tableName] = [];
    grouped[tableName].push({
      name: columnName,
      type: row.data_type || 'text',
      isNumeric: isNumericType(row.data_type),
      labelKey: tableName === 'dashboard_metrics' ? CHART_FIELDS[columnName]?.label : undefined,
    });
  }
  return Object.fromEntries(
    Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b))
  );
}

async function fetchSourcesViaOpenApi() {
  if (!supabaseUrl || !supabaseAnonKey || !supabase) return null;
  const { data: { session } } = await supabase.auth.getSession();
  const headers = {
    apikey: supabaseAnonKey,
    Accept: 'application/openapi+json',
  };
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  const response = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/rest/v1/`, { headers });
  if (!response.ok) return null;
  const spec = await response.json();
  const schemas = spec?.definitions || spec?.components?.schemas || {};
  const rows = [];
  for (const [tableName, schema] of Object.entries(schemas)) {
    if (EXCLUDED_TABLES.has(tableName)) continue;
    const props = schema?.properties || {};
    for (const [colName, colDef] of Object.entries(props)) {
      rows.push({
        table_name: tableName,
        column_name: colName,
        data_type: colDef?.format || colDef?.type || 'text',
      });
    }
  }
  return groupRowsIntoSources(rows);
}

function readPreview() {
  try {
    const rows = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function writePreview(rows) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(rows)); } catch { /* storage unavailable */ }
}

export function useChartConfigurations() {
  const { user, isAdmin, isDemoMode } = useAuth();
  const preview = !isSupabaseConfigured || isDemoMode;
  const [charts, setCharts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [sources, setSources] = useState(PREVIEW_SOURCES);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [sourcesError, setSourcesError] = useState(null);

  const refetchSources = useCallback(async () => {
    if (preview) {
      setSources(PREVIEW_SOURCES);
      setSourcesError(null);
      setSourcesLoading(false);
      return;
    }
    if (!user) {
      setSources({});
      setSourcesLoading(false);
      return;
    }

    setSourcesLoading(true);
    setSourcesError(null);
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_chart_sources');
      if (!rpcError && Array.isArray(rpcData)) {
        setSources(groupRowsIntoSources(rpcData));
        return;
      }

      const openApiSources = await fetchSourcesViaOpenApi();
      if (openApiSources && Object.keys(openApiSources).length > 0) {
        setSources(openApiSources);
        return;
      }

      throw rpcError || new Error('Unable to load Supabase tables.');
    } catch (err) {
      setSourcesError(err?.message || 'Unable to load Supabase tables.');
      setSources({});
    } finally {
      setSourcesLoading(false);
    }
  }, [user?.id, preview]);

  const refetch = useCallback(async () => {
    if (!user) { setCharts([]); setLoading(false); return; }
    setLoading(true);
    setError(null);
    if (preview) {
      setCharts(readPreview());
      setLoading(false);
      return;
    }
    const { data, error: queryError } = await supabase
      .from('dashboard_charts').select('*').order('created_at', { ascending: true });
    if (queryError) setError(queryError.message);
    else setCharts(data || []);
    setLoading(false);
  }, [user?.id, preview]);

  useEffect(() => {
    refetch();
    refetchSources();
  }, [refetch, refetchSources]);

  function validate(payload) {
    const sourceTable = String(payload.source_table || '').trim();
    const xField = String(payload.x_field || '').trim();
    const yField = String(payload.y_field || '').trim();
    const tableColumns = sources[sourceTable];

    if (!sourceTable || !xField || !yField ||
      (Array.isArray(tableColumns) && tableColumns.length > 0 && (
        !tableColumns.some((col) => col.name === xField) ||
        !tableColumns.some((col) => col.name === yField)
      )) ||
      !CHART_TYPES.includes(payload.chart_type) || !AGGREGATIONS.includes(payload.aggregation) ||
      !COLORS.includes(payload.color) || !['half', 'full'].includes(payload.size)) {
      throw new Error('Invalid chart configuration.');
    }

    const filterCategory = sourceTable === 'dashboard_metrics' &&
      ['All', 'SaaS', 'Enterprise', 'Services', 'Add-ons'].includes(payload.filter_category)
      ? payload.filter_category
      : 'All';

    return {
      title: (payload.title || '').trim().slice(0, 100),
      source_table: sourceTable,
      x_field: xField,
      y_field: yField,
      aggregation: payload.aggregation,
      chart_type: payload.chart_type,
      color: payload.color,
      size: payload.size,
      filter_category: filterCategory,
    };
  }

  async function mutate(action, id, payload) {
    if (!isAdmin) return { error: { message: 'Admin access required.' } };
    setSaving(true);
    setError(null);
    try {
      const record = action === 'delete' ? null : validate(payload);
      if (preview) {
        let next;
        if (action === 'create') next = [...charts, { ...record, id: crypto.randomUUID(), created_at: new Date().toISOString() }];
        else if (action === 'update') next = charts.map((chart) => chart.id === id ? { ...chart, ...record } : chart);
        else next = charts.filter((chart) => chart.id !== id);
        writePreview(next);
        setCharts(next);
        return { error: null };
      }

      let query;
      if (action === 'create') query = supabase.from('dashboard_charts').insert({ ...record, created_by: user.id }).select().single();
      else if (action === 'update') query = supabase.from('dashboard_charts').update(record).eq('id', id).select().single();
      else query = supabase.from('dashboard_charts').delete().eq('id', id).select().single();
      const { data, error: mutationError } = await query;
      if (mutationError) throw mutationError;
      if (action === 'create') setCharts((prev) => [...prev, data]);
      else if (action === 'update') setCharts((prev) => prev.map((chart) => chart.id === id ? data : chart));
      else setCharts((prev) => prev.filter((chart) => chart.id !== id));
      return { error: null };
    } catch (err) {
      const message = err?.message || 'Could not save chart.';
      setError(message);
      return { error: { message } };
    } finally {
      setSaving(false);
    }
  }

  return {
    charts, loading, saving, error, refetch,
    sources, sourcesLoading, sourcesError, refetchSources,
    createChart: (payload) => mutate('create', null, payload),
    updateChart: (id, payload) => mutate('update', id, payload),
    deleteChart: (id) => mutate('delete', id),
  };
}
