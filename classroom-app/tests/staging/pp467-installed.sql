\set ON_ERROR_STOP on
begin;
do $$begin
 if current_database() !~ '^qa467_' or exists(select from auth.users) then raise exception 'Empty isolated qa467_ database required';end if;
end$$;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into students(id,name,teacher_id) values('00000000-0000-4000-8000-000000000003','QA A','00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000004','QA B','00000000-0000-4000-8000-000000000001');
insert into teaching_lesson_plans(id,teacher_id,revision,body) values('00000000-0000-4000-8000-000000000009','00000000-0000-4000-8000-000000000001',1,'{"title":"QA","duration":10,"stages":[{"id":"core","minutes":10}],"blocks":[{"id":"a","type":"text","scope":"lesson","stage":"core","minutes":10,"content":"PUBLIC_A","teacherNotes":"SECRET_NOTE"},{"id":"r","type":"text","stage":"core","minutes":4,"scope":"lesson","content":"OLD_R"}]}');
insert into lessons(id,student,date,teacher_id,student_id) overriding system value values(51801,'QA A',current_date,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003'),(51802,'QA B',current_date+1,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004');
insert into live_sessions(id,calendar_lesson_id,teacher_id,material_plan_id,status) values('00000000-0000-4000-8000-000000000005',51801,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000009','active'),('00000000-0000-4000-8000-000000000007',51802,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000009','ready');
insert into live_material_snapshots(id,session_id,teacher_id,source_plan_id,source_revision,body) select case when s.id='00000000-0000-4000-8000-000000000005' then '00000000-0000-4000-8000-000000000006'::uuid else '00000000-0000-4000-8000-000000000008'::uuid end,s.id,s.teacher_id,p.id,p.revision,p.body from live_sessions s join teaching_lesson_plans p on p.id=s.material_plan_id;
update live_sessions s set material_snapshot_id=m.id from live_material_snapshots m where s.id=m.session_id;
insert into live_session_participants(session_id,student_id) values('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000004'),('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000004');
insert into live_snapshot_progress(session_id,snapshot_id,student_id,state) values('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000003','{"answers":{"a:answer":"retained","a:checked":true,"a:check-feedback":{"version":1,"dirty":{}},"r:answer":"obsolete"},"position":"a","passed":[]}');
insert into student_portal_access(student_id,teacher_id,access_token) values('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000013'),('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000014');
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';set role authenticated;select save_calendar_session_notes('00000000-0000-4000-8000-000000000005','KEEP','KEEP');reset role;reset request.jwt.claim.sub;
insert into lesson_members(lesson_id,student_id) values(51801,'00000000-0000-4000-8000-000000000004');
update live_sessions set started_at=now() where id='00000000-0000-4000-8000-000000000005';
update teaching_lesson_plans set body=body||'{"schemaVersion":1,"objectives":[]}';
update live_material_snapshots set body=(select body from teaching_lesson_plans);

savepoint access;
set local role anon;
do $$begin
 begin perform get_live_revision_context('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006');raise exception 'context granted';exception when insufficient_privilege then null;end;
 begin perform save_live_material_revision('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006',0,1,'{}','00000000-0000-4000-8000-000000000020');raise exception 'writer granted';exception when insufficient_privilege then null;end;
end$$;
reset role;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$begin
 begin perform get_live_revision_context('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006');raise exception 'context granted';exception when insufficient_privilege then null;end;
 begin perform save_live_material_revision('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006',0,1,'{"schemaVersion":1,"objectives":[],"title":"QA"}','00000000-0000-4000-8000-000000000020');raise exception 'writer granted';exception when insufficient_privilege then null;end;
end$$;
reset role;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
insert into platform_teacher_controls(teacher_id,access_status) values('00000000-0000-4000-8000-000000000001','paused') on conflict(teacher_id) do update set access_status=excluded.access_status;
set local role authenticated;
do $$begin
 begin perform get_live_revision_context('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006');raise exception 'context granted';exception when insufficient_privilege then null;end;
 begin perform save_live_material_revision('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006',0,1,'{}','00000000-0000-4000-8000-000000000020');raise exception 'writer granted';exception when insufficient_privilege then null;end;
end$$;
reset role;
insert into platform_teacher_controls(teacher_id,access_status) values('00000000-0000-4000-8000-000000000001','blocked') on conflict(teacher_id) do update set access_status=excluded.access_status;
set local role authenticated;
do $$begin
 begin perform get_live_revision_context('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006');raise exception 'context granted';exception when insufficient_privilege then null;end;
 begin perform save_live_material_revision('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006',0,1,'{}','00000000-0000-4000-8000-000000000020');raise exception 'writer granted';exception when insufficient_privilege then null;end;
end$$;
reset role;
rollback to access;

set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare p jsonb; res jsonb;
begin
 p:=jsonb_set(get_teacher_live_snapshot('00000000-0000-4000-8000-000000000005')->'body','{blocks,1,content}','"NEW_R"');
 res:=save_live_material_revision('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006',0,1,p,'00000000-0000-4000-8000-000000000020');
 if res->>'generation' is distinct from '1' or res->>'duplicate' is distinct from 'false' then raise exception 'save failed'; end if;
 if save_live_material_revision('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006',0,1,p,'00000000-0000-4000-8000-000000000020')->>'duplicate' is distinct from 'true' then raise exception 'retry failed';end if;
 begin perform save_live_material_revision('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006',0,1,p,'00000000-0000-4000-8000-000000000021');raise exception 'stale save';exception when sqlstate 'PT409' then null;end;
end$$;
reset role;
reset request.jwt.claim.sub;
set local role anon;
do $$declare a jsonb;b jsonb;
begin
 a:=get_secure_student_live_resources('00000000-0000-4000-8000-000000000013',51801,null,null);
 b:=get_public_student_live_resources('00000000-0000-4000-8000-000000000004',51801,null,null);
 if a::text like '%SECRET_NOTE%' or b::text like '%SECRET_NOTE%' or a#>>'{material,data,plan,blocks,1,content}' is distinct from 'NEW_R'
 or b#>>'{material,data,plan,blocks,1,content}' is distinct from 'NEW_R' or a#>>'{notes,data,plain}' is distinct from 'KEEP'
 then raise exception 'material projection';end if;
end$$;
reset role;
insert into pp384_enabled_scopes values('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000003') on conflict do nothing;
set local role anon;
do $$declare response jsonb;
begin
 response:=pp384_send_transport('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000030',1,null,'00000000-0000-4000-8000-000000000031',0,'{"kind":"reset","block":"r"}',null);
 if response->>'outcome' is distinct from 'superseded' then raise exception 'old operation accepted';end if;
end$$;
reset role;
do $$declare st jsonb;
begin
 select state into strict st from live_snapshot_progress where student_id='00000000-0000-4000-8000-000000000003';
 if st->'answers' is distinct from '{"a:answer":"retained","a:checked":true,"a:check-feedback":{"version":1,"dirty":{}}}'::jsonb
 or st->>'position' is distinct from 'a' or (select count(*) from pp467_live_revisions)<>1
 or (select body#>>'{blocks,1,content}' from live_material_snapshots where id='00000000-0000-4000-8000-000000000008') is distinct from 'OLD_R'
 then raise exception 'progress or isolation'; end if;
end$$;
rollback;
