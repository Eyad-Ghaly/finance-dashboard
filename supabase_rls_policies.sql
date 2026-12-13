-- ============================================================================
-- ATECH Dashboard — Read-Only RLS Policies for All Public Analytics Tables/Views
-- Run this once in: Supabase Dashboard -> SQL Editor -> New Query -> Run
--
-- Security:
--   - Anonymous / unauthenticated visitors (`anon`) remain 100% blocked.
--   - Skips `profiles`, `dashboard_metrics`, and `dashboard_charts` so their
--     existing RBAC policies from supabase_setup.sql are never overwritten.
--   - Grants read-only SELECT to `authenticated` on all other public tables &
--     views (including `T Item I`, `bills`, and any underlying view tables).
-- ============================================================================

do $$
declare
  r record;
  v_policy_name text;
begin
  for r in
    select t.table_name, t.table_type
    from information_schema.tables t
    where t.table_schema = 'public'
      and t.table_name not in ('profiles', 'dashboard_metrics', 'dashboard_charts')
    order by t.table_name
  loop
    execute format('grant select on table public.%I to authenticated', r.table_name);

    if r.table_type = 'BASE TABLE' then
      execute format('alter table public.%I enable row level security', r.table_name);

      v_policy_name := 'Authenticated users can read ' || r.table_name;

      execute format(
        'drop policy if exists %I on public.%I',
        v_policy_name,
        r.table_name
      );

      execute format(
        'create policy %I on public.%I for select to authenticated using (true)',
        v_policy_name,
        r.table_name
      );
    end if;
  end loop;
end $$;

-- Reload PostgREST schema cache
notify pgrst, 'reload schema';

-- Diagnostic check: shows T Item I type & exact row count right in SQL Editor
select
  t.table_name,
  t.table_type,
  (select count(*) from public."T Item I") as t_item_i_row_count
from information_schema.tables t
where t.table_schema = 'public'
  and (
    t.table_name = 'T Item I'
    or lower(t.table_name) like '%item%'
    or lower(t.table_name) like '%bill%'
  )
order by t.table_name;
