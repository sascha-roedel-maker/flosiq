-- QA ONLY: isolated Supabase project FLORESQ QA, never run in production.
-- Run after 001; creates synthetic auth users and sites only inside a transaction.
-- A successful final result means all assertions executed; rollback removes fixtures.
begin;
insert into auth.users(id,aud,role,created_at,updated_at) values ('2a3a0001-6f5b-4c08-9123-000000000001','authenticated','authenticated',now(),now()),('2a3a0001-6f5b-4c08-9123-000000000002','authenticated','authenticated',now(),now()),('2a3a0001-6f5b-4c08-9123-000000000003','authenticated','authenticated',now(),now()),('2a3a0001-6f5b-4c08-9123-000000000004','authenticated','authenticated',now(),now());
-- Run with psql in a STAGING Supabase DB as an administrative role, AFTER 001.
-- Supply three DISTINCT EXISTING test auth.users UUIDs:
-- psql ... -v operator_id=... -v viewer_id=... -v manager_id=... -f supabase/verify_multisite_staging.sql
-- Fixtures are rolled back; never use real business account IDs.

insert into public.floresq_sites(site_key,name) values
 ('qa-floresq-north','QA North'),('qa-floresq-south','QA South');
insert into public.floresq_site_memberships(site_key,user_id,role) values
 ('qa-floresq-north','2a3a0001-6f5b-4c08-9123-000000000001','operator'),
 ('qa-floresq-south','2a3a0001-6f5b-4c08-9123-000000000002','viewer'),
 ('qa-floresq-north','2a3a0001-6f5b-4c08-9123-000000000003','manager'),
 ('qa-floresq-south','2a3a0001-6f5b-4c08-9123-000000000003','manager');
insert into public.floresq_site_records(site_key,record_type,record_key,record_date,payload,user_id) values
 ('qa-floresq-north','flosiq_waste_v1','waste:qa-north',current_date,'{"weight_kg":3.5}','2a3a0001-6f5b-4c08-9123-000000000001'),
 ('qa-floresq-south','flosiq_waste_v1','waste:qa-south',current_date,'{"weight_kg":4.5}','2a3a0001-6f5b-4c08-9123-000000000003');

set local role authenticated;
select set_config('request.jwt.claim.sub','2a3a0001-6f5b-4c08-9123-000000000001',true);
select set_config('request.jwt.claims',json_build_object('sub','2a3a0001-6f5b-4c08-9123-000000000001','role','authenticated')::text,true);
do $$
begin
  if (select count(*) from public.floresq_sites where site_key like 'qa-floresq-%')<>1 then raise exception 'Operator sees incorrect site count'; end if;
  if (select count(*) from public.floresq_site_records where site_key='qa-floresq-south')<>0 then raise exception 'Cross-site read'; end if;
  begin
    insert into public.floresq_site_records(site_key,record_type,record_key,payload,user_id)
    values('qa-floresq-south','flosiq_waste_v1','waste:attack','{"weight_kg":10}',auth.uid());
    raise exception 'Cross-site insertion allowed';
  exception when insufficient_privilege then null;
  end;
  update public.floresq_site_records set payload='{"weight_kg":99}' where site_key='qa-floresq-south';
  if found then raise exception 'Cross-site update allowed'; end if;
  delete from public.floresq_site_records where site_key='qa-floresq-south';
  if found then raise exception 'Cross-site delete allowed'; end if;
  begin
    update public.floresq_site_records set site_key='qa-floresq-south' where record_key='waste:qa-north';
    raise exception 'Cross-site move allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.floresq_site_memberships values('qa-floresq-south',auth.uid(),'manager');
    raise exception 'Self-grant allowed';
  exception when insufficient_privilege then null;
  end;
  insert into public.floresq_site_records(site_key,record_type,record_key,payload,user_id)
  values('qa-floresq-north','flosiq_waste_v1','waste:qa-insert','{"weight_kg":1}',auth.uid());
  if not found then raise exception 'Own-site insert forbidden'; end if;
end $$;

select set_config('request.jwt.claim.sub','2a3a0001-6f5b-4c08-9123-000000000002',true);
select set_config('request.jwt.claims',json_build_object('sub','2a3a0001-6f5b-4c08-9123-000000000002','role','authenticated')::text,true);
do $$
begin
  if (select count(*) from public.floresq_site_records where site_key='qa-floresq-south')<>1 then raise exception 'Viewer read failed'; end if;
  begin
    insert into public.floresq_site_records(site_key,record_type,record_key,payload,user_id)
    values('qa-floresq-south','flosiq_waste_v1','waste:viewer','{"weight_kg":1}',auth.uid());
    raise exception 'Viewer write allowed';
  exception when insufficient_privilege then null;
  end;
  delete from public.floresq_site_records where site_key='qa-floresq-south';
  if found then raise exception 'Viewer delete allowed'; end if;
end $$;

select set_config('request.jwt.claim.sub','2a3a0001-6f5b-4c08-9123-000000000003',true);
select set_config('request.jwt.claims',json_build_object('sub','2a3a0001-6f5b-4c08-9123-000000000003','role','authenticated')::text,true);
do $$
begin
  if (select count(*) from public.floresq_sites where site_key like 'qa-floresq-%')<>2 then raise exception 'Manager assignment count incorrect'; end if;
  if (select count(distinct site_key) from public.floresq_site_records where site_key like 'qa-floresq-%')<>2 then raise exception 'Manager cannot read both assigned sites'; end if;
end $$;

reset role;
set local role anon;
do $$
begin
  begin
    perform 1 from public.floresq_site_records limit 1;
    raise exception 'Anonymous read allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;


set local role authenticated; select set_config('request.jwt.claim.sub','2a3a0001-6f5b-4c08-9123-000000000001',true); select set_config('request.jwt.claims','{"sub":"2a3a0001-6f5b-4c08-9123-000000000001","role":"authenticated"}',true);
do $$ begin
  update public.floresq_site_records set payload='{"weight_kg":2}' where site_key='qa-floresq-north' and record_key='waste:qa-insert'; if not found then raise exception 'Own update denied'; end if;
  delete from public.floresq_site_records where site_key='qa-floresq-north' and record_key='waste:qa-insert'; if not found then raise exception 'Own delete denied'; end if;
  if (select count(*) from public.floresq_site_memberships where user_id<>auth.uid())<>0 then raise exception 'Foreign memberships exposed'; end if;
end $$;
reset role;
set local role authenticated; select set_config('request.jwt.claim.sub','2a3a0001-6f5b-4c08-9123-000000000002',true); select set_config('request.jwt.claims','{"sub":"2a3a0001-6f5b-4c08-9123-000000000002","role":"authenticated"}',true);
do $$ begin
  update public.floresq_site_records set payload='{"weight_kg":999}' where site_key='qa-floresq-south'; if found then raise exception 'Viewer update allowed'; end if;
end $$;
reset role;
set local role authenticated; select set_config('request.jwt.claim.sub','2a3a0001-6f5b-4c08-9123-000000000004',true); select set_config('request.jwt.claims','{"sub":"2a3a0001-6f5b-4c08-9123-000000000004","role":"authenticated"}',true);
do $$ begin
  if (select count(*) from public.floresq_sites)<>0 or (select count(*) from public.floresq_site_records)<>0 then raise exception 'Unassigned user saw data'; end if;
  begin
    insert into public.floresq_site_records(site_key,record_type,record_key,payload,user_id) values('qa-floresq-north','flosiq_waste_v1','waste:outsider','{}',auth.uid()); raise exception 'Unassigned user can insert';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated; select set_config('request.jwt.claim.sub','2a3a0001-6f5b-4c08-9123-000000000003',true); select set_config('request.jwt.claims','{"sub":"2a3a0001-6f5b-4c08-9123-000000000003","role":"authenticated"}',true);
do $$ begin
  begin update public.floresq_site_records set site_key='qa-floresq-south' where record_key='waste:qa-north'; raise exception 'Manager allowed to move records'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.floresq_sites set active=false where site_key='qa-floresq-south';
set local role authenticated; select set_config('request.jwt.claim.sub','2a3a0001-6f5b-4c08-9123-000000000003',true); select set_config('request.jwt.claims','{"sub":"2a3a0001-6f5b-4c08-9123-000000000003","role":"authenticated"}',true);
do $$ begin
  if (select count(*) from public.floresq_sites)<>1 or (select count(*) from public.floresq_site_records where site_key='qa-floresq-south')<>0 then raise exception 'Inactive site exposed'; end if;
end $$;
reset role;
delete from public.floresq_site_memberships where user_id='2a3a0001-6f5b-4c08-9123-000000000001';
set local role authenticated; select set_config('request.jwt.claim.sub','2a3a0001-6f5b-4c08-9123-000000000001',true); select set_config('request.jwt.claims','{"sub":"2a3a0001-6f5b-4c08-9123-000000000001","role":"authenticated"}',true);
do $$ begin
  if (select count(*) from public.floresq_sites)<>0 or (select count(*) from public.floresq_site_records)<>0 then raise exception 'Revoked membership still has access'; end if;
end $$;
reset role;
rollback;
select 'PASS: all RLS assertions executed; QA fixtures rolled back' as result;
