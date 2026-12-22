-- Only for isolated staging. Model the Builder's guarded update, then roll back.
begin;
do $$
declare
 teacher uuid:=gen_random_uuid(); student_id_fixture uuid:=gen_random_uuid();
 folder uuid:=gen_random_uuid(); plan uuid:=gen_random_uuid(); version_id uuid:=gen_random_uuid();
 original jsonb:='{"title":"Original","media":"shared.jpg"}';
 revised jsonb:='{"title":"Revised","media":"shared.jpg"}';
begin
 insert into auth.users(id) values(teacher);
 insert into public.students(id,teacher_id,name) values(student_id_fixture,teacher,'Import fixture');
 insert into public.material_sections(id,teacher_id,title) values(folder,teacher,'Fixture');
 insert into public.teaching_lesson_plans(id,teacher_id,body,section_id,revision) values(plan,teacher,original,folder,1);
 insert into public.teaching_lesson_versions(id,teacher_id,plan_id,body,title) values(version_id,teacher,plan,original,'Original');
 insert into public.lessons(id,teacher_id,student_id,student,date) overriding system value
  values(-1280001,teacher,student_id_fixture,'Test',current_date),(-1280002,teacher,student_id_fixture,'Test',current_date-1);
 insert into public.live_sessions(calendar_lesson_id,teacher_id,material_plan_id,material_version_id,status)
  values(-1280001,teacher,plan,version_id,'active'),(-1280002,teacher,plan,version_id,'completed');
 insert into public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
  select id,teacher,plan,1,version_id,original from public.live_sessions where material_plan_id=plan;
 insert into public.homework_assignments(teacher_id,student_id,material_plan_id,section_id,title,material_snapshot)
  values(teacher,student_id_fixture,plan,'test','Test',original);
 perform set_config('request.jwt.claim.sub',teacher::text,true);
 set local role authenticated;
 update public.teaching_lesson_plans set body=revised,revision=2,updated_at=now()
  where teacher_id=teacher and id=plan and revision=1;
 assert found;
 update public.teaching_lesson_plans set body=original,revision=2 where teacher_id=teacher and id=plan and revision=1;
 assert not found;
 reset role;
 assert exists(select from public.teaching_lesson_plans where id=plan and section_id=folder and teacher_id=teacher and body=revised and revision=2);
 assert (select count(*) from public.teaching_lesson_plans where teacher_id=teacher)=1;
 assert (select count(*) from public.live_material_snapshots where source_plan_id=plan and body=original and source_revision=1)=2;
 assert exists(select from public.teaching_lesson_versions where id=version_id and body=original);
 assert exists(select from public.homework_assignments where material_plan_id=plan and material_snapshot=original);
end $$;
select 'passed' as lesson_import_revision;
rollback;
