begin;
-- Only the root has a trash entry. Membership is fixed at deletion, never
-- reconstructed from a possibly moved parent or an earlier deleted child.
alter table public.material_sections add column trash_folder_id uuid;
alter table public.teaching_lesson_plans add column trash_folder_id uuid,
 add check (trash_folder_id is null or deleted_at is not null);
alter table public.material_sections enable row level security;
create policy active_folder on public.material_sections as restrictive for all to authenticated,anon
 using (trash_folder_id is null) with check (trash_folder_id is null);
create index on public.material_sections(teacher_id,trash_folder_id) where trash_folder_id is not null;
create index on public.teaching_lesson_plans(teacher_id,trash_folder_id) where trash_folder_id is not null;

-- Lock the destination against a concurrent trash operation. An individually
-- restored lesson falls back to root when its old folder is now hidden.
create function material_private.active_section() returns trigger
language plpgsql security definer set search_path='' as $$
declare destination uuid;
begin
 if tg_table_name='material_sections' then destination:=new.parent_id;
 else destination:=new.section_id; end if;
 if destination is not null then
  perform from public.material_sections s where s.teacher_id=new.teacher_id
   and s.id=destination and s.trash_folder_id is null for share;
  if not found then
   if tg_table_name='teaching_lesson_plans' and tg_op='UPDATE' then
    if old.deleted_at is not null and new.deleted_at is null then
     new.section_id:=null;
     return new;
    end if;
   end if;
   raise exception 'Folder unavailable' using errcode='PT409';
  end if;
 end if;
 return new;
end $$;
revoke all on function material_private.active_section() from public,anon,authenticated;
create trigger active_section before insert or update of parent_id,teacher_id on public.material_sections
 for each row execute function material_private.active_section();
create trigger active_section before insert or update of section_id,teacher_id on public.teaching_lesson_plans
 for each row execute function material_private.active_section();

-- Diagnostic keys are owner-scoped visibility metadata only. After expiry
-- or purge their tombstones still suppress the original catalog entries.
create table material_private.trash_groups(
 teacher_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('folder','exercise','diagnostic_folder')),
 id uuid not null, title text not null, language text, keys text[] not null default '{}',
 deleted_at timestamptz not null, purged_at timestamptz,
 primary key(teacher_id,kind,id)
);
alter table material_private.trash_groups enable row level security;
revoke all on material_private.trash_groups from public,anon,authenticated;
create or replace view material_private.items as
 select 'lesson'::text kind,id,teacher_id,body->>'title' title,deleted_at
 from public.teaching_lesson_plans where deleted_at is not null and purged_at is null and trash_folder_id is null
 union all select 'vocabulary',id,teacher_id,name,deleted_at
 from public.vocabulary_sets where deleted_at is not null and purged_at is null
 union all select 'filler',id,teacher_id,game||' · '||category||' · '||level,deleted_at
 from public.filler_question_banks where deleted_at is not null and purged_at is null
 union all select 'diagnostic',id,teacher_id,package#>>'{test,title}',deleted_at
 from diagnostic_private.materials where deleted_at is not null and purged_at is null
 union all select kind,id,teacher_id,title,deleted_at from material_private.trash_groups where purged_at is null;

-- Preserve the original access checks, node revisions and answer-free index.
alter function public.diagnostic_catalog(jsonb) set schema material_private;
revoke all on function material_private.diagnostic_catalog(jsonb) from public,anon,authenticated;
create function public.diagnostic_catalog(p_node jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb:=material_private.diagnostic_catalog(p_node);
begin
 if p_node is not null then return result; end if;
 return result||jsonb_build_object('hidden',array(
  select unnest(g.keys) from material_private.trash_groups g where g.teacher_id=auth.uid()
 ));
end $$;
revoke all on function public.diagnostic_catalog(jsonb) from public,anon;
grant execute on function public.diagnostic_catalog(jsonb) to authenticated;

alter function public.material_trash(text,text,uuid,timestamptz) set schema material_private;
revoke all on function material_private.material_trash(text,text,uuid,timestamptz) from public,anon,authenticated;
create function public.material_trash(p_action text,p_kind text default null,
 p_id uuid default null,p_deleted_at timestamptz default null,p_payload jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid:=auth.uid();
 entry material_private.trash_groups;
 frontier uuid[];
 target uuid;
 k text;
 ref jsonb;
begin
 if owner_id is null or public.platform_teacher_access_mode() is distinct from 'active' then
  raise exception 'Teacher unavailable' using errcode='42501';
 end if;
 if p_action='list' or p_kind is null or p_kind not in ('folder','exercise','diagnostic_folder') then
  if p_kind='lesson' and p_action in ('restore','purge') then
   perform from public.teaching_lesson_plans where id=p_id and teacher_id=owner_id
    and trash_folder_id is null for update;
   if not found then raise exception 'Lesson unavailable' using errcode='PT409'; end if;
  end if;
  return material_private.material_trash(p_action,p_kind,p_id,p_deleted_at);
 end if;
 if p_id is null or p_action is null or p_action not in ('move','restore','purge') then
  raise exception 'Invalid trash request' using errcode='22023';
 end if;
 if p_action='move' then
  entry.deleted_at:=clock_timestamp();
  entry.keys:='{}';
  if p_kind='folder' then
   update public.material_sections set trash_folder_id=p_id
    where id=p_id and teacher_id=owner_id and trash_folder_id is null returning title into entry.title;
   if not found then raise exception 'Folder unavailable' using errcode='PT409'; end if;
   frontier:=array[p_id];
   -- Each level locks its destinations before reading their children.
   while cardinality(frontier)>0 loop
    with moved as (
     update public.material_sections set trash_folder_id=p_id
      where teacher_id=owner_id and parent_id=any(frontier) and trash_folder_id is null returning id
    ) select array_agg(id) into frontier from moved;
   end loop;
   update public.teaching_lesson_plans p set trash_folder_id=p_id,deleted_at=entry.deleted_at
    where p.teacher_id=owner_id and p.deleted_at is null and p.section_id in
      (select id from public.material_sections where teacher_id=owner_id and trash_folder_id=p_id);
  else
   entry.title:=btrim(p_payload->>'title');
   entry.language:=lower(p_payload->>'language');
   if jsonb_typeof(p_payload->'keys') is distinct from 'array' or octet_length(p_payload::text)>524288
    or jsonb_typeof(p_payload->'title') is distinct from 'string'
    or coalesce(length(entry.title),0) not between 1 and 2000
    or coalesce(entry.language,'') !~ '^[a-z]{2,8}(-[a-z0-9]{1,8})*$' then
    raise exception 'Invalid catalog trash request' using errcode='22023';
   end if;
   if exists(select from jsonb_array_elements(p_payload->'keys') e where jsonb_typeof(e)<>'string') then
    raise exception 'Invalid catalog keys' using errcode='22023';
   end if;
   entry.keys:=array(select distinct jsonb_array_elements_text(p_payload->'keys'));
   if cardinality(entry.keys)=0 or (p_kind='exercise' and cardinality(entry.keys)<>1) then
    raise exception 'Invalid catalog keys' using errcode='22023';
   end if;
   foreach k in array entry.keys loop
    if k is null or length(k)>256 then raise exception 'Invalid catalog key' using errcode='22023'; end if;
    if p_kind='diagnostic_folder' and k ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
     continue; -- Includes local folder UUIDs which have no server row.
    end if;
    -- Require the compact string emitted by catalogIndex, including
    -- canonical UUID spelling. Otherwise a malformed key would hide nothing.
    if k !~ '^\["[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}","[A-Za-z0-9._:-]{1,80}","[A-Za-z0-9._:-]{1,80}"\]$' then
     raise exception 'Invalid exercise key' using errcode='22023';
    end if;
    ref:=k::jsonb;
    perform from diagnostic_private.materials m where m.teacher_id=owner_id and m.id=(ref->>0)::uuid
     and m.deleted_at is null and lower(m.package#>>'{test,language}')=entry.language
     and m.package#>>'{test,catalogId}'=ref->>1
     and exists(select from jsonb_array_elements(m.package#>'{test,exercises}') e where e->>'id'=ref->>2)
     for share;
    if not found then raise exception 'Exercise unavailable' using errcode='PT409'; end if;
   end loop;
   perform pg_advisory_xact_lock(hashtextextended(owner_id::text,587));
   if exists(select from material_private.trash_groups g where g.teacher_id=owner_id and g.keys && entry.keys) then
    raise exception 'Catalog item already hidden' using errcode='PT409';
   end if;
  end if;
  insert into material_private.trash_groups(teacher_id,kind,id,title,language,keys,deleted_at)
   values(owner_id,p_kind,p_id,entry.title,entry.language,entry.keys,entry.deleted_at) on conflict do nothing;
  if not found then raise exception 'Trash item changed' using errcode='PT409'; end if;
  return jsonb_build_object('id',p_id,'kind',p_kind,'title',entry.title,'deleted_at',entry.deleted_at,
   'expires_at',entry.deleted_at+interval '168 hours');
 end if;
 select * into entry from material_private.trash_groups g where g.teacher_id=owner_id
  and g.kind=p_kind and g.id=p_id and g.purged_at is null for update;
 if not found or p_deleted_at is distinct from entry.deleted_at or entry.deleted_at<=clock_timestamp()-interval '168 hours' then
  raise exception 'Trash item changed or expired' using errcode='PT409';
 end if;
 if p_action='restore' then
  if p_kind='folder' then
   update public.material_sections s set parent_id=null where s.teacher_id=owner_id and s.id=p_id
    and s.parent_id is not null and not exists(select from public.material_sections p
      where p.id=s.parent_id and p.teacher_id=owner_id and p.trash_folder_id is null for share);
   update public.material_sections set trash_folder_id=null where teacher_id=owner_id and trash_folder_id=p_id;
   update public.teaching_lesson_plans set deleted_at=null,trash_folder_id=null
    where teacher_id=owner_id and trash_folder_id=p_id and purged_at is null;
  end if;
  delete from material_private.trash_groups where teacher_id=owner_id and kind=p_kind and id=p_id;
 else
  if p_kind='folder' then
   for target in select id from public.teaching_lesson_plans where teacher_id=owner_id
    and trash_folder_id=p_id and purged_at is null for update
   loop perform material_private.finish('lesson',target); end loop;
  end if;
  update material_private.trash_groups set purged_at=clock_timestamp()
   where teacher_id=owner_id and kind=p_kind and id=p_id;
 end if;
 return 'true'::jsonb;
end $$;
revoke all on function public.material_trash(text,text,uuid,timestamptz,jsonb) from public,anon;
grant execute on function public.material_trash(text,text,uuid,timestamptz,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
