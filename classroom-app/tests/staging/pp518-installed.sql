\set ON_ERROR_STOP on
-- Run only in an empty schema-only clone of staging with #518 enabled.
begin;
do $$begin
 if current_database() !~ '^qa518_' or exists(select from auth.users) then
  raise exception 'Requires empty qa518_ database';
 end if;
end$$;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into students(id,name,teacher_id) values('00000000-0000-4000-8000-000000000003','QA A','00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000004','QA B','00000000-0000-4000-8000-000000000001');
insert into teaching_lesson_plans(id,teacher_id,revision,body) values('00000000-0000-4000-8000-000000000009','00000000-0000-4000-8000-000000000001',1,'{"title":"QA","duration":10,"stages":[{"id":"core","minutes":10}],"blocks":[{"id":"a","type":"text","scope":"lesson","stage":"core","minutes":10,"content":"PUBLIC_A","teacherNotes":"SECRET_NOTE"},{"id":"r","type":"text","stage":"core","minutes":4,"scope":"reserve","hiddenFromStudent":true,"reserveForLesson":true,"content":"PRIVATE_R"}]}');
insert into lessons(id,student,date,teacher_id,student_id) overriding system value values(51801,'QA A',current_date,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003'),(51802,'QA B',current_date+1,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004');
insert into live_sessions(id,calendar_lesson_id,teacher_id,material_plan_id,status) values('00000000-0000-4000-8000-000000000005',51801,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000009','active'),('00000000-0000-4000-8000-000000000007',51802,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000009','ready');
insert into live_material_snapshots(id,session_id,teacher_id,source_plan_id,source_revision,body) select case when s.id='00000000-0000-4000-8000-000000000005' then '00000000-0000-4000-8000-000000000006'::uuid else '00000000-0000-4000-8000-000000000008'::uuid end,s.id,s.teacher_id,p.id,p.revision,p.body from live_sessions s join teaching_lesson_plans p on p.id=s.material_plan_id;
update live_sessions s set material_snapshot_id=m.id from live_material_snapshots m where s.id=m.session_id;
insert into live_session_participants(session_id,student_id) values('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000004'),('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000004');
insert into live_snapshot_progress(session_id,snapshot_id,student_id,state) values('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000003','{"answers":{"a:answer":"retained"},"position":"a","passed":[]}');
insert into student_portal_access(student_id,teacher_id,access_token) values('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000013'),('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000014');
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';set role authenticated;select save_calendar_session_notes('00000000-0000-4000-8000-000000000005','KEEP','KEEP');reset role;reset request.jwt.claim.sub;
insert into lesson_members(lesson_id,student_id) values(51801,'00000000-0000-4000-8000-000000000004');
update live_sessions set started_at=now() where id='00000000-0000-4000-8000-000000000005';
update teaching_lesson_plans set body=body||'{"schemaVersion":1,"objectives":[]}';
update live_material_snapshots set body=(select body from teaching_lesson_plans);

savepoint accounts; set local role anon;do $$begin perform pp518_reveal_reserve('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','r');raise exception 'unexpected access';exception when insufficient_privilege then raise notice 'denied';end$$;reset role;set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';set local role authenticated;do $$begin perform pp518_reveal_reserve('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','r');raise exception 'unexpected access';exception when insufficient_privilege then raise notice 'denied';end$$;reset role;set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
insert into platform_teacher_controls(teacher_id,access_status) values('00000000-0000-4000-8000-000000000001','paused') on conflict(teacher_id) do update set access_status=excluded.access_status;set local role authenticated;do $$begin perform pp518_reveal_reserve('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','r');raise exception 'unexpected access';exception when insufficient_privilege then raise notice 'denied';end$$;reset role;
insert into platform_teacher_controls(teacher_id,access_status) values('00000000-0000-4000-8000-000000000001','blocked') on conflict(teacher_id) do update set access_status=excluded.access_status;set local role authenticated;do $$begin perform pp518_reveal_reserve('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','r');raise exception 'unexpected access';exception when insufficient_privilege then raise notice 'denied';end$$;reset role;

rollback to accounts;
set local role anon;
do $$declare payload jsonb;begin
 payload:=get_secure_student_lesson_material('00000000-0000-4000-8000-000000000013',51801);
 if payload::text ~ 'PRIVATE_R|SECRET_NOTE' or (payload#>>'{plan,blocks,0,content}') is distinct from 'PUBLIC_A' then raise exception 'Student projection';end if;
end$$;
reset role;
insert into pp384_enabled_scopes values('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000003') on conflict do nothing;
set local role anon;
do $$declare p jsonb;begin
 p:=get_secure_student_live_resources('00000000-0000-4000-8000-000000000013',51801,null,null);
 if p::text ~ 'PRIVATE_R|SECRET_NOTE' or p#>>'{material,data,plan,duration}' is distinct from '10'
 then raise exception 'Batch exposure';end if;
 perform set_config('qa.material',p#>>'{material,version}',true);
 perform set_config('qa.notes',p#>>'{notes,version}',true);
 begin
  perform pp384_send_transport('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000030',1,null,'00000000-0000-4000-8000-000000000031',0,'{"kind":"reset","block":"r"}',null);
  raise exception 'Pending answer accepted';
 exception when invalid_parameter_value then
  if sqlerrm <> 'Answer target unavailable' then raise;end if;
 end;
end$$;
reset role;
savepoint malformed;
update live_material_snapshots set body=jsonb_set(body,'{blocks}',(body->'blocks')||jsonb_build_array(body#>'{blocks,1}')) where id='00000000-0000-4000-8000-000000000006';
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';set role authenticated;
do $$begin
 perform pp518_reveal_reserve('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','r');
 raise exception 'Duplicate ID accepted';
exception when invalid_parameter_value then null;end$$;
rollback to malformed;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';set role authenticated;
do $$declare first jsonb;retry jsonb;begin
 first:=pp518_reveal_reserve('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','r');
 retry:=pp518_reveal_reserve('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','r');
 if first->>'duplicate' is distinct from 'false' or retry->>'duplicate' is distinct from 'true'
 or retry#>>'{body,duration}' is distinct from '14' or first->'body' is distinct from retry->'body'
 then raise exception 'Retry mismatch';end if;
end$$;
reset role;
do $$declare m jsonb;begin
 select body into strict m from live_material_snapshots where id='00000000-0000-4000-8000-000000000006';
 begin
  perform pp518_project_reserves('00000000-0000-4000-8000-000000000006',jsonb_set(m,'{blocks}',(m->'blocks')||jsonb_build_array(m#>'{blocks,1}')));
  raise exception 'Ambiguous receipt projected';
 exception when invalid_parameter_value then null;end;
 if m is distinct from (select body from teaching_lesson_plans where id='00000000-0000-4000-8000-000000000009')
 or (select count(*) from pp518_revealed_reserves)<>1
 or (select plain from calendar_live_notes) is distinct from 'KEEP'
 or (select state from live_snapshot_progress where student_id='00000000-0000-4000-8000-000000000003') is distinct from '{"answers":{"a:answer":"retained"},"position":"a","passed":[]}'::jsonb
 or pp467_effective_material('00000000-0000-4000-8000-000000000008',m) is distinct from m then raise exception 'Isolation or progress';end if;
end$$;
reset request.jwt.claim.sub;
set local role anon;
do $$declare p jsonb;begin
 p:=get_secure_student_live_resources('00000000-0000-4000-8000-000000000013',51801,current_setting('qa.material'),current_setting('qa.notes'));
 if p#>>'{material,changed}' is distinct from 'true' or p#>>'{notes,changed}' is distinct from 'false'
 or p#>>'{material,data,plan,duration}' is distinct from '14' or p::text like '%SECRET_NOTE%'
 or get_public_student_live_resources('00000000-0000-4000-8000-000000000004',51801,null,null)#>>'{material,data,plan,blocks,1,content}' is distinct from 'PRIVATE_R'
 then raise exception 'Group or conditional read';end if;
end$$;
reset role;
rollback;
