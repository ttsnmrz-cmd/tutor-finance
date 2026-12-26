-- Run after the isolated dependencies and draft migration. Leave fixtures clean.
begin;
-- Exercise the post-validation transaction with the synthetic JWT subject.
create function pg_temp.write_intro(action text, profile jsonb default null)
returns jsonb language sql security definer set search_path='' as $$
 select public.commit_teacher_intro(auth.uid(),action,profile)->'state'
$$;
grant execute on function pg_temp.write_intro(text,jsonb) to authenticated;
set local role authenticated;
set local request.jwt.claims='{"sub":"10000000-0000-4000-8000-000000000001"}';
do $$
declare
 a constant uuid := '30000000-0000-4000-8000-000000000001';
 b constant uuid := '30000000-0000-4000-8000-000000000002';
 profile constant jsonb := '{"name":"Anna","bio":"A","education":"","photo":"","docs":[],"telegram":"","educationHtml":"","bioHtml":"A"}';
 invalid jsonb;
 slug_a text;
 slug_b text;
begin
 begin perform * from public.teacher_intros; raise exception 'Direct table read'; exception when insufficient_privilege then null; end;
 begin delete from public.teacher_intros; raise exception 'Direct delete'; exception when insufficient_privilege then null; end;
 begin perform public.commit_teacher_intro(auth.uid(),'save',profile);
   raise exception 'Direct write'; exception when insufficient_privilege then null; end;
 begin perform public.manage_teacher_intro('save',profile);
   raise exception 'Old direct write'; exception when invalid_parameter_value then null; end;
 foreach invalid in array array[
   '{"links":[{"label":"x","url":"https://example.org/?token=test"}]}',
   '{"bio":"https://example.org/?token=test"}',
   '{"education":"https://example.org/%3Fstudent%3Ddemo"}',
   '{"links":[{"label":"?access_token=test","url":"https://example.org/"}]}',
   '{"email":"private@example.invalid"}','{"name":""}','{"photo":"https://example.org"}',
   '{"links":[{"label":"x","url":"javascript:alert(1)"}]}',
   '{"links":[{"label":"x","url":"https://a:b@example.org/"}]}',
   '{"links":[{"label":"x","url":"https://example.org/","id":1}]}',
   '{"teacher_id":"10000000-0000-4000-8000-000000000002"}'
 ]::jsonb[] loop
   begin perform pg_temp.write_intro('publish_public',profile||invalid);
     raise exception 'Unsafe payload'; exception when invalid_parameter_value then null; end;
 end loop;
 perform pg_temp.write_intro('save',profile);
 assert public.get_secure_teacher_intro(a) is null;
 begin perform pg_temp.write_intro('publish',profile); raise exception 'Stale client';
 exception when invalid_parameter_value then null; end;
 slug_a:=pg_temp.write_intro('publish_public',profile)->>'slug';
 assert slug_a ~ '^[0-9a-f]{32}$';
 assert public.get_public_teacher_intro(slug_a)=profile;
 assert public.get_public_teacher_intro(a::text) is null;
 begin perform public.get_secure_teacher_intro(slug_a::uuid); raise exception 'Public slug used as student token';
 exception when insufficient_privilege then null; end;
 assert public.get_secure_teacher_intro('30000000-0000-4000-8000-000000000003')->>'slug'=slug_a;
 perform pg_temp.write_intro('save',profile||'{"bio":"draft only"}');
 assert public.get_secure_teacher_intro(a)=profile||jsonb_build_object('slug',slug_a);
 assert public.get_public_teacher_intro(slug_a)=profile;
 assert public.get_secure_teacher_intro(b) is null;
 perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002"}',true);
 assert public.manage_teacher_intro('load')='{"draft":null,"published":null,"slug":null,"withdrawn":false}'::jsonb;
 slug_b:=pg_temp.write_intro('publish_public',profile||'{"name":"Boris"}')->>'slug';
 assert slug_a<>slug_b;
 assert public.get_secure_teacher_intro(b)->>'name'='Boris';
 perform pg_temp.write_intro('hide');
 assert public.get_public_teacher_intro(slug_b)='{"withdrawn":true}'::jsonb;
 assert public.manage_teacher_intro('load')->>'withdrawn'='true';
 perform pg_temp.write_intro('save',profile);
 assert public.get_public_teacher_intro(slug_b)='{"withdrawn":true}'::jsonb;
 begin perform pg_temp.write_intro('update_public',profile); raise exception 'Stale update';
 exception when invalid_parameter_value then null; end;
 assert pg_temp.write_intro('publish_public',profile)->>'slug'=slug_b;
 assert public.get_public_teacher_intro(slug_b)=profile;
 perform pg_temp.write_intro('hide');
 assert public.get_secure_teacher_intro(b) is null;
 assert public.get_secure_teacher_intro(a)=profile||jsonb_build_object('slug',slug_a);
 assert public.get_public_teacher_intro(slug_a)=profile;
end $$;
set local role anon;
do $$
begin
 begin perform public.manage_teacher_intro('load'); raise exception 'Anonymous editor'; exception when insufficient_privilege then null; end;
 begin perform * from public.teacher_intros; raise exception 'Anonymous table access'; exception when insufficient_privilege then null; end;
 begin perform public.get_secure_teacher_intro('10000000-0000-4000-8000-000000000001'); raise exception 'Teacher ID accepted'; exception when insufficient_privilege then null; end;
 assert public.get_secure_teacher_intro('30000000-0000-4000-8000-000000000001')->>'bio'='A';
end $$;
reset role;
update public.student_portal_access set access_token=gen_random_uuid()
 where student_id='20000000-0000-4000-8000-000000000003';
do $$ begin
 assert (select public.get_public_teacher_intro(slug)->>'name'='Anna' from public.teacher_intros where is_public);
 begin perform public.get_secure_teacher_intro('30000000-0000-4000-8000-000000000003'); raise exception 'Rotated token'; exception when insufficient_privilege then null; end;
end $$;
insert into public.platform_teacher_controls(teacher_id,access_status) values ('10000000-0000-4000-8000-000000000002','paused');
do $$ begin
 begin perform public.commit_teacher_intro('10000000-0000-4000-8000-000000000002','hide');
 raise exception 'Paused modification'; exception when insufficient_privilege then null; end;
end $$;
insert into public.platform_teacher_controls(teacher_id,access_status) values ('10000000-0000-4000-8000-000000000001','blocked');
do $$ begin assert public.get_secure_teacher_intro('30000000-0000-4000-8000-000000000001') is null; end $$;
do $$ begin assert (select public.get_public_teacher_intro(slug) is null from public.teacher_intros where is_public); end $$;
update public.students set archived=true;
do $$ begin
 begin perform public.get_secure_teacher_intro('30000000-0000-4000-8000-000000000001'); raise exception 'Archived student'; exception when insufficient_privilege then null; end;
end $$;
rollback;
