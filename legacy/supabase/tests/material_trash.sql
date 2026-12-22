-- Isolated staging only. No persistent users, content or job changes.
begin;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); s uuid:=gen_random_uuid();
 folder uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
 bank uuid:=gen_random_uuid(); vocab uuid:=gen_random_uuid(); test uuid:=gen_random_uuid();
 aid uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); item jsonb; old_stamp timestamptz;
 ids uuid[]:=array[p,vocab,bank,test]; kinds text[]:=array['lesson','vocabulary','filler','diagnostic'];
 plan_body jsonb:='{"title":"Fixture","media":"shared.jpg"}';
begin
 insert into auth.users(id) values(a),(b);
 insert into public.students(id,teacher_id,name) values(s,a,'Trash fixture');
 insert into public.material_sections(id,teacher_id,title) values(folder,a,'Test');
 insert into public.teaching_lesson_plans(id,teacher_id,body,section_id) values(p,a,plan_body,folder);
 insert into public.teaching_lesson_versions(id,teacher_id,plan_id,body,title) values(v,a,p,plan_body,'Test');
 insert into public.lessons(id,teacher_id,student_id,student,date) overriding system value values(-5870001,a,s,'Test',current_date);
 insert into public.live_sessions(id,calendar_lesson_id,teacher_id,material_plan_id,material_version_id,status)
   values(sid,-5870001,a,p,v,'completed');
 insert into public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
   values(sid,a,p,1,v,plan_body);
 insert into public.homework_assignments(teacher_id,student_id,material_plan_id,section_id,title,material_snapshot)
   values(a,s,p,'test','Test',plan_body);
 insert into public.vocabulary_sets(id,teacher_id,name,pairs) values(vocab,a,'Test','[{},{}]');
 insert into public.filler_question_banks(id,teacher_id,category,level,game,questions)
   values(bank,a,'Kids','A1','dice',array['one']);
 insert into diagnostic_private.materials(id,teacher_id,package) values(test,a,'{"test":{"title":"Test"}}');
 insert into diagnostic_private.assignments(id,teacher_id,student_id,material_id,material_revision,request_id,snapshot)
   values(aid,a,s,test,1,gen_random_uuid(),'{"title":"Test"}');
 insert into diagnostic_private.attempts(assignment_id,attempt_number,status) values(aid,1,'completed'),(aid,2,'in_progress');

 perform set_config('request.jwt.claim.sub',a::text,true);
 assert not has_function_privilege('authenticated','material_private.cleanup()','execute');
 set local role authenticated;
 for i in 1..4 loop
  item:=public.material_trash('move',kinds[i],ids[i]);
  assert (item->>'expires_at')::timestamptz-(item->>'deleted_at')::timestamptz=interval '168 hours';
  assert jsonb_array_length(public.material_trash('list'))=1;
  assert public.material_trash_expiry()=(item->>'expires_at')::timestamptz;
  assert not (item ?| array['body','teacher_id','package','pairs','questions']);
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.material_trash('list')='[]'::jsonb;
  assert public.material_trash_expiry() is null;
  begin
   perform public.material_trash('restore',kinds[i],ids[i],(item->>'deleted_at')::timestamptz);
   raise exception 'cross-owner restore succeeded';
  exception when sqlstate 'PT409' then null; end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.material_trash('restore',kinds[i],ids[i],(item->>'deleted_at')::timestamptz);
  assert public.material_trash('list')='[]'::jsonb;
  assert public.material_trash_expiry() is null;
 end loop;
 assert exists(select from public.teaching_lesson_plans where id=p and body=plan_body and section_id=folder);
 assert exists(select from public.vocabulary_sets where id=vocab and pairs='[{},{}]'::jsonb);
 assert exists(select from public.filler_question_banks where id=bank and questions=array['one']);
 assert public.diagnostic_teacher('get',test)->>'id'=test::text;
 item:=public.material_trash('move','lesson',p);
 old_stamp:=(item->>'deleted_at')::timestamptz;
 assert not exists(select from public.teaching_lesson_plans where id=p);
 begin
  delete from public.teaching_lesson_plans where id=p;
  raise exception 'direct delete allowed';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.teaching_lesson_versions(teacher_id,plan_id,body,title) values(a,p,plan_body,'stale');
  raise exception 'stale publish';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.homework_assignments(teacher_id,student_id,material_plan_id,section_id,title,material_snapshot)
    values(a,s,p,'new','Stale assignment',plan_body);
  raise exception 'stale assignment';
 exception when insufficient_privilege then null; end;
 update public.teaching_lesson_plans set body='{}' where id=p;
 assert not found;
 delete from public.material_sections where id=folder;
 perform public.material_trash('restore','lesson',p,old_stamp);
 assert exists(select from public.teaching_lesson_plans where id=p and section_id is null);
 item:=public.material_trash('move','lesson',p);
 assert (item->>'deleted_at')::timestamptz>old_stamp;
 begin
  perform public.material_trash('purge','lesson',p,old_stamp);
  raise exception 'stale purge';
 exception when sqlstate 'PT409' then null; end;
 for i in 2..4 loop
  item:=public.material_trash('move',kinds[i],ids[i]);
  if i=3 then perform public.material_trash('purge',kinds[i],ids[i],(item->>'deleted_at')::timestamptz); end if;
 end loop;
 assert public.diagnostic_teacher('list')='[]'::jsonb;
 assert not exists(select from public.vocabulary_sets where id=vocab);
 reset role;
 assert not exists(select from public.filler_question_banks where id=bank);
 update public.vocabulary_sets set deleted_at=statement_timestamp()-interval '167 hours 59 minutes' where id=vocab;
 perform material_private.cleanup();
 assert jsonb_array_length(public.material_trash('list'))=3;
 update public.teaching_lesson_plans set deleted_at=statement_timestamp()-interval '168 hours' where id=p returning deleted_at into old_stamp;
 update public.vocabulary_sets set deleted_at=old_stamp where id=vocab;
 update diagnostic_private.materials set deleted_at=old_stamp where id=test;
 begin
  perform public.material_trash('restore','lesson',p,old_stamp);
  raise exception 'late restore';
 exception when sqlstate 'PT409' then null; end;
 perform material_private.cleanup();
 perform material_private.cleanup();
 assert public.material_trash('list')='[]'::jsonb;
 assert not exists(select from public.vocabulary_sets where id=vocab);
 assert exists(select from public.teaching_lesson_plans where id=p and purged_at is not null);
 assert exists(select from public.live_sessions where id=sid and material_plan_id=p and material_version_id=v);
 assert exists(select from public.live_material_snapshots where session_id=sid and body=plan_body);
 assert exists(select from public.teaching_lesson_versions where id=v and body=plan_body);
 assert exists(select from public.homework_assignments where student_id=s and material_snapshot=plan_body);
 assert (select count(*) from diagnostic_private.attempts where assignment_id=aid)=2;
 assert exists(select from diagnostic_private.assignments where id=aid and snapshot->>'title'='Test');
end $$;
select 'passed' as material_trash;
rollback;
