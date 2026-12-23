begin;
-- Navigation metadata only. Never write into an imported package or assignment.
create table diagnostic_private.catalog_nodes (
 teacher_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null,
 language text not null check (language ~ '^[a-z]{2,8}(-[a-z0-9]{1,8})*$'),
 aspect text not null check (aspect in ('grammar','vocabulary','reading','listening','writing','speaking')),
 parent uuid,
 title text not null check (length(btrim(title)) between 1 and 120),
 tags text[] not null,
 exercises text[] not null,
 revision integer not null default 1,
 primary key (teacher_id,id),
 foreign key (teacher_id,parent) references diagnostic_private.catalog_nodes(teacher_id,id),
 check (octet_length(array_to_string(tags, '')) + octet_length(array_to_string(exercises, '')) <= 262144)
);
alter table diagnostic_private.catalog_nodes enable row level security;
revoke all on diagnostic_private.catalog_nodes from public,anon,authenticated;

create function public.diagnostic_catalog(p_node jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 teacher uuid := auth.uid();
 access_mode text := public.platform_teacher_access_mode();
 n diagnostic_private.catalog_nodes;
 saved diagnostic_private.catalog_nodes;
begin
 if teacher is null or access_mode is null or access_mode not in ('active','paused')
   or (p_node is not null and access_mode <> 'active') then
   raise exception 'Diagnostic catalog unavailable' using errcode='42501';
 end if;
 if p_node is not null then
   n := jsonb_populate_record(null::diagnostic_private.catalog_nodes,p_node);
   if n.parent is not null and not exists (
     select from diagnostic_private.catalog_nodes c where c.teacher_id=teacher and c.id=n.parent
       and c.parent is null and c.language=n.language and c.aspect=n.aspect
   ) then raise exception 'Invalid catalog parent' using errcode='22023'; end if;
   if n.revision=0 then
     insert into diagnostic_private.catalog_nodes(teacher_id,id,language,aspect,parent,title,tags,exercises)
       values(teacher,n.id,n.language,n.aspect,n.parent,btrim(n.title),n.tags,n.exercises)
       on conflict do nothing returning * into saved;
   else
     update diagnostic_private.catalog_nodes c set title=btrim(n.title), tags=n.tags,
       exercises=n.exercises, revision=c.revision+1
     where c.teacher_id=teacher and c.id=n.id and c.revision=n.revision
       and c.language=n.language and c.aspect=n.aspect and c.parent is not distinct from n.parent
     returning * into saved;
   end if;
   if saved.id is null then raise exception 'Catalog conflict' using errcode='PT409'; end if;
   return to_jsonb(saved)-'teacher_id';
 end if;
 return jsonb_build_object(
   'editable',access_mode='active',
   'nodes',coalesce((select jsonb_agg(to_jsonb(c)-'teacher_id' order by c.title,c.id)
     from diagnostic_private.catalog_nodes c where c.teacher_id=teacher),'[]'::jsonb),
   'materials',coalesce((select jsonb_agg(jsonb_build_object(
     'id',m.id,'title',test->'title','language',test->'language','catalogId',test->'catalogId',
     'topics',(select jsonb_agg(jsonb_build_object('id',t->'id','title',t->'title','rule',t->'rule')) from jsonb_array_elements(test->'topics') t),
     'exercises',(select jsonb_agg(jsonb_build_object(
        'id',e->'id','number',e->'number','prompt',left(e->>'prompt',160),'topicIds',e->'topicIds',
        'sentences',e->'sentences','units',(select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('topicIds',u->'topicIds')) order by i)
          from jsonb_array_elements(e->'units') with ordinality as units(u,i))
     ) order by j) from jsonb_array_elements(test->'exercises') with ordinality as exercises(e,j))
   ) order by m.updated_at desc,m.id) from diagnostic_private.materials m
     cross join lateral (select m.package->'test' as test) data
     where m.teacher_id=teacher and m.deleted_at is null),'[]'::jsonb));
end;
$$;
revoke all on function public.diagnostic_catalog(jsonb) from public,anon;
grant execute on function public.diagnostic_catalog(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
