begin;

-- Context from the assigned snapshot is available only in the detailed teacher result.
create or replace function diagnostic_private.teacher_result(
  p_attempt diagnostic_private.attempts, p_test jsonb, p_detailed boolean
)
returns jsonb language sql immutable set search_path = '' as $$
  with units as materialized (
    select u.*, p_attempt.grades->(u.unit->>'id') as grade
    from diagnostic_private.units(p_test) u
  ), topics as (
    select jsonb_agg((case when p_detailed then t.topic else
      jsonb_build_object('id',t.topic->'id','number',t.topic->'number','title',t.topic->'title') end)
      || diagnostic_private.stats((
        select jsonb_object_agg(u.unit->>'id',u.grade) from units u
        where u.grade is not null and u.topic_ids?(t.topic->>'id')
      )) order by t.ord) as value
    from jsonb_array_elements(p_test->'topics') with ordinality as t(topic,ord)
  )
  select diagnostic_private.summary(p_attempt,p_test) || jsonb_build_object(
    'language',p_test->'language','catalogId',p_test->'catalogId','difficultyId',p_test->'difficultyId',
    'topics',coalesce(topics.value,'[]'::jsonb)
  ) || case when p_detailed then jsonb_build_object('units',coalesce((
    select jsonb_agg(jsonb_build_object('exerciseRef',u.exercise_order,'id',u.unit->'id','number',u.unit->'number',
      'prompt',u.unit->'prompt','topicIds',u.topic_ids,'status',u.grade,
      'answer',p_attempt.answers->(u.unit->>'id'),'accepted',coalesce(u.unit->'key'->'accepted','[]'::jsonb),
      'explanation',u.unit->'explanation','options',u.unit->'options') order by u.exercise_order,u.unit_order)
    from units u where u.grade is not null
  ),'[]'::jsonb),'exercises',coalesce((
    select jsonb_agg(jsonb_build_object('ref',e.ord,'prompt',e.item->'prompt') order by e.ord)
    from jsonb_array_elements(p_test->'exercises') with ordinality as e(item,ord)
    where exists (select 1 from units u where u.exercise_order=e.ord and u.grade #>> '{}' in ('incorrect','unanswered'))
  ),'[]'::jsonb)) else '{}'::jsonb end from topics;
$$;

commit;
