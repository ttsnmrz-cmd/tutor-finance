-- #130. Apply after private Storage signing and Materials trash. No Exchange schema change.
begin;
do $$
begin
 if not exists (select from storage.buckets where id='classroom-media' and not public)
 or not exists (select from pg_policy where polrelid='storage.objects'::regclass
   and polname='pp_no_anonymous_classroom_direct_read' and not polpermissive and polcmd='r'
   and 'anon'::regrole=any(polroles)) then
   raise exception 'Private classroom media with anonymous direct reads blocked is required';
 end if;
end $$;

alter table diagnostic_private.materials add column audio jsonb not null default '{}';
alter table diagnostic_private.assignments add column audio jsonb not null default '{}';

create function diagnostic_private.audio_allowed(owner_id uuid, object_name text, meta jsonb)
returns boolean language sql immutable strict set search_path='' as $$
 select split_part(object_name,'/',1)=owner_id::text
   and object_name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](mp3|wav|ogg|webm|m4a|aac|flac)$'
   and meta->>'mimetype' in ('audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/webm','audio/mp4','audio/aac','audio/flac')
   and case when meta->>'size' ~ '^[0-9]{1,9}$' then (meta->>'size')::integer between 1 and 26214400 else false end
$$;

create function diagnostic_private.check_audio(owner_id uuid, pkg jsonb, links jsonb)
returns void language plpgsql set search_path='' as $$
declare item record;
begin
 if jsonb_typeof(links) is distinct from 'object' or octet_length(links::text)>262144 then
   raise exception 'Invalid audio map' using errcode='22023';
 end if;
 for item in select * from jsonb_each(links) order by value->>'path' loop
   if not exists(select from jsonb_array_elements(pkg#>'{test,exercises}') e where e->>'id'=item.key)
      or jsonb_typeof(item.value->'name') is distinct from 'string'
      or length(trim(item.value->>'name')) not between 1 and 255
      or item.value - 'name' - 'path' <> '{}'::jsonb then
     raise exception 'Invalid diagnostic recording' using errcode='22023';
   end if;
   perform 1 from storage.objects o where o.bucket_id='classroom-media' and o.name=item.value->>'path'
     and diagnostic_private.audio_allowed(check_audio.owner_id,o.name,o.metadata) for share;
   if not found then raise exception 'Diagnostic audio unavailable' using errcode='42501'; end if;
 end loop;
end $$;

-- Removing a link is not a request to delete the shared Storage object.
create function diagnostic_private.audio_unlinked(object_name text)
returns boolean language sql security definer stable set search_path='' as $$
 select not exists(select from diagnostic_private.materials m, jsonb_each(m.audio) a
     where m.teacher_id=auth.uid() and m.purged_at is null and a.value->>'path'=object_name)
   and not exists(select from diagnostic_private.assignments s, jsonb_each(s.audio) a
     where s.teacher_id=auth.uid() and a.value->>'path'=object_name)
$$;
revoke all on function diagnostic_private.audio_unlinked(text), diagnostic_private.audio_allowed(uuid,text,jsonb),
 diagnostic_private.check_audio(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function diagnostic_private.audio_unlinked(text) to authenticated;
create policy diagnostic_audio_keep on storage.objects as restrictive for delete to authenticated
 using (bucket_id<>'classroom-media' or diagnostic_private.audio_unlinked(name));
create policy diagnostic_audio_immutable on storage.objects as restrictive for update to authenticated
 using (bucket_id<>'classroom-media' or diagnostic_private.audio_unlinked(name));

-- Keep the deployed teacher gate, trash filters, grading and assignment idempotency.
-- Abort if any of the expected insertion points changed.
do $$
declare
 def text:=pg_get_functiondef('public.diagnostic_teacher(text,uuid,uuid,jsonb)'::regprocedure);
 patch text[];
begin
 if position('m.deleted_at is null' in def)=0 then raise exception 'Apply Materials trash first'; end if;
 foreach patch slice 1 in array array[
  ['next_package jsonb;', 'next_package jsonb; next_audio jsonb;'],
  [$a$when 'list' then$a$, $b$when 'audio_list' then
    select coalesce(jsonb_agg(jsonb_build_object('path',o.name,'name',coalesce((
      select a.value->>'name' from diagnostic_private.materials m, jsonb_each(m.audio) a
      where m.teacher_id=teacher and m.deleted_at is null and a.value->>'path'=o.name
      order by m.updated_at desc limit 1),split_part(o.name,'/',2))) order by o.created_at desc),'[]'::jsonb)
    into result from storage.objects o where o.bucket_id='classroom-media'
      and diagnostic_private.audio_allowed(teacher,o.name,o.metadata);
    return result;
  when 'list' then$b$],
  [$a$'package',material.package)$a$,$b$'package',material.package,'audio',material.audio)$b$],
  ['materials(id,teacher_id,package) values(p_id,teacher,next_package)',
   $b$materials(id,teacher_id,package,audio) values(p_id,teacher,next_package,coalesce(p_payload->'audio','{}'::jsonb))$b$],
  ['if expected_revision>material.revision', $b$next_audio:=coalesce(p_payload->'audio',material.audio);
    perform diagnostic_private.check_audio(teacher,next_package,next_audio);
    if expected_revision>material.revision$b$],
  ['next_package is distinct from material.package','(next_package is distinct from material.package or next_audio is distinct from material.audio)'],
  ['set package=next_package,revision=', 'set package=next_package,audio=next_audio,revision='],
  ['request_id,snapshot)', 'request_id,snapshot,audio)'],
  [$a$assignment_request,material.package->'test')$a$,$b$assignment_request,material.package->'test',material.audio)$b$]
 ] loop
   if position(patch[1] in def)=0 then raise exception 'Review diagnostic_teacher near %',patch[1]; end if;
   def:=replace(def,patch[1],patch[2]);
 end loop;
 execute def;
end $$;

-- The student gets only a presence flag. Keys remain opaque per assignment.
do $$
declare def text:=pg_get_functiondef('diagnostic_private.public_exercises(uuid,jsonb)'::regprocedure);
begin
 if position(')) || case when e.item?' in def)=0 then raise exception 'Review public_exercises'; end if;
 execute replace(def,')) || case when e.item?', $b$)) ||
    case when exists(select from diagnostic_private.assignments a where a.id=p_assignment and a.audio ? (e.item->>'id'))
      then '{"audio":true}'::jsonb else '{}'::jsonb end ||
    case when e.item?$b$);
end $$;
alter function diagnostic_private.public_exercises(uuid,jsonb) stable;

-- Edge-only lookup. Never accept a caller-supplied path, teacher ID or student ID.
create function public.diagnostic_audio_path(p_access_token uuid,p_attempt uuid,p_exercise text)
returns text language plpgsql security definer set search_path='' as $$
declare learner uuid:=public.notebook_token_student(p_access_token); object_name text;
begin
 select o.name into strict object_name
 from diagnostic_private.attempts x
 join diagnostic_private.assignments a on a.id=x.assignment_id
 join public.students s on s.id=a.student_id and s.teacher_id=a.teacher_id
 cross join lateral jsonb_each(a.audio) link
 join storage.objects o on o.bucket_id='classroom-media' and o.name=link.value->>'path'
 where x.id=p_attempt and x.status='in_progress' and s.id=learner and not s.archived
   and diagnostic_private.student_ref(a.id,'exercise',link.key)=p_exercise
   and diagnostic_private.audio_allowed(a.teacher_id,o.name,o.metadata);
 return object_name;
exception when no_data_found or too_many_rows then
 raise exception 'Diagnostic audio unavailable' using errcode='42501';
end $$;
revoke all on function public.diagnostic_audio_path(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.diagnostic_audio_path(uuid,uuid,text) to service_role;
commit;
