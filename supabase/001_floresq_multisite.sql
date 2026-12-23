-- FLORESQ multi-site v1: additive, no modification or migration of iq_sync_records.
-- Review and execute ONLY in a staging Supabase project first.
begin;

create table public.floresq_sites (
  site_key text primary key check (site_key ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
  name text not null check (length(btrim(name)) > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.floresq_site_memberships (
  site_key text not null references public.floresq_sites(site_key) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('viewer','operator','manager')),
  primary key (site_key, user_id)
);
create index floresq_members_user_idx on public.floresq_site_memberships(user_id,site_key);

create table public.floresq_site_records (
  site_key text not null references public.floresq_sites(site_key) on delete restrict,
  record_type text not null check (record_type in (
    'flosiq_waste_v1','flosiq_meal_v1','flosiq_menu_v1','flosiq_kv_v1'
  )),
  record_key text not null check (length(record_key) between 1 and 250),
  record_date date,
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  user_id uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  primary key (site_key,record_type,record_key)
);
create index floresq_records_site_date_idx on public.floresq_site_records(site_key,record_date);
alter table public.floresq_sites enable row level security;
alter table public.floresq_site_memberships enable row level security;
alter table public.floresq_site_records enable row level security;

-- A user can only discover their own memberships. Provisioning is admin-only.
create policy floresq_members_read_own on public.floresq_site_memberships
  for select to authenticated using (user_id = (select auth.uid()));

-- Explicit membership is mandatory; managers get access ONLY to assigned sites.
-- No SECURITY DEFINER RPC or client-side site filter is used as an access boundary.
create policy floresq_sites_read_member on public.floresq_sites
  for select to authenticated using (active and exists (
    select 1 from public.floresq_site_memberships m
    where m.site_key=floresq_sites.site_key and m.user_id=(select auth.uid())
  ));

create policy floresq_records_read_member on public.floresq_site_records
  for select to authenticated using (exists (
    select 1 from public.floresq_site_memberships m
    join public.floresq_sites s on s.site_key=m.site_key and s.active
    where m.site_key=floresq_site_records.site_key and m.user_id=(select auth.uid())
  ));
create policy floresq_records_insert_member on public.floresq_site_records
  for insert to authenticated with check (
    user_id=(select auth.uid()) and exists (
      select 1 from public.floresq_site_memberships m
      join public.floresq_sites s on s.site_key=m.site_key and s.active
      where m.site_key=floresq_site_records.site_key and m.user_id=(select auth.uid())
      and m.role in ('operator','manager')
    )
  );
create policy floresq_records_update_member on public.floresq_site_records
  for update to authenticated using (exists (
    select 1 from public.floresq_site_memberships m
    join public.floresq_sites s on s.site_key=m.site_key and s.active
    where m.site_key=floresq_site_records.site_key and m.user_id=(select auth.uid())
    and m.role in ('operator','manager')
  )) with check (
    user_id=(select auth.uid()) and exists (
      select 1 from public.floresq_site_memberships m
      join public.floresq_sites s on s.site_key=m.site_key and s.active
      where m.site_key=floresq_site_records.site_key and m.user_id=(select auth.uid())
      and m.role in ('operator','manager')
    )
  );
create policy floresq_records_delete_member on public.floresq_site_records
  for delete to authenticated using (exists (
    select 1 from public.floresq_site_memberships m
    join public.floresq_sites s on s.site_key=m.site_key and s.active
    where m.site_key=floresq_site_records.site_key and m.user_id=(select auth.uid())
    and m.role in ('operator','manager')
  ));

-- No moving a row to a different tenant, or changing the logical record identity.
-- Server time and authenticated author are set for every normal client write.
create function public.floresq_record_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP='UPDATE' and
    (new.site_key, new.record_type, new.record_key) is distinct from
    (old.site_key, old.record_type, old.record_key) then
    raise exception 'Record identity is immutable' using errcode='42501';
  end if;
  if auth.uid() is not null then
    new.user_id := auth.uid();
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
create trigger floresq_record_guard_trigger
  before insert or update on public.floresq_site_records
  for each row execute function public.floresq_record_guard();

revoke all on public.floresq_sites, public.floresq_site_memberships, public.floresq_site_records from public, anon, authenticated;
grant select on public.floresq_sites, public.floresq_site_memberships to authenticated;
grant select,insert,update,delete on public.floresq_site_records to authenticated;
-- Membership and site creation/modification remain privileged backend admin tasks.
-- No existing RIBE records are copied; migration requires an explicit reviewed import.
commit;
