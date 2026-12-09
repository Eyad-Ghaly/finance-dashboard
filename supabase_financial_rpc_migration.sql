-- ============================================================================
-- Financial KPIs Performance Optimization — Supabase RPC Migration (v2)
-- Run this once in the Supabase Dashboard -> SQL Editor.
--
-- Improvements in v2:
--   1. Only creates Chart of Accounts joins for columns that actually exist
--      on "journal_report (2)" (avoids unused CTEs / joins).
--   2. Aggregates directly by year/month without scanning "Query1 (2)".
--   3. Sets statement_timeout = '30s' on the function so heavy views do not
--      fail with Supabase's default 8s statement timeout under concurrency.
-- ============================================================================

do $setup$
declare
  v_jr_table_type text;
  v_has_coa boolean;

  -- journal_report (2) columns & types
  v_jr_credit_col text;
  v_jr_credit_type text;
  v_jr_debit_col text;
  v_jr_debit_type text;
  v_jr_date_col text;
  v_jr_date_type text;
  v_jr_acc_id_col text;
  v_jr_acc_code_col text;
  v_jr_acc_name_col text;
  v_jr_acc_type_col text;
  v_jr_parent_col text;
  v_jr_project_col text;

  -- chart of account columns
  v_coa_id_col text;
  v_coa_code_col text;
  v_coa_name_col text;
  v_coa_eng_col text;
  v_coa_type_col text;
  v_coa_parent_col text;

  -- Dynamic SQL fragments
  v_jr_date_expr text;
  v_jr_date_filter text;
  v_jr_credit_expr text;
  v_jr_debit_expr text;
  v_jr_type_expr text;
  v_jr_parent_expr text;
  v_jr_project_filter text;

  v_coa_ctes text := '';
  v_coa_joins text := '';
  v_acc_type_case text := '';
  v_parent_case text := '';
  v_need_coa boolean := false;
  v_has_id_join boolean := false;
  v_has_code_join boolean := false;
  v_has_name_join boolean := false;
  v_fn_sql text;
begin
  select t.table_type
  into v_jr_table_type
  from information_schema.tables t
  where t.table_schema = 'public'
    and t.table_name = 'journal_report (2)'
  limit 1;

  if v_jr_table_type is null then
    raise exception 'Table or view public."journal_report (2)" was not found.';
  end if;

  -- 1. Discover columns on "journal_report (2)"
  select c.column_name, c.data_type into v_jr_credit_col, v_jr_credit_type
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'journal_report (2)'
    and lower(c.column_name) = any(array['credit', 'credit_amount'])
  order by
    coalesce(array_position(array['Credit', 'credit', 'credit_amount'], c.column_name), 999),
    coalesce(array_position(array['credit', 'credit_amount'], lower(c.column_name)), 999)
  limit 1;

  select c.column_name, c.data_type into v_jr_debit_col, v_jr_debit_type
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'journal_report (2)'
    and lower(c.column_name) = any(array['debit', 'debit_amount'])
  order by
    coalesce(array_position(array['Debit', 'debit', 'debit_amount'], c.column_name), 999),
    coalesce(array_position(array['debit', 'debit_amount'], lower(c.column_name)), 999)
  limit 1;

  if v_jr_credit_col is null or v_jr_debit_col is null then
    raise exception 'Credit/Debit columns not found in public."journal_report (2)".';
  end if;

  select c.column_name, c.data_type into v_jr_date_col, v_jr_date_type
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'journal_report (2)'
    and lower(c.column_name) = any(array['journal date', 'journal_date', 'date', 'entry_date', 'transaction_date'])
  order by
    coalesce(array_position(array['Journal Date', 'journal_date', 'Date', 'date', 'entry_date', 'transaction_date'], c.column_name), 999),
    coalesce(array_position(array['journal date', 'journal_date', 'date', 'entry_date', 'transaction_date'], lower(c.column_name)), 999)
  limit 1;

  select c.column_name into v_jr_acc_id_col
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'journal_report (2)'
    and lower(c.column_name) = any(array['account_id', 'account id', 'accountid'])
  order by
    coalesce(array_position(array['account_id', 'Account ID', 'accountId'], c.column_name), 999),
    coalesce(array_position(array['account_id', 'account id', 'accountid'], lower(c.column_name)), 999)
  limit 1;

  select c.column_name into v_jr_acc_code_col
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'journal_report (2)'
    and lower(c.column_name) = any(array['account code', 'account_code', 'code'])
  order by
    coalesce(array_position(array['Account Code', 'account_code', 'code'], c.column_name), 999),
    coalesce(array_position(array['account code', 'account_code', 'code'], lower(c.column_name)), 999)
  limit 1;

  select c.column_name into v_jr_acc_name_col
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'journal_report (2)'
    and lower(c.column_name) = any(array['account', 'account_name', 'account name'])
  order by
    coalesce(array_position(array['Account', 'account_name', 'Account Name', 'account'], c.column_name), 999),
    coalesce(array_position(array['account', 'account_name', 'account name'], lower(c.column_name)), 999)
  limit 1;

  select c.column_name into v_jr_acc_type_col
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'journal_report (2)'
    and lower(c.column_name) = any(array['account_type', 'account type'])
  order by
    coalesce(array_position(array['account_type', 'Account Type', 'account type'], c.column_name), 999),
    coalesce(array_position(array['account_type', 'account type'], lower(c.column_name)), 999)
  limit 1;

  select c.column_name into v_jr_parent_col
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'journal_report (2)'
    and lower(c.column_name) = any(array['parent_account_name', 'parent account name'])
  order by
    coalesce(array_position(array['parent_account_name', 'Parent Account Name'], c.column_name), 999),
    coalesce(array_position(array['parent_account_name', 'parent account name'], lower(c.column_name)), 999)
  limit 1;

  select c.column_name into v_jr_project_col
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'journal_report (2)'
    and lower(c.column_name) = any(array['project name', 'project_name', 'project'])
  order by
    coalesce(array_position(array['project name', 'project_name', 'Project Name', 'project'], c.column_name), 999),
    coalesce(array_position(array['project name', 'project_name', 'project'], lower(c.column_name)), 999)
  limit 1;

  -- Build safe expressions for journal_report (2)
  if v_jr_date_col is null then
    v_jr_date_expr := 'null::date';
    v_jr_date_filter := 'true';
  elsif v_jr_date_type = 'date' then
    v_jr_date_expr := format('jr.%I', v_jr_date_col);
    v_jr_date_filter := format(
      '(p_from is null or jr.%I >= p_from) and (p_to is null or jr.%I <= p_to)',
      v_jr_date_col, v_jr_date_col
    );
  elsif v_jr_date_type = 'timestamp without time zone' then
    v_jr_date_expr := format('jr.%I::date', v_jr_date_col);
    v_jr_date_filter := format(
      '(p_from is null or jr.%I >= p_from::timestamp) and (p_to is null or jr.%I < (p_to + 1)::timestamp)',
      v_jr_date_col, v_jr_date_col
    );
  elsif v_jr_date_type = 'timestamp with time zone' then
    v_jr_date_expr := format('(jr.%I at time zone ''UTC'')::date', v_jr_date_col);
    v_jr_date_filter := format(
      '(p_from is null or jr.%I >= (p_from::timestamp at time zone ''UTC'')) and (p_to is null or jr.%I < ((p_to + 1)::timestamp at time zone ''UTC''))',
      v_jr_date_col, v_jr_date_col
    );
  else
    v_jr_date_expr := format(
      'case when left(trim(coalesce(jr.%I::text, '''')), 10) ~ ''^\d{4}-\d{2}-\d{2}$'' then left(trim(jr.%I::text), 10)::date else null end',
      v_jr_date_col, v_jr_date_col
    );
    v_jr_date_filter := format(
      '(p_from is null or (left(trim(coalesce(jr.%I::text, '''')), 10) ~ ''^\d{4}-\d{2}-\d{2}$'' and left(trim(jr.%I::text), 10)::date >= p_from)) and (p_to is null or (left(trim(coalesce(jr.%I::text, '''')), 10) ~ ''^\d{4}-\d{2}-\d{2}$'' and left(trim(jr.%I::text), 10)::date <= p_to))',
      v_jr_date_col, v_jr_date_col, v_jr_date_col, v_jr_date_col
    );
  end if;

  if v_jr_credit_type in ('smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision', 'decimal') then
    v_jr_credit_expr := format('coalesce(jr.%I, 0)::numeric', v_jr_credit_col);
  else
    v_jr_credit_expr := format(
      'case when replace(trim(coalesce(jr.%I::text, '''')), '','', '''') ~ ''^-?([0-9]+(\.[0-9]+)?|\.[0-9]+)$'' then replace(trim(jr.%I::text), '','', '''')::numeric else 0::numeric end',
      v_jr_credit_col, v_jr_credit_col
    );
  end if;

  if v_jr_debit_type in ('smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision', 'decimal') then
    v_jr_debit_expr := format('coalesce(jr.%I, 0)::numeric', v_jr_debit_col);
  else
    v_jr_debit_expr := format(
      'case when replace(trim(coalesce(jr.%I::text, '''')), '','', '''') ~ ''^-?([0-9]+(\.[0-9]+)?|\.[0-9]+)$'' then replace(trim(jr.%I::text), '','', '''')::numeric else 0::numeric end',
      v_jr_debit_col, v_jr_debit_col
    );
  end if;

  v_jr_type_expr := case when v_jr_acc_type_col is not null then format('nullif(trim(jr.%I::text), '''')', v_jr_acc_type_col) else 'null::text' end;
  v_jr_parent_expr := case when v_jr_parent_col is not null then format('nullif(trim(jr.%I::text), '''')', v_jr_parent_col) else 'null::text' end;
  v_jr_project_filter := case
    when v_jr_project_col is not null then format('(p_project is null or btrim(p_project) = '''' or jr.%I = p_project)', v_jr_project_col)
    else 'true'
  end;

  -- 2. Discover columns on "chart of account" and emit ONLY active joins
  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'chart of account'
  ) into v_has_coa;

  if v_has_coa then
    select c.column_name into v_coa_id_col from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'chart of account' and lower(c.column_name) = 'account_id' limit 1;

    select c.column_name into v_coa_code_col from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'chart of account' and lower(c.column_name) = 'account_code' limit 1;

    select c.column_name into v_coa_name_col from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'chart of account' and lower(c.column_name) = 'account_name' limit 1;

    select c.column_name into v_coa_eng_col from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'chart of account' and lower(c.column_name) = 'english name' limit 1;

    select c.column_name into v_coa_type_col from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'chart of account' and lower(c.column_name) = 'account_type' limit 1;

    select c.column_name into v_coa_parent_col from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'chart of account' and lower(c.column_name) = 'parent_account_name' limit 1;

    v_has_id_join := v_jr_acc_id_col is not null and v_coa_id_col is not null;
    v_has_code_join := v_jr_acc_code_col is not null and v_coa_code_col is not null;
    v_has_name_join := v_jr_acc_name_col is not null and (v_coa_name_col is not null or v_coa_eng_col is not null);
    v_need_coa := v_has_id_join or v_has_code_join or v_has_name_join;
  end if;

  if v_need_coa then
    v_coa_ctes := 'coa_raw as ('
      || ' select '
      || case when v_coa_id_col is not null then format('nullif(trim(%I::text), '''')', v_coa_id_col) else 'null::text' end || ' as acc_id, '
      || case when v_coa_code_col is not null then format('nullif(trim(%I::text), '''')', v_coa_code_col) else 'null::text' end || ' as acc_code, '
      || case when v_coa_name_col is not null then format('nullif(trim(%I::text), '''')', v_coa_name_col) else 'null::text' end || ' as acc_name, '
      || case when v_coa_eng_col is not null then format('nullif(trim(%I::text), '''')', v_coa_eng_col) else 'null::text' end || ' as eng_name, '
      || case when v_coa_type_col is not null then format('nullif(trim(%I::text), '''')', v_coa_type_col) else 'null::text' end || ' as acc_type, '
      || case when v_coa_parent_col is not null then format('nullif(trim(%I::text), '''')', v_coa_parent_col) else 'null::text' end || ' as parent_name '
      || 'from public."chart of account"'
      || '),';

    if v_has_id_join then
      v_coa_ctes := v_coa_ctes
        || ' coa_by_id as (select distinct on (lower(acc_id)) lower(acc_id) as k, acc_type, parent_name from coa_raw where acc_id is not null order by lower(acc_id)),';
      v_coa_joins := v_coa_joins
        || format(' left join coa_by_id cid on cid.k = lower(nullif(trim(jr.%I::text), ''''))', v_jr_acc_id_col);
      v_acc_type_case := v_acc_type_case || ' when cid.k is not null then cid.acc_type';
      v_parent_case := v_parent_case || ' when cid.k is not null then cid.parent_name';
    end if;

    if v_has_code_join then
      v_coa_ctes := v_coa_ctes
        || ' coa_by_code as (select distinct on (lower(acc_code)) lower(acc_code) as k, acc_type, parent_name from coa_raw where acc_code is not null order by lower(acc_code)),';
      v_coa_joins := v_coa_joins
        || format(' left join coa_by_code ccode on ccode.k = lower(nullif(trim(jr.%I::text), ''''))', v_jr_acc_code_col);
      v_acc_type_case := v_acc_type_case || ' when ccode.k is not null then ccode.acc_type';
      v_parent_case := v_parent_case || ' when ccode.k is not null then ccode.parent_name';
    end if;

    if v_has_name_join then
      v_coa_ctes := v_coa_ctes
        || ' coa_by_name as (select distinct on (k) k, acc_type, parent_name from ('
        || ' select lower(acc_name) as k, acc_type, parent_name from coa_raw where acc_name is not null'
        || ' union all'
        || ' select lower(eng_name) as k, acc_type, parent_name from coa_raw where eng_name is not null'
        || ') s order by k),';
      v_coa_joins := v_coa_joins
        || format(' left join coa_by_name cname on cname.k = lower(nullif(trim(jr.%I::text), ''''))', v_jr_acc_name_col);
      v_acc_type_case := v_acc_type_case || ' when cname.k is not null then cname.acc_type';
      v_parent_case := v_parent_case || ' when cname.k is not null then cname.parent_name';
    end if;

    v_acc_type_case := 'case' || v_acc_type_case || ' else null::text end';
    v_parent_case := 'case' || v_parent_case || ' else null::text end';
  else
    v_acc_type_case := 'null::text';
    v_parent_case := 'null::text';
  end if;

  -- 3. Build and install public.get_financial_monthly_and_dp
  v_fn_sql := $sql$
create or replace function public.get_financial_monthly_and_dp(
  p_from date default null,
  p_to date default null,
  p_project text default null
)
returns jsonb
language sql
stable
security definer
set search_path = public
set statement_timeout = '30s'
as $fn$
  with
  $sql$ || v_coa_ctes || $sql$
  entries as (
    select
      $sql$ || v_jr_date_expr || $sql$ as j_date,
      $sql$ || v_jr_credit_expr || $sql$ as credit,
      $sql$ || v_jr_debit_expr || $sql$ as debit,
      lower(trim(coalesce($sql$ || v_jr_type_expr || $sql$, $sql$ || v_acc_type_case || $sql$, ''))) as acc_type,
      trim(coalesce($sql$ || v_jr_parent_expr || $sql$, $sql$ || v_parent_case || $sql$, '')) as parent_name
    from public."journal_report (2)" jr
    $sql$ || v_coa_joins || $sql$
    where $sql$ || v_jr_date_filter || $sql$
      and $sql$ || v_jr_project_filter || $sql$
  ),
  dp_agg as (
    select coalesce(sum(credit), 0) as total_dp
    from entries
    where acc_type in ('other_current_liability', 'accounts_payable')
  ),
  monthly_raw as (
    select
      extract(year from e.j_date)::int as year_num,
      extract(month from e.j_date)::int as month_num,
      sum(case when e.acc_type in ('income', 'other_income') then e.credit - e.debit else 0 end) as net_revenue_2,
      sum(case when e.acc_type = 'cost_of_goods_sold' then e.debit - e.credit else 0 end) as cogs,
      sum(
        case
          when e.acc_type in ('expense', 'other_expense')
           and e.parent_name <> 'مصروفات تشغيل - Operating expenses'
            then e.debit - e.credit
          else 0
        end
      ) as expense_2
    from entries e
    where e.j_date is not null
      and e.acc_type <> ''
    group by 1, 2
  ),
  monthly_agg as (
    select
      year_num::text || '-' || lpad(month_num::text, 2, '0') as month_key,
      year_num::text as year,
      month_num,
      trim(to_char(make_date(year_num, month_num, 1), 'FMMonth')) as month_name,
      net_revenue_2,
      cogs,
      expense_2,
      -(cogs + expense_2) as exp1,
      net_revenue_2 - (cogs + expense_2) as net
    from monthly_raw
    order by 1
  )
  select jsonb_build_object(
    'total_dp', (select total_dp from dp_agg),
    'monthly', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'monthKey', m.month_key,
            'year', m.year,
            'monthNum', m.month_num,
            'monthName', m.month_name,
            'netRevenue2', m.net_revenue_2,
            'cogs', m.cogs,
            'expense2', m.expense_2,
            'exp1', m.exp1,
            'net', m.net
          )
          order by m.month_key
        )
        from monthly_agg m
      ),
      '[]'::jsonb
    )
  );
$fn$;
$sql$;

  execute v_fn_sql;

  -- 4. Add btree indexes if "journal_report (2)" is a base table
  if v_jr_table_type = 'BASE TABLE' and v_jr_date_col is not null then
    begin
      execute format(
        'create index if not exists idx_journal_report_2_date on public."journal_report (2)" (%I)',
        v_jr_date_col
      );
    exception when others then
      null;
    end;
  end if;

  if v_jr_table_type = 'BASE TABLE' and v_jr_project_col is not null then
    begin
      execute format(
        'create index if not exists idx_journal_report_2_project on public."journal_report (2)" (%I)',
        v_jr_project_col
      );
    exception when others then
      null;
    end;
  end if;
end $setup$;

revoke all on function public.get_financial_monthly_and_dp(date, date, text) from public;
grant execute on function public.get_financial_monthly_and_dp(date, date, text) to authenticated;

notify pgrst, 'reload schema';
