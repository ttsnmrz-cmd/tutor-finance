-- Staging only. Rollback also cancels all pg_net requests.
begin;
do $$
declare t uuid; s uuid; h uuid := gen_random_uuid(); n int;
begin
 select teacher_id,id into strict t,s from public.students where not archived and teacher_id is not null limit 1;
 insert into public.profiles(id,telegram_chat_id) values(t,1234567)
 on conflict(id) do update set telegram_chat_id=1234567,homework_telegram='auto';
 insert into homework_private.delivery(edge_origin,web_origin,only_teacher,only_assignment)
 values('https://aaaaaaaaaaaaaaaaaaaa.supabase.co','https://example.test',t,h);
 insert into public.homework_assignments(id,teacher_id,student_id,material_plan_id,section_id,title,material_snapshot)
 values(h,t,s,gen_random_uuid(),'fixture','Test','{"stages":[]}');
 perform public.save_public_student_homework(s,h,'{}',false);
 perform public.save_public_student_homework(s,h,'{}',false);
 perform public.save_public_student_homework(s,h,'{}',true);
 update public.homework_assignments set status='returned' where id=h;
 perform public.save_public_student_homework(s,h,'{}',true);
 update public.homework_assignments set status='returned' where id=h;
 perform public.save_public_student_homework(s,h,'{}',false);
 update public.profiles set homework_telegram='off' where id=t;
 perform public.save_public_student_homework(s,h,'{}',true);
 update public.profiles set homework_telegram='auto' where id=t;
 update homework_private.delivery set only_teacher=gen_random_uuid();
 update public.homework_assignments set status='returned' where id=h;
 perform public.save_public_student_homework(s,h,'{}',true);
 select count(*) into n from homework_private.events where assignment=h;
 if n<>3 or (select count(*) from homework_private.events where assignment=h and status='submitted')<>2 then raise exception 'Unexpected event count %',n; end if;
 delete from homework_private.delivery where only_assignment=h;
 insert into homework_private.delivery(edge_origin,web_origin,only_teacher,only_assignment)
 values('https://aaaaaaaaaaaaaaaaaaaa.supabase.co','https://example.test',t,h);
 if exists(select from homework_private.events where assignment=h and state='pending') then raise exception 'Old tickets remain claimable'; end if;
 update public.homework_assignments set status='returned' where id=h;
 perform public.save_public_student_homework(s,h,'{}',true);
 if (select count(*) from homework_private.events where assignment=h and state='pending')<>1 then raise exception 'New event missing'; end if;
 perform set_config('request.jwt.claim.sub',t::text,true);
 set local role authenticated;
 if (select count(*) from public.homework_assignments where id=h and student_id=s)<>1 then raise exception 'Owner cannot open assignment'; end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 if exists(select from public.homework_assignments where id=h and student_id=s) then raise exception 'Other teacher can open assignment'; end if;
 reset role;
end $$;
select 'delivery reset and teacher access verified' as verified;
rollback;
