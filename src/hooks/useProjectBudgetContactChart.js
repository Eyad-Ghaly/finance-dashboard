import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const PAGE_SIZE = 1000;
const CACHE_TTL_MS = 120_000;

let rawDatasetCache = null;
let rawDatasetCachedAt = 0;
let rawDatasetUserId = null;
let inFlightDatasetPromise = null;

const TABLE_NAMES = {
  customers: 'Customers',
  projects: 'project (f)',
  salesOrders: 'S O',
  invoices: 'invoices',
  payments: 'customerpayments',
  calendar: 'Query1 (2)',
  totalBills: 'total bills',
  journalReport: 'journal_report (2)',
};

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

function parseAmount(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val).replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeId(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function normalizeText(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim().toLowerCase().replace(/\s+/g, ' ');
}

function cleanLabel(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function extractIsoDate(val) {
  if (val === null || val === undefined || val === '') return null;
  const str = String(val).trim();
  if (!str) return null;
  // Standard ISO YYYY-MM-DD or YYYY-MM-DDTHH:mm...
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  // Fallback Date.parse for readable dates like "Jan 15, 2025" or "2025/01/15"
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

function matchesDateRange(isoDate, dateFrom, dateTo) {
  if (!dateFrom && !dateTo) return true;
  if (!isoDate) return false;
  if (dateFrom && isoDate < dateFrom) return false;
  if (dateTo && isoDate > dateTo) return false;
  return true;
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

function detectCustomerCols(keys) {
  return {
    id: findColumn(keys, ['contact_id', 'Contact ID', 'customer_id', 'Customer ID', 'id', 'ID']),
    name: findColumn(keys, [
      'contact_name',
      'contact-name',
      'Contact Name',
      'customer_name',
      'Customer Name',
      'name',
      'Name',
    ]),
    companyName: findColumn(keys, ['company_name', 'Company Name']),
  };
}

function detectProjectCols(keys) {
  return {
    id: findColumn(keys, ['project_id', 'Project ID', 'project-id', 'id', 'ID']),
    name: findColumn(keys, [
      'project_name',
      'project-name',
      'Project Name',
      'project name',
      'name',
      'Name',
    ]),
    customerId: findColumn(keys, ['customer_id', 'Customer ID', 'contact_id', 'Contact ID']),
    customerName: findColumn(keys, [
      'contact_name',
      'contact-name',
      'Contact Name',
      'customer_name',
      'Customer Name',
      'customer',
      'Customer',
    ]),
  };
}

function detectSalesOrderCols(keys) {
  return {
    amount: findColumn(keys, [
      'total',
      'Total',
      'total_so',
      'Total SO',
      'Total SO Price',
      'total_so_price',
      'sub_total',
    ]),
    subTotal: findColumn(keys, [
      'sub_total',
      'sub-total',
      'sub total',
      'Sub Total',
      'SubTotal',
      'subtotal',
    ]),
    id: findColumn(keys, ['salesorder_id', 'Sales Order ID', 'sales_order_id', 'so_id']),
    number: findColumn(keys, [
      'salesorder_number',
      'Sales Order Number',
      'Sales Order#',
      'so_number',
      'SalesOrder Number',
    ]),
    customerId: findColumn(keys, ['customer_id', 'Customer ID', 'contact_id', 'Contact ID']),
    customerName: findColumn(keys, [
      'contact_name',
      'contact-name',
      'Contact Name',
      'customer_name',
      'Customer Name',
      'customer',
      'Customer',
    ]),
    projectId: findColumn(keys, ['project_id', 'Project ID', 'project-id', 'cf_project_id']),
    projectName: findColumn(keys, [
      'project_name',
      'project-name',
      'Project Name',
      'project name',
      'project',
      'Project',
      'cf_project_name',
      'cf_project',
    ]),
    date: findColumn(keys, [
      'date',
      'Date',
      'salesorder_date',
      'Sales Order Date',
      'order_date',
      'created_time',
    ]),
  };
}

function detectInvoiceCols(keys) {
  return {
    amount: findColumn(keys, [
      'total',
      'Total',
      'invoice_total',
      'Invoice Total',
      'total_invoice',
      'sub_total',
    ]),
    id: findColumn(keys, ['invoice_id', 'Invoice ID']),
    number: findColumn(keys, [
      'invoice_number',
      'invoice-number',
      'Invoice Number',
      'Invoice#',
      'invoice_no',
    ]),
    status: findColumn(keys, ['status', 'Status', 'invoice_status', 'Invoice Status']),
    balance: findColumn(keys, ['balance', 'Balance', 'invoice_balance', 'Balance Due']),
    paymentMade: findColumn(keys, [
      'payment_made',
      'payment-made',
      'Payment Made',
      'payment made',
      'payments_made',
      'paid_amount',
    ]),
    salesOrderId: findColumn(keys, ['salesorder_id', 'Sales Order ID', 'so_id']),
    salesOrderNumber: findColumn(keys, [
      'salesorder_number',
      'Sales Order Number',
      'reference_number',
      'Reference Number',
    ]),
    customerId: findColumn(keys, ['customer_id', 'Customer ID', 'contact_id', 'Contact ID']),
    customerName: findColumn(keys, [
      'contact_name',
      'contact-name',
      'Contact Name',
      'customer_name',
      'Customer Name',
      'customer',
      'Customer',
    ]),
    projectId: findColumn(keys, ['project_id', 'Project ID', 'project-id', 'cf_project_id']),
    projectName: findColumn(keys, [
      'project_name',
      'project-name',
      'Project Name',
      'project name',
      'project',
      'Project',
      'cf_project_name',
      'cf_project',
    ]),
    date: findColumn(keys, [
      'date',
      'Date',
      'invoice_date',
      'Invoice Date',
      'created_time',
    ]),
  };
}

function detectPaymentCols(keys) {
  return {
    amount: findColumn(keys, [
      'Amount Applied to Invoice',
      'amount_applied_to_invoice',
      'Amount Applied',
      'amount_applied',
      'amount applied to invoice',
      'amount',
      'Amount',
    ]),
    invoiceId: findColumn(keys, ['invoice_id', 'Invoice ID']),
    invoiceNumber: findColumn(keys, [
      'Invoice Number',
      'invoice_number',
      'Invoice#',
      'invoice_no',
      'applied_invoice_number',
    ]),
    customerId: findColumn(keys, ['customer_id', 'Customer ID', 'contact_id', 'Contact ID']),
    customerName: findColumn(keys, [
      'contact_name',
      'contact-name',
      'Contact Name',
      'customer_name',
      'Customer Name',
      'customer',
      'Customer',
    ]),
    projectId: findColumn(keys, ['project_id', 'Project ID', 'project-id', 'cf_project_id']),
    projectName: findColumn(keys, [
      'project_name',
      'project-name',
      'Project Name',
      'project name',
      'project',
      'Project',
      'cf_project_name',
      'cf_project',
    ]),
    date: findColumn(keys, [
      'date',
      'Date',
      'payment_date',
      'Payment Date',
      'created_time',
    ]),
  };
}

function detectCalendarCols(keys) {
  return {
    date: findColumn(keys, ['Date', 'date', 'calendar_date', 'Calendar Date']),
  };
}

function detectBillCols(keys) {
  return {
    amount: findColumn(keys, [
      'ppayment',
      'Ppayment',
      'p_payment',
      'payment',
      'sub_total',
      'total',
    ]),
    accountType: findColumn(keys, [
      'account type',
      'account_type',
      'Account Type',
      'accounttype',
    ]),
    projectId: findColumn(keys, ['project_id', 'Project ID', 'project-id', 'cf_project_id']),
    projectName: findColumn(keys, [
      'project_name',
      'project-name',
      'Project Name',
      'project name',
      'project',
      'Project',
    ]),
    customerId: findColumn(keys, ['customer_id', 'Customer ID', 'contact_id', 'Contact ID']),
    customerName: findColumn(keys, [
      'contact_name',
      'contact-name',
      'Contact Name',
      'customer_name',
      'Customer Name',
    ]),
    date: findColumn(keys, ['date', 'Date', 'bill_date', 'Bill Date', 'created_time']),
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

function isoToUtcMs(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function buildFallbackDateRange(startIso, endIso) {
  const dates = [];
  const startMs = isoToUtcMs(startIso);
  const endMs = isoToUtcMs(endIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) {
    return dates;
  }
  const DAY_MS = 86_400_000;
  for (let ms = startMs; ms <= endMs; ms += DAY_MS) {
    const dt = new Date(ms);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
  }
  return dates;
}

async function loadRawDataset(userId, forceRefresh = false) {
  if (
    !forceRefresh &&
    rawDatasetCache &&
    rawDatasetUserId === userId &&
    Date.now() - rawDatasetCachedAt < CACHE_TTL_MS
  ) {
    return rawDatasetCache;
  }

  if (!forceRefresh && inFlightDatasetPromise && rawDatasetUserId === userId) {
    return inFlightDatasetPromise;
  }

  rawDatasetUserId = userId;
  inFlightDatasetPromise = Promise.allSettled([
    fetchTableWithSchema(TABLE_NAMES.customers, detectCustomerCols),
    fetchTableWithSchema(TABLE_NAMES.projects, detectProjectCols),
    fetchTableWithSchema(TABLE_NAMES.salesOrders, detectSalesOrderCols),
    fetchTableWithSchema(TABLE_NAMES.invoices, detectInvoiceCols),
    fetchTableWithSchema(TABLE_NAMES.payments, detectPaymentCols),
    fetchTableWithSchema(TABLE_NAMES.calendar, detectCalendarCols),
    fetchTableWithSchema(TABLE_NAMES.totalBills, detectBillCols),
    fetchTableWithSchema(
      TABLE_NAMES.journalReport,
      detectJournalCols,
      (q, cols) => (cols.invNumber ? q.ilike(cols.invNumber, '%inventory%') : null)
    ),
  ])
    .then((settled) => {
      const unwrap = (idx) => {
        const item = settled[idx];
        if (item.status === 'fulfilled') return { data: item.value, error: null };
        return {
          data: { rows: [], cols: {} },
          error: item.reason?.message || 'Failed to load table.',
        };
      };

      const customers = unwrap(0);
      const projects = unwrap(1);
      const salesOrders = unwrap(2);
      const invoices = unwrap(3);
      const payments = unwrap(4);
      // Query1 (2) calendar table: gracefully falls back to synthetic date spine if unavailable
      const calendar = unwrap(5);
      // total bills & journal_report (2) for Projects Summary Total COGS
      const totalBills = unwrap(6);
      const journalReport = unwrap(7);

      const errors = [customers, projects, salesOrders, invoices, payments]
        .map((r) => r.error)
        .filter(Boolean);
      const totalLoadedRows =
        customers.data.rows.length +
        projects.data.rows.length +
        salesOrders.data.rows.length +
        invoices.data.rows.length +
        payments.data.rows.length;

      let error = errors.length > 0 ? errors[0] : null;
      if (!error && totalLoadedRows === 0) {
        error =
          'No rows returned from Supabase tables (Customers, project (f), S O, invoices, customerpayments). Check Row Level Security (RLS) SELECT policies — run supabase_rls_policies.sql in Supabase SQL Editor.';
      }

      const result = {
        customers: customers.data,
        projects: projects.data,
        salesOrders: salesOrders.data,
        invoices: invoices.data,
        payments: payments.data,
        calendar: calendar.data,
        totalBills: totalBills.data,
        journalReport: journalReport.data,
        error,
      };

      if (!error && totalLoadedRows > 0) {
        rawDatasetCache = result;
        rawDatasetCachedAt = Date.now();
      }

      return result;
    })
    .finally(() => {
      inFlightDatasetPromise = null;
    });

  return inFlightDatasetPromise;
}

function sortMetricDesc(a, b) {
  const diffSo = b.totalSalesOrder - a.totalSalesOrder;
  if (Math.abs(diffSo) > 0.005) return diffSo;
  const diffInv = b.invoicesTotal - a.invoicesTotal;
  if (Math.abs(diffInv) > 0.005) return diffInv;
  const diffPay = b.paymentAmount - a.paymentAmount;
  if (Math.abs(diffPay) > 0.005) return diffPay;
  return String(a.label || a.contactName || a.projectName || '').localeCompare(
    String(b.label || b.contactName || b.projectName || '')
  );
}

export const UNASSIGNED_CONTACT = '__UNASSIGNED_CONTACT__';
export const UNASSIGNED_PROJECT = '__UNASSIGNED_PROJECT__';

export function useProjectBudgetContactChart({
  dateFrom = '',
  dateTo = '',
  contactName = 'All',
  selectedCustomer = null,
  selectedCustomerSource = null,
  selectedProject = null,
  selectedProjectSource = null,
  selectedStatus = null,
  selectedStatusSource = null,
  selectedDate = null,
} = {}) {
  const { user, isDemoMode } = useAuth();
  const userId = user?.id ?? null;
  const [rawDataset, setRawDataset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const reqIdRef = useRef(0);

  const fetchChartData = useCallback(
    async (forceRefresh = false) => {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError(null);

      if (!isSupabaseConfigured || !supabase || isDemoMode || !userId) {
        setRawDataset(null);
        setLoading(false);
        return;
      }

      try {
        const result = await loadRawDataset(userId, forceRefresh);
        if (reqId !== reqIdRef.current) return;
        setRawDataset(result);
        setError(result.error);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setError(err?.message || 'Unable to load Project Budget chart data.');
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [isDemoMode, userId]
  );

  useEffect(() => {
    fetchChartData(false);
  }, [fetchChartData]);

  // Pre-build normalized relational facts once per rawDataset load
  const normalizedFacts = useMemo(() => {
    if (!rawDataset) {
      return {
        allContacts: [],
        calendarDates: [],
        soFacts: [],
        invoiceFacts: [],
        paymentFacts: [],
        billFacts: [],
        journalFacts: [],
        soInvoicesByOrderId: new Map(),
      };
    }

    const {
      customers,
      projects,
      salesOrders,
      invoices,
      payments,
      calendar,
      totalBills,
      journalReport,
    } = rawDataset;

    // 1. Customers lookup maps
    const customerById = new Map();
    const customerByNormName = new Map();
    const contactSet = new Set();

    for (const row of customers.rows) {
      const name = cleanLabel(
        customers.cols.name ? row?.[customers.cols.name] : ''
      );
      const id = normalizeId(customers.cols.id ? row?.[customers.cols.id] : '');
      const company = cleanLabel(
        customers.cols.companyName ? row?.[customers.cols.companyName] : ''
      );
      if (name) {
        contactSet.add(name);
        customerByNormName.set(normalizeText(name), name);
      }
      if (id && name) {
        customerById.set(id, name);
      }
      if (company && name && !customerByNormName.has(normalizeText(company))) {
        customerByNormName.set(normalizeText(company), name);
      }
    }

    const resolveCustomerName = (rawId, rawName) => {
      const id = normalizeId(rawId);
      if (id && customerById.has(id)) return customerById.get(id);
      const cleaned = cleanLabel(rawName);
      if (cleaned) {
        const mapped = customerByNormName.get(normalizeText(cleaned));
        if (mapped) return mapped;
        // In case rawName accidentally holds a customer_id
        if (customerById.has(cleaned)) return customerById.get(cleaned);
        return cleaned;
      }
      return '';
    };

    // 2. Projects lookup maps ("project (f)")
    const projectById = new Map();
    const projectByNormName = new Map();

    for (const row of projects.rows) {
      const projectName = cleanLabel(
        projects.cols.name ? row?.[projects.cols.name] : ''
      );
      const projectId = normalizeId(
        projects.cols.id ? row?.[projects.cols.id] : ''
      );
      const custName = resolveCustomerName(
        projects.cols.customerId ? row?.[projects.cols.customerId] : '',
        projects.cols.customerName ? row?.[projects.cols.customerName] : ''
      );
      if (custName) contactSet.add(custName);

      const entry = {
        projectId,
        projectName: projectName || projectId,
        contactName: custName,
      };
      if (projectId) projectById.set(projectId, entry);
      if (projectName) {
        projectByNormName.set(normalizeText(projectName), entry);
      }
    }

    const resolveProject = (rawId, rawName) => {
      const id = normalizeId(rawId);
      if (id && projectById.has(id)) return projectById.get(id);

      const cleanedName = cleanLabel(rawName);
      if (cleanedName) {
        // Check by ID first because some Zoho exports store 19-digit project_id in project_name
        if (projectById.has(cleanedName)) return projectById.get(cleanedName);
        const byName = projectByNormName.get(normalizeText(cleanedName));
        if (byName) return byName;
        return {
          projectId: id,
          projectName: cleanedName,
          contactName: '',
        };
      }

      if (id) {
        return {
          projectId: id,
          projectName: id,
          contactName: '',
        };
      }

      return null;
    };

    // 3. Sales Orders ("S O") -> total
    const soById = new Map();
    const soByNumber = new Map();
    const soFacts = [];

    for (const row of salesOrders.rows) {
      const amount = parseAmount(
        salesOrders.cols.amount ? row?.[salesOrders.cols.amount] : 0
      );
      const subTotal = parseAmount(
        salesOrders.cols.subTotal ? row?.[salesOrders.cols.subTotal] : 0
      );
      const project = resolveProject(
        salesOrders.cols.projectId ? row?.[salesOrders.cols.projectId] : '',
        salesOrders.cols.projectName ? row?.[salesOrders.cols.projectName] : ''
      );
      const directCustomer = resolveCustomerName(
        salesOrders.cols.customerId ? row?.[salesOrders.cols.customerId] : '',
        salesOrders.cols.customerName ? row?.[salesOrders.cols.customerName] : ''
      );
      const resolvedContact =
        directCustomer || project?.contactName || UNASSIGNED_CONTACT;
      const resolvedProject = project?.projectName || UNASSIGNED_PROJECT;

      if (resolvedContact !== UNASSIGNED_CONTACT) {
        contactSet.add(resolvedContact);
      }

      const soId = normalizeId(
        salesOrders.cols.id ? row?.[salesOrders.cols.id] : ''
      );
      const soNum = normalizeText(
        salesOrders.cols.number ? row?.[salesOrders.cols.number] : ''
      );
      const linkInfo = {
        contactName: resolvedContact,
        projectName: resolvedProject,
      };
      if (soId) soById.set(soId, linkInfo);
      if (soNum) soByNumber.set(soNum, linkInfo);

      const isoDate = salesOrders.cols.date
        ? extractIsoDate(row?.[salesOrders.cols.date])
        : null;

      soFacts.push({
        contactName: resolvedContact,
        projectName: resolvedProject,
        soId,
        amount,
        subTotal,
        hasSubTotal: Boolean(salesOrders.cols.subTotal),
        isoDate,
        hasDateCol: Boolean(salesOrders.cols.date),
      });
    }

    // 4. Invoices ("invoices") -> total
    const invoiceById = new Map();
    const invoiceByNumber = new Map();
    const invoiceFacts = [];

    for (const row of invoices.rows) {
      const amount = parseAmount(
        invoices.cols.amount ? row?.[invoices.cols.amount] : 0
      );
      const directProject = resolveProject(
        invoices.cols.projectId ? row?.[invoices.cols.projectId] : '',
        invoices.cols.projectName ? row?.[invoices.cols.projectName] : ''
      );
      const linkedSo =
        (invoices.cols.salesOrderId &&
          soById.get(normalizeId(row?.[invoices.cols.salesOrderId]))) ||
        (invoices.cols.salesOrderNumber &&
          soByNumber.get(normalizeText(row?.[invoices.cols.salesOrderNumber]))) ||
        null;

      const directCustomer = resolveCustomerName(
        invoices.cols.customerId ? row?.[invoices.cols.customerId] : '',
        invoices.cols.customerName ? row?.[invoices.cols.customerName] : ''
      );

      const resolvedContact =
        directCustomer ||
        directProject?.contactName ||
        linkedSo?.contactName ||
        UNASSIGNED_CONTACT;
      const resolvedProject =
        directProject?.projectName ||
        linkedSo?.projectName ||
        UNASSIGNED_PROJECT;

      if (resolvedContact !== UNASSIGNED_CONTACT) {
        contactSet.add(resolvedContact);
      }

      const invId = normalizeId(
        invoices.cols.id ? row?.[invoices.cols.id] : ''
      );
      const rawInvoiceNumber = cleanLabel(
        invoices.cols.number ? row?.[invoices.cols.number] : ''
      );
      const invNum = normalizeText(rawInvoiceNumber);
      const salesOrderId = normalizeId(
        invoices.cols.salesOrderId ? row?.[invoices.cols.salesOrderId] : ''
      );
      const status = cleanLabel(
        invoices.cols.status ? row?.[invoices.cols.status] : ''
      );
      const balance = parseAmount(
        invoices.cols.balance ? row?.[invoices.cols.balance] : 0
      );
      const paymentMade = parseAmount(
        invoices.cols.paymentMade ? row?.[invoices.cols.paymentMade] : 0
      );
      const rawInvCustomerName = cleanLabel(
        invoices.cols.customerName ? row?.[invoices.cols.customerName] : ''
      );
      const customerNameDisplay =
        rawInvCustomerName ||
        (resolvedContact !== UNASSIGNED_CONTACT ? resolvedContact : '');
      const linkInfo = {
        contactName: resolvedContact,
        projectName: resolvedProject,
      };
      if (invId) invoiceById.set(invId, linkInfo);
      if (invNum) invoiceByNumber.set(invNum, linkInfo);

      const isoDate = invoices.cols.date
        ? extractIsoDate(row?.[invoices.cols.date])
        : null;

      invoiceFacts.push({
        invId,
        invoiceNumber: rawInvoiceNumber,
        contactName: resolvedContact,
        customerNameDisplay,
        projectName: resolvedProject,
        salesOrderId,
        invNum,
        status,
        amount,
        paymentMade,
        hasPaymentMade: Boolean(invoices.cols.paymentMade),
        balance,
        hasBalance: Boolean(invoices.cols.balance),
        isoDate,
        hasDateCol: Boolean(invoices.cols.date),
      });
    }

    // Pre-aggregate invoices (SO) totals by salesorder_id for SO vs Invoice Difference
    const soInvoicesByOrderId = new Map();
    for (const inv of invoiceFacts) {
      if (!inv.salesOrderId) continue;
      soInvoicesByOrderId.set(
        inv.salesOrderId,
        (soInvoicesByOrderId.get(inv.salesOrderId) || 0) + inv.amount
      );
    }

    // 5. Customer Payments ("customerpayments") -> Amount Applied to Invoice
    const paymentFacts = [];

    for (const row of payments.rows) {
      const amount = parseAmount(
        payments.cols.amount ? row?.[payments.cols.amount] : 0
      );
      const directProject = resolveProject(
        payments.cols.projectId ? row?.[payments.cols.projectId] : '',
        payments.cols.projectName ? row?.[payments.cols.projectName] : ''
      );
      const linkedInvoice =
        (payments.cols.invoiceId &&
          invoiceById.get(normalizeId(row?.[payments.cols.invoiceId]))) ||
        (payments.cols.invoiceNumber &&
          invoiceByNumber.get(
            normalizeText(row?.[payments.cols.invoiceNumber])
          )) ||
        null;

      const directCustomer = resolveCustomerName(
        payments.cols.customerId ? row?.[payments.cols.customerId] : '',
        payments.cols.customerName ? row?.[payments.cols.customerName] : ''
      );

      const resolvedContact =
        directCustomer ||
        linkedInvoice?.contactName ||
        directProject?.contactName ||
        UNASSIGNED_CONTACT;
      const resolvedProject =
        directProject?.projectName ||
        linkedInvoice?.projectName ||
        UNASSIGNED_PROJECT;

      if (resolvedContact !== UNASSIGNED_CONTACT) {
        contactSet.add(resolvedContact);
      }

      const isoDate = payments.cols.date
        ? extractIsoDate(row?.[payments.cols.date])
        : null;

      paymentFacts.push({
        contactName: resolvedContact,
        projectName: resolvedProject,
        amount,
        isoDate,
        hasDateCol: Boolean(payments.cols.date),
      });
    }

    // Build fallback project -> contact map so total bills without customer_id still inherit contactName
    const projectToContact = new Map();
    for (const p of projectByNormName.values()) {
      if (p.projectName && p.contactName) {
        projectToContact.set(p.projectName, p.contactName);
      }
    }
    for (const f of [...soFacts, ...invoiceFacts, ...paymentFacts]) {
      if (
        f.projectName !== UNASSIGNED_PROJECT &&
        f.contactName !== UNASSIGNED_CONTACT &&
        !projectToContact.has(f.projectName)
      ) {
        projectToContact.set(f.projectName, f.contactName);
      }
    }

    // 6. Calendar dates ("Query1 (2)"[Date])
    const calendarDateSet = new Set();
    if (calendar?.rows?.length && calendar.cols?.date) {
      for (const row of calendar.rows) {
        const iso = extractIsoDate(row?.[calendar.cols.date]);
        if (iso) calendarDateSet.add(iso);
      }
    }
    const calendarDates = Array.from(calendarDateSet).sort();

    // 7. Total Bills ("total bills") -> B COGS (ppayment where account type = cost_of_goods_sold & project_name <> BLANK)
    const billFacts = [];
    if (totalBills?.rows?.length) {
      for (const row of totalBills.rows) {
        const rawAccType = normalizeText(
          totalBills.cols.accountType ? row?.[totalBills.cols.accountType] : ''
        );
        if (rawAccType !== 'cost_of_goods_sold') continue;

        const rawProjId = totalBills.cols.projectId
          ? row?.[totalBills.cols.projectId]
          : '';
        const rawProjName = totalBills.cols.projectName
          ? row?.[totalBills.cols.projectName]
          : '';
        if (!cleanLabel(rawProjId) && !cleanLabel(rawProjName)) continue;

        const resolvedProj = resolveProject(rawProjId, rawProjName);
        if (!resolvedProj?.projectName) continue;

        const directCustomer = resolveCustomerName(
          totalBills.cols.customerId ? row?.[totalBills.cols.customerId] : '',
          totalBills.cols.customerName ? row?.[totalBills.cols.customerName] : ''
        );
        const resolvedContact =
          directCustomer ||
          resolvedProj.contactName ||
          projectToContact.get(resolvedProj.projectName) ||
          UNASSIGNED_CONTACT;

        const amount = parseAmount(
          totalBills.cols.amount ? row?.[totalBills.cols.amount] : 0
        );
        const isoDate = totalBills.cols.date
          ? extractIsoDate(row?.[totalBills.cols.date])
          : null;

        billFacts.push({
          contactName: resolvedContact,
          projectName: resolvedProj.projectName,
          amount,
          isoDate,
          hasDateCol: Boolean(totalBills.cols.date),
        });
      }
    }

    // 8. Journal Report ("journal_report (2)") -> Inventory Journal Balance (credit where inv-numbr IN TargetInvoices)
    const journalFacts = [];
    if (journalReport?.rows?.length && journalReport.cols?.invNumber) {
      for (const row of journalReport.rows) {
        const invNum = normalizeText(row?.[journalReport.cols.invNumber]);
        if (!invNum || !invNum.includes('inventory')) continue;
        const credit = parseAmount(
          journalReport.cols.credit ? row?.[journalReport.cols.credit] : 0
        );
        const isoDate = journalReport.cols.date
          ? extractIsoDate(row?.[journalReport.cols.date])
          : null;
        journalFacts.push({
          invNum,
          credit,
          isoDate,
          hasDateCol: Boolean(journalReport.cols.date),
        });
      }
    }

    const allContacts = Array.from(contactSet).sort((a, b) =>
      a.localeCompare(b)
    );

    return {
      allContacts,
      calendarDates,
      soFacts,
      invoiceFacts,
      paymentFacts,
      billFacts,
      journalFacts,
      soInvoicesByOrderId,
    };
  }, [rawDataset]);

  // Aggregate dynamically with active filters (instant on filter change)
  const aggregated = useMemo(() => {
    const {
      allContacts,
      calendarDates,
      soFacts,
      invoiceFacts,
      paymentFacts,
      billFacts,
      journalFacts,
      soInvoicesByOrderId,
    } = normalizedFacts;

    const effectiveDateTo =
      selectedDate && (!dateTo || selectedDate < dateTo) ? selectedDate : dateTo;

    const matchContact = (factContact, ignoreCrossCustomer) => {
      if (contactName !== 'All' && factContact !== contactName) return false;
      if (!ignoreCrossCustomer && selectedCustomer && factContact !== selectedCustomer) {
        return false;
      }
      return true;
    };

    const matchProject = (factProject, ignoreCrossProject) => {
      if (!ignoreCrossProject && selectedProject && factProject !== selectedProject) {
        return false;
      }
      return true;
    };

    // If an invoice status cross-filter is active, collect matching customers/projects from invoices
    const statusNormFilter = selectedStatus ? selectedStatus.toLowerCase() : null;
    let statusAllowedContacts = null;
    let statusAllowedProjects = null;
    if (statusNormFilter) {
      statusAllowedContacts = new Set();
      statusAllowedProjects = new Set();
      for (const f of invoiceFacts) {
        if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
        if (!matchContact(f.contactName, false)) continue;
        if (!matchProject(f.projectName, false)) continue;
        if (f.status.toLowerCase() !== statusNormFilter) continue;
        if (f.contactName) statusAllowedContacts.add(f.contactName);
        if (f.projectName) statusAllowedProjects.add(f.projectName);
      }
    }

    const matchStatusScope = (fact, isInvoice = false, ignoreCrossStatus = false) => {
      if (!statusNormFilter || ignoreCrossStatus) return true;
      if (isInvoice) return fact.status.toLowerCase() === statusNormFilter;
      if (
        fact.projectName &&
        fact.projectName !== UNASSIGNED_PROJECT &&
        statusAllowedProjects.size > 0
      ) {
        return statusAllowedProjects.has(fact.projectName);
      }
      return statusAllowedContacts.has(fact.contactName);
    };

    // 1. Contact / Project Clustered Bar Chart (preserves all bars on source chart so non-selected dim to 30%)
    const contactChartIgnoreCustomer = selectedCustomerSource === 'contactChart';
    const contactChartIgnoreProject = selectedProjectSource === 'contactChart';

    const contactMap = new Map();
    const projectMap = new Map();
    const pairMap = new Map();

    const addFact = (fact, field, isInvoice = false) => {
      if (fact.hasDateCol && !matchesDateRange(fact.isoDate, dateFrom, effectiveDateTo)) {
        return;
      }
      if (!matchContact(fact.contactName, contactChartIgnoreCustomer)) return;
      if (!matchProject(fact.projectName, contactChartIgnoreProject)) return;
      if (!matchStatusScope(fact, isInvoice, false)) return;

      // By Contact
      let cEntry = contactMap.get(fact.contactName);
      if (!cEntry) {
        cEntry = {
          key: fact.contactName,
          contactName: fact.contactName,
          projects: new Set(),
          totalSalesOrder: 0,
          invoicesTotal: 0,
          paymentAmount: 0,
        };
        contactMap.set(fact.contactName, cEntry);
      }
      cEntry[field] += fact.amount;
      if (fact.projectName !== UNASSIGNED_PROJECT) {
        cEntry.projects.add(fact.projectName);
      }

      // By Project
      let pEntry = projectMap.get(fact.projectName);
      if (!pEntry) {
        pEntry = {
          key: fact.projectName,
          projectName: fact.projectName,
          contactName: fact.contactName,
          contacts: new Set(),
          totalSalesOrder: 0,
          invoicesTotal: 0,
          paymentAmount: 0,
        };
        projectMap.set(fact.projectName, pEntry);
      }
      pEntry[field] += fact.amount;
      if (fact.contactName !== UNASSIGNED_CONTACT) {
        pEntry.contacts.add(fact.contactName);
        if (pEntry.contactName === UNASSIGNED_CONTACT) {
          pEntry.contactName = fact.contactName;
        }
      }

      // By (Contact, Project) hierarchy pair
      const pairKey = `${fact.contactName}|||${fact.projectName}`;
      let pairEntry = pairMap.get(pairKey);
      if (!pairEntry) {
        pairEntry = {
          key: pairKey,
          contactName: fact.contactName,
          projectName: fact.projectName,
          totalSalesOrder: 0,
          invoicesTotal: 0,
          paymentAmount: 0,
        };
        pairMap.set(pairKey, pairEntry);
      }
      pairEntry[field] += fact.amount;
    };

    for (const f of soFacts) addFact(f, 'totalSalesOrder', false);
    for (const f of invoiceFacts) addFact(f, 'invoicesTotal', true);
    for (const f of paymentFacts) addFact(f, 'paymentAmount', false);

    const hasNonZero = (row) =>
      Math.abs(row.totalSalesOrder) > 0.005 ||
      Math.abs(row.invoicesTotal) > 0.005 ||
      Math.abs(row.paymentAmount) > 0.005;

    const byContact = Array.from(contactMap.values())
      .filter(hasNonZero)
      .map((item) => ({
        key: item.key,
        contactName: item.contactName,
        projectCount: item.projects.size,
        totalSalesOrder: item.totalSalesOrder,
        invoicesTotal: item.invoicesTotal,
        paymentAmount: item.paymentAmount,
      }))
      .sort(sortMetricDesc);

    const contactRank = new Map(byContact.map((c, idx) => [c.contactName, idx]));

    const byProject = Array.from(projectMap.values())
      .filter(hasNonZero)
      .map((item) => ({
        key: item.key,
        projectName: item.projectName,
        contactName: item.contactName,
        contactCount: item.contacts.size,
        totalSalesOrder: item.totalSalesOrder,
        invoicesTotal: item.invoicesTotal,
        paymentAmount: item.paymentAmount,
      }))
      .sort(sortMetricDesc);

    const byContactProject = Array.from(pairMap.values())
      .filter(hasNonZero)
      .sort((a, b) => {
        const rankA = contactRank.has(a.contactName)
          ? contactRank.get(a.contactName)
          : Number.MAX_SAFE_INTEGER;
        const rankB = contactRank.has(b.contactName)
          ? contactRank.get(b.contactName)
          : Number.MAX_SAFE_INTEGER;
        if (rankA !== rankB) return rankA - rankB;
        return sortMetricDesc(a, b);
      });

    const totals = byContact.reduce(
      (acc, row) => {
        acc.totalSalesOrder += row.totalSalesOrder;
        acc.invoicesTotal += row.invoicesTotal;
        acc.paymentAmount += row.paymentAmount;
        return acc;
      },
      { totalSalesOrder: 0, invoicesTotal: 0, paymentAmount: 0 }
    );

    // ── Running Balance (Visual)1 & Running Balance (Visual)12 over Query1 (2)[Date] ──
    // Respects contactName filter; follows exact Power BI DAX semantics:
    // - Last Movement Date: MAX(Date) over ALL(Query1 (2)[Date]) where Total SO or Total Invoice is not blank
    // - Running Balance (SO): cumulative Remaining Balance (Total SO - Total Invoice) over ALL(Query1 (2)[Date]) <= CurrentDate, BLANK() after Last Movement Date
    // - Running Balance (Invoice): cumulative SUM(invoices[total]) over ALLSELECTED(Query1 (2)[Date]) <= CurrentDate, BLANK() after Last Movement Date
    const soByDate = new Map();
    const invByDate = new Map();
    const movementDatesSet = new Set();

    for (const f of soFacts) {
      if (!matchContact(f.contactName, false)) continue;
      if (!matchProject(f.projectName, false)) continue;
      if (!matchStatusScope(f, false, false)) continue;
      if (!f.isoDate) continue;
      soByDate.set(f.isoDate, (soByDate.get(f.isoDate) || 0) + f.amount);
      movementDatesSet.add(f.isoDate);
    }

    for (const f of invoiceFacts) {
      if (!matchContact(f.contactName, false)) continue;
      if (!matchProject(f.projectName, false)) continue;
      if (!matchStatusScope(f, true, false)) continue;
      if (!f.isoDate) continue;
      invByDate.set(f.isoDate, (invByDate.get(f.isoDate) || 0) + f.amount);
      movementDatesSet.add(f.isoDate);
    }

    const sortedMovementDates = Array.from(movementDatesSet).sort();
    let runningBalanceSeries = [];
    let lastMovementDate = null;
    let latestRunningSo = null;
    let latestRunningInvoice = null;

    if (sortedMovementDates.length > 0) {
      const firstMovementDate = sortedMovementDates[0];
      lastMovementDate = sortedMovementDates[sortedMovementDates.length - 1];

      const visibleStart =
        dateFrom && dateFrom > firstMovementDate ? dateFrom : firstMovementDate;
      const visibleEnd =
        dateTo && dateTo < lastMovementDate ? dateTo : lastMovementDate;

      if (visibleStart <= visibleEnd) {
        // Opening balance strictly prior to visibleStart (ALL('Query1 (2)'[Date]))
        let cumSoAll = 0;
        let cumInvAll = 0;
        let hasAnyMovementAll = false;

        for (const d of sortedMovementDates) {
          if (d >= visibleStart) break;
          if (soByDate.has(d)) {
            cumSoAll += soByDate.get(d);
            hasAnyMovementAll = true;
          }
          if (invByDate.has(d)) {
            cumInvAll += invByDate.get(d);
            hasAnyMovementAll = true;
          }
        }

        // Build ordered visible date spine from Query1 (2)[Date] (merged with movement dates)
        const spineSet = new Set();
        if (calendarDates.length > 0) {
          for (const d of calendarDates) {
            if (d >= visibleStart && d <= visibleEnd) spineSet.add(d);
          }
          for (const d of sortedMovementDates) {
            if (d >= visibleStart && d <= visibleEnd) spineSet.add(d);
          }
        } else {
          for (const d of buildFallbackDateRange(visibleStart, visibleEnd)) {
            spineSet.add(d);
          }
        }

        const visibleDates = Array.from(spineSet).sort();

        // Accumulate daily values
        let cumInvSelected = 0;
        let hasSelectedInv = false;
        const rawPoints = [];

        for (const d of visibleDates) {
          const isMovement = soByDate.has(d) || invByDate.has(d);
          if (soByDate.has(d)) {
            cumSoAll += soByDate.get(d);
            hasAnyMovementAll = true;
          }
          if (invByDate.has(d)) {
            cumInvAll += invByDate.get(d);
            hasAnyMovementAll = true;
            cumInvSelected += invByDate.get(d);
            hasSelectedInv = true;
          }

          const runningSo = hasAnyMovementAll ? cumSoAll - cumInvAll : null;
          const runningInv = hasSelectedInv ? cumInvSelected : null;

          rawPoints.push({
            date: d,
            ts: isoToUtcMs(d),
            runningSo,
            runningInv,
            isMovement,
          });
        }

        // Keep full daily spine up to 1600 days; for longer ranges keep all movement dates + 1st/15th + endpoints
        if (rawPoints.length > 1600) {
          const lastIdx = rawPoints.length - 1;
          runningBalanceSeries = rawPoints.filter((pt, idx) => {
            if (idx === 0 || idx === lastIdx || pt.isMovement) return true;
            const day = pt.date.slice(8, 10);
            return day === '01' || day === '15';
          });
        } else {
          runningBalanceSeries = rawPoints;
        }

        const lastPt = runningBalanceSeries[runningBalanceSeries.length - 1];
        if (lastPt) {
          latestRunningSo = lastPt.runningSo;
          latestRunningInvoice = lastPt.runningInv;
        }
      }
    }

    // ── Projects Summary Table (7 Columns) ──
    // 1. project_name         : project (f)[project_name]
    // 2. Total SO +T          : SUM('S O'[total])
    // 3. Total SO             : SUM('S O'[sub_total])
    // 4. total invoices       : SUM('invoices (SO)'[total]) — invoices linked to a salesorder_id
    // 5. SO Remaining         : SUM('S O'[SO vs Invoice Difference])
    // 6. Total Collected      : SUM('customerpayments'[Amount Applied to Invoice])
    // 7. Total COGS           : [Inventory Journal Balance] + [B COGS]
    const projSummaryMap = new Map();
    const getOrCreateProjSummary = (pName, cName) => {
      let entry = projSummaryMap.get(pName);
      if (!entry) {
        entry = {
          projectName: pName,
          contactName: cName && cName !== UNASSIGNED_CONTACT ? cName : '',
          totalSoWithTax: 0,
          hasSoWithTax: false,
          totalSo: 0,
          hasSo: false,
          totalInvoices: 0,
          hasInvoices: false,
          soRemaining: 0,
          hasSoRemaining: false,
          totalCollected: 0,
          hasCollected: false,
          bCogs: 0,
          hasBCogs: false,
          inventoryJournalBalance: 0,
          hasInventoryJournal: false,
          totalCogs: 0,
          hasCogs: false,
        };
        projSummaryMap.set(pName, entry);
      } else if (!entry.contactName && cName && cName !== UNASSIGNED_CONTACT) {
        entry.contactName = cName;
      }
      return entry;
    };

    const projTableIgnoreProject = selectedProjectSource === 'projectsTable';

    // Sales Orders -> Total SO +T, Total SO (sub_total), SO Remaining
    for (const f of soFacts) {
      if (f.projectName === UNASSIGNED_PROJECT) continue;
      if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
      if (!matchContact(f.contactName, false)) continue;
      if (!matchProject(f.projectName, projTableIgnoreProject)) continue;
      if (!matchStatusScope(f, false, false)) continue;

      const entry = getOrCreateProjSummary(f.projectName, f.contactName);
      entry.totalSoWithTax += f.amount;
      entry.hasSoWithTax = true;
      if (f.hasSubTotal) {
        entry.totalSo += f.subTotal;
        entry.hasSo = true;
      }
      const matchedInvForOrder = f.soId ? (soInvoicesByOrderId.get(f.soId) || 0) : 0;
      entry.soRemaining += f.amount - matchedInvForOrder;
      entry.hasSoRemaining = true;
    }

    // Invoices -> total invoices (invoices (SO) linked via salesorder_id) + collect TargetInvoices containing "INVENTORY"
    const inventoryInvoicesByNum = new Map();
    for (const f of invoiceFacts) {
      if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
      if (!matchContact(f.contactName, false)) continue;
      if (!matchProject(f.projectName, projTableIgnoreProject)) continue;
      if (!matchStatusScope(f, true, false)) continue;

      if (f.projectName !== UNASSIGNED_PROJECT && f.salesOrderId) {
        const entry = getOrCreateProjSummary(f.projectName, f.contactName);
        entry.totalInvoices += f.amount;
        entry.hasInvoices = true;
      }

      if (
        f.projectName !== UNASSIGNED_PROJECT &&
        f.invNum &&
        f.invNum.includes('inventory')
      ) {
        let projSet = inventoryInvoicesByNum.get(f.invNum);
        if (!projSet) {
          projSet = new Map();
          inventoryInvoicesByNum.set(f.invNum, projSet);
        }
        projSet.set(f.projectName, f.contactName);
      }
    }

    // Customer Payments -> Total Collected (Amount Applied to Invoice)
    for (const f of paymentFacts) {
      if (f.projectName === UNASSIGNED_PROJECT) continue;
      if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
      if (!matchContact(f.contactName, false)) continue;
      if (!matchProject(f.projectName, projTableIgnoreProject)) continue;
      if (!matchStatusScope(f, false, false)) continue;

      const entry = getOrCreateProjSummary(f.projectName, f.contactName);
      entry.totalCollected += f.amount;
      entry.hasCollected = true;
    }

    // Total Bills -> B COGS (ppayment where account type = cost_of_goods_sold & project_name <> BLANK)
    for (const f of billFacts) {
      if (f.projectName === UNASSIGNED_PROJECT) continue;
      if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
      if (!matchContact(f.contactName, false)) continue;
      if (!matchProject(f.projectName, projTableIgnoreProject)) continue;
      if (!matchStatusScope(f, false, false)) continue;

      const entry = getOrCreateProjSummary(f.projectName, f.contactName);
      entry.bCogs += f.amount;
      entry.hasBCogs = true;
    }

    // Journal Report -> Inventory Journal Balance (SUM(credit) where inv-numbr IN TargetInvoices)
    if (inventoryInvoicesByNum.size > 0) {
      for (const j of journalFacts) {
        const matchedProjects = inventoryInvoicesByNum.get(j.invNum);
        if (!matchedProjects) continue;
        if (j.hasDateCol && !matchesDateRange(j.isoDate, dateFrom, effectiveDateTo)) continue;

        for (const [pName, cName] of matchedProjects.entries()) {
          const entry = getOrCreateProjSummary(pName, cName);
          entry.inventoryJournalBalance += j.credit;
          entry.hasInventoryJournal = true;
        }
      }
    }

    const projectsSummaryRows = Array.from(projSummaryMap.values())
      .map((entry) => {
        const totalCogs = entry.bCogs + entry.inventoryJournalBalance;
        const hasCogs = entry.hasBCogs || entry.hasInventoryJournal;
        return {
          ...entry,
          totalCogs,
          hasCogs,
        };
      })
      .filter(
        (row) =>
          Math.abs(row.totalSoWithTax) > 0.005 ||
          Math.abs(row.totalSo) > 0.005 ||
          Math.abs(row.totalInvoices) > 0.005 ||
          Math.abs(row.soRemaining) > 0.005 ||
          Math.abs(row.totalCollected) > 0.005 ||
          Math.abs(row.totalCogs) > 0.005
      )
      .sort((a, b) => {
        const diff = b.totalSoWithTax - a.totalSoWithTax;
        if (Math.abs(diff) > 0.005) return diff;
        return a.projectName.localeCompare(b.projectName);
      });

    const projectsSummaryTotals = projectsSummaryRows.reduce(
      (acc, row) => {
        acc.totalSoWithTax += row.totalSoWithTax;
        acc.totalSo += row.totalSo;
        acc.totalInvoices += row.totalInvoices;
        acc.soRemaining += row.soRemaining;
        acc.totalCollected += row.totalCollected;
        acc.bCogs += row.bCogs;
        acc.inventoryJournalBalance += row.inventoryJournalBalance;
        acc.totalCogs += row.totalCogs;
        acc.hasInvoices = acc.hasInvoices || row.hasInvoices;
        return acc;
      },
      {
        totalSoWithTax: 0,
        totalSo: 0,
        totalInvoices: 0,
        soRemaining: 0,
        totalCollected: 0,
        bCogs: 0,
        inventoryJournalBalance: 0,
        totalCogs: 0,
        hasInvoices: false,
      }
    );

    // ── Invoices Overdue Table ──
    // Columns: Date, status, invoice total, Collected (payment_made), balance, Overdue (Days_Overdue), customer_name, invoice_number
    // Days_Overdue = IF(invoices[status] = "overdue", DATEDIFF(invoices[date], TODAY(), DAY), BLANK())
    const now = new Date();
    const todayUtcMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const DAY_MS = 86_400_000;
    const statusSet = new Set();

    const invTableIgnoreCustomer = selectedCustomerSource === 'invoicesTable';
    const invTableIgnoreStatus = selectedStatusSource === 'invoicesTable';

    const invoicesOverdueRows = [];
    for (let idx = 0; idx < invoiceFacts.length; idx++) {
      const f = invoiceFacts[idx];
      if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
      if (!matchContact(f.contactName, invTableIgnoreCustomer)) continue;
      if (!matchProject(f.projectName, false)) continue;
      if (!matchStatusScope(f, true, invTableIgnoreStatus)) continue;

      const statusNorm = f.status.toLowerCase();
      if (f.status) statusSet.add(statusNorm);

      const isOverdue = statusNorm === 'overdue';
      const daysOverdue =
        isOverdue && f.isoDate
          ? Math.floor((todayUtcMs - isoToUtcMs(f.isoDate)) / DAY_MS)
          : null;

      invoicesOverdueRows.push({
        rowKey: f.invId || f.invoiceNumber || `inv-${idx}`,
        date: f.isoDate || '',
        status: f.status || '',
        statusNorm,
        invoiceTotal: f.amount,
        collected: f.paymentMade,
        hasCollected: f.hasPaymentMade,
        balance: f.balance,
        hasBalance: f.hasBalance,
        daysOverdue,
        contactName: f.contactName,
        projectName: f.projectName,
        customerName: f.customerNameDisplay,
        invoiceNumber: f.invoiceNumber,
      });
    }

    invoicesOverdueRows.sort((a, b) => {
      const aOver = a.daysOverdue !== null ? a.daysOverdue : -Infinity;
      const bOver = b.daysOverdue !== null ? b.daysOverdue : -Infinity;
      if (bOver !== aOver) return bOver - aOver;
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.invoiceTotal - a.invoiceTotal;
    });

    const invoiceStatuses = Array.from(statusSet).sort((a, b) => a.localeCompare(b));

    // ── Filtered Client-Side KPIs (used when any slicer or cross-filter is active) ──
    const hasAnyBudgetFilter = Boolean(
      dateFrom ||
        dateTo ||
        contactName !== 'All' ||
        selectedCustomer ||
        selectedProject ||
        selectedStatus ||
        selectedDate
    );

    let filteredBudgetKpis = null;
    if (hasAnyBudgetFilter) {
      let fSoTotal = 0;
      let fSoCount = 0;
      let fInvTotal = 0;
      let fCollected = 0;
      let fDirectCogs = 0;
      let fInvJournalCogs = 0;
      const fInvNums = new Set();

      for (const f of soFacts) {
        if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
        if (!matchContact(f.contactName, false)) continue;
        if (!matchProject(f.projectName, false)) continue;
        if (!matchStatusScope(f, false, false)) continue;
        fSoTotal += f.amount;
        fSoCount += 1;
      }

      for (const f of invoiceFacts) {
        if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
        if (!matchContact(f.contactName, false)) continue;
        if (!matchProject(f.projectName, false)) continue;
        if (!matchStatusScope(f, true, false)) continue;
        fInvTotal += f.amount;
        if (f.invNum && f.invNum.includes('inventory')) fInvNums.add(f.invNum);
      }

      for (const f of paymentFacts) {
        if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
        if (!matchContact(f.contactName, false)) continue;
        if (!matchProject(f.projectName, false)) continue;
        if (!matchStatusScope(f, false, false)) continue;
        fCollected += f.amount;
      }

      for (const f of billFacts) {
        if (f.hasDateCol && !matchesDateRange(f.isoDate, dateFrom, effectiveDateTo)) continue;
        if (!matchContact(f.contactName, false)) continue;
        if (!matchProject(f.projectName, false)) continue;
        if (!matchStatusScope(f, false, false)) continue;
        fDirectCogs += f.amount;
      }

      if (fInvNums.size > 0) {
        for (const j of journalFacts) {
          if (!fInvNums.has(j.invNum)) continue;
          if (j.hasDateCol && !matchesDateRange(j.isoDate, dateFrom, effectiveDateTo)) continue;
          fInvJournalCogs += j.credit;
        }
      }

      const fTotalCogs = fDirectCogs + fInvJournalCogs;
      filteredBudgetKpis = {
        totalSoPrice: fSoTotal,
        totalSoCount: fSoCount,
        soUninvoiced: fSoTotal - fInvTotal,
        soUncollected: fSoTotal - fCollected,
        totalInvoices: fInvTotal,
        collectedAmount: fCollected,
        directCogs: fDirectCogs,
        inventoryCogs: fInvJournalCogs,
        totalCogs: fTotalCogs,
        cogsPercent: fInvTotal !== 0 ? (fTotalCogs / fInvTotal) * 100 : null,
        grossProfit: fInvTotal - fTotalCogs,
      };
    }

    return {
      contactList: allContacts,
      byContact,
      byProject,
      byContactProject,
      totals,
      runningBalanceSeries,
      lastMovementDate,
      latestRunningSo,
      latestRunningInvoice,
      projectsSummaryRows,
      projectsSummaryTotals,
      invoicesOverdueRows,
      invoiceStatuses,
      filteredBudgetKpis,
    };
  }, [
    normalizedFacts,
    dateFrom,
    dateTo,
    contactName,
    selectedCustomer,
    selectedCustomerSource,
    selectedProject,
    selectedProjectSource,
    selectedStatus,
    selectedStatusSource,
    selectedDate,
  ]);

  const refetch = useCallback(() => fetchChartData(true), [fetchChartData]);

  return {
    ...aggregated,
    loading,
    error,
    refetch,
  };
}
