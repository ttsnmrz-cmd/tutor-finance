-- Allow multiple correct alternatives without changing the existing answer storage type.
-- Option IDs cannot contain commas; selections remain a string and old attempts remain readable.
create or replace function diagnostic_private.public_exercises(p_assignment uuid,p_test jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', diagnostic_private.student_ref(p_assignment,'exercise',e.item->>'id'),
    'number', e.item->'number', 'prompt', e.item->'prompt', 'units', (
      select jsonb_agg(jsonb_build_object('id',diagnostic_private.student_ref(p_assignment,'unit',u.item->>'id'),
        'number',u.item->'number',
        'prompt',u.item->'prompt', 'kind',u.item->'kind') ||
        case when u.item->>'kind' in ('choice','inline-choice') then jsonb_build_object('choiceCount',jsonb_array_length(u.item->'key'->'accepted'),'options',(
          select jsonb_agg(jsonb_build_object(
            'id',diagnostic_private.student_ref(p_assignment,'option',o.item->>'id',u.item->>'id'),
            'label',o.item->'label') order by o.ord)
          from jsonb_array_elements(u.item->'options') with ordinality as o(item,ord)
        )) else '{}'::jsonb end order by u.ord)
      from jsonb_array_elements(e.item->'units') with ordinality as u(item,ord)
    )) || case when e.item?'sentences' then jsonb_build_object('sentences',(
      select jsonb_agg(jsonb_build_object('number',s.item->'number','prompt',s.item->'prompt') order by s.ord)
      from jsonb_array_elements(e.item->'sentences') with ordinality as s(item,ord)
    )) else '{}'::jsonb end order by e.ord),'[]'::jsonb)
  from jsonb_array_elements(p_test->'exercises') with ordinality as e(item,ord);
$$;

create or replace function diagnostic_private.student_answers(p_assignment uuid,p_test jsonb,p_answers jsonb,p_decode boolean)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  translated jsonb;
  invalid boolean;
begin
  if jsonb_typeof(p_answers) is distinct from 'object' or (p_decode and octet_length(p_answers::text)>131072)
    or exists (select 1 from jsonb_each(p_answers) a where jsonb_typeof(a.value)<>'string'
      or length(a.value#>>'{}')>4000) then
    raise exception 'Invalid diagnostic answers' using errcode='22023';
  end if;
  with units as materialized (
    select u.unit, u.unit->>'id' as source_id,
      diagnostic_private.student_ref(p_assignment,'unit',u.unit->>'id') as public_id
    from diagnostic_private.units(p_test) u
  ), mapped as (
    select case when p_decode then u.source_id else u.public_id end as answer_id,
      case when u.unit->>'kind' in ('choice','inline-choice') and a.value<>'' then
        o.answer
        else a.value end as answer
    from jsonb_each_text(p_answers) a
    left join units u on a.key=case when p_decode then u.public_id else u.source_id end
    left join lateral (
      select case when count(*)=cardinality(string_to_array(a.value,','))
        and count(*)=count(distinct chosen.id)
        and count(o.id)=count(*)
        and count(*)<=jsonb_array_length(u.unit->'key'->'accepted')
        then string_agg(o.id,',' order by chosen.ord) end as answer
      from unnest(string_to_array(a.value,',')) with ordinality as chosen(id,ord)
      left join lateral (
        select case when p_decode then x->>'id'
          else diagnostic_private.student_ref(p_assignment,'option',x->>'id',u.source_id) end as id
        from jsonb_array_elements(u.unit->'options') x
        where chosen.id=case when p_decode then diagnostic_private.student_ref(p_assignment,'option',x->>'id',u.source_id)
          else x->>'id' end
      ) o on true
    ) o on u.unit->>'kind' in ('choice','inline-choice') and a.value<>''
  )
  select coalesce(jsonb_object_agg(answer_id,answer) filter (where answer_id is not null),'{}'::jsonb),
    coalesce(bool_or(answer_id is null or answer is null),false) into translated,invalid from mapped;
  if invalid then
    raise exception 'Invalid diagnostic answers' using errcode='22023';
  end if;
  return translated;
end;
$$;

create or replace function diagnostic_private.grade(p_test jsonb, p_answers jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_object_agg(u.unit->>'id', case
    when coalesce(diagnostic_private.spaces(a.value),'')='' then 'unanswered'
    when u.unit->>'kind'='manual' then 'manual'
    when u.unit->>'kind' in ('choice','inline-choice') then case
      when cardinality(string_to_array(a.value,',')) between 1 and jsonb_array_length(u.unit->'key'->'accepted')
        and not exists (select 1 from unnest(string_to_array(a.value,',')) chosen(id)
          where not (u.unit->'key'->'accepted' ? chosen.id))
        and cardinality(string_to_array(a.value,','))=(select count(distinct chosen.id) from unnest(string_to_array(a.value,',')) chosen(id))
      then 'correct' else 'incorrect' end
    when exists (
      select 1 from jsonb_array_elements_text(u.unit->'key'->'accepted') expected
      where diagnostic_private.normalized(a.value,u.unit->'key')=
          diagnostic_private.normalized(expected,u.unit->'key')
    ) then 'correct' else 'incorrect' end)
  from diagnostic_private.units(p_test) u
  cross join lateral (select p_answers->>(u.unit->>'id') as value) a;
$$;

revoke all on function diagnostic_private.public_exercises(uuid,jsonb), diagnostic_private.student_answers(uuid,jsonb,jsonb,boolean), diagnostic_private.grade(jsonb,jsonb) from public, anon, authenticated;

do $$
declare
 t jsonb := '{"exercises":[{"id":"e","number":"1","prompt":"","topicIds":[],"units":[{"id":"q","number":"1","prompt":"Pick","kind":"choice","options":[{"id":"a","label":"A"},{"id":"b","label":"B"},{"id":"c","label":"C"}],"key":{"accepted":["a","b"]}}]}]}'::jsonb;
 assignment uuid := '00000000-0000-0000-0000-000000000001';
 p jsonb; uid text; a text; b text; c text;
begin
 if diagnostic_private.grade(t,'{"q":"a"}')->>'q'<>'correct'
  or diagnostic_private.grade(t,'{"q":"b"}')->>'q'<>'correct'
  or diagnostic_private.grade(t,'{"q":"a,b"}')->>'q'<>'correct'
  or diagnostic_private.grade(t,'{"q":"b,a"}')->>'q'<>'correct'
  or diagnostic_private.grade(t,'{"q":"a,c"}')->>'q'<>'incorrect'
  or diagnostic_private.grade(t,'{"q":"c"}')->>'q'<>'incorrect'
  or diagnostic_private.grade(t,'{"q":""}')->>'q'<>'unanswered' then raise exception 'Diagnostic grading regression'; end if;
 p:=diagnostic_private.public_exercises(assignment,t);
 if p#>>'{0,units,0,choiceCount}' <> '2' or (p#>'{0,units,0}')?'key' then raise exception 'Public diagnostic projection regression'; end if;
 uid:=p#>>'{0,units,0,id}'; a:=p#>>'{0,units,0,options,0,id}'; b:=p#>>'{0,units,0,options,1,id}'; c:=p#>>'{0,units,0,options,2,id}';
 if diagnostic_private.student_answers(assignment,t,jsonb_build_object(uid,a||','||b),true) <> '{"q":"a,b"}'::jsonb
 or diagnostic_private.student_answers(assignment,t,'{"q":"a,b"}',false) <> jsonb_build_object(uid,a||','||b)
 or diagnostic_private.student_answers(assignment,t,jsonb_build_object(uid,c),true) <> '{"q":"c"}'::jsonb then raise exception 'Diagnostic choices mapping regression'; end if;
 begin
  perform diagnostic_private.student_answers(assignment,t,jsonb_build_object(uid,a||','||a),true);
  raise exception 'Duplicate choices accepted';
 exception when sqlstate '22023' then null;
 end;
end $$;
