-- Only on disposable staging with the two accounts from teacher-storage-usage.sql.
begin;
do $$
begin
  assert not has_function_privilege('anon','public.get_my_plan_state(boolean)','execute');
  assert to_regprocedure('public.get_my_plan_state(uuid)') is null;
end $$;
insert into public.platform_teacher_controls(teacher_id,access_status,storage_limit_bytes,trial_ends_on)
values ('10000000-0000-4000-8000-000000000001','active',120000,current_date+2),
       ('10000000-0000-4000-8000-000000000002','active',null,null)
on conflict (teacher_id) do update set storage_limit_bytes=excluded.storage_limit_bytes,trial_ends_on=excluded.trial_ends_on;
set local role authenticated;
do $$
declare state jsonb;
begin
  perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001"}',true);
  state := public.get_platform_access_state()->'plan_state';
  assert state=public.get_my_plan_state();
  assert (state->>'storage_bytes')::numeric=public.get_my_storage_bytes();
  assert (state->>'storage_limit_bytes')::bigint=120000;
  assert (state->>'trial_ends_on')::date=current_date+2;
  perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002"}',true);
  state := public.get_platform_access_state()->'plan_state';
  assert state='{"storage_bytes":null,"storage_limit_bytes":null,"trial_ends_on":null}'::jsonb;
  assert (public.get_my_plan_state()->>'storage_bytes')::numeric=public.get_my_storage_bytes();
end $$;
rollback;
