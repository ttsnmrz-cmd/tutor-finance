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
       array['title','description','language','explanationLanguage','catalogId','difficultyId','topics','exercises'])
    or (test?'description' and (jsonb_typeof(test->'description') is distinct from 'string' or length(test->>'description')>2000))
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
revoke all on function diagnostic_private.validate(jsonb,boolean) from public, anon, authenticated;

do $$
declare p jsonb := '{"schema":"profiprofit-diagnostic","version":1,"test":{"title":"Description smoke","language":"en","explanationLanguage":"en","catalogId":"demo","difficultyId":"B1","topics":[],"exercises":[]}}'::jsonb;
begin
 perform diagnostic_private.validate(p,false);
 perform diagnostic_private.validate(jsonb_set(p,'{test,description}',to_jsonb('Optional notes'::text)),false);
 perform diagnostic_private.validate(jsonb_set(p,'{test,description}',to_jsonb(''::text)),false);
 begin
  perform diagnostic_private.validate(jsonb_set(p,'{test,description}','123'::jsonb),false);
  raise exception 'Invalid description type accepted';
 exception when sqlstate '22023' then null;
 end;
 begin
  perform diagnostic_private.validate(jsonb_set(p,'{test,description}',to_jsonb(repeat('x',2001))),false);
  raise exception 'Overlong description accepted';
 exception when sqlstate '22023' then null;
 end;
end $$;
