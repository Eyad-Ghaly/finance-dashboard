import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const TRANSACTIONS_TABLE = 'T Item I';
const ITEMS_TABLE = 'items';
const TOTAL_BILLS_TABLE = 'total bills';
const INVOICES_TABLE = 'invoices';
const JOURNAL_TABLE = 'journal_report (2)';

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
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const dmyMatch = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmyMatch) {
    const a = Number(dmyMatch[1]);
    const b = Number(dmyMatch[2]);
    const y = dmyMatch[3];
    // If first part > 12 it is definitely DD/MM/YYYY; otherwise assume MM/DD/YYYY or DD/MM/YYYY consistently
    const day = a > 12 ? a : b > 12 ? b : a;
    const month = a > 12 ? b : b > 12 ? a : b;
    return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
}

function matchesDateRange(isoDate, dateFrom, dateTo) {
  if (!dateFrom && !dateTo) return true;
  if (!isoDate) return false;
  if (dateFrom && isoDate < dateFrom) return false;
  if (dateTo && isoDate > dateTo) return false;
  return true;
}

function normalizeText(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeId(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

// Exact DAX DATEDIFF(startDate, endDate, MONTH) semantics (month boundary crossings)
function daxDateDiffMonths(startIso, endYear, endMonth1Based) {
  if (!startIso) return 0;
  const [y, m] = startIso.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return 0;
  return (endYear - y) * 12 + (endMonth1Based - m);
}

function findColumnFuzzy(keys, candidates, pattern, exclude = new Set()) {
  const exact = findColumn(keys, candidates);
  if (exact && !exclude.has(exact)) return exact;
  if (!pattern || !Array.isArray(keys)) return null;
  return keys.find((k) => !exclude.has(k) && pattern.test(String(k))) || null;
}

function detectTransactionCols(keys) {
  const used = new Set();
  const track = (col) => {
    if (col) used.add(col);
    return col;
  };

  const itemName = track(
    findColumn(keys, ['Item Name', 'item_name', 'item-name', 'Item', 'name'])
  );
  const itemId = track(findColumn(keys, ['Item ID', 'item_id', 'item-id']));
  const date = track(
    findColumnFuzzy(
      keys,
      [
        'Date',
        'date',
        'transaction_date',
        'Transaction Date',
        'Invoice Date',
        'invoice_date',
        'Bill Date',
        'bill_date',
      ],
      /\bdate\b/i,
      used
    )
  );
  const transaction = track(
    findColumnFuzzy(
      keys,
      [
        'transaction',
        'Transaction',
        'Transaction Type',
        'transaction_type',
        'type',
        'Type',
      ],
      /transact|movement|in.?out/i,
      used
    )
  );
  const quantity = track(
    findColumnFuzzy(
      keys,
      [
        'Quantity',
        'quantity',
        'qty',
        'Qty',
        'Item Quantity',
        'item_quantity',
        'Quantity Sold',
      ],
      /quant|qty/i,
      used
    )
  );
  const itemPrice = track(
    findColumnFuzzy(
      keys,
      [
        'Item Price',
        'item_price',
        'item-price',
        'Unit Price',
        'unit_price',
        'Price',
        'price',
        'Rate',
        'rate',
      ],
      /price|rate/i,
      used
    )
  );
  const totalWithEgp = track(
    findColumnFuzzy(
      keys,
      [
        'total with EGP',
        'Total with EGP',
        'total_with_egp',
        'total-with-egp',
        'total with egp',
        'total_egp',
        'Total EGP',
        'Total (EGP)',
        'Item Total',
        'item_total',
        'Total Amount',
        'Total',
      ],
      /egp|total/i,
      used
    )
  );
  const sku = track(findColumn(keys, ['SKU', 'sku']));

  return {
    itemName,
    itemId,
    date,
    transaction,
    quantity,
    itemPrice,
    totalWithEgp,
    sku,
  };
}

function detectItemsCols(keys) {
  return {
    itemName: findColumn(keys, ['item_name', 'item-name', 'Item Name', 'item name', 'name', 'Name']),
    itemId: findColumn(keys, ['item_id', 'Item ID', 'item-id', 'id', 'ID']),
    sku: findColumn(keys, ['sku', 'SKU']),
    availableStock: findColumn(keys, [
      'actual_available_stock',
      'actual-available-stock',
      'Actual Available Stock',
      'available_stock',
      'available-stock',
      'Available Stock',
      'stock_on_hand',
    ]),
  };
}

function detectTotalBillsCols(keys) {
  return {
    ppayment: findColumn(keys, [
      'ppayment',
      'Ppayment',
      'p_payment',
      'payment',
      'total',
      'Total',
    ]),
    vendorName: findColumn(keys, [
      'vendor_name',
      'vendor-name',
      'Vendor Name',
      'vendor name',
      'vendor',
      'Vendor',
    ]),
    accountType: findColumn(keys, [
      'account type',
      'account_type',
      'Account Type',
      'accounttype',
    ]),
    date: findColumn(keys, ['date', 'Date', 'bill_date', 'Bill Date', 'created_time']),
  };
}

function detectInvoiceNumberCols(keys) {
  return {
    number: findColumn(keys, [
      'invoice_number',
      'invoice-number',
      'Invoice Number',
      'Invoice#',
      'invoice_no',
    ]),
    date: findColumn(keys, ['date', 'Date', 'invoice_date', 'Invoice Date', 'created_time']),
  };
}

function detectJournalCols(keys) {
  return {
    credit: findColumn(keys, ['credit', 'Credit', 'credit_amount']),
    invNumber: findColumn(keys, [
      'inv-numbr',
      'inv_numbr',
      'inv-number',
      'inv_number',
      'inv numbr',
      'invoice_number',
      'Invoice Number',
    ]),
    date: findColumn(keys, [
      'Journal Date',
      'journal_date',
      'Date',
      'date',
      'entry_date',
      'transaction_date',
    ]),
  };
}

async function fetchTableWithSchema(tableName, detectCols, applyFilter) {
  const probe = await supabase.from(tableName).select('*').limit(1);
  if (probe.error) throw probe.error;
  if (!probe.data || probe.data.length === 0) {
    return { rows: [], cols: detectCols([]) };
  }

  const keys = Object.keys(probe.data[0]);
  const cols = detectCols(keys);
  const selectedCols = Array.from(new Set(Object.values(cols).filter(Boolean)));
  const selectClause =
    selectedCols.length > 0 ? selectedCols.map((c) => `"${c}"`).join(',') : '*';

  const rows = [];
  let from = 0;
  while (true) {
    let query = supabase.from(tableName).select(selectClause);
    if (applyFilter) {
      const next = applyFilter(query, cols);
      if (next === null) return { rows: [], cols };
      query = next;
    }
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return { rows, cols };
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
  inFlightInventoryPromise = Promise.allSettled([
    fetchTableWithSchema(TRANSACTIONS_TABLE, detectTransactionCols),
    fetchTableWithSchema(ITEMS_TABLE, detectItemsCols),
    fetchTableWithSchema(TOTAL_BILLS_TABLE, detectTotalBillsCols),
    fetchTableWithSchema(INVOICES_TABLE, detectInvoiceNumberCols),
    fetchTableWithSchema(
      JOURNAL_TABLE,
      detectJournalCols,
      (q, cols) => (cols.invNumber ? q.ilike(cols.invNumber, '%inventory%') : null)
    ),
  ])
    .then((settled) => {
      const unwrap = (idx) => {
        const res = settled[idx];
        if (res.status === 'fulfilled') return { data: res.value, error: null };
        return {
          data: { rows: [], cols: {} },
          error: res.reason?.message || 'Unable to load table.',
        };
      };

      const txTable = unwrap(0);
      const itemsTable = unwrap(1);
      const totalBillsTable = unwrap(2);
      const invoicesTable = unwrap(3);
      const journalTable = unwrap(4);

      const errors = [txTable, itemsTable, totalBillsTable, invoicesTable, journalTable]
        .map((r) => r.error)
        .filter(Boolean);
      const totalLoadedRows =
        txTable.data.rows.length +
        itemsTable.data.rows.length +
        totalBillsTable.data.rows.length +
        invoicesTable.data.rows.length;

      let error = errors.length > 0 ? errors[0] : null;
      if (!error && totalLoadedRows === 0) {
        error =
          'No rows returned from Supabase tables (T Item I, items, total bills, invoices). Check Row Level Security (RLS) SELECT policies — run supabase_rls_policies.sql in Supabase SQL Editor.';
      }

      const result = {
        transactions: txTable.data,
        items: itemsTable.data,
        totalBills: totalBillsTable.data,
        invoices: invoicesTable.data,
        journalReport: journalTable.data,
        transactionsError: txTable.error,
        error,
      };

      // Only cache when we got rows AND `T Item I` isn't silently blocked (0 rows)
      if (!error && totalLoadedRows > 0 && txTable.data.rows.length > 0) {
        rawInventoryCache = result;
        rawInventoryCachedAt = Date.now();
      }
      return result;
    })
    .finally(() => {
      inFlightInventoryPromise = null;
    });

  return inFlightInventoryPromise;
}

const VENDOR_ACCOUNT_TYPES = new Set(['cost_of_goods_sold', 'stock']);

/**
 * Normalizes `T Item I`, `items`, `total bills`, `invoices`, and `journal_report (2)`
 * and computes exact DAX `Down status` and `Vendor Category` classifications.
 */
function buildInventoryDataset(rawData) {
  if (!rawData) {
    return {
      classifiedRows: [],
      transactionOptions: [],
      itemNameOptions: [],
      allItemsStock: [],
      billFacts: [],
      inventoryInvoices: [],
      journalFacts: [],
    };
  }

  const { transactions, items, totalBills, invoices, journalReport } = rawData;

  // 1. Items lookup maps (`items` -> `item_name`, `actual_available_stock`)
  const itemById = new Map();
  const itemByNormName = new Map();
  const itemNameSet = new Set();
  const itemsStockMap = new Map();

  for (const row of items?.rows || []) {
    const name = String(
      items.cols?.itemName ? row?.[items.cols.itemName] ?? '' : ''
    ).trim();
    const id = normalizeId(items.cols?.itemId ? row?.[items.cols.itemId] : '');
    const stockVal = parseNumber(
      items.cols?.availableStock ? row?.[items.cols.availableStock] : 0
    );
    const hasStock = Boolean(items.cols?.availableStock);

    if (name) {
      itemNameSet.add(name);
      const normName = normalizeText(name);
      if (!itemByNormName.has(normName)) {
        itemByNormName.set(normName, name);
      }
      const canonical = itemByNormName.get(normName);
      let entry = itemsStockMap.get(canonical);
      if (!entry) {
        entry = {
          itemName: canonical,
          normName,
          availableStock: 0,
          hasStock,
        };
        itemsStockMap.set(canonical, entry);
      }
      entry.availableStock += stockVal;
      entry.hasStock = entry.hasStock || hasStock;
    }
    if (id && name) {
      itemById.set(id, itemByNormName.get(normalizeText(name)) || name);
    }
  }

  const allItemsStock = Array.from(itemsStockMap.values());

  const resolveItemName = (rawId, rawName) => {
    const id = normalizeId(rawId);
    if (id && itemById.has(id)) return itemById.get(id);
    const cleaned = String(rawName || '').trim();
    if (cleaned) {
      const canonical = itemByNormName.get(normalizeText(cleaned));
      if (canonical) return canonical;
      if (itemById.has(cleaned)) return itemById.get(cleaned);
      return cleaned;
    }
    return '';
  };

  // 2. Transactions (`T Item I`) + exact DAX `Down status`
  const rawRows = transactions?.rows || [];
  const cols = transactions?.cols || {};

  const now = new Date();
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth() + 1;

  const txDisplayMap = new Map();

  const normalized = rawRows.map((row, idx) => {
    const rawItemName = String(
      cols.itemName ? row?.[cols.itemName] ?? '' : ''
    ).trim();
    const rawItemId = cols.itemId ? row?.[cols.itemId] : '';
    const itemName = resolveItemName(rawItemId, rawItemName);
    if (itemName) itemNameSet.add(itemName);

    const date = cols.date ? extractIsoDate(row?.[cols.date]) : '';
    const txRaw = String(
      cols.transaction ? row?.[cols.transaction] ?? '' : ''
    ).trim();
    const transaction = txRaw.toLowerCase();
    if (transaction && !txDisplayMap.has(transaction)) {
      txDisplayMap.set(transaction, txRaw);
    }

    const quantity = parseNumber(cols.quantity ? row?.[cols.quantity] : 0);
    const itemPrice = parseNumber(cols.itemPrice ? row?.[cols.itemPrice] : 0);
    const totalWithEgp = parseNumber(
      cols.totalWithEgp ? row?.[cols.totalWithEgp] : 0
    );
    const sku = String(cols.sku ? row?.[cols.sku] ?? '' : '').trim();

    return {
      rowKey: `${itemName || 'row'}-${date}-${transaction}-${idx}`,
      itemName,
      rawItemName: rawItemName || itemName,
      sku,
      date,
      transaction,
      transactionRaw: txRaw,
      quantity,
      itemPrice,
      hasItemPrice: Boolean(cols.itemPrice),
      totalWithEgp,
      hasTotalWithEgp: Boolean(cols.totalWithEgp),
    };
  });

  // Pass 1: Aggregate item-level stats across ALL('T Item I')
  const itemStatsMap = new Map();
  for (const r of normalized) {
    const groupKey = r.rawItemName || r.itemName;
    let stats = itemStatsMap.get(groupKey);
    if (!stats) {
      stats = {
        lastInDate: '',
        firstTransactionDate: '',
        totalIn: 0,
        totalOut: 0,
        outFrequency: 0,
        outDates: [],
      };
      itemStatsMap.set(groupKey, stats);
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
  const classifiedRows = normalized.map((r) => {
    const stats = itemStatsMap.get(r.rawItemName || r.itemName);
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

  // 3. Total Bills (`total bills`) -> Total Inventory with tax + Vendor Category donut chart
  const billCols = totalBills?.cols || {};
  const billFacts = (totalBills?.rows || []).map((row) => {
    const ppayment = parseNumber(billCols.ppayment ? row?.[billCols.ppayment] : 0);
    const vendorRaw = String(
      billCols.vendorName ? row?.[billCols.vendorName] ?? '' : ''
    ).trim();
    const vendorNorm = normalizeText(vendorRaw);
    const accountType = normalizeText(
      billCols.accountType ? row?.[billCols.accountType] : ''
    );
    const date = billCols.date ? extractIsoDate(row?.[billCols.date]) : '';

    // Exact DAX Vendor Category:
    // Schneider Electric if vendor_name = "Schneider Electric" && account type IN {"cost_of_goods_sold", "stock"}
    // Non Schneider if NOT ISBLANK(vendor_name) && account type IN {"cost_of_goods_sold", "stock"}
    // Otherwise BLANK() (null)
    let vendorCategory = null;
    if (VENDOR_ACCOUNT_TYPES.has(accountType)) {
      if (vendorNorm === 'schneider electric') {
        vendorCategory = 'Schneider Electric';
      } else if (vendorRaw) {
        vendorCategory = 'Non Schneider';
      }
    }

    return {
      ppayment,
      vendorName: vendorRaw,
      accountType,
      vendorCategory,
      date,
      hasDateCol: Boolean(billCols.date),
    };
  });

  // 4. Invoices containing "INVENTORY" (`invoices` -> `invoice_number`)
  const invCols = invoices?.cols || {};
  const inventoryInvoices = [];
  for (const row of invoices?.rows || []) {
    const invNum = normalizeText(invCols.number ? row?.[invCols.number] : '');
    if (!invNum || !invNum.includes('inventory')) continue;
    const date = invCols.date ? extractIsoDate(row?.[invCols.date]) : '';
    inventoryInvoices.push({
      invNum,
      date,
      hasDateCol: Boolean(invCols.date),
    });
  }

  // 5. Journal Report (`journal_report (2)` -> `credit` where `inv-numbr` contains "inventory")
  const jrCols = journalReport?.cols || {};
  const journalFacts = [];
  for (const row of journalReport?.rows || []) {
    const invNum = normalizeText(jrCols.invNumber ? row?.[jrCols.invNumber] : '');
    if (!invNum || !invNum.includes('inventory')) continue;
    const credit = parseNumber(jrCols.credit ? row?.[jrCols.credit] : 0);
    const date = jrCols.date ? extractIsoDate(row?.[jrCols.date]) : '';
    journalFacts.push({
      invNum,
      credit,
      date,
      hasDateCol: Boolean(jrCols.date),
    });
  }

  const transactionOptions = Array.from(txDisplayMap.entries())
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.value.localeCompare(b.value));

  const itemNameOptions = Array.from(itemNameSet).sort((a, b) =>
    a.localeCompare(b)
  );

  return {
    classifiedRows,
    transactionOptions,
    itemNameOptions,
    allItemsStock,
    billFacts,
    inventoryInvoices,
    journalFacts,
  };
}

export function useInventoryData({
  dateFrom = '',
  dateTo = '',
  downStatuses = [],
  transaction = 'All',
  itemName = 'All',
  selectedVendorCategory = null,
  selectedItem = null,
  selectedItemSource = null,
  selectedDownStatus = null,
  selectedDownStatusSource = null,
  selectedTransaction = null,
  selectedTransactionSource = null,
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
        setError(result.error);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setError(err?.message || 'Unable to load Inventory data from Supabase.');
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

  const {
    classifiedRows,
    transactionOptions,
    itemNameOptions,
    allItemsStock,
    billFacts,
    inventoryInvoices,
    journalFacts,
  } = useMemo(() => buildInventoryDataset(rawData), [rawData]);

  // Filter `T Item I` by top-level Date, transaction, and item_name slicers
  // plus active cross-filters from other visuals (before Down Status, so statusCounts stay live)
  const baseFilteredRows = useMemo(() => {
    const txFilter = transaction !== 'All' ? transaction.toLowerCase() : null;
    const itemFilterNorm = itemName !== 'All' ? normalizeText(itemName) : null;
    const crossItemNorm = selectedItem ? normalizeText(selectedItem) : null;
    const crossTxNorm = selectedTransaction
      ? String(selectedTransaction).trim().toLowerCase()
      : null;

    return classifiedRows.filter((row) => {
      if (dateFrom || dateTo) {
        if (!row.date) return false;
        if (dateFrom && row.date < dateFrom) return false;
        if (dateTo && row.date > dateTo) return false;
      }
      if (txFilter && row.transaction !== txFilter) return false;
      if (crossTxNorm && row.transaction !== crossTxNorm) return false;
      if (itemFilterNorm && normalizeText(row.itemName) !== itemFilterNorm) {
        return false;
      }
      if (
        crossItemNorm &&
        normalizeText(row.itemName) !== crossItemNorm &&
        normalizeText(row.rawItemName) !== crossItemNorm
      ) {
        return false;
      }
      return true;
    });
  }, [
    classifiedRows,
    dateFrom,
    dateTo,
    transaction,
    itemName,
    selectedItem,
    selectedTransaction,
  ]);

  const statusCounts = useMemo(() => {
    const counts = {
      'Dead Stock': 0,
      'High-demand': 0,
      Normal: 0,
      'Slow-moving': 0,
      'Total In': 0,
    };
    for (const row of baseFilteredRows) {
      if (row.downStatus in counts) {
        counts[row.downStatus] += 1;
      }
    }
    return counts;
  }, [baseFilteredRows]);

  // Fully filtered rows (top slicers + all active cross-filters)
  const filteredRows = useMemo(() => {
    const hasTopStatuses = Array.isArray(downStatuses) && downStatuses.length > 0;
    const selectedSet = hasTopStatuses ? new Set(downStatuses) : null;
    const crossStatusNorm = selectedDownStatus
      ? normalizeText(selectedDownStatus)
      : null;

    if (!selectedSet && !crossStatusNorm) return baseFilteredRows;

    return baseFilteredRows.filter((row) => {
      if (selectedSet && !selectedSet.has(row.downStatus)) return false;
      if (crossStatusNorm && normalizeText(row.downStatus) !== crossStatusNorm) {
        return false;
      }
      return true;
    });
  }, [baseFilteredRows, downStatuses, selectedDownStatus]);

  // Rows displayed in `InventoryTransactionsTable`:
  // Preserve rows when the cross-filter originated from `txTable` itself so unselected rows dim in-place (Power BI highlighting)
  const txTableSourceRows = useMemo(() => {
    const txFilter = transaction !== 'All' ? transaction.toLowerCase() : null;
    const itemFilterNorm = itemName !== 'All' ? normalizeText(itemName) : null;
    const hasTopStatuses = Array.isArray(downStatuses) && downStatuses.length > 0;
    const topStatusSet = hasTopStatuses ? new Set(downStatuses) : null;

    const applyCrossItem =
      Boolean(selectedItem) && selectedItemSource !== 'txTable';
    const applyCrossTx =
      Boolean(selectedTransaction) && selectedTransactionSource !== 'txTable';
    const applyCrossStatus =
      Boolean(selectedDownStatus) && selectedDownStatusSource !== 'txTable';

    const crossItemNorm = applyCrossItem ? normalizeText(selectedItem) : null;
    const crossTxNorm = applyCrossTx
      ? String(selectedTransaction).trim().toLowerCase()
      : null;
    const crossStatusNorm = applyCrossStatus
      ? normalizeText(selectedDownStatus)
      : null;

    return classifiedRows.filter((row) => {
      if (dateFrom || dateTo) {
        if (!row.date) return false;
        if (dateFrom && row.date < dateFrom) return false;
        if (dateTo && row.date > dateTo) return false;
      }
      if (txFilter && row.transaction !== txFilter) return false;
      if (itemFilterNorm && normalizeText(row.itemName) !== itemFilterNorm) {
        return false;
      }
      if (topStatusSet && !topStatusSet.has(row.downStatus)) return false;

      if (
        crossItemNorm &&
        normalizeText(row.itemName) !== crossItemNorm &&
        normalizeText(row.rawItemName) !== crossItemNorm
      ) {
        return false;
      }
      if (crossTxNorm && row.transaction !== crossTxNorm) return false;
      if (crossStatusNorm && normalizeText(row.downStatus) !== crossStatusNorm) {
        return false;
      }
      return true;
    });
  }, [
    classifiedRows,
    dateFrom,
    dateTo,
    transaction,
    itemName,
    downStatuses,
    selectedItem,
    selectedItemSource,
    selectedTransaction,
    selectedTransactionSource,
    selectedDownStatus,
    selectedDownStatusSource,
  ]);

  // Grouped table rows for `T Item I` matching Power BI table visual:
  // Group by (Item Name, Date, transaction, Down status) -> Sum of Quantity, Sum of Item Price, Sum of total with EGP
  const inventoryTransactionsRows = useMemo(() => {
    const grouped = new Map();
    for (const r of txTableSourceRows) {
      const displayItem = r.rawItemName || r.itemName || '';
      const key = `${displayItem}|||${r.date}|||${r.transaction}|||${r.downStatus}`;
      let entry = grouped.get(key);
      if (!entry) {
        entry = {
          rowKey: key,
          itemName: displayItem,
          canonicalItemName: r.itemName || displayItem,
          date: r.date,
          quantity: 0,
          itemPrice: 0,
          hasItemPrice: r.hasItemPrice,
          totalWithEgp: 0,
          hasTotalWithEgp: r.hasTotalWithEgp,
          transaction: r.transaction,
          transactionRaw: r.transactionRaw || r.transaction,
          downStatus: r.downStatus,
        };
        grouped.set(key, entry);
      }
      entry.quantity += r.quantity;
      entry.itemPrice += r.itemPrice;
      entry.totalWithEgp += r.totalWithEgp;
    }

    return Array.from(grouped.values()).sort((a, b) => {
      const diffQty = b.quantity - a.quantity;
      if (Math.abs(diffQty) > 0.0001) return diffQty;
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return a.itemName.localeCompare(b.itemName);
    });
  }, [txTableSourceRows]);

  // Inventory Items Stock Table (`items`: `item_name`, `actual_available_stock`)
  // Cross-filtered by `itemName`, active `T Item I` filters (Date / transaction / Down Status),
  // and cross-filters from other visuals. Preserves all rows when `selectedItem` originated from `itemsTable`.
  const itemsStockRows = useMemo(() => {
    const itemFilterNorm = itemName !== 'All' ? normalizeText(itemName) : null;
    const applyCrossItem =
      Boolean(selectedItem) && selectedItemSource !== 'itemsTable';
    const crossItemNorm = applyCrossItem ? normalizeText(selectedItem) : null;
    const crossTxNorm = selectedTransaction
      ? String(selectedTransaction).trim().toLowerCase()
      : null;
    const crossStatusNorm = selectedDownStatus
      ? normalizeText(selectedDownStatus)
      : null;

    const hasTxFilters =
      Boolean(dateFrom) ||
      Boolean(dateTo) ||
      transaction !== 'All' ||
      (Array.isArray(downStatuses) && downStatuses.length > 0) ||
      Boolean(crossTxNorm) ||
      Boolean(crossStatusNorm);

    let allowedItemsNorm = null;
    if (hasTxFilters) {
      const txFilter = transaction !== 'All' ? transaction.toLowerCase() : null;
      const topStatusSet =
        Array.isArray(downStatuses) && downStatuses.length > 0
          ? new Set(downStatuses)
          : null;

      allowedItemsNorm = new Set();
      for (const r of classifiedRows) {
        if (dateFrom || dateTo) {
          if (!r.date) continue;
          if (dateFrom && r.date < dateFrom) continue;
          if (dateTo && r.date > dateTo) continue;
        }
        if (txFilter && r.transaction !== txFilter) continue;
        if (crossTxNorm && r.transaction !== crossTxNorm) continue;
        if (topStatusSet && !topStatusSet.has(r.downStatus)) continue;
        if (crossStatusNorm && normalizeText(r.downStatus) !== crossStatusNorm) {
          continue;
        }
        if (r.itemName) allowedItemsNorm.add(normalizeText(r.itemName));
        if (r.rawItemName) allowedItemsNorm.add(normalizeText(r.rawItemName));
      }
    }

    return allItemsStock.filter((item) => {
      if (itemFilterNorm && item.normName !== itemFilterNorm) return false;
      if (crossItemNorm && item.normName !== crossItemNorm) return false;
      if (allowedItemsNorm && !allowedItemsNorm.has(item.normName)) return false;
      return true;
    });
  }, [
    allItemsStock,
    classifiedRows,
    itemName,
    dateFrom,
    dateTo,
    transaction,
    downStatuses,
    selectedItem,
    selectedItemSource,
    selectedTransaction,
    selectedDownStatus,
  ]);

  // KPI 1: Total Inventory with tax (from `total bills`[ppayment], cross-filtered by `selectedVendorCategory`)
  // KPI 2: Inventory Balance (exact Inventory Journal Balance DAX from `invoices` + `journal_report (2)`)
  // Pie Chart: Vendor Category ("Schneider Electric" vs "Non Schneider") from `total bills`[ppayment]
  //            Always keeps both slices so the unselected slice dims to 30% opacity.
  const {
    totalInventoryWithTax,
    totalInventoryWithTaxCount,
    inventoryBalance,
    inventoryBalanceCount,
    vendorCategorySeries,
  } = useMemo(() => {
    const vendorFilterNorm = selectedVendorCategory
      ? normalizeText(selectedVendorCategory)
      : null;

    let stockSum = 0;
    let stockCount = 0;
    let allBillsSum = 0;
    let allBillsCount = 0;

    let schneiderTotal = 0;
    let nonSchneiderTotal = 0;

    for (const b of billFacts) {
      if (b.hasDateCol && !matchesDateRange(b.date, dateFrom, dateTo)) continue;

      if (b.vendorCategory === 'Schneider Electric') {
        schneiderTotal += b.ppayment;
      } else if (b.vendorCategory === 'Non Schneider') {
        nonSchneiderTotal += b.ppayment;
      }

      const matchesVendor =
        !vendorFilterNorm ||
        (b.vendorCategory && normalizeText(b.vendorCategory) === vendorFilterNorm);

      if (!matchesVendor) continue;

      allBillsSum += b.ppayment;
      allBillsCount += 1;

      if (b.accountType === 'stock') {
        stockSum += b.ppayment;
        stockCount += 1;
      }
    }

    const useStockOnly = stockCount > 0;
    const invWithTax =
      billFacts.length === 0 ? null : useStockOnly ? stockSum : allBillsSum;
    const invWithTaxCount = useStockOnly ? stockCount : allBillsCount;

    // TargetInvoices = VALUES(invoices[invoice_number]) containing "INVENTORY"
    const targetInvSet = new Set();
    for (const inv of inventoryInvoices) {
      if (inv.hasDateCol && !matchesDateRange(inv.date, dateFrom, dateTo)) continue;
      targetInvSet.add(inv.invNum);
    }

    let invBalance = null;
    let invBalanceMatches = 0;
    if (targetInvSet.size > 0) {
      let creditSum = 0;
      for (const j of journalFacts) {
        if (!targetInvSet.has(j.invNum)) continue;
        if (j.hasDateCol && !matchesDateRange(j.date, dateFrom, dateTo)) continue;
        creditSum += j.credit;
        invBalanceMatches += 1;
      }
      invBalance = invBalanceMatches > 0 ? creditSum : null;
    }

    const vendorSeries = [];
    if (Math.abs(schneiderTotal) > 0.005) {
      vendorSeries.push({
        key: 'Schneider Electric',
        name: 'Schneider Electric',
        value: schneiderTotal,
      });
    }
    if (Math.abs(nonSchneiderTotal) > 0.005) {
      vendorSeries.push({
        key: 'Non Schneider',
        name: 'Non Schneider',
        value: nonSchneiderTotal,
      });
    }
    vendorSeries.sort((a, b) => b.value - a.value);

    return {
      totalInventoryWithTax: invWithTax,
      totalInventoryWithTaxCount: invWithTaxCount,
      inventoryBalance: invBalance,
      inventoryBalanceCount: invBalanceMatches,
      vendorCategorySeries: vendorSeries,
    };
  }, [
    billFacts,
    inventoryInvoices,
    journalFacts,
    dateFrom,
    dateTo,
    selectedVendorCategory,
  ]);

  const refetch = useCallback(() => fetchInventory(true), [fetchInventory]);

  const transactionsEmptyFromSupabase =
    !loading &&
    Boolean(rawData) &&
    !rawData.transactionsError &&
    classifiedRows.length === 0;

  return {
    rows: filteredRows,
    inventoryTransactionsRows,
    totalCount: classifiedRows.length,
    transactionOptions,
    itemNameOptions,
    itemsStockRows,
    totalItemsCount: allItemsStock.length,
    statusCounts,
    totalInventoryWithTax,
    totalInventoryWithTaxCount,
    inventoryBalance,
    inventoryBalanceCount,
    vendorCategorySeries,
    transactionsError: rawData?.transactionsError || null,
    transactionsEmptyFromSupabase,
    loading,
    error,
    refetch,
  };
}
