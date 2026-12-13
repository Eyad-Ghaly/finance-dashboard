import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const TABLE_NAME = 'T Item I';
const PAGE_SIZE = 1000;
const CACHE_TTL_MS = 120_000;

let rawInventoryCache = null;
let rawInventoryCachedAt = 0;
let rawInventoryUserId = null;
let inFlightInventoryPromise = null;

function canonKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[\s_\-#/()]+/g, '');
}

function findColumn(keys, candidates) {
  if (!Array.isArray(keys) || keys.length === 0) return null;
  const lowerMap = new Map(keys.map((k) => [k.toLowerCase(), k]));
  const canonMap = new Map(keys.map((k) => [canonKey(k), k]));

  for (const candidate of candidates) {
    if (keys.includes(candidate)) return candidate;
  }
  for (const candidate of candidates) {
    const matched = lowerMap.get(candidate.toLowerCase());
    if (matched) return matched;
  }
  for (const candidate of candidates) {
    const matched = canonMap.get(canonKey(candidate));
    if (matched) return matched;
  }
  return null;
}

function parseNumber(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val).replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function extractIsoDate(val) {
  if (val === null || val === undefined || val === '') return '';
  const str = String(val).trim();
  if (!str) return '';
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
}

// Exact DAX DATEDIFF(startDate, endDate, MONTH) semantics (month boundary crossings)
function daxDateDiffMonths(startIso, endYear, endMonth1Based) {
  if (!startIso) return 0;
  const [y, m] = startIso.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return 0;
  return (endYear - y) * 12 + (endMonth1Based - m);
}

function detectInventoryCols(keys) {
  return {
    itemName: findColumn(keys, ['Item Name', 'item_name', 'item-name', 'Item', 'name']),
    date: findColumn(keys, ['date', 'Date', 'transaction_date', 'Transaction Date']),
    transaction: findColumn(keys, ['transaction', 'Transaction', 'type', 'Type']),
    quantity: findColumn(keys, ['Quantity', 'quantity', 'qty', 'Qty']),
    sku: findColumn(keys, ['SKU', 'sku', 'item_id', 'Item ID']),
  };
}

async function loadRawInventory(userId, forceRefresh = false) {
  if (
    !forceRefresh &&
    rawInventoryCache &&
    rawInventoryUserId === userId &&
    Date.now() - rawInventoryCachedAt < CACHE_TTL_MS
  ) {
    return rawInventoryCache;
  }

  if (!forceRefresh && inFlightInventoryPromise && rawInventoryUserId === userId) {
    return inFlightInventoryPromise;
  }

  rawInventoryUserId = userId;
  inFlightInventoryPromise = (async () => {
    const probe = await supabase.from(TABLE_NAME).select('*').limit(1);
    if (probe.error) throw probe.error;
    if (!probe.data || probe.data.length === 0) {
      const empty = { rows: [], cols: detectInventoryCols([]) };
      rawInventoryCache = empty;
      rawInventoryCachedAt = Date.now();
      return empty;
    }

    const keys = Object.keys(probe.data[0]);
    const cols = detectInventoryCols(keys);
    const selectedCols = Array.from(new Set(Object.values(cols).filter(Boolean)));
    const selectClause =
      selectedCols.length > 0 ? selectedCols.map((c) => `"${c}"`).join(',') : '*';

    const rows = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase
        .from(TABLE_NAME)
        .select(selectClause)
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      const batch = data || [];
      rows.push(...batch);
      if (batch.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    const result = { rows, cols };
    rawInventoryCache = result;
    rawInventoryCachedAt = Date.now();
    return result;
  })().finally(() => {
    inFlightInventoryPromise = null;
  });

  return inFlightInventoryPromise;
}

/**
 * Computes the exact Power BI DAX calculated column `Down status` on `'T Item I'`:
 * - Item-level metrics evaluated across ALL('T Item I')
 * - Row-level classification into:
 *   "Dead Stock" | "Total In" | "High-demand" | "Normal" | "Slow-moving"
 */
function classifyInventoryRows(rawRows, cols) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];

  const now = new Date();
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth() + 1;

  // Normalize rows first
  const normalized = rawRows.map((row, idx) => {
    const itemName = String(
      cols.itemName ? row?.[cols.itemName] ?? '' : ''
    ).trim();
    const date = cols.date ? extractIsoDate(row?.[cols.date]) : '';
    const txRaw = String(
      cols.transaction ? row?.[cols.transaction] ?? '' : ''
    ).trim();
    const transaction = txRaw.toLowerCase();
    const quantity = parseNumber(cols.quantity ? row?.[cols.quantity] : 0);
    const sku = String(cols.sku ? row?.[cols.sku] ?? '' : '').trim();

    return {
      rowKey: `${itemName || 'row'}-${date}-${transaction}-${idx}`,
      itemName,
      sku,
      date,
      transaction,
      transactionRaw: txRaw,
      quantity,
    };
  });

  // Pass 1: Aggregate item-level stats across ALL('T Item I')
  const itemStatsMap = new Map();
  for (const r of normalized) {
    let stats = itemStatsMap.get(r.itemName);
    if (!stats) {
      stats = {
        lastInDate: '',
        firstTransactionDate: '',
        totalIn: 0,
        totalOut: 0,
        outFrequency: 0,
        outDates: [],
      };
      itemStatsMap.set(r.itemName, stats);
    }

    if (r.date) {
      if (!stats.firstTransactionDate || r.date < stats.firstTransactionDate) {
        stats.firstTransactionDate = r.date;
      }
    }

    if (r.transaction === 'in') {
      stats.totalIn += r.quantity;
      if (r.date && (!stats.lastInDate || r.date > stats.lastInDate)) {
        stats.lastInDate = r.date;
      }
    } else if (r.transaction === 'out') {
      stats.totalOut += r.quantity;
      stats.outFrequency += 1;
      if (r.date) stats.outDates.push(r.date);
    }
  }

  // Finalize derived item-level factors
  for (const stats of itemStatsMap.values()) {
    let hasOutAfterLastIn = 0;
    if (stats.lastInDate) {
      for (const outDate of stats.outDates) {
        if (outDate > stats.lastInDate) hasOutAfterLastIn += 1;
      }
    }
    stats.hasOutAfterLastIn = hasOutAfterLastIn;
    stats.monthsDiff = stats.lastInDate
      ? daxDateDiffMonths(stats.lastInDate, todayYear, todayMonth)
      : 0;
    stats.outToInRatio =
      stats.totalIn !== 0 ? stats.totalOut / stats.totalIn : 0;
    stats.activeMonths = stats.firstTransactionDate
      ? Math.max(
          daxDateDiffMonths(stats.firstTransactionDate, todayYear, todayMonth),
          1
        )
      : 1;
    stats.velocity =
      stats.activeMonths !== 0 ? stats.totalOut / stats.activeMonths : 0;
  }

  // Pass 2: Assign exact `Down status` per row
  return normalized.map((r) => {
    const stats = itemStatsMap.get(r.itemName);
    let downStatus = 'Slow-moving';

    if (
      r.transaction === 'in' &&
      stats.lastInDate &&
      r.date === stats.lastInDate &&
      stats.hasOutAfterLastIn === 0 &&
      stats.monthsDiff >= 6
    ) {
      downStatus = 'Dead Stock';
    } else if (r.transaction === 'in') {
      downStatus = 'Total In';
    } else if (stats.outToInRatio >= 0.8 && stats.velocity >= 10) {
      downStatus = 'High-demand';
    } else if (stats.outToInRatio >= 0.4 || stats.velocity >= 5) {
      downStatus = 'Normal';
    } else {
      downStatus = 'Slow-moving';
    }

    return {
      ...r,
      downStatus,
      totalIn: stats.totalIn,
      totalOut: stats.totalOut,
      outToInRatio: stats.outToInRatio,
      velocity: stats.velocity,
      outFrequency: stats.outFrequency,
      monthsSinceLastIn: stats.monthsDiff,
    };
  });
}

export function useInventoryData({
  dateFrom = '',
  dateTo = '',
  downStatuses = [],
} = {}) {
  const { user, isDemoMode } = useAuth();
  const userId = user?.id ?? null;
  const [rawData, setRawData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const reqIdRef = useRef(0);

  const fetchInventory = useCallback(
    async (forceRefresh = false) => {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError(null);

      if (!isSupabaseConfigured || !supabase || isDemoMode || !userId) {
        setRawData(null);
        setLoading(false);
        return;
      }

      try {
        const result = await loadRawInventory(userId, forceRefresh);
        if (reqId !== reqIdRef.current) return;
        setRawData(result);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setError(err?.message || 'Unable to load Inventory data from T Item I.');
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [isDemoMode, userId]
  );

  useEffect(() => {
    fetchInventory(false);
  }, [fetchInventory]);

  const classifiedRows = useMemo(() => {
    if (!rawData) return [];
    return classifyInventoryRows(rawData.rows, rawData.cols);
  }, [rawData]);

  // Date-filtered rows (used to compute live status counts for the Down Status dropdown)
  const dateFilteredRows = useMemo(() => {
    if (!dateFrom && !dateTo) return classifiedRows;
    return classifiedRows.filter((row) => {
      if (!row.date) return false;
      if (dateFrom && row.date < dateFrom) return false;
      if (dateTo && row.date > dateTo) return false;
      return true;
    });
  }, [classifiedRows, dateFrom, dateTo]);

  const statusCounts = useMemo(() => {
    const counts = {
      'Dead Stock': 0,
      'High-demand': 0,
      Normal: 0,
      'Slow-moving': 0,
      'Total In': 0,
    };
    for (const row of dateFilteredRows) {
      if (row.downStatus in counts) {
        counts[row.downStatus] += 1;
      }
    }
    return counts;
  }, [dateFilteredRows]);

  const filteredRows = useMemo(() => {
    if (!downStatuses || downStatuses.length === 0) return dateFilteredRows;
    const selectedSet = new Set(downStatuses);
    return dateFilteredRows.filter((row) => selectedSet.has(row.downStatus));
  }, [dateFilteredRows, downStatuses]);

  const refetch = useCallback(() => fetchInventory(true), [fetchInventory]);

  return {
    rows: filteredRows,
    totalCount: classifiedRows.length,
    statusCounts,
    loading,
    error,
    refetch,
  };
}
