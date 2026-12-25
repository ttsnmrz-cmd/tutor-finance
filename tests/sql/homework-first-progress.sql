-- Disposable database only. Run after the homework migrations, without Telegram.
begin;
do $$
declare
  teacher uuid := gen_random_uuid();
  student uuid := gen_random_uuid();
  task uuid;
  first_save timestamptz;
begin
  insert into auth.users(id) values(teacher);
  insert into public.students(id,teacher_id,archived) values(student,teacher,false);
  insert into public.homework_assignments(teacher_id,student_id,material_plan_id,section_id,title,material_snapshot)
  values(teacher,student,gen_random_uuid(),'s','Example','{"blocks":[]}') returning id into task;
  perform public.get_public_student_homework_material(student,task);
  assert (select first_in_progress_at is null and status='assigned' from public.homework_assignments where id=task);
  perform public.save_public_student_homework(student,task,'{"a":1}',false);
  select first_in_progress_at into first_save from public.homework_assignments where id=task;
  assert first_save is not null;
  -- Use an older timestamp so an accidental rewrite within this transaction is visible.
  first_save := first_save - interval '1 day';
  update public.homework_assignments set first_in_progress_at=first_save where id=task;
  perform public.save_public_student_homework(student,task,'{"a":2}',false);
  perform public.save_public_student_homework(student,task,'{"a":2}',true);
  update public.homework_assignments set status='returned' where id=task;
  perform public.save_public_student_homework(student,task,'{"a":3}',false);
  perform public.save_public_student_homework(student,task,'{"a":3}',true);
  assert (select first_in_progress_at=first_save and submitted_at is not null from public.homework_assignments where id=task);
  update public.homework_assignments set first_in_progress_at=null,status='assigned' where id=task;
  perform public.save_public_student_homework(student,task,'{}',true);
  assert (select first_in_progress_at is null and submitted_at is not null from public.homework_assignments where id=task);
  update public.homework_assignments set status='returned' where id=task;
  perform public.save_public_student_homework(student,task,'{}',false);
  assert (select first_in_progress_at is null from public.homework_assignments where id=task);
end $$;
rollback;
