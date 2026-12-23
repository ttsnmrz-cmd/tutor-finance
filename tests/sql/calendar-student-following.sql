-- Only on an isolated fixture DB with an active synthetic teacher.
-- psql -v ON_ERROR_STOP=1 -v teacher=<synthetic teacher UUID> ...
begin;
select set_config('request.jwt.claim.sub', :'teacher', true);
insert into public.students(id,teacher_id,name) values
 ('64111111-0000-4000-b000-000000000001',auth.uid(),'Fixture 641'),
 ('64111111-0000-4000-b000-000000000002',auth.uid(),'Fixture 641'),
 ('64111111-0000-4000-b000-000000000003',auth.uid(),'Unique 641');
insert into public.groups(id,teacher_id,name) values
 ('64111111-0000-4000-b000-000000000004',auth.uid(),'Group 641');
insert into public.lessons(id,teacher_id,student_id,student,date,time,timezone,status,series_id,group_id)
 overriding system value
select -641000-n,case when n=10 then gen_random_uuid() else auth.uid() end,
 case when n in (3,12,13,10) then null when n=4 then '64111111-0000-4000-b000-000000000002'::uuid
      else '64111111-0000-4000-b000-000000000001'::uuid end,
 case when n in (10,12) then 'Unique 641' when n=13 then 'Unique 641 ' else 'Fixture 641' end,
 current_date+days,tm,tz,st,gen_random_uuid(),
 case when n=8 then '64111111-0000-4000-b000-000000000004'::uuid end
from (values
 (1,3,'10:00','UTC','pending'), (2,6,'08:00','UTC','pending'),
 (3,5,'10:00','UTC','pending'), (4,5,'09:00','UTC','pending'),
 (5,3,'11:00','Europe/Minsk','pending'), (6,3,'12:00','UTC','pending'),
 (7,5,'11:00','UTC','conducted'), (8,4,'11:00','UTC','pending'),
 (9,4,'11:00','UTC','pending'), (10,4,'11:00','UTC','pending'),
 (11,-1,'11:00','UTC','pending'), (12,4,'11:00','UTC','pending'),
 (13,5,'11:00','UTC','pending'), (14,3,'10:00','UTC','pending')
) v(n,days,tm,tz,st);
insert into public.live_sessions(calendar_lesson_id,teacher_id,status,started_at)
 values(-641009,auth.uid(),'active',now());
set local role authenticated;
do $$
declare
  student uuid:='64111111-0000-4000-b000-000000000001';
  other_student uuid:='64111111-0000-4000-b000-000000000003';
  preview jsonb;
begin
  preview:=public.calendar_student_following(-641001,student);
  if jsonb_array_length(preview->'rows')<>3 then raise exception 'wrong preview: %',preview; end if;
  if (select count(*) from public.lessons where id between -641014 and -641001)<>13
    then raise exception 'preview modified lessons or tenant isolation failed'; end if;
  begin
    perform public.calendar_student_following(-641001,other_student);
    raise exception 'accepted wrong student';
  exception when raise_exception then if sqlerrm<>'calendar_anchor_unavailable' then raise; end if; end;
  update public.lessons set time='11:55' where id=-641006;
  begin
    perform public.calendar_student_following(-641001,student,preview);
    raise exception 'accepted stale confirmation';
  exception when raise_exception then if sqlerrm<>'calendar_schedule_changed' then raise; end if; end;
  preview:=public.calendar_student_following(-641001,student);
  perform public.calendar_student_following(-641001,student,preview);
  preview:=public.calendar_student_following(-641012,other_student);
  perform public.calendar_student_following(-641012,other_student,preview);
end $$;
reset role;
do $$ begin
  if (select array_agg(-id-641000 order by id desc) from public.lessons where id between -641014 and -641001)
    is distinct from array[3,4,5,7,8,9,10,11,13,14]::bigint[] then raise exception 'unexpected survivors'; end if;
end $$;
rollback;
