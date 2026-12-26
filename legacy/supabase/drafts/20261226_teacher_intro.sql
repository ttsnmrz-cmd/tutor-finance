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

-- Only these RPCs access the table. Reject extra keys even on draft writes so
-- account settings and service fields can never be published accidentally.
create or replace function public.manage_teacher_intro(p_action text, p_profile jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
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
    or exists (select 1 from public.platform_teacher_controls where teacher_id=owner_id and access_status='blocked')
  then raise insufficient_privilege; end if;

  if p_action in ('save','publish_public','update_public') then
    if jsonb_typeof(p_profile) is distinct from 'object'
      or p_profile - array['name','bio','education','photo','links'] <> '{}'::jsonb
      or jsonb_typeof(p_profile->'name') is distinct from 'string'
      or jsonb_typeof(p_profile->'bio') is distinct from 'string'
      or jsonb_typeof(p_profile->'education') is distinct from 'string'
      or jsonb_typeof(p_profile->'photo') is distinct from 'string'
      or jsonb_typeof(p_profile->'links') is distinct from 'array'
      or (p_profile->>'name') !~ '[^[:space:]]'
      or length(p_profile->>'name') > 100 or length(p_profile->>'bio') > 600
      or length(p_profile->>'education') > 1000 or jsonb_array_length(p_profile->'links') > 5
    then raise invalid_parameter_value; end if;
    -- Prevent accidental sharing of cabinet URLs, including in prose and labels.
    if (p_profile-'photo')::text ~* '([?&#;]|%(25)*(3f|26|23))(student|token|access_token|refresh_token|student_id)(=|%(25)*3d)'
    then raise invalid_parameter_value; end if;
    for link in select value from jsonb_array_elements(p_profile->'links') loop
      if jsonb_typeof(link) <> 'object' or link - array['label','url'] <> '{}'::jsonb
        or jsonb_typeof(link->'label') is distinct from 'string'
        or jsonb_typeof(link->'url') is distinct from 'string'
        or (link->>'label') !~ '[^[:space:]]' or length(link->>'label') > 80
        or length(link->>'url') > 500
        or (link->>'url') !~* '^https://[^/@?#[:space:]]+([/?#][^[:space:]]*)?$'
        or strpos(link->>'url',chr(92)) > 0
        or (link->>'url') ~* '^https://([a-z0-9-]+[.])*profiprofit[.]com([.:/?#]|$)'
      then raise invalid_parameter_value; end if;
    end loop;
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
  return coalesce(result,'{"draft":null,"published":null,"slug":null,"withdrawn":false}'::jsonb);
end $$;

create or replace function public.get_secure_teacher_intro(p_access_token uuid)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select set_config('response.headers','[{"Cache-Control":"private, no-store"}]',true);
  select t.published || jsonb_build_object('slug',case when t.is_public then t.slug end)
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
    'links',coalesce((select jsonb_agg(jsonb_build_object(
       'label',entry->'label','url',entry->'url') order by position)
       from jsonb_array_elements(t.published->'links') with ordinality as items(entry,position)), '[]'::jsonb)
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
