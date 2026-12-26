-- Disposable platform administration staging. Exercise the public RPCs as PostgREST.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000091','date-admin@example.test'),
 ('00000000-0000-4000-8000-000000000092','date-a@example.test'),
 ('00000000-0000-4000-8000-000000000093','date-b@example.test');
insert into public.platform_admins(user_id) values ('00000000-0000-4000-8000-000000000091');
set local role authenticated;
do $$
declare
 actor uuid := '00000000-0000-4000-8000-000000000091';
 a uuid := '00000000-0000-4000-8000-000000000092';
 b uuid := '00000000-0000-4000-8000-000000000093';
 teacher uuid;
 state jsonb;
begin
 perform set_config('request.jwt.claims',json_build_object('sub',actor)::text,true);
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform public.platform_admin_update_teacher(a,'active',null,'','beta',10,null,1048576,'',current_date-1);
 perform public.platform_admin_update_teacher(b,'active',null,'','free',10,null,null,'',current_date+7);
 -- A save by a pre-date client must not erase the existing value.
 perform public.platform_admin_update_teacher(a,'active',null,'','beta',10,null,1048576,'');
 foreach teacher in array array[a,b] loop
   select value into state from jsonb_array_elements(public.get_platform_admin_dashboard_v2()->'teachers')
     where value->>'id'=teacher::text;
   assert (state->>'trial_ends_on')::date=case when teacher=a then current_date-1 else current_date+7 end;
   perform set_config('request.jwt.claims',json_build_object('sub',teacher)::text,true);
   perform set_config('request.jwt.claim.sub',teacher::text,true);
   assert public.platform_teacher_access_mode()='active';
   assert public.get_my_plan_state()->>'trial_ends_on'=state->>'trial_ends_on';
   assert public.get_my_plan_state()->'storage_alert_bytes'=state->'storage_alert_bytes';
   begin
     perform public.platform_admin_update_teacher(b,'active',null,'','free',10,null,null,'',null);
     raise exception 'Teacher was allowed to change a demo date';
   exception when insufficient_privilege then null;
   end;
   perform set_config('request.jwt.claims',json_build_object('sub',actor)::text,true);
   perform set_config('request.jwt.claim.sub',actor::text,true);
   perform public.platform_admin_update_teacher(teacher,'active',null,'',state->>'plan',10,null,(state->>'storage_alert_bytes')::bigint,'',null);
   assert exists(select from jsonb_array_elements(public.get_platform_admin_dashboard_v2()->'teachers')
     where value->>'id'=teacher::text and value->'trial_ends_on'='null'::jsonb
       and value->'storage_alert_bytes'=state->'storage_alert_bytes' and value->>'access_status'='active');
 end loop;
end $$;
rollback;
