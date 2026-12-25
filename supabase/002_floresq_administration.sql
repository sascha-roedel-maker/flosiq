-- Additive. Apply first to FLORESQ QA only. No automatic administrator.
begin;
create table public.floresq_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.floresq_admins enable row level security;
revoke all on public.floresq_admins from public, anon, authenticated;
grant select on public.floresq_admins to service_role;
-- Explicit API privileges; only the trusted backend provisions memberships.
grant select,insert,update on public.floresq_sites to service_role;
grant select,insert,update,delete on public.floresq_site_memberships to service_role;
commit;
