-- Run with psql in a STAGING Supabase DB as an administrative role, AFTER 001.
-- Supply three DISTINCT EXISTING test auth.users UUIDs:
-- psql ... -v operator_id=... -v viewer_id=... -v manager_id=... -f supabase/verify_multisite_staging.sql
-- Fixtures are rolled back; never use real business account IDs.
\set ON_ERROR_STOP on
begin;
insert into public.floresq_sites(site_key,name) values
 ('qa-floresq-north','QA North'),('qa-floresq-south','QA South');
insert into public.floresq_site_memberships(site_key,user_id,role) values
 ('qa-floresq-north',:'operator_id','operator'),
 ('qa-floresq-south',:'viewer_id','viewer'),
 ('qa-floresq-north',:'manager_id','manager'),
 ('qa-floresq-south',:'manager_id','manager');
insert into public.floresq_site_records(site_key,record_type,record_key,record_date,payload,user_id) values
 ('qa-floresq-north','flosiq_waste_v1','waste:qa-north',current_date,'{"weight_kg":3.5}',:'operator_id'),
 ('qa-floresq-south','flosiq_waste_v1','waste:qa-south',current_date,'{"weight_kg":4.5}',:'manager_id');

set local role authenticated;
select set_config('request.jwt.claim.sub',:'operator_id',true);
select set_config('request.jwt.claims',json_build_object('sub',:'operator_id','role','authenticated')::text,true);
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

select set_config('request.jwt.claim.sub',:'viewer_id',true);
select set_config('request.jwt.claims',json_build_object('sub',:'viewer_id','role','authenticated')::text,true);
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

select set_config('request.jwt.claim.sub',:'manager_id',true);
select set_config('request.jwt.claims',json_build_object('sub',:'manager_id','role','authenticated')::text,true);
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
rollback;
