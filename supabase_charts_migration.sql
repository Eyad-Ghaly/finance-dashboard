-- Run this once in the Supabase SQL Editor.
-- Creates/updates dashboard_charts for dynamic Supabase tables and adds
-- public.get_chart_sources() so the Chart Builder can list all tables/views & columns.

-- ============================================================================
-- 1. ADMIN-CONFIGURABLE DASHBOARD CHARTS (Supports any public table/view)
-- ============================================================================
create table if not exists public.dashboard_charts (
  id uuid primary key default gen_random_uuid(),
  title text not null default '' check (char_length(title) <= 100),
  source_table text not null default 'dashboard_metrics' check (char_length(trim(source_table)) > 0),
  x_field text not null check (char_length(trim(x_field)) > 0),
  y_field text not null check (char_length(trim(y_field)) > 0),
  aggregation text not null default 'sum' check (aggregation in ('sum', 'avg', 'count')),
  chart_type text not null default 'bar' check (chart_type in ('bar', 'line', 'area', 'pie')),
  color text not null default 'indigo' check (color in ('indigo', 'teal', 'amber', 'rose')),
  size text not null default 'half' check (size in ('half', 'full')),
  filter_category text not null default 'All',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If dashboard_charts already existed from an older starter version, relax the
-- dashboard_metrics-only CHECK constraints so any Supabase table/column works.
alter table public.dashboard_charts drop constraint if exists dashboard_charts_source_table_check;
alter table public.dashboard_charts drop constraint if exists dashboard_charts_x_field_check;
alter table public.dashboard_charts drop constraint if exists dashboard_charts_y_field_check;
alter table public.dashboard_charts drop constraint if exists dashboard_charts_filter_category_check;

alter table public.dashboard_charts
  add constraint dashboard_charts_source_table_check check (char_length(trim(source_table)) > 0),
  add constraint dashboard_charts_x_field_check check (char_length(trim(x_field)) > 0),
  add constraint dashboard_charts_y_field_check check (char_length(trim(y_field)) > 0);

drop trigger if exists trg_dashboard_charts_updated_at on public.dashboard_charts;
create trigger trg_dashboard_charts_updated_at
  before update on public.dashboard_charts
  for each row execute function public.set_updated_at();

alter table public.dashboard_charts enable row level security;

drop policy if exists "Authenticated users can read dashboard charts" on public.dashboard_charts;
create policy "Authenticated users can read dashboard charts"
  on public.dashboard_charts for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'viewer')));

drop policy if exists "Only admins can insert dashboard charts" on public.dashboard_charts;
create policy "Only admins can insert dashboard charts"
  on public.dashboard_charts for insert to authenticated
  with check (public.is_admin());

drop policy if exists "Only admins can update dashboard charts" on public.dashboard_charts;
create policy "Only admins can update dashboard charts"
  on public.dashboard_charts for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Only admins can delete dashboard charts" on public.dashboard_charts;
create policy "Only admins can delete dashboard charts"
  on public.dashboard_charts for delete to authenticated
  using (public.is_admin());

-- ============================================================================
-- 2. SCHEMA DISCOVERY RPC FOR CHART BUILDER
-- Lists all public tables & views (excluding profiles and dashboard_charts)
-- along with their column names and data types.
-- ============================================================================
create or replace function public.get_chart_sources()
returns table (
  table_name text,
  column_name text,
  data_type text
)
language sql
stable
security definer
set search_path = public, information_schema
as $$
  select
    c.table_name::text,
    c.column_name::text,
    c.data_type::text
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name not in ('profiles', 'dashboard_charts')
  order by c.table_name, c.ordinal_position;
$$;

revoke all on function public.get_chart_sources() from public;
grant execute on function public.get_chart_sources() to authenticated;

notify pgrst, 'reload schema';
