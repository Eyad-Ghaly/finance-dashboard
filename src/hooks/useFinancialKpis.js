import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const TARGET_2026_AMOUNT = 200_000_000;
const OPERATING_EXPENSE_PARENT = 'مصروفات تشغيل - Operating expenses';
const LIABILITY_TYPES = new Set(['other_current_liability', 'accounts_payable']);
const INCOME_TYPES = new Set(['income', 'other_income']);
const EXPENSE_TYPES = new Set(['expense', 'other_expense']);
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const CACHE_TTL_MS = 120_000;
const FINANCIAL_CACHE = new Map();
const IN_FLIGHT_EXPENSES = new Map();
const IN_FLIGHT_PRIMARY = new Map();
const IN_FLIGHT_MONTHLY = new Map();
let projectsCache = null;
let inFlightProjects = null;

function isMissingRpcError(errObj) {
  if (!errObj) return false;
  const code = String(errObj.code || '');
  const msg = String(errObj.message || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

const EMPTY_KPIS = {
  netRevenue: null,
  cogs: null,
  expense: null,
  operatingExpense: null,
  grossProfit: null,
  operatingProfit: null,
  netProfit: null,
  currentLiability: null,
  totalAssets: null,
  currentAssets: null,
  pureCurrentAssets: null,
  liquidity: null,
  totalDp: null,
  dpBalance: null,
  quickRatio: null,
  performance: null,
  currentRatio: null,
  target2026Pct: null,
};

function toNum(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function firstRow(data) {
  if (Array.isArray(data)) return data[0] || {};
  return data && typeof data === 'object' ? data : {};
}

function normalizePercentValue(rpcVal, computedRatioPct) {
  const raw = toNum(rpcVal);
  if (raw === null) return computedRatioPct;
  if (computedRatioPct === null || !Number.isFinite(computedRatioPct) || computedRatioPct === 0) {
    return Math.abs(raw) <= 2 ? raw * 100 : raw;
  }
  const asDirect = Math.abs(raw - computedRatioPct);
  const asScaled = Math.abs(raw * 100 - computedRatioPct);
  return asScaled < asDirect ? raw * 100 : raw;
}

async function fetchRowsPaginated(tableName, selectClause, applyFilters) {
  const PAGE_SIZE = 1000;
  const rows = [];
  let from = 0;

  while (true) {
    let query = supabase.from(tableName).select(selectClause);
    if (applyFilters) query = applyFilters(query);
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return rows;
}

function findColumn(keys, candidates) {
  const lowerMap = new Map(keys.map((k) => [k.toLowerCase(), k]));
  for (const candidate of candidates) {
    if (keys.includes(candidate)) return candidate;
    const matched = lowerMap.get(candidate.toLowerCase());
    if (matched) return matched;
  }
  return null;
}

function detectJournalReportColumns(sampleRow) {
  const keys = Object.keys(sampleRow || {});
  return {
    credit: findColumn(keys, ['Credit', 'credit', 'credit_amount']),
    debit: findColumn(keys, ['Debit', 'debit', 'debit_amount']),
    date: findColumn(keys, [
      'Journal Date',
      'journal_date',
      'Date',
      'date',
      'entry_date',
      'transaction_date',
    ]),
    accountId: findColumn(keys, ['account_id', 'Account ID', 'accountId']),
    accountCode: findColumn(keys, ['Account Code', 'account_code', 'code']),
    accountName: findColumn(keys, ['Account', 'account_name', 'Account Name', 'account']),
    accountType: findColumn(keys, ['account_type', 'Account Type', 'account type']),
    parentAccountName: findColumn(keys, ['parent_account_name', 'Parent Account Name']),
    projectName: findColumn(keys, ['project name', 'project_name', 'Project Name', 'project']),
  };
}

function buildQuarterlyWindows(fromStr, toStr) {
  const start = fromStr ? new Date(`${fromStr}T00:00:00Z`) : new Date('2022-01-01T00:00:00Z');
  const end = toStr ? new Date(`${toStr}T00:00:00Z`) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }

  const windows = [];
  let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));

  while (cursor <= end) {
    const windowEnd = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 3, 0)
    );
    const clampedEnd = windowEnd < end ? windowEnd : end;
    windows.push({
      from: cursor.toISOString().slice(0, 10),
      to: clampedEnd.toISOString().slice(0, 10),
    });
    cursor = new Date(
      Date.UTC(clampedEnd.getUTCFullYear(), clampedEnd.getUTCMonth(), clampedEnd.getUTCDate() + 1)
    );
  }
  return windows;
}

function normalizeMonthlySeries(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((row) => ({
      monthKey: String(row?.monthKey || ''),
      year: String(row?.year || ''),
      monthNum: Number(row?.monthNum) || 1,
      monthName: String(row?.monthName || ''),
      netRevenue2: toNum(row?.netRevenue2, 0),
      cogs: toNum(row?.cogs, 0),
      expense2: toNum(row?.expense2, 0),
      exp1: toNum(row?.exp1, 0),
      net: toNum(row?.net, 0),
    }))
    .filter((row) => row.monthKey)
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
}

async function fetchJournalReportEntries(pFrom, pTo, selectedProject, isStale) {
  const probe = await supabase.from('journal_report (2)').select('*').limit(1);
  if (probe.error) throw probe.error;
  if (!probe.data || probe.data.length === 0) {
    return { rows: [], cols: null };
  }

  const cols = detectJournalReportColumns(probe.data[0]);
  const selectedCols = Array.from(
    new Set(
      [
        cols.date,
        cols.credit,
        cols.debit,
        cols.accountId,
        cols.accountCode,
        cols.accountName,
        cols.accountType,
        cols.parentAccountName,
        selectedProject ? cols.projectName : null,
      ].filter(Boolean)
    )
  );
  const selectClause = selectedCols.length > 0 ? selectedCols.map((c) => `"${c}"`).join(',') : '*';

  if (!cols.date) {
    const rows = await fetchRowsPaginated('journal_report (2)', selectClause);
    return { rows, cols };
  }

  const windows = buildQuarterlyWindows(pFrom, pTo);
  const rows = [];
  const CONCURRENCY = 6;

  for (let i = 0; i < windows.length; i += CONCURRENCY) {
    if (isStale?.()) return { rows: [], cols };
    const chunk = windows.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(
      chunk.map((win) =>
        fetchRowsPaginated('journal_report (2)', selectClause, (q) => {
          let next = q.gte(cols.date, win.from).lte(cols.date, win.to);
          if (selectedProject && cols.projectName) {
            next = next.eq(cols.projectName, selectedProject);
          }
          return next;
        })
      )
    );
    for (const part of batchResults) {
      rows.push(...part);
    }
  }

  return { rows, cols };
}

async function computeJournalFallback(pFrom, pTo, selectedProject, isStale) {
  const [coaRows, reportResult, query1Rows] = await Promise.all([
    fetchRowsPaginated(
      'chart of account',
      'account_id,account_code,account_name,account_type,parent_account_name,"English Name"'
    ),
    fetchJournalReportEntries(pFrom, pTo, selectedProject, isStale),
    fetchRowsPaginated(
      'Query1 (2)',
      '"Date","Year","Month","Month Name"',
      (q) => {
        let next = q;
        if (pFrom) next = next.gte('Date', pFrom);
        if (pTo) next = next.lte('Date', pTo);
        return next;
      }
    ).catch(() => []),
  ]);

  if (isStale?.()) return null;

  const journalRows = reportResult.rows || [];
  const jCols = reportResult.cols;

  const calendarByDate = new Map();
  for (const qRow of query1Rows) {
    const d = String(qRow?.Date || '').slice(0, 10);
    if (!d) continue;
    calendarByDate.set(d, {
      year: String(qRow?.Year || d.slice(0, 4)),
      monthNum: Number(qRow?.Month) || Number(d.slice(5, 7)) || 1,
      monthName: String(qRow?.['Month Name'] || '').trim(),
    });
  }

  const coaById = new Map();
  const coaByCode = new Map();
  const coaByName = new Map();
  for (const acc of coaRows) {
    if (acc?.account_id != null) {
      coaById.set(String(acc.account_id).trim().toLowerCase(), acc);
    }
    if (acc?.account_code) {
      coaByCode.set(String(acc.account_code).trim().toLowerCase(), acc);
    }
    if (acc?.account_name) {
      coaByName.set(String(acc.account_name).trim().toLowerCase(), acc);
    }
    if (acc?.['English Name']) {
      coaByName.set(String(acc['English Name']).trim().toLowerCase(), acc);
    }
  }

  let dpSum = 0;
  const monthlyMap = new Map();

  if (jCols) {
    for (const row of journalRows) {
      const idKey = jCols.accountId ? String(row?.[jCols.accountId] ?? '').trim().toLowerCase() : '';
      const codeKey = jCols.accountCode ? String(row?.[jCols.accountCode] ?? '').trim().toLowerCase() : '';
      const nameKey = jCols.accountName ? String(row?.[jCols.accountName] ?? '').trim().toLowerCase() : '';

      const acc =
        (idKey && coaById.get(idKey)) ||
        (codeKey && coaByCode.get(codeKey)) ||
        (nameKey && coaByName.get(nameKey));

      const rawType = (jCols.accountType ? row?.[jCols.accountType] : null) ?? acc?.account_type;
      const accType = String(rawType || '').trim().toLowerCase();
      if (!accType) continue;

      const rawParent = (jCols.parentAccountName ? row?.[jCols.parentAccountName] : null) ?? acc?.parent_account_name;
      const parentName = String(rawParent ?? '').trim();
      const credit = toNum(jCols.credit ? row?.[jCols.credit] : 0, 0) || 0;
      const debit = toNum(jCols.debit ? row?.[jCols.debit] : 0, 0) || 0;

      if (LIABILITY_TYPES.has(accType)) {
        dpSum += credit;
      }

      const fullDate = jCols.date ? String(row?.[jCols.date] || '').slice(0, 10) : '';
      if (fullDate) {
        const cal = calendarByDate.get(fullDate);
        const year = cal?.year || fullDate.slice(0, 4);
        const monthNum = cal?.monthNum || Number(fullDate.slice(5, 7)) || 1;
        const monthName = cal?.monthName || MONTH_NAMES[monthNum - 1] || fullDate.slice(5, 7);
        const monthKey = `${year}-${String(monthNum).padStart(2, '0')}`;

        const bucket = monthlyMap.get(monthKey) || {
          monthKey,
          year,
          monthNum,
          monthName,
          netRevenue2: 0,
          cogs: 0,
          expense2: 0,
          exp1: 0,
          net: 0,
        };

        if (INCOME_TYPES.has(accType)) {
          bucket.netRevenue2 += credit - debit;
        } else if (accType === 'cost_of_goods_sold') {
          bucket.cogs += debit - credit;
        } else if (EXPENSE_TYPES.has(accType) && parentName !== OPERATING_EXPENSE_PARENT) {
          bucket.expense2 += debit - credit;
        }

        bucket.exp1 = -(bucket.cogs + bucket.expense2);
        bucket.net = bucket.netRevenue2 + bucket.exp1;
        monthlyMap.set(monthKey, bucket);
      }
    }
  }

  return {
    totalDp: dpSum,
    monthlyData: Array.from(monthlyMap.values()).sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey)
    ),
    emptyJournal: journalRows.length === 0,
  };
}

async function fetchProjectFilteredRpcKpis(rpcParamsWithProject) {
  const rpcNames = [
    ['netRevenue', 'm_net_revenew_2'],
    ['cogs', 'm_final_cogs'],
    ['expense', 'm_expense_2'],
    ['operatingExpense', 'm_expense_3'],
    ['grossProfit', 'm_gross_profit'],
    ['operatingProfit', 'm_operating_profit'],
    ['netProfit', 'm_net_profit'],
    ['currentLiability', 'm_current_liability'],
    ['totalAssets', 'm_total_assets'],
    ['currentAssets', 'm_current_assets'],
    ['pureCurrentAssets', 'm_pure_current_assets'],
    ['liquidity', 'm_liquidity'],
    ['quickRatio', 'm_quick_ratios'],
    ['performance', 'm_performance'],
    ['currentRatio', 'm_current_ratios'],
    ['target2026Pct', 'm_kpis'],
  ];

  const settled = await Promise.allSettled(
    rpcNames.map(([, fn]) => supabase.rpc(fn, rpcParamsWithProject))
  );

  const result = {};
  for (let i = 0; i < rpcNames.length; i += 1) {
    const [key] = rpcNames[i];
    const res = settled[i];
    if (res.status === 'fulfilled' && !res.value?.error) {
      result[key] = toNum(res.value.data);
    } else {
      result[key] = null;
    }
  }
  return result;
}

export function useFinancialKpis({ dateFrom = '', dateTo = '', project = 'All' } = {}) {
  const { user, isDemoMode } = useAuth();
  const [kpis, setKpis] = useState(EMPTY_KPIS);
  const [waterfall, setWaterfall] = useState([]);
  const [expenseBreakdown, setExpenseBreakdown] = useState([]);
  const [monthlySeries, setMonthlySeries] = useState([]);
  const [projects, setProjects] = useState(() => projectsCache || []);
  const [loading, setLoading] = useState(true);
  const [expensesLoading, setExpensesLoading] = useState(true);
  const [monthlyLoading, setMonthlyLoading] = useState(true);
  const [error, setError] = useState(null);
  const [monthlyError, setMonthlyError] = useState(null);
  const [sourceNotes, setSourceNotes] = useState({
    monthlySource: 'Journal + chart of account',
    totalDpSource: 'Journal + chart of account',
  });
  const requestIdRef = useRef(0);

  // Load distinct project names once (deduplicated across StrictMode remounts)
  useEffect(() => {
    let active = true;
    if (!isSupabaseConfigured || !supabase || isDemoMode) {
      setProjects([]);
      return () => { active = false; };
    }

    if (projectsCache) {
      setProjects(projectsCache);
      return () => { active = false; };
    }

    async function loadProjects() {
      if (!inFlightProjects) {
        inFlightProjects = supabase
          .from('project (f)')
          .select('project_name')
          .order('project_name', { ascending: true })
          .then(({ data, error: projError }) => {
            if (projError || !Array.isArray(data)) return [];
            return Array.from(
              new Set(
                data
                  .map((r) => String(r?.project_name || '').trim())
                  .filter(Boolean)
              )
            ).sort((a, b) => a.localeCompare(b));
          })
          .finally(() => {
            inFlightProjects = null;
          });
      }

      const names = await inFlightProjects;
      if (names.length > 0) projectsCache = names;
      if (active) setProjects(names);
    }

    loadProjects();
    return () => { active = false; };
  }, [isDemoMode]);

  const fetchFinancialData = useCallback(async (forceRefresh = false) => {
    const reqId = ++requestIdRef.current;
    const isStale = () => reqId !== requestIdRef.current;

    if (!isSupabaseConfigured || !supabase || isDemoMode) {
      FINANCIAL_CACHE.clear();
      setKpis(EMPTY_KPIS);
      setWaterfall([]);
      setExpenseBreakdown([]);
      setMonthlySeries([]);
      setError(null);
      setMonthlyError(null);
      setLoading(false);
      setExpensesLoading(false);
      setMonthlyLoading(false);
      return;
    }

    const pFrom = dateFrom || null;
    const pTo = dateTo || null;
    const selectedProject = project && project !== 'All' ? project : null;
    const cacheKey = `${user?.id || 'anon'}|${pFrom || ''}|${pTo || ''}|${selectedProject || ''}`;

    if (forceRefresh) {
      FINANCIAL_CACHE.delete(cacheKey);
      IN_FLIGHT_EXPENSES.delete(cacheKey);
      IN_FLIGHT_PRIMARY.delete(cacheKey);
      IN_FLIGHT_MONTHLY.delete(cacheKey);
    } else {
      const cached = FINANCIAL_CACHE.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        setKpis(cached.data.kpis);
        setWaterfall(cached.data.waterfall);
        setExpenseBreakdown(cached.data.expenseBreakdown);
        setMonthlySeries(cached.data.monthlySeries);
        setSourceNotes(cached.data.sourceNotes);
        setError(cached.data.error);
        setMonthlyError(cached.data.monthlyError);
        setLoading(false);
        setExpensesLoading(false);
        setMonthlyLoading(false);
        return;
      }
    }

    setLoading(true);
    setExpensesLoading(true);
    setMonthlyLoading(true);
    setError(null);
    setMonthlyError(null);

    try {
      // Stream A (fast ~0.4s): Expenses Breakdown
      let expensesPromise = IN_FLIGHT_EXPENSES.get(cacheKey);
      if (!expensesPromise) {
        expensesPromise = supabase
          .rpc('get_expenses_summary', { p_from: pFrom, p_to: pTo })
          .then((res) => {
            if (res.error) {
              return { slices: [], error: `get_expenses_summary: ${res.error.message}` };
            }
            const expSum = firstRow(res.data);
            const slices = [
              { name: 'Operating Expenses', value: Math.abs(toNum(expSum.operating_expenses, 0)) },
              { name: 'COGS Expenses', value: Math.abs(toNum(expSum.be_cogs, 0)) },
              { name: 'Direct Expenses', value: Math.abs(toNum(expSum.be_exp, 0)) },
              { name: 'Other Expenses', value: Math.abs(toNum(expSum.be_exp_2, 0)) },
              { name: 'Unallocated Pool', value: Math.abs(toNum(expSum.unallocated_exp_pool, 0)) },
            ].filter((slice) => slice.value > 0);
            return { slices, error: null };
          })
          .catch((err) => ({
            slices: [],
            error: `get_expenses_summary: ${err?.message || 'RPC failed'}`,
          }))
          .finally(() => {
            IN_FLIGHT_EXPENSES.delete(cacheKey);
          });
        IN_FLIGHT_EXPENSES.set(cacheKey, expensesPromise);
      }

      // Stream B (~3s): Primary Overview KPIs + Statement Structure (deduplicated across StrictMode)
      let primaryPromise = IN_FLIGHT_PRIMARY.get(cacheKey);
      if (!primaryPromise) {
        primaryPromise = (async () => {
          const [overviewRes, statementStructureRes, projectKpisRes] = await Promise.allSettled([
            supabase.rpc('get_financial_overview', { p_from: pFrom, p_to: pTo }),
            supabase
              .from('Statement Structure')
              .select('"Order","Category"')
              .order('Order', { ascending: true }),
            selectedProject
              ? fetchProjectFilteredRpcKpis({
                  p_from: pFrom,
                  p_to: pTo,
                  p_project: selectedProject,
                })
              : Promise.resolve(null),
          ]);

          const unwrapRpc = (settledItem, rpcLabel) => {
            if (settledItem.status === 'rejected') {
              return { data: null, error: `${rpcLabel}: ${settledItem.reason?.message || 'RPC failed'}` };
            }
            if (settledItem.value?.error) {
              return { data: null, error: `${rpcLabel}: ${settledItem.value.error.message}` };
            }
            return { data: settledItem.value?.data ?? null, error: null };
          };

          const overview = unwrapRpc(overviewRes, 'get_financial_overview');
          const statementStructure = unwrapRpc(statementStructureRes, 'Statement Structure');
          const projectKpis =
            projectKpisRes.status === 'fulfilled' ? projectKpisRes.value : null;

          // Only fall back to get_journal_kpis if get_financial_overview failed or returned empty
          let journalKpis = { data: null, error: null };
          if (overview.error || !overview.data || (Array.isArray(overview.data) && overview.data.length === 0)) {
            const jkAttempt = await supabase.rpc('get_journal_kpis', { p_from: pFrom, p_to: pTo });
            if (jkAttempt.error) {
              journalKpis = { data: null, error: `get_journal_kpis: ${jkAttempt.error.message}` };
            } else {
              journalKpis = { data: jkAttempt.data ?? null, error: null };
            }
          }

          const ov = firstRow(overview.data);
          const jk = firstRow(journalKpis.data);

          const pickMetric = (projKey, ovVal, jkVal) => {
            if (selectedProject && projectKpis && projectKpis[projKey] !== null) {
              return projectKpis[projKey];
            }
            return toNum(ovVal, toNum(jkVal));
          };

          const netRevenue = pickMetric('netRevenue', ov.net_revenue_2, jk.net_revenue_2);
          const cogs = pickMetric('cogs', ov.final_cogs ?? ov.cogs_measure, jk.final_cogs ?? jk.cogs_measure);
          const expense = pickMetric('expense', ov.expense_2, jk.expense_2);
          const operatingExpense = pickMetric('operatingExpense', ov.expense_3, jk.expense_3);

          const grossProfit =
            selectedProject && projectKpis?.grossProfit !== null
              ? projectKpis.grossProfit
              : toNum(
                  ov.gross_profit,
                  netRevenue !== null && cogs !== null && operatingExpense !== null
                    ? netRevenue - cogs - operatingExpense
                    : null
                );

          const operatingProfit =
            selectedProject && projectKpis?.operatingProfit !== null
              ? projectKpis.operatingProfit
              : toNum(ov.operating_profit);

          const netProfit =
            selectedProject && projectKpis?.netProfit !== null
              ? projectKpis.netProfit
              : toNum(
                  ov.net_profit,
                  grossProfit !== null && expense !== null
                    ? grossProfit - expense
                    : null
                );

          const currentLiability = pickMetric(
            'currentLiability',
            ov.current_liability ?? ov.current_liability_2,
            jk.current_liability ?? jk.current_liability_2
          );
          const totalAssets = pickMetric('totalAssets', ov.total_assets, jk.total_assets);
          const currentAssets = pickMetric('currentAssets', ov.current_assets, jk.current_assets);
          const pureCurrentAssets = pickMetric(
            'pureCurrentAssets',
            ov.pure_current_assets,
            jk.pure_current_assets
          );
          const liquidity = pickMetric('liquidity', ov.liquidity, jk.liquidity);

          const rawQuickRatio = pickMetric('quickRatio', ov.quick_ratio, jk.quick_ratio);
          const quickRatio =
            rawQuickRatio !== null
              ? rawQuickRatio
              : currentLiability && pureCurrentAssets !== null
                ? pureCurrentAssets / currentLiability
                : null;

          const rawCurrentRatio = pickMetric('currentRatio', ov.current_ratio, jk.current_ratio);
          const currentRatio =
            rawCurrentRatio !== null
              ? rawCurrentRatio
              : currentLiability && currentAssets !== null
                ? currentAssets / currentLiability
                : null;

          const computedPerfPct =
            totalAssets && netProfit !== null ? (netProfit / totalAssets) * 100 : null;
          const rawPerformance =
            selectedProject && projectKpis?.performance !== null
              ? projectKpis.performance
              : ov.performance;
          const performance = normalizePercentValue(rawPerformance, computedPerfPct);

          const computedTargetPct =
            netRevenue !== null ? (netRevenue / TARGET_2026_AMOUNT) * 100 : null;
          const rawTarget = pickMetric('target2026Pct', ov.kpis_target_ratio, jk.kpis_target_ratio);
          const target2026Pct = normalizePercentValue(rawTarget, computedTargetPct);

          // Build waterfall directly from Statement Structure + overview KPIs (avoids redundant 3s DB scan)
          const structureRows =
            Array.isArray(statementStructure.data) && statementStructure.data.length > 0
              ? statementStructure.data
              : [
                  { Order: 1, Category: 'Net Revenue' },
                  { Order: 2, Category: 'Total Operating Expenses' },
                  { Order: 3, Category: 'Cost of Goods Sold' },
                ];

          const resolveWaterfallValue = (categoryName) => {
            const normalized = String(categoryName || '').trim().toLowerCase();
            if (normalized === 'net revenue') return netRevenue;
            if (normalized === 'cost of goods sold') return cogs !== null ? -cogs : null;
            if (normalized === 'total operating expenses') {
              if (expense === null && operatingExpense === null) return null;
              return -((expense || 0) + (operatingExpense || 0));
            }
            return null;
          };

          let waterfallRows = [];
          for (const item of structureRows) {
            const cat = String(item?.Category || '').trim();
            const val = resolveWaterfallValue(cat);
            if (val !== null && Number.isFinite(val)) {
              waterfallRows.push({
                sortOrder: item?.Order ?? waterfallRows.length + 1,
                category: cat,
                amount: val,
                isTotal: false,
              });
            }
          }

          if (waterfallRows.length > 0) {
            const finalTotal = waterfallRows.reduce((s, r) => s + r.amount, 0);
            waterfallRows.push({
              sortOrder: 999,
              category: 'Total',
              amount: finalTotal,
              isTotal: true,
            });
          } else if (!selectedProject) {
            const wfFallback = await supabase.rpc('get_waterfall_statement', {
              p_from: pFrom,
              p_to: pTo,
            });
            if (!wfFallback.error && Array.isArray(wfFallback.data) && wfFallback.data.length > 0) {
              waterfallRows = [...wfFallback.data]
                .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
                .map((row) => ({
                  sortOrder: row.sort_order ?? 0,
                  category: String(row.category || ''),
                  amount: toNum(row.amount, 0),
                  isTotal:
                    String(row.category || '').toLowerCase() === 'total' ||
                    String(row.category || '').toLowerCase() === 'net profit',
                }));
              if (!waterfallRows.some((r) => r.isTotal)) {
                waterfallRows.push({
                  sortOrder: 999,
                  category: 'Total',
                  amount: waterfallRows.reduce((s, r) => s + (r.amount || 0), 0),
                  isTotal: true,
                });
              }
            }
          }

          const overviewSlices = [
            { name: 'Operating Expenses (Exp 3)', value: Math.abs(operatingExpense || 0) },
            { name: 'Other Expenses (Exp 2)', value: Math.abs(expense || 0) },
            { name: 'Additional Expenses (Exp 4)', value: Math.abs(toNum(ov.expense_4 ?? jk.expense_4, 0)) },
          ].filter((slice) => slice.value > 0);

          const primaryErrors = [overview.error, journalKpis.error].filter(Boolean);

          return {
            baseKpis: {
              netRevenue,
              cogs,
              expense,
              operatingExpense,
              grossProfit,
              operatingProfit,
              netProfit,
              currentLiability,
              totalAssets,
              currentAssets,
              pureCurrentAssets,
              liquidity,
              totalDp: null,
              dpBalance: currentLiability,
              quickRatio,
              performance,
              currentRatio,
              target2026Pct,
            },
            waterfallRows,
            overviewSlices,
            primaryErrors,
          };
        })().finally(() => {
          IN_FLIGHT_PRIMARY.delete(cacheKey);
        });
        IN_FLIGHT_PRIMARY.set(cacheKey, primaryPromise);
      }

      // Render Expense Breakdown immediately (~0.4s) without waiting for Overview
      let expensesRes = null;
      const expensesDone = expensesPromise.then((res) => {
        expensesRes = res;
        if (isStale()) return res;
        if (res.slices.length > 0) {
          setExpenseBreakdown(res.slices);
          setExpensesLoading(false);
        }
        return res;
      });

      const primaryResult = await primaryPromise;
      if (isStale()) return;

      const resolvedExpenses = expensesRes || (await expensesDone);
      if (isStale()) return;

      const finalExpenseSlices =
        resolvedExpenses.slices.length > 0
          ? resolvedExpenses.slices
          : primaryResult.overviewSlices;

      const allPrimaryErrors = [
        ...primaryResult.primaryErrors,
        resolvedExpenses.slices.length === 0 ? resolvedExpenses.error : null,
      ].filter(Boolean);
      const primaryErrorMsg = allPrimaryErrors.length > 0 ? allPrimaryErrors.join(' | ') : null;

      setExpenseBreakdown(finalExpenseSlices);
      setExpensesLoading(false);
      setWaterfall(primaryResult.waterfallRows);
      setError(primaryErrorMsg);
      setKpis(primaryResult.baseKpis);
      setLoading(false);

      // Stream C (~1.5-2.2s): Run Monthly & Total DP after primary overview frees Postgres CPU
      let monthlyPromise = IN_FLIGHT_MONTHLY.get(cacheKey);
      if (!monthlyPromise) {
        monthlyPromise = (async () => {
          const rpcRes = await supabase.rpc('get_financial_monthly_and_dp', {
            p_from: pFrom,
            p_to: pTo,
            p_project: selectedProject,
          });

          const fastMonthlyPayload = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
          const hasFastMonthlyRpc =
            !rpcRes.error &&
            fastMonthlyPayload &&
            typeof fastMonthlyPayload === 'object' &&
            Array.isArray(fastMonthlyPayload.monthly);

          if (hasFastMonthlyRpc) {
            const normalizedMonthly = normalizeMonthlySeries(fastMonthlyPayload.monthly);
            return {
              totalDp: toNum(fastMonthlyPayload.total_dp, 0),
              monthlyData: normalizedMonthly,
              monthlyError:
                normalizedMonthly.length === 0
                  ? 'No rows returned from journal_report (2) for the selected filter.'
                  : null,
              sourceNotes: {
                monthlySource: 'Supabase RPC (get_financial_monthly_and_dp)',
                totalDpSource: 'Supabase RPC (get_financial_monthly_and_dp)',
              },
            };
          }

          // Only use raw table pagination fallback if the RPC does not exist yet
          if (isMissingRpcError(rpcRes.error)) {
            const fallback = await computeJournalFallback(pFrom, pTo, selectedProject);
            return {
              totalDp: fallback.totalDp,
              monthlyData: fallback.monthlyData,
              monthlyError: fallback.emptyJournal
                ? 'No rows returned from journal_report (2) for the selected filter.'
                : null,
              sourceNotes: {
                monthlySource: 'journal_report (2) + chart of account',
                totalDpSource: fallback.totalDp !== null ? 'Journal + chart of account' : 'Unavailable',
              },
            };
          }

          return {
            totalDp: null,
            monthlyData: [],
            monthlyError:
              rpcRes.error?.message || 'Unable to load monthly data from get_financial_monthly_and_dp.',
            sourceNotes: {
              monthlySource: 'Unavailable',
              totalDpSource: 'Unavailable',
            },
          };
        })().finally(() => {
          IN_FLIGHT_MONTHLY.delete(cacheKey);
        });
        IN_FLIGHT_MONTHLY.set(cacheKey, monthlyPromise);
      }

      const monthlyResult = await monthlyPromise;
      if (isStale()) return;

      const finalKpis = { ...primaryResult.baseKpis, totalDp: monthlyResult.totalDp };
      setMonthlySeries(monthlyResult.monthlyData);
      setMonthlyError(monthlyResult.monthlyError);
      setSourceNotes(monthlyResult.sourceNotes);
      setKpis(finalKpis);
      setMonthlyLoading(false);

      if (!primaryErrorMsg && !monthlyResult.monthlyError) {
        FINANCIAL_CACHE.set(cacheKey, {
          timestamp: Date.now(),
          data: {
            kpis: finalKpis,
            waterfall: primaryResult.waterfallRows,
            expenseBreakdown: finalExpenseSlices,
            monthlySeries: monthlyResult.monthlyData,
            sourceNotes: monthlyResult.sourceNotes,
            error: null,
            monthlyError: null,
          },
        });
      }
    } catch (err) {
      if (isStale()) return;
      setError(err?.message || 'Unable to load financial KPIs from Supabase.');
      setLoading(false);
      setExpensesLoading(false);
      setMonthlyLoading(false);
    }
  }, [dateFrom, dateTo, project, user?.id, isDemoMode]);

  useEffect(() => {
    fetchFinancialData(false);
  }, [fetchFinancialData]);

  const refetch = useCallback(() => fetchFinancialData(true), [fetchFinancialData]);

  return {
    kpis,
    waterfall,
    expenseBreakdown,
    monthlySeries,
    projects,
    sourceNotes,
    loading,
    expensesLoading,
    monthlyLoading,
    error,
    monthlyError,
    refetch,
  };
}
