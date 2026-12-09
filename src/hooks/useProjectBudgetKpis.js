import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { fetchTableColumnSum } from './useDashboardData';

const INITIAL_KPIS = {
  totalSoPrice: 0,
  totalSoCount: 0,
  totalCreditNotes: 0,
  totalCreditNotesCount: 0,
  soUninvoiced: null,
  soUncollected: null,
  totalInvoices: null,
  collectedAmount: null,
  advancedPayment: null,
  directCogs: null,
  inventoryCogs: null,
  totalCogs: null,
  cogsPercent: null,
  totalExp: null,
  directExp: null,
  indirectExp: null,
  grossProfit: null,
  operatingProfit: null,
  netProfit: null,
  taxes: null,
};

function toNum(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function firstRow(rpcData) {
  if (Array.isArray(rpcData)) return rpcData[0] || {};
  return rpcData && typeof rpcData === 'object' ? rpcData : {};
}

export function useProjectBudgetKpis() {
  const { isDemoMode } = useAuth();
  const [kpis, setKpis] = useState(INITIAL_KPIS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchBudgetKpis = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (!isSupabaseConfigured || !supabase || isDemoMode) {
      setKpis(INITIAL_KPIS);
      setLoading(false);
      return;
    }

    try {
      const settled = await Promise.allSettled([
        fetchTableColumnSum('S O', 'Total SO Price'),
        fetchTableColumnSum('creditnotes', 'total'),
        supabase.rpc('get_invoices_summary'),
        supabase.rpc('get_customerpayments_summary'),
        supabase.rpc('get_total_bills_summary'),
        supabase.rpc('get_expenses_summary'),
        supabase.rpc('get_so_by_project'),
        supabase.rpc('m_direct_exp'),
        supabase.from('project (f)').select('"EX/SO","TOTAL EX/SO"'),
      ]);

      const unwrap = (idx, fallbackVal) => {
        const res = settled[idx];
        if (res.status === 'rejected') return { val: fallbackVal, err: res.reason?.message };
        const val = res.value;
        if (val && typeof val === 'object' && 'error' in val && val.error) {
          return { val: fallbackVal, err: val.error.message };
        }
        return { val, err: null };
      };

      const soR = unwrap(0, { total: 0, count: 0 });
      const cnR = unwrap(1, { total: 0, count: 0 });
      const invR = unwrap(2, { data: null });
      const payR = unwrap(3, { data: null });
      const billsR = unwrap(4, { data: null });
      const expR = unwrap(5, { data: null });
      const soProjR = unwrap(6, { data: null });
      const directExpR = unwrap(7, { data: null });
      const projExR = unwrap(8, { data: null });

      const errors = [soR, cnR, invR, payR, billsR, expR, soProjR, directExpR, projExR]
        .map((r) => r.err)
        .filter(Boolean);
      if (errors.length > 0) {
        setError(errors[0]);
      }

      const soResult = soR.val;
      const creditNotesResult = cnR.val;
      const inv = firstRow(invR.val?.data);
      const pay = firstRow(payR.val?.data);
      const bills = firstRow(billsR.val?.data);
      const exp = firstRow(expR.val?.data);
      const soRows = Array.isArray(soProjR.val?.data) ? soProjR.val.data : [];
      const projectRows = Array.isArray(projExR.val?.data) ? projExR.val.data : [];
      const directExpScalar = directExpR.val?.data;

      const salesOrdersTotal = soRows.reduce((sum, row) => sum + toNum(row?.total_so), 0);
      const sumProjectExSo = projectRows.reduce((sum, row) => sum + toNum(row?.['EX/SO']), 0);
      const sumProjectTotalExSo = projectRows.reduce(
        (sum, row) => sum + toNum(row?.['TOTAL EX/SO']),
        0
      );

      // Sales & Collections
      const totalInvoiceRaw = toNum(inv.total_invoice);
      const totalInvoices =
        inv.total_invoices_price != null
          ? toNum(inv.total_invoices_price)
          : totalInvoiceRaw;
      const collectedAmount =
        pay.total_amount_converted != null
          ? toNum(pay.total_amount_converted)
          : toNum(pay.total_amount_applied);
      const withholdingTax = toNum(pay.total_withholding_tax);
      const advancedPayment = toNum(pay.unique_unused_amount);

      const soUninvoiced =
        salesOrdersTotal - totalInvoiceRaw + toNum(creditNotesResult.total);
      const soUncollected =
        pay.so_remaining != null
          ? toNum(pay.so_remaining)
          : salesOrdersTotal - (collectedAmount + withholdingTax);

      // Costs & Expenses
      const directCogs = toNum(bills.b_cogs);
      const inventoryCogs = toNum(
        bills.inventory_journal_balance ?? inv.inventory_journal_balance
      );
      const totalCogs =
        bills.total_with_inventory_journ != null
          ? toNum(bills.total_with_inventory_journ)
          : inventoryCogs + directCogs;
      const cogsPercent =
        totalInvoiceRaw !== 0 ? (totalCogs / totalInvoiceRaw) * 100 : null;

      const totalExp = totalCogs + sumProjectTotalExSo;
      const directExp =
        directExpScalar != null
          ? toNum(directExpScalar)
          : toNum(bills.direct_exp) + toNum(exp.be_exp);
      const indirectExp = sumProjectExSo;

      // Profitability & Taxes
      const taxes = toNum(inv.taxes);
      const grossProfit = totalInvoices - totalCogs;
      const operatingProfit = totalInvoices - totalCogs - sumProjectTotalExSo;
      const netProfit =
        totalInvoiceRaw - totalCogs - sumProjectTotalExSo - taxes;

      setKpis({
        totalSoPrice: soResult.total,
        totalSoCount: soResult.count,
        totalCreditNotes: creditNotesResult.total,
        totalCreditNotesCount: creditNotesResult.count,
        soUninvoiced,
        soUncollected,
        totalInvoices,
        collectedAmount,
        advancedPayment,
        directCogs,
        inventoryCogs,
        totalCogs,
        cogsPercent,
        totalExp,
        directExp,
        indirectExp,
        grossProfit,
        operatingProfit,
        netProfit,
        taxes,
      });
    } catch (err) {
      setError(err?.message || 'Unable to load Project Budget KPIs from Supabase.');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode]);

  useEffect(() => {
    fetchBudgetKpis();
  }, [fetchBudgetKpis]);

  return {
    kpis,
    loading,
    error,
    refetch: fetchBudgetKpis,
  };
}
