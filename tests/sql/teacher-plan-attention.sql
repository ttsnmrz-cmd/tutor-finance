-- Only on disposable staging with the two accounts from teacher-storage-usage.sql.
begin;
do $$
begin
  assert public.platform_storage_alert('demo',null,null)=500*1048576;
  assert public.platform_storage_alert('free',current_date-1,null)=500*1048576;
  assert public.platform_storage_alert('paid',current_date-1,null)=10::bigint*1073741824;
  assert public.platform_storage_alert('paid',null,524288000)=524288000;
  assert public.platform_storage_alert('paid',null,21474836480)=21474836480;
  assert public.platform_storage_alert('custom',null,null) is null;
  assert not has_function_privilege('anon','public.get_my_plan_state(boolean)','execute');
  assert to_regprocedure('public.get_my_plan_state(uuid)') is null;
end $$;
insert into public.platform_teacher_controls(teacher_id,access_status,storage_alert_bytes,trial_ends_on)
values ('10000000-0000-4000-8000-000000000001','active',120000,current_date+2),
       ('10000000-0000-4000-8000-000000000002','active',null,null)
on conflict (teacher_id) do update set storage_alert_bytes=excluded.storage_alert_bytes,trial_ends_on=excluded.trial_ends_on;
update public.platform_teacher_controls set plan='free'
 where teacher_id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
set local role authenticated;
do $$
declare state jsonb;
begin
  perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001"}',true);
  state := public.get_platform_access_state()->'plan_state';
  assert state=public.get_my_plan_state();
  assert (state->>'storage_bytes')::numeric=public.get_my_storage_bytes();
  assert (state->>'storage_alert_bytes')::bigint=120000;
  assert (state->>'trial_ends_on')::date=current_date+2;
  perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002"}',true);
  state := public.get_platform_access_state()->'plan_state';
  assert state->>'plan'='free';
  assert (state->>'storage_alert_bytes')::bigint=500*1048576;
  assert state=public.get_my_plan_state();
  assert (public.get_my_plan_state()->>'storage_bytes')::numeric=public.get_my_storage_bytes();
end $$;
reset role;
update public.platform_teacher_controls set plan='custom',trial_ends_on=current_date+1
 where teacher_id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001"}',true);
  assert (public.get_my_plan_state()->>'storage_alert_bytes')::bigint=120000;
  perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002"}',true);
  assert public.get_my_plan_state()->'storage_alert_bytes'='null'::jsonb;
end $$;
rollback;
