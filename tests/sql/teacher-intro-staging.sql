-- Disposable empty Postgres only. Synthetic Auth, student and cabinet dependencies.
create role anon nologin;
create role authenticated nologin;
create role intro_gateway login noinherit;
create role service_role nologin bypassrls;
grant anon, authenticated, service_role to intro_gateway;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
 select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid
$$;
create table public.profiles(id uuid primary key, name text, email text);
create table public.platform_teacher_controls(teacher_id uuid primary key, access_status text, pause_until timestamptz);
create table public.students(id uuid primary key, teacher_id uuid, archived boolean default false);
create table public.student_portal_access(student_id uuid, teacher_id uuid, access_token uuid unique);
create function public.resolve_student_portal_token(p_access_token uuid)
returns uuid language plpgsql stable security definer set search_path='' as $$
declare student uuid;
begin
 select s.id into student from public.student_portal_access a
 join public.students s on s.id=a.student_id and s.teacher_id=a.teacher_id
 where a.access_token=p_access_token and not s.archived;
 if student is null then raise insufficient_privilege; end if;
 return student;
end $$;
revoke all on function public.resolve_student_portal_token(uuid) from public;
insert into public.profiles values
 ('10000000-0000-4000-8000-000000000001','Anna','private-a@example.invalid'),
 ('10000000-0000-4000-8000-000000000002','Boris','private-b@example.invalid');
insert into public.students(id,teacher_id)
 select overlay(id::text placing '2' from 1 for 1)::uuid,id from public.profiles;
insert into public.students(id,teacher_id)
 values('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001');
insert into public.student_portal_access
 select id,teacher_id,overlay(id::text placing '3' from 1 for 1)::uuid from public.students;
