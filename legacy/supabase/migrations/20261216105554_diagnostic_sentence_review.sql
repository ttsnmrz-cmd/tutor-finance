begin;

-- Sentence presentation and topic overrides reuse the flat scoring units in each snapshot.

create function diagnostic_private.sentence_rows(p_exercise jsonb)
returns table(sentence jsonb, first_gap bigint, last_gap bigint)
language sql immutable set search_path = '' as $$
  with counted as (
    select item, ord, regexp_count(item->>'prompt','_{2,}') as gaps
    from jsonb_array_elements(p_exercise->'sentences') with ordinality as x(item,ord)
  ), positions as (
    select item,gaps,sum(gaps) over(order by ord) as last_gap from counted
  )
  select item,last_gap-gaps+1,last_gap from positions;
$$;

create function diagnostic_private.validate_sentences(p_exercise jsonb, p_topics text[])
returns void language plpgsql immutable set search_path = '' as $$
declare
  sentences jsonb := p_exercise->'sentences';
begin
  if jsonb_typeof(sentences) is distinct from 'array' then
    raise exception 'Invalid diagnostic sentences' using errcode='22023';
  end if;
  if jsonb_array_length(sentences) not between 1 and 100
    or exists (
      select 1 from jsonb_array_elements(sentences) as s(item)
      where not diagnostic_private.valid_shape(item,array['number','prompt','topicIds'])
         or not diagnostic_private.valid_fields(item,array['number','prompt'],array['number','prompt'],5000)
         or length(item->>'number')>80 or regexp_count(item->>'prompt','_{2,}')=0
         or (item?'topicIds' and not diagnostic_private.valid_topics(item->'topicIds',p_topics))
    )
    or exists (select 1 from jsonb_array_elements(sentences) item group by item->>'number' having count(*)>1)
    or exists (select 1 from jsonb_array_elements(p_exercise->'units') item where item->>'kind' is distinct from 'text')
    or (select max(last_gap) from diagnostic_private.sentence_rows(p_exercise)) is distinct from
       jsonb_array_length(p_exercise->'units')::bigint
  then
    raise exception 'Invalid diagnostic sentences or gap count' using errcode='22023';
  end if;
end;
$$;

create or replace function diagnostic_private.units(p_test jsonb)
returns table(unit jsonb, topic_ids jsonb, exercise_order bigint, unit_order bigint)
language sql immutable set search_path = '' as $$
  select u.item, coalesce(u.item->'topicIds',s.sentence->'topicIds',e.item->'topicIds'), e.ord, u.ord
  from jsonb_array_elements(p_test->'exercises') with ordinality as e(item,ord)
  cross join lateral jsonb_array_elements(e.item->'units') with ordinality as u(item,ord)
  left join lateral diagnostic_private.sentence_rows(e.item) s on u.ord between s.first_gap and s.last_gap;
$$;

create or replace function diagnostic_private.validate(p_package jsonb, p_assigning boolean)
returns void language plpgsql immutable set search_path = '' as $$
declare
  test jsonb := p_package->'test';
  topic jsonb;
  exercise jsonb;
  entry jsonb;
  answer_key jsonb;
  option jsonb;
  topic_ids text[] := '{}';
  topic_numbers text[] := '{}';
  exercise_ids text[] := '{}';
  exercise_numbers text[] := '{}';
  unit_ids text[] := '{}';
  unit_numbers text[];
  option_ids text[];
  option_labels text[];
  option_label text;
  is_choice boolean;
begin
  if p_package is null or octet_length(p_package::text)>524288
    or not diagnostic_private.valid_shape(p_package,array['schema','version','test'])
    or p_package->>'schema' is distinct from 'profiprofit-diagnostic'
    or p_package->'version' is distinct from '1'::jsonb
    or not diagnostic_private.valid_shape(test,
       array['title','language','explanationLanguage','catalogId','difficultyId','topics','exercises'])
    or not diagnostic_private.valid_fields(test,
       array['title','language','explanationLanguage','catalogId','difficultyId'],
       array['title','language','explanationLanguage','catalogId','difficultyId'], 200)
    or not diagnostic_private.valid_id(test->>'catalogId') or not diagnostic_private.valid_id(test->>'difficultyId')
    or exists (select 1 from unnest(array[test->>'language',test->>'explanationLanguage']) v
      where length(v)>63 or v collate pg_catalog."C" !~ '^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$')
    or jsonb_typeof(test->'topics') is distinct from 'array'
    or jsonb_typeof(test->'exercises') is distinct from 'array' then
    raise exception 'Invalid diagnostic package' using errcode='22023';
  end if;
  if jsonb_array_length(test->'topics')>100 or jsonb_array_length(test->'exercises')>100
    or (p_assigning and jsonb_array_length(test->'exercises')=0) then
    raise exception 'Invalid diagnostic package size' using errcode='22023';
  end if;

  for topic in select value from jsonb_array_elements(test->'topics') loop
    if not diagnostic_private.valid_shape(topic,array['id','number','title','rule','example','source'])
      or not diagnostic_private.valid_fields(topic,array['id','number','title','rule','example','source'],
       array['id','number','title'],2000) or not diagnostic_private.valid_id(topic->>'id')
      or length(topic->>'number')>80 or topic->>'id'=any(topic_ids) or topic->>'number'=any(topic_numbers) then
      raise exception 'Invalid or duplicate diagnostic topic' using errcode='22023';
    end if;
    topic_ids := array_append(topic_ids, topic->>'id');
    topic_numbers := array_append(topic_numbers, topic->>'number');
  end loop;

  for exercise in select value from jsonb_array_elements(test->'exercises') loop
    if not diagnostic_private.valid_shape(exercise,array['id','number','prompt','topicIds','sentences','units'])
      or not diagnostic_private.valid_fields(exercise, array['id','number','prompt'], array['id','number'],5000)
      or not diagnostic_private.valid_id(exercise->>'id') or exercise->>'id'=any(exercise_ids)
      or length(exercise->>'number')>80 or exercise->>'number'=any(exercise_numbers)
      or not diagnostic_private.valid_topics(exercise->'topicIds',topic_ids)
      or jsonb_typeof(exercise->'units') is distinct from 'array' then
      raise exception 'Invalid diagnostic exercise' using errcode='22023';
    end if;
    if jsonb_array_length(exercise->'units')>100 or (p_assigning and jsonb_array_length(exercise->'units')=0) then
      raise exception 'Invalid diagnostic exercise size' using errcode='22023';
    end if;
    exercise_ids := array_append(exercise_ids, exercise->>'id');
    exercise_numbers := array_append(exercise_numbers, exercise->>'number');
    if exercise?'sentences' then
      perform diagnostic_private.validate_sentences(exercise,topic_ids);
    end if;
    unit_numbers := '{}';
    for entry in select value from jsonb_array_elements(exercise->'units') loop
      if not diagnostic_private.valid_shape(entry,array['id','number','prompt','kind','topicIds','options','key','explanation'])
        or not diagnostic_private.valid_fields(entry, array['id','number','prompt','kind'],
        array['id','number','prompt','kind'],5000) or not diagnostic_private.valid_id(entry->>'id')
        or entry->>'id'=any(unit_ids) or length(entry->>'number')>80 or entry->>'number'=any(unit_numbers)
        or entry->>'kind' not in ('choice','inline-choice','text','manual')
        or (entry?'topicIds' and not diagnostic_private.valid_topics(entry->'topicIds',topic_ids))
        or (entry?'explanation' and not diagnostic_private.valid_fields(entry,
          array['explanation'],array[]::text[],2000))
        or cardinality(unit_ids)>=200 then
        raise exception 'Invalid diagnostic unit' using errcode='22023';
      end if;
      unit_ids := array_append(unit_ids, entry->>'id');
      unit_numbers := array_append(unit_numbers, entry->>'number');
      is_choice := entry->>'kind' in ('choice','inline-choice');
      option_ids := '{}';
      option_labels := '{}';
      if is_choice then
        if jsonb_typeof(entry->'options') is distinct from 'array'
          or jsonb_array_length(entry->'options')>20
          or (p_assigning and jsonb_array_length(entry->'options')<2) then
          raise exception 'Invalid diagnostic options' using errcode='22023';
        end if;
        for option in select value from jsonb_array_elements(entry->'options') loop
          option_label := diagnostic_private.spaces(normalize(option->>'label',NFC));
          if not diagnostic_private.valid_shape(option,array['id','label'])
            or not diagnostic_private.valid_fields(option,array['id','label'],array['id','label'],500)
            or not diagnostic_private.valid_id(option->>'id') or option->>'id'=any(option_ids)
            or option_label=any(option_labels) then
            raise exception 'Invalid or duplicate diagnostic option' using errcode='22023';
          end if;
          option_ids := array_append(option_ids, option->>'id');
          option_labels := array_append(option_labels, option_label);
        end loop;
      elsif entry?'options' then
        raise exception 'Unexpected diagnostic options' using errcode='22023';
      end if;

      answer_key := entry->'key';
      if (entry->>'kind'='manual' and answer_key is not null)
         or (p_assigning and entry->>'kind'<>'manual' and answer_key is null) then
        raise exception 'Invalid diagnostic key' using errcode='22023';
      end if;
      if answer_key is null then
        continue;
      end if;
      if not diagnostic_private.valid_shape(answer_key,
         array['provenance','accepted','caseSensitive','ignorePunctuation','ignoreDiacritics'])
        or not diagnostic_private.valid_fields(answer_key,array['provenance'],array['provenance'],50)
        or answer_key->>'provenance' not in ('official','AI-generated','teacher-verified')
        or jsonb_typeof(answer_key->'caseSensitive') is distinct from 'boolean'
        or jsonb_typeof(answer_key->'ignorePunctuation') is distinct from 'boolean'
        or jsonb_typeof(answer_key->'ignoreDiacritics') is distinct from 'boolean'
        or (is_choice and (answer_key->>'caseSensitive'<>'true' or answer_key->>'ignorePunctuation'<>'false'
          or answer_key->>'ignoreDiacritics'<>'false'))
        or jsonb_typeof(answer_key->'accepted') is distinct from 'array' then
        raise exception 'Invalid diagnostic key' using errcode='22023';
      end if;
      if jsonb_array_length(answer_key->'accepted')>20
        or (p_assigning and jsonb_array_length(answer_key->'accepted')=0)
        or exists (select 1 from jsonb_array_elements(answer_key->'accepted') accepted
          where jsonb_typeof(accepted)<>'string' or length(accepted#>>'{}')>1000
            or (is_choice and not (accepted#>>'{}'=any(option_ids)))
            or (not is_choice and diagnostic_private.normalized(accepted#>>'{}',answer_key)=''))
        or exists (select 1 from jsonb_array_elements_text(answer_key->'accepted') accepted
          group by case when is_choice then accepted else diagnostic_private.normalized(accepted,answer_key) end
          having count(*)>1) then
        raise exception 'Invalid or ambiguous diagnostic alternatives' using errcode='22023';
      end if;
    end loop;
  end loop;
end;
$$;

create or replace function diagnostic_private.public_exercises(p_assignment uuid,p_test jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', diagnostic_private.student_ref(p_assignment,'exercise',e.item->>'id'),
    'number', e.item->'number', 'prompt', e.item->'prompt', 'units', (
      select jsonb_agg(jsonb_build_object('id',diagnostic_private.student_ref(p_assignment,'unit',u.item->>'id'),
        'number',u.item->'number',
        'prompt',u.item->'prompt', 'kind',u.item->'kind') ||
        case when u.item->>'kind' in ('choice','inline-choice') then jsonb_build_object('options',(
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
      'prompt',u.unit->'prompt','sentencePrompt',(
        select s.sentence->'prompt'
        from diagnostic_private.sentence_rows(p_test->'exercises'->((u.exercise_order-1)::integer)) s
        where u.unit_order between s.first_gap and s.last_gap
      ),'topicIds',u.topic_ids,'status',u.grade,
      'answer',p_attempt.answers->(u.unit->>'id'),'accepted',coalesce(u.unit->'key'->'accepted','[]'::jsonb),
      'explanation',u.unit->'explanation','options',u.unit->'options') order by u.exercise_order,u.unit_order)
    from units u where u.grade is not null
  ),'[]'::jsonb),'exercises',coalesce((
    select jsonb_agg(jsonb_build_object('ref',e.ord,'prompt',e.item->'prompt') order by e.ord)
    from jsonb_array_elements(p_test->'exercises') with ordinality as e(item,ord)
    where exists (select 1 from units u where u.exercise_order=e.ord and u.grade #>> '{}' in ('incorrect','unanswered'))
  ),'[]'::jsonb)) else '{}'::jsonb end from topics;
$$;

create function diagnostic_private.student_result(p_attempt diagnostic_private.attempts,p_test jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when p_attempt.status='completed' then jsonb_build_object(
    'stats',jsonb_build_object('correct',p_attempt.stats->'correct','total',p_attempt.stats->'total'),
    'reviewTopics',coalesce((
      select jsonb_agg(topic->'title' order by errors desc,scored desc,ord)
      from (
        select v.topic,v.ord,(v.topic->>'incorrect')::integer as errors,
          (v.topic->>'incorrect')::integer+(v.topic->>'correct')::integer as scored
        from jsonb_array_elements(diagnostic_private.teacher_result(p_attempt,p_test,false)->'topics')
        with ordinality as v(topic,ord)
        where (v.topic->>'incorrect')::integer>0
        order by errors desc,scored desc,ord
        limit 5
      ) ranked
    ),'[]'::jsonb)
  ) else '{}'::jsonb end;
$$;

create or replace function public.diagnostic_student(
  p_action text, p_access_token uuid, p_id uuid default null, p_payload jsonb default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  student uuid := public.notebook_token_student(p_access_token);
  teacher uuid;
  assignment diagnostic_private.assignments%rowtype;
  attempt diagnostic_private.attempts%rowtype;
  next_attempt uuid;
  result jsonb;
  expected_revision integer;
  next_answers jsonb;
  next_grades jsonb;
  next_stats jsonb;
begin
  select s.teacher_id into teacher from public.students s where s.id=student and not s.archived;
  if teacher is null then
    raise exception 'Diagnostic unavailable' using errcode='42501';
  end if;
  if p_action='has_assignments' then
    return to_jsonb(exists (select 1 from diagnostic_private.assignments a
      where a.teacher_id=teacher and a.student_id=student));
  end if;
  if p_action='list' then
    select coalesce(jsonb_agg(diagnostic_private.summary(x,a.snapshot)-'stats' order by x.assigned_at desc,x.id),
      '[]'::jsonb) into result
    from diagnostic_private.assignments a join diagnostic_private.attempts x on x.assignment_id=a.id
    where a.teacher_id=teacher and a.student_id=student;
    return result;
  end if;

  select x.* into attempt from diagnostic_private.attempts x
    join diagnostic_private.assignments a on a.id=x.assignment_id
    where x.id=p_id and a.student_id=student and a.teacher_id=teacher for update of x;
  if not found then
    raise exception 'Diagnostic unavailable' using errcode='42501';
  end if;
  select a.* into strict assignment from diagnostic_private.assignments a where a.id=attempt.assignment_id;
  case p_action
  when 'open' then
    if attempt.status='assigned' then
      update diagnostic_private.attempts x set status='in_progress' where x.id=attempt.id returning x.* into attempt;
    end if;
    result := (diagnostic_private.summary(attempt,assignment.snapshot)-'stats')
      || jsonb_build_object('revision',attempt.revision)
      || diagnostic_private.student_result(attempt,assignment.snapshot);
    if attempt.status='in_progress' then
      result := result || jsonb_build_object(
        'answers',diagnostic_private.student_answers(assignment.id,assignment.snapshot,attempt.answers,false),
        'exercises',diagnostic_private.public_exercises(assignment.id,assignment.snapshot));
    end if;
    return result;
  when 'save', 'submit' then
    if attempt.status in ('submitted','completed') then
      if p_action='submit' then
        return jsonb_build_object('id',attempt.id,'status',attempt.status,'revision',attempt.revision)
          || diagnostic_private.student_result(attempt,assignment.snapshot);
      end if;
      raise exception 'Diagnostic attempt closed' using errcode='PT409';
    end if;
    if attempt.status<>'in_progress' then
      raise exception 'Diagnostic attempt has not started' using errcode='PT409';
    end if;
    expected_revision := (p_payload->>'revision')::integer;
    next_answers := diagnostic_private.student_answers(assignment.id,assignment.snapshot,p_payload->'answers',true);
    if expected_revision is null or expected_revision<0 or expected_revision>attempt.revision
      or (expected_revision<>attempt.revision and next_answers is distinct from attempt.answers) then
      raise exception 'Diagnostic revision conflict' using errcode='PT409';
    end if;
    if p_action='submit' then
      next_grades := diagnostic_private.grade(assignment.snapshot,next_answers);
      next_stats := diagnostic_private.stats(next_grades);
      update diagnostic_private.attempts x set answers=next_answers,revision=x.revision+1,
        grades=next_grades,stats=next_stats,
        status=case when next_stats->>'manual'='0' then 'completed' else 'submitted' end,
        submitted_at=now(),completed_at=case when next_stats->>'manual'='0' then now() else null end
      where x.id=attempt.id returning x.* into attempt;
    elsif next_answers is distinct from attempt.answers then
      update diagnostic_private.attempts x set answers=next_answers,revision=x.revision+1
      where x.id=attempt.id returning x.* into attempt;
    end if;
    return jsonb_build_object('id',attempt.id,'status',attempt.status,'revision',attempt.revision)
      || diagnostic_private.student_result(attempt,assignment.snapshot);
  when 'retry' then
    if attempt.status<>'completed' then
      raise exception 'Diagnostic attempt is not complete' using errcode='PT409';
    end if;
    insert into diagnostic_private.attempts(assignment_id,attempt_number,retry_of)
      values(assignment.id,attempt.attempt_number+1,attempt.id)
      on conflict(retry_of) do nothing returning id into next_attempt;
    if not found then
      select x.id into strict next_attempt from diagnostic_private.attempts x where x.retry_of=attempt.id;
    end if;
    return jsonb_build_object('id',next_attempt);
  else
    raise exception 'Unknown diagnostic operation' using errcode='22023';
  end case;
end;
$$;

revoke all on function diagnostic_private.sentence_rows(jsonb), diagnostic_private.validate_sentences(jsonb,text[]),
  diagnostic_private.student_result(diagnostic_private.attempts,jsonb) from public, anon, authenticated;
notify pgrst,'reload schema';
commit;
