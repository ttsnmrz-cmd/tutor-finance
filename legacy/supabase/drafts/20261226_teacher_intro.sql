-- #245. Apply to an isolated staging DB first. No existing profile fields are copied.
begin;
create table if not exists public.teacher_intros (
  teacher_id uuid primary key references public.profiles(id) on delete cascade,
  draft jsonb not null,
  published jsonb
);
-- Upgrade the earlier private-only draft without publishing existing rows.
alter table public.teacher_intros add column if not exists slug text unique
  default replace(gen_random_uuid()::text,'-','') not null;
alter table public.teacher_intros add column if not exists is_public boolean not null default false;
-- No inferred publication history for private drafts.
alter table public.teacher_intros add column if not exists withdrawn boolean not null default false;
alter table public.teacher_intros enable row level security;
revoke all on public.teacher_intros from public, anon, authenticated;

-- External Storage operations are restricted to the Edge function. Even a
-- permissive policy on another bucket cannot grant direct access here.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('teacher-documents','teacher-documents',false,5242880,
        array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists intro_private on storage.objects;
create policy intro_private on storage.objects as restrictive for all to anon,authenticated
  using(bucket_id<>'teacher-documents') with check(bucket_id<>'teacher-documents');

-- Only these RPCs access the table. Reject extra keys even on draft writes so
-- account settings and service fields can never be published accidentally.
create or replace function public.commit_teacher_intro(owner_id uuid,p_action text,p_profile jsonb default null,p_new uuid[] default array[]::uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  old_row public.teacher_intros;
  retired jsonb;
  doc jsonb;
  link jsonb;
  photo text;
  image bytea;
  pos integer := 2;
  marker integer;
  segment_len integer;
  segments integer := 0;
  has_frame boolean := false;
  has_scan boolean := false;
  result jsonb;
begin
  if owner_id is null or not exists (select 1 from public.profiles where id=owner_id)
    or exists (select 1 from public.platform_teacher_controls where teacher_id=owner_id
      and (access_status='blocked' or (access_status='paused' and (pause_until is null or pause_until>now()))))
  then raise insufficient_privilege; end if;

  perform pg_advisory_xact_lock(hashtextextended('teacher-intro:'||owner_id::text,0));
  select * into old_row from public.teacher_intros where teacher_id=owner_id;
  if p_action in ('save','publish_public','update_public') then
    -- Exact visible-text/grapheme checks run at the only writable boundary,
    -- the Edge function. Never trust a browser-supplied path or teacher ID.
    if jsonb_typeof(p_profile) is distinct from 'object'
      or p_profile - array['name','bio','education','photo','bioHtml','educationHtml','telegram','docs'] <> '{}'::jsonb
      or jsonb_typeof(p_profile->'name') is distinct from 'string'
      or jsonb_typeof(p_profile->'bio') is distinct from 'string'
      or jsonb_typeof(p_profile->'education') is distinct from 'string'
      or jsonb_typeof(p_profile->'photo') is distinct from 'string'
      or jsonb_typeof(p_profile->'docs') is distinct from 'array'
      or jsonb_array_length(p_profile->'docs')>10
      or (p_profile->>'name') !~ '[^[:space:]]'
      or coalesce(p_profile->>'telegram','') !~ '^(@[A-Za-z0-9_]{5,32})?$'
      or octet_length(p_profile::text)>1000000
      or (p_profile-'photo')::text ~* '([?&#;]|%(25)*(3f|26|23))(student|token|access_token|refresh_token|student_id)(=|%(25)*3d)'
    then raise invalid_parameter_value; end if;
    for doc in select value from jsonb_array_elements(p_profile->'docs') loop
      if (doc->>'id') is null or not (
        (doc->>'id')::uuid=any(p_new)
        or exists (select from jsonb_array_elements(old_row.draft->'docs') d
                   where d-'name'=doc-'name')
      ) then raise insufficient_privilege; end if;
    end loop;
    -- Retain obsolete useful links privately, never accept them from the client.
    if old_row.draft ? 'links' then
      p_profile:=p_profile||jsonb_build_object('links',old_row.draft->'links');
    end if;
    photo := p_profile->>'photo';
    if photo <> '' then
      if length(photo)>300000 or left(photo,23)<>'data:image/jpeg;base64,' then raise invalid_parameter_value; end if;
      image := decode(substr(photo,24),'base64');
      if length(image)<100 or substring(image from 1 for 3)<>decode('ffd8ff','hex')
        or substring(image from length(image)-1)<>decode('ffd9','hex')
      then raise invalid_parameter_value; end if;
      -- Accept only bounded JPEG frames. Remove APP metadata and comments
      -- (EXIF, ICC, GPS) before either snapshot can leave the database.
      while pos < length(image)-4 loop
        segments := segments+1;
        if segments>64 or get_byte(image,pos)<>255 then raise invalid_parameter_value; end if;
        marker := get_byte(image,pos+1);
        segment_len := 256*get_byte(image,pos+2)+get_byte(image,pos+3);
        if segment_len<2 or pos+2+segment_len>length(image)-2 then raise invalid_parameter_value; end if;
        if marker between 224 and 239 or marker=254 then
          image := overlay(image placing ''::bytea from pos+1 for segment_len+2);
          continue;
        elsif marker in (192,194) then
          if has_frame or segment_len<11
            or 256*get_byte(image,pos+5)+get_byte(image,pos+6) not between 1 and 512
            or 256*get_byte(image,pos+7)+get_byte(image,pos+8) not between 1 and 512
          then raise invalid_parameter_value; end if;
          has_frame := true;
        elsif marker=218 then
          has_scan := true;
          exit;
        elsif marker not in (196,219,221) then raise invalid_parameter_value;
        end if;
        pos := pos+segment_len+2;
      end loop;
      if not has_frame or not has_scan
        or segment_len<6 or pos+2+segment_len>=length(image)-2
        or encode(substring(image from pos+3+segment_len),'escape') ~ E'\\\\377(\\\\3[45][0-7]|\\\\376)'
      then raise invalid_parameter_value; end if;
      p_profile := jsonb_set(p_profile,'{photo}',to_jsonb('data:image/jpeg;base64,'||replace(encode(image,'base64'),chr(10),'')));
    end if;
    if p_action='update_public' then
      -- A stale editor must not silently republish a withdrawn card.
      update public.teacher_intros set draft=p_profile,published=p_profile
      where teacher_id=owner_id and is_public;
      if not found then raise invalid_parameter_value; end if;
    elsif p_action='publish_public' then
      insert into public.teacher_intros(teacher_id,draft,published,is_public)
      values(owner_id,p_profile,p_profile,true)
      on conflict (teacher_id) do update set draft=excluded.draft,
        published=excluded.published,is_public=true,withdrawn=false;
    else
      insert into public.teacher_intros(teacher_id,draft) values(owner_id,p_profile)
      on conflict (teacher_id) do update set draft=excluded.draft;
    end if;
  elsif p_action='hide' then
    update public.teacher_intros set withdrawn=(withdrawn or is_public),published=null,is_public=false where teacher_id=owner_id;
  elsif p_action is distinct from 'load' then
    raise invalid_parameter_value;
  end if;
  select jsonb_build_object('draft',draft,'withdrawn',withdrawn,'published',published,'slug',case when is_public then slug end)
    into result from public.teacher_intros where teacher_id=owner_id;
  select coalesce(jsonb_agg(distinct d->>'id'),'[]') into retired
    from jsonb_array_elements(coalesce(old_row.draft->'docs','[]')||coalesce(old_row.published->'docs','[]')) d
    where not exists (select 1 from jsonb_array_elements(
      coalesce(result->'draft'->'docs','[]')||coalesce(result->'published'->'docs','[]')
    ) kept where kept->>'id'=d->>'id');
  return jsonb_build_object('retired',retired,'state',coalesce(result,'{"draft":null,"published":null,"slug":null,"withdrawn":false}'::jsonb));
end $$;

revoke all on function public.commit_teacher_intro(uuid,text,jsonb,uuid[]) from public,anon,authenticated;
grant execute on function public.commit_teacher_intro(uuid,text,jsonb,uuid[]) to service_role;
create or replace function public.manage_teacher_intro(p_action text,p_profile jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_action is distinct from 'load' then raise invalid_parameter_value; end if;
  return public.commit_teacher_intro(auth.uid(),'load')->'state';
end $$;

-- Internal locator only. Reads must match a document in the current snapshot.
create or replace function public.teacher_intro_document(p_id uuid,p_owner uuid,p_slug text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('path',t.teacher_id::text||'/'||p_id::text,'mime',d->>'mime')
  from public.teacher_intros t
  cross join lateral jsonb_array_elements(
    case when p_owner is not null then t.draft else t.published end->'docs') d
  where d->>'id'=p_id::text and (
    (p_owner=t.teacher_id and p_slug is null)
    or (p_owner is null and t.slug=p_slug and t.is_public and not t.withdrawn))
    and not exists(select from public.platform_teacher_controls c
      where c.teacher_id=t.teacher_id and (c.access_status='blocked'
        or (p_owner is not null and c.access_status='paused' and (c.pause_until is null or c.pause_until>now()))))
  limit 1
$$;
revoke all on function public.teacher_intro_document(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.teacher_intro_document(uuid,uuid,text) to service_role;

create or replace function public.get_secure_teacher_intro(p_access_token uuid)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select set_config('response.headers','[{"Cache-Control":"private, no-store"}]',true);
  select (t.published-'links') || jsonb_build_object('slug',case when t.is_public then t.slug end)
  from public.students s join public.teacher_intros t on t.teacher_id=s.teacher_id
  where s.id=public.resolve_student_portal_token(p_access_token) and not s.archived
    and not exists (select 1 from public.platform_teacher_controls c
                    where c.teacher_id=s.teacher_id and c.access_status='blocked')
$$;
revoke all on function public.manage_teacher_intro(text,jsonb) from public, anon, authenticated;
revoke all on function public.get_secure_teacher_intro(uuid) from public, anon, authenticated;
grant execute on function public.manage_teacher_intro(text,jsonb) to authenticated;
grant execute on function public.get_secure_teacher_intro(uuid) to anon, authenticated;
-- No session lookup or student resolver. This response is intentionally
-- independent of any previous visitor and uses a positive field list.
create or replace function public.get_public_teacher_intro(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select set_config('response.headers','[{"Cache-Control":"private, no-store"}]',true);
  select case when t.withdrawn then '{"withdrawn":true}'::jsonb
  when t.is_public and t.published is not null then jsonb_build_object(
    'name',t.published->'name','bio',t.published->'bio',
    'education',t.published->'education','photo',t.published->'photo',
    'bioHtml',t.published->'bioHtml','educationHtml',t.published->'educationHtml',
    'telegram',t.published->'telegram','docs',coalesce(t.published->'docs','[]')
  ) end
  from public.teacher_intros t
  where t.slug=p_slug
    and not exists (select 1 from public.platform_teacher_controls c
                    where c.teacher_id=t.teacher_id and c.access_status='blocked')
$$;
revoke all on function public.get_public_teacher_intro(text) from public, anon, authenticated;
grant execute on function public.get_public_teacher_intro(text) to anon, authenticated;
notify pgrst,'reload schema';
commit;
