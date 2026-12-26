-- #245. Apply to an isolated staging DB first. No existing profile fields are copied.
begin;
create table public.teacher_intros (
  teacher_id uuid primary key references public.profiles(id) on delete cascade,
  draft jsonb not null,
  published jsonb
);
alter table public.teacher_intros enable row level security;
revoke all on public.teacher_intros from public, anon, authenticated;

-- Only these RPCs access the table. Reject extra keys even on draft writes so
-- account settings and service fields can never be published accidentally.
create function public.manage_teacher_intro(p_action text, p_profile jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  link jsonb;
  photo text;
  image bytea;
  result jsonb;
begin
  if owner_id is null or not exists (select 1 from public.profiles where id=owner_id)
    or exists (select 1 from public.platform_teacher_controls where teacher_id=owner_id and access_status='blocked')
  then raise insufficient_privilege; end if;

  if p_action in ('save','publish') then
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
    for link in select value from jsonb_array_elements(p_profile->'links') loop
      if jsonb_typeof(link) <> 'object' or link - array['label','url'] <> '{}'::jsonb
        or jsonb_typeof(link->'label') is distinct from 'string'
        or jsonb_typeof(link->'url') is distinct from 'string'
        or (link->>'label') !~ '[^[:space:]]' or length(link->>'label') > 80
        or length(link->>'url') > 500
        or (link->>'url') !~* '^https://[^/@?#[:space:]]+([/?#][^[:space:]]*)?$'
        or strpos(link->>'url',chr(92)) > 0
      then raise invalid_parameter_value; end if;
    end loop;
    photo := p_profile->>'photo';
    if photo <> '' then
      if length(photo)>300000 or left(photo,23)<>'data:image/jpeg;base64,' then raise invalid_parameter_value; end if;
      image := decode(substr(photo,24),'base64');
      if length(image)<100 or substring(image from 1 for 3)<>decode('ffd8ff','hex')
        or substring(image from length(image)-1)<>decode('ffd9','hex')
      then raise invalid_parameter_value; end if;
    end if;
    insert into public.teacher_intros as t (teacher_id,draft,published)
      values(owner_id,p_profile,case when p_action='publish' then p_profile end)
      on conflict (teacher_id) do update set draft=excluded.draft,
        published=case when p_action='publish' then excluded.draft else t.published end;
  elsif p_action='hide' then
    update public.teacher_intros set published=null where teacher_id=owner_id;
  elsif p_action is distinct from 'load' then
    raise invalid_parameter_value;
  end if;
  select jsonb_build_object('draft',draft,'published',published)
    into result from public.teacher_intros where teacher_id=owner_id;
  return coalesce(result,'{"draft":null,"published":null}'::jsonb);
end $$;

create function public.get_secure_teacher_intro(p_access_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select t.published
  from public.students s join public.teacher_intros t on t.teacher_id=s.teacher_id
  where s.id=public.resolve_student_portal_token(p_access_token) and not s.archived
    and not exists (select 1 from public.platform_teacher_controls c
                    where c.teacher_id=s.teacher_id and c.access_status='blocked')
$$;
revoke all on function public.manage_teacher_intro(text,jsonb) from public, anon, authenticated;
revoke all on function public.get_secure_teacher_intro(uuid) from public, anon, authenticated;
grant execute on function public.manage_teacher_intro(text,jsonb) to authenticated;
grant execute on function public.get_secure_teacher_intro(uuid) to anon, authenticated;
notify pgrst,'reload schema';
commit;
