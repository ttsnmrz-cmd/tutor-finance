begin;

do $$
begin
  if to_regprocedure('public.notebook_token_student(uuid)') is null
    or to_regprocedure('public.platform_teacher_access_mode()') is null then
    raise exception 'Diagnostic tests require the secure cabinet token resolver and platform teacher access gate';
  end if;
end;
$$;

create schema diagnostic_private;
revoke all on schema diagnostic_private from public, anon, authenticated;

create table diagnostic_private.materials (
  id uuid primary key,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  package jsonb not null,
  revision integer not null default 1 check (revision >= 1),
  updated_at timestamptz not null default now()
);
create index diagnostic_materials_teacher on diagnostic_private.materials(teacher_id, updated_at desc);

create table diagnostic_private.assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  material_id uuid not null,
  material_revision integer not null check (material_revision >= 1),
  request_id uuid not null,
  snapshot jsonb not null,
  unique(teacher_id, request_id)
);
create index diagnostic_assignments_student on diagnostic_private.assignments(student_id, teacher_id);

create table diagnostic_private.attempts (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references diagnostic_private.assignments(id) on delete cascade,
  attempt_number integer not null check (attempt_number >= 1),
  retry_of uuid unique references diagnostic_private.attempts(id) on delete cascade,
  status text not null default 'assigned' check (status in ('assigned','in_progress','submitted','completed')),
  revision integer not null default 0,
  answers jsonb not null default '{}'::jsonb,
  grades jsonb,
  stats jsonb,
  assigned_at timestamptz not null default now(),
  submitted_at timestamptz,
  completed_at timestamptz,
  unique(assignment_id, attempt_number)
);
alter table diagnostic_private.materials enable row level security;
alter table diagnostic_private.assignments enable row level security;
alter table diagnostic_private.attempts enable row level security;
revoke all on all tables in schema diagnostic_private from public, anon, authenticated;

-- Unicode White_Space regardless of the database locale. Preserve internal punctuation
-- and diacritics unless the author explicitly configured their removal.
create function diagnostic_private.spaces(p_value text)
returns text language sql immutable strict set search_path = '' as $$
  select btrim(regexp_replace(p_value collate pg_catalog."C",
    U&'[\0009-\000D\0020\0085\00A0\1680\2000-\200A\2028\2029\202F\205F\3000]+', ' ', 'g'));
$$;

create function diagnostic_private.normalized(p_value text, p_key jsonb)
returns text language sql immutable strict set search_path = '' as $$
  -- The ranges below are Unicode 17 General_Category Mark and Punctuation.
  -- PostgreSQL regular expressions have no Unicode property escape.
  with folded as (
    select case when p_key->>'caseSensitive'='false' then lower(normalize(p_value, NFC))
      else normalize(p_value, NFC) end as value
  ), marks as (
    select case when p_key->>'ignoreDiacritics'='true' then
      regexp_replace(translate(normalize(value, NFD), 'łŁ', 'lL') collate pg_catalog."C",
        ('['
        '\u0300-\u036f\u0483-\u0489\u0591-\u05bd\u05bf\u05c1-\u05c2\u05c4-\u05c5\u05c7'
        '\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7-\u06e8\u06ea-\u06ed'
        '\u0711\u0730-\u074a\u07a6-\u07b0\u07eb-\u07f3\u07fd\u0816-\u0819\u081b-\u0823'
        '\u0825-\u0827\u0829-\u082d\u0859-\u085b\u0897-\u089f\u08ca-\u08e1\u08e3-\u0903\u093a-\u093c'
        '\u093e-\u094f\u0951-\u0957\u0962-\u0963\u0981-\u0983\u09bc\u09be-\u09c4\u09c7-\u09c8'
        '\u09cb-\u09cd\u09d7\u09e2-\u09e3\u09fe\u0a01-\u0a03\u0a3c\u0a3e-\u0a42'
        '\u0a47-\u0a48\u0a4b-\u0a4d\u0a51\u0a70-\u0a71\u0a75\u0a81-\u0a83\u0abc'
        '\u0abe-\u0ac5\u0ac7-\u0ac9\u0acb-\u0acd\u0ae2-\u0ae3\u0afa-\u0aff\u0b01-\u0b03\u0b3c'
        '\u0b3e-\u0b44\u0b47-\u0b48\u0b4b-\u0b4d\u0b55-\u0b57\u0b62-\u0b63\u0b82\u0bbe-\u0bc2'
        '\u0bc6-\u0bc8\u0bca-\u0bcd\u0bd7\u0c00-\u0c04\u0c3c\u0c3e-\u0c44\u0c46-\u0c48'
        '\u0c4a-\u0c4d\u0c55-\u0c56\u0c62-\u0c63\u0c81-\u0c83\u0cbc\u0cbe-\u0cc4\u0cc6-\u0cc8'
        '\u0cca-\u0ccd\u0cd5-\u0cd6\u0ce2-\u0ce3\u0cf3\u0d00-\u0d03\u0d3b-\u0d3c\u0d3e-\u0d44'
        '\u0d46-\u0d48\u0d4a-\u0d4d\u0d57\u0d62-\u0d63\u0d81-\u0d83\u0dca\u0dcf-\u0dd4'
        '\u0dd6\u0dd8-\u0ddf\u0df2-\u0df3\u0e31\u0e34-\u0e3a\u0e47-\u0e4e\u0eb1'
        '\u0eb4-\u0ebc\u0ec8-\u0ece\u0f18-\u0f19\u0f35\u0f37\u0f39\u0f3e-\u0f3f'
        '\u0f71-\u0f84\u0f86-\u0f87\u0f8d-\u0f97\u0f99-\u0fbc\u0fc6\u102b-\u103e\u1056-\u1059'
        '\u105e-\u1060\u1062-\u1064\u1067-\u106d\u1071-\u1074\u1082-\u108d\u108f\u109a-\u109d'
        '\u135d-\u135f\u1712-\u1715\u1732-\u1734\u1752-\u1753\u1772-\u1773\u17b4-\u17d3\u17dd'
        '\u180b-\u180d\u180f\u1885-\u1886\u18a9\u1920-\u192b\u1930-\u193b\u1a17-\u1a1b'
        '\u1a55-\u1a5e\u1a60-\u1a7c\u1a7f\u1ab0-\u1add\u1ae0-\u1aeb\u1b00-\u1b04\u1b34-\u1b44'
        '\u1b6b-\u1b73\u1b80-\u1b82\u1ba1-\u1bad\u1be6-\u1bf3\u1c24-\u1c37\u1cd0-\u1cd2\u1cd4-\u1ce8'
        '\u1ced\u1cf4\u1cf7-\u1cf9\u1dc0-\u1dff\u20d0-\u20f0\u2cef-\u2cf1\u2d7f'
        '\u2de0-\u2dff\u302a-\u302f\u3099-\u309a\ua66f-\ua672\ua674-\ua67d\ua69e-\ua69f\ua6f0-\ua6f1'
        '\ua802\ua806\ua80b\ua823-\ua827\ua82c\ua880-\ua881\ua8b4-\ua8c5'
        '\ua8e0-\ua8f1\ua8ff\ua926-\ua92d\ua947-\ua953\ua980-\ua983\ua9b3-\ua9c0\ua9e5'
        '\uaa29-\uaa36\uaa43\uaa4c-\uaa4d\uaa7b-\uaa7d\uaab0\uaab2-\uaab4\uaab7-\uaab8'
        '\uaabe-\uaabf\uaac1\uaaeb-\uaaef\uaaf5-\uaaf6\uabe3-\uabea\uabec-\uabed\ufb1e'
        '\ufe00-\ufe0f\ufe20-\ufe2f\U000101fd\U000102e0\U00010376-\U0001037a\U00010a01-\U00010a03\U00010a05-\U00010a06'
        '\U00010a0c-\U00010a0f\U00010a38-\U00010a3a\U00010a3f\U00010ae5-\U00010ae6\U00010d24-\U00010d27\U00010d69-\U00010d6d\U00010eab-\U00010eac'
        '\U00010efa-\U00010eff\U00010f46-\U00010f50\U00010f82-\U00010f85\U00011000-\U00011002\U00011038-\U00011046\U00011070\U00011073-\U00011074'
        '\U0001107f-\U00011082\U000110b0-\U000110ba\U000110c2\U00011100-\U00011102\U00011127-\U00011134\U00011145-\U00011146\U00011173'
        '\U00011180-\U00011182\U000111b3-\U000111c0\U000111c9-\U000111cc\U000111ce-\U000111cf\U0001122c-\U00011237\U0001123e\U00011241'
        '\U000112df-\U000112ea\U00011300-\U00011303\U0001133b-\U0001133c\U0001133e-\U00011344\U00011347-\U00011348\U0001134b-\U0001134d\U00011357'
        '\U00011362-\U00011363\U00011366-\U0001136c\U00011370-\U00011374\U000113b8-\U000113c0\U000113c2\U000113c5\U000113c7-\U000113ca'
        '\U000113cc-\U000113d0\U000113d2\U000113e1-\U000113e2\U00011435-\U00011446\U0001145e\U000114b0-\U000114c3\U000115af-\U000115b5'
        '\U000115b8-\U000115c0\U000115dc-\U000115dd\U00011630-\U00011640\U000116ab-\U000116b7\U0001171d-\U0001172b\U0001182c-\U0001183a\U00011930-\U00011935'
        '\U00011937-\U00011938\U0001193b-\U0001193e\U00011940\U00011942-\U00011943\U000119d1-\U000119d7\U000119da-\U000119e0\U000119e4'
        '\U00011a01-\U00011a0a\U00011a33-\U00011a39\U00011a3b-\U00011a3e\U00011a47\U00011a51-\U00011a5b\U00011a8a-\U00011a99\U00011b60-\U00011b67'
        '\U00011c2f-\U00011c36\U00011c38-\U00011c3f\U00011c92-\U00011ca7\U00011ca9-\U00011cb6\U00011d31-\U00011d36\U00011d3a\U00011d3c-\U00011d3d'
        '\U00011d3f-\U00011d45\U00011d47\U00011d8a-\U00011d8e\U00011d90-\U00011d91\U00011d93-\U00011d97\U00011ef3-\U00011ef6\U00011f00-\U00011f01'
        '\U00011f03\U00011f34-\U00011f3a\U00011f3e-\U00011f42\U00011f5a\U00013440\U00013447-\U00013455\U0001611e-\U0001612f'
        '\U00016af0-\U00016af4\U00016b30-\U00016b36\U00016f4f\U00016f51-\U00016f87\U00016f8f-\U00016f92\U00016fe4\U00016ff0-\U00016ff1'
        '\U0001bc9d-\U0001bc9e\U0001cf00-\U0001cf2d\U0001cf30-\U0001cf46\U0001d165-\U0001d169\U0001d16d-\U0001d172\U0001d17b-\U0001d182\U0001d185-\U0001d18b'
        '\U0001d1aa-\U0001d1ad\U0001d242-\U0001d244\U0001da00-\U0001da36\U0001da3b-\U0001da6c\U0001da75\U0001da84\U0001da9b-\U0001da9f'
        '\U0001daa1-\U0001daaf\U0001e000-\U0001e006\U0001e008-\U0001e018\U0001e01b-\U0001e021\U0001e023-\U0001e024\U0001e026-\U0001e02a\U0001e08f'
        '\U0001e130-\U0001e136\U0001e2ae\U0001e2ec-\U0001e2ef\U0001e4ec-\U0001e4ef\U0001e5ee-\U0001e5ef\U0001e6e3\U0001e6e6'
        '\U0001e6ee-\U0001e6ef\U0001e6f5\U0001e8d0-\U0001e8d6\U0001e944-\U0001e94a\U000e0100-\U000e01ef'
        ']'), '', 'g')
      else value end as value from folded
  )
  select normalize(diagnostic_private.spaces(case when p_key->>'ignorePunctuation'='true'
    then regexp_replace(value collate pg_catalog."C", ('['
        '\u0021-\u0023\u0025-\u002a\u002c-\u002f\u003a-\u003b\u003f-\u0040\u005b-\u005d\u005f'
        '\u007b\u007d\u00a1\u00a7\u00ab\u00b6-\u00b7\u00bb'
        '\u00bf\u037e\u0387\u055a-\u055f\u0589-\u058a\u05be\u05c0'
        '\u05c3\u05c6\u05f3-\u05f4\u0609-\u060a\u060c-\u060d\u061b\u061d-\u061f'
        '\u066a-\u066d\u06d4\u0700-\u070d\u07f7-\u07f9\u0830-\u083e\u085e\u0964-\u0965'
        '\u0970\u09fd\u0a76\u0af0\u0c77\u0c84\u0df4'
        '\u0e4f\u0e5a-\u0e5b\u0f04-\u0f12\u0f14\u0f3a-\u0f3d\u0f85\u0fd0-\u0fd4'
        '\u0fd9-\u0fda\u104a-\u104f\u10fb\u1360-\u1368\u1400\u166e\u169b-\u169c'
        '\u16eb-\u16ed\u1735-\u1736\u17d4-\u17d6\u17d8-\u17da\u1800-\u180a\u1944-\u1945\u1a1e-\u1a1f'
        '\u1aa0-\u1aa6\u1aa8-\u1aad\u1b4e-\u1b4f\u1b5a-\u1b60\u1b7d-\u1b7f\u1bfc-\u1bff\u1c3b-\u1c3f'
        '\u1c7e-\u1c7f\u1cc0-\u1cc7\u1cd3\u2010-\u2027\u2030-\u2043\u2045-\u2051\u2053-\u205e'
        '\u207d-\u207e\u208d-\u208e\u2308-\u230b\u2329-\u232a\u2768-\u2775\u27c5-\u27c6\u27e6-\u27ef'
        '\u2983-\u2998\u29d8-\u29db\u29fc-\u29fd\u2cf9-\u2cfc\u2cfe-\u2cff\u2d70\u2e00-\u2e2e'
        '\u2e30-\u2e4f\u2e52-\u2e5d\u3001-\u3003\u3008-\u3011\u3014-\u301f\u3030\u303d'
        '\u30a0\u30fb\ua4fe-\ua4ff\ua60d-\ua60f\ua673\ua67e\ua6f2-\ua6f7'
        '\ua874-\ua877\ua8ce-\ua8cf\ua8f8-\ua8fa\ua8fc\ua92e-\ua92f\ua95f\ua9c1-\ua9cd'
        '\ua9de-\ua9df\uaa5c-\uaa5f\uaade-\uaadf\uaaf0-\uaaf1\uabeb\ufd3e-\ufd3f\ufe10-\ufe19'
        '\ufe30-\ufe52\ufe54-\ufe61\ufe63\ufe68\ufe6a-\ufe6b\uff01-\uff03\uff05-\uff0a'
        '\uff0c-\uff0f\uff1a-\uff1b\uff1f-\uff20\uff3b-\uff3d\uff3f\uff5b\uff5d'
        '\uff5f-\uff65\U00010100-\U00010102\U0001039f\U000103d0\U0001056f\U00010857\U0001091f'
        '\U0001093f\U00010a50-\U00010a58\U00010a7f\U00010af0-\U00010af6\U00010b39-\U00010b3f\U00010b99-\U00010b9c\U00010d6e'
        '\U00010ead\U00010ed0\U00010f55-\U00010f59\U00010f86-\U00010f89\U00011047-\U0001104d\U000110bb-\U000110bc\U000110be-\U000110c1'
        '\U00011140-\U00011143\U00011174-\U00011175\U000111c5-\U000111c8\U000111cd\U000111db\U000111dd-\U000111df\U00011238-\U0001123d'
        '\U000112a9\U000113d4-\U000113d5\U000113d7-\U000113d8\U0001144b-\U0001144f\U0001145a-\U0001145b\U0001145d\U000114c6'
        '\U000115c1-\U000115d7\U00011641-\U00011643\U00011660-\U0001166c\U000116b9\U0001173c-\U0001173e\U0001183b\U00011944-\U00011946'
        '\U000119e2\U00011a3f-\U00011a46\U00011a9a-\U00011a9c\U00011a9e-\U00011aa2\U00011b00-\U00011b09\U00011be1\U00011c41-\U00011c45'
        '\U00011c70-\U00011c71\U00011ef7-\U00011ef8\U00011f43-\U00011f4f\U00011fff\U00012470-\U00012474\U00012ff1-\U00012ff2\U00016a6e-\U00016a6f'
        '\U00016af5\U00016b37-\U00016b3b\U00016b44\U00016d6d-\U00016d6f\U00016e97-\U00016e9a\U00016fe2\U0001bc9f'
        '\U0001da87-\U0001da8b\U0001e5ff\U0001e95e-\U0001e95f'
        ']'), '', 'g') else value end), NFC) from marks;
$$;

create function diagnostic_private.units(p_test jsonb)
returns table(unit jsonb, topic_ids jsonb, exercise_order bigint, unit_order bigint)
language sql immutable set search_path = '' as $$
  select u.item, coalesce(u.item->'topicIds', e.item->'topicIds'), e.ord, u.ord
  from jsonb_array_elements(p_test->'exercises') with ordinality as e(item,ord)
  cross join lateral jsonb_array_elements(e.item->'units') with ordinality as u(item,ord);
$$;

create function diagnostic_private.valid_fields(p_record jsonb, p_keys text[], p_required text[], p_limit integer)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p_record) is not distinct from 'object' and not exists (
    select 1 from unnest(p_keys) key
    where jsonb_typeof(p_record->key) is distinct from 'string' or length(p_record->>key)>p_limit
      or (key=any(p_required) and diagnostic_private.spaces(p_record->>key)='')
  );
$$;

create function diagnostic_private.valid_shape(p_record jsonb, p_allowed text[])
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p_record) is not distinct from 'object' and not exists (
    select 1 from jsonb_object_keys(case when jsonb_typeof(p_record)='object' then p_record else '{}'::jsonb end) key
    where not (key=any(p_allowed))
  );
$$;

create function diagnostic_private.valid_id(p_value text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_value collate pg_catalog."C" ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$',false);
$$;

create function diagnostic_private.valid_topics(p_value jsonb, p_topics text[])
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_value) is distinct from 'array' or jsonb_array_length(p_value)>200 then
    return false;
  end if;
  return not exists (select 1 from jsonb_array_elements(p_value) v
    where jsonb_typeof(v) <> 'string' or not (v#>>'{}'=any(p_topics)))
    and (select count(distinct v)=count(*) from jsonb_array_elements(p_value) v);
end;
$$;

create function diagnostic_private.validate(p_package jsonb, p_assigning boolean)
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
    if not diagnostic_private.valid_shape(exercise,array['id','number','prompt','topicIds','units'])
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

-- The assignment UUID is private. Option references include the unit ID so
-- choosing an option in one unit cannot be replayed as a choice in another.
create function diagnostic_private.student_ref(p_assignment uuid,p_kind text,p_id text,p_parent text default '')
returns text language sql immutable strict set search_path = '' as $$
  select encode(sha256(convert_to(concat_ws(chr(31),p_assignment::text,p_kind,p_id,p_parent),'UTF8')),'hex');
$$;

create function diagnostic_private.public_exercises(p_assignment uuid,p_test jsonb)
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
    )) order by e.ord),'[]'::jsonb)
  from jsonb_array_elements(p_test->'exercises') with ordinality as e(item,ord);
$$;

create function diagnostic_private.student_answers(p_assignment uuid,p_test jsonb,p_answers jsonb,p_decode boolean)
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
        case when p_decode then o.source_id else o.public_id end
        else a.value end as answer
    from jsonb_each_text(p_answers) a
    left join units u on a.key=case when p_decode then u.public_id else u.source_id end
    left join lateral (
      select x->>'id' as source_id,
        diagnostic_private.student_ref(p_assignment,'option',x->>'id',u.source_id) as public_id
      from jsonb_array_elements(u.unit->'options') x
    ) o on a.value=case when p_decode then o.public_id else o.source_id end
  )
  select coalesce(jsonb_object_agg(answer_id,answer) filter (where answer_id is not null),'{}'::jsonb),
    coalesce(bool_or(answer_id is null or answer is null),false) into translated,invalid from mapped;
  if invalid then
    raise exception 'Invalid diagnostic answers' using errcode='22023';
  end if;
  return translated;
end;
$$;

create function diagnostic_private.grade(p_test jsonb, p_answers jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_object_agg(u.unit->>'id', case
    when coalesce(diagnostic_private.spaces(a.value),'')='' then 'unanswered'
    when u.unit->>'kind'='manual' then 'manual'
    when exists (
      select 1 from jsonb_array_elements_text(u.unit->'key'->'accepted') expected
      where case when u.unit->>'kind' in ('choice','inline-choice') then a.value=expected
        else diagnostic_private.normalized(a.value,u.unit->'key')=
          diagnostic_private.normalized(expected,u.unit->'key') end
    ) then 'correct' else 'incorrect' end)
  from diagnostic_private.units(p_test) u
  cross join lateral (select p_answers->>(u.unit->>'id') as value) a;
$$;

create function diagnostic_private.stats(p_grades jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('correct',count(*) filter(where g='correct'),
    'incorrect',count(*) filter(where g='incorrect'),'unanswered',count(*) filter(where g='unanswered'),
    'manual',count(*) filter(where g='manual'),'total',count(*))
  from jsonb_each_text(p_grades) as grades(id,g);
$$;

create function diagnostic_private.summary(p_attempt diagnostic_private.attempts, p_test jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('id',p_attempt.id,'title',p_test->'title','status',p_attempt.status,
    'attemptNumber',p_attempt.attempt_number,'assignedAt',p_attempt.assigned_at,
    'completedAt',p_attempt.completed_at,'stats',p_attempt.stats);
$$;

create function diagnostic_private.teacher_result(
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
    select jsonb_agg(jsonb_build_object('id',u.unit->'id','number',u.unit->'number',
      'prompt',u.unit->'prompt','topicIds',u.topic_ids,'status',u.grade,
      'answer',p_attempt.answers->(u.unit->>'id'),'accepted',coalesce(u.unit->'key'->'accepted','[]'::jsonb),
      'explanation',u.unit->'explanation','options',u.unit->'options') order by u.exercise_order,u.unit_order)
    from units u where u.grade is not null
  ),'[]'::jsonb)) else '{}'::jsonb end from topics;
$$;

create function public.diagnostic_teacher(
  p_action text, p_id uuid default null, p_student_id uuid default null, p_payload jsonb default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  teacher uuid := auth.uid();
  access_mode text;
  material diagnostic_private.materials%rowtype;
  assignment diagnostic_private.assignments%rowtype;
  attempt diagnostic_private.attempts%rowtype;
  assignment_request uuid;
  expected_revision integer;
  next_package jsonb;
  result jsonb;
  next_grades jsonb;
  next_stats jsonb;
begin
  if teacher is null then
    raise exception 'Diagnostic unavailable' using errcode='42501';
  end if;
  access_mode := public.platform_teacher_access_mode();
  if access_mode is null or access_mode not in ('active','paused')
    or (access_mode='paused' and p_action not in ('list','get','history','result')) then
    raise exception 'Teacher account unavailable' using errcode='42501';
  end if;

  case p_action
  when 'list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'title',m.package->'test'->'title',
      'updatedAt',m.updated_at) order by m.updated_at desc,m.id),'[]'::jsonb) into result
    from diagnostic_private.materials m where m.teacher_id=teacher;
    return result;
  when 'get' then
    select m.* into material from diagnostic_private.materials m where m.id=p_id and m.teacher_id=teacher;
    if not found then
      raise exception 'Diagnostic unavailable' using errcode='42501';
    end if;
    return jsonb_build_object('id',material.id,'revision',material.revision,'package',material.package);
  when 'save' then
    if p_id is null then
      raise exception 'Diagnostic ID required' using errcode='22023';
    end if;
    if jsonb_typeof(p_payload->'revision') is distinct from 'number' or (p_payload->>'revision') !~ '^[0-9]+$' then
      raise exception 'Diagnostic material revision required' using errcode='22023';
    end if;
    expected_revision := (p_payload->>'revision')::integer;
    next_package := p_payload->'package';
    perform diagnostic_private.validate(next_package,false);
    if expected_revision=0 then
      insert into diagnostic_private.materials(id,teacher_id,package) values(p_id,teacher,next_package)
        on conflict(id) do nothing;
    end if;
    select m.* into material from diagnostic_private.materials m where m.id=p_id and m.teacher_id=teacher for update;
    if not found then
      raise exception 'Diagnostic unavailable' using errcode='42501';
    end if;
    if expected_revision>material.revision
      or (expected_revision<>material.revision and next_package is distinct from material.package) then
      raise exception 'Diagnostic material revision conflict' using errcode='PT409';
    end if;
    if next_package is distinct from material.package then
      update diagnostic_private.materials m
      set package=next_package,revision=m.revision+1,updated_at=now() where m.id=p_id returning m.* into material;
    end if;
    return jsonb_build_object('id',material.id,'revision',material.revision,'package',material.package);
  when 'assign' then
    assignment_request := (p_payload->>'requestId')::uuid;
    if assignment_request is null then
      raise exception 'Assignment request ID required' using errcode='22023';
    end if;
    perform 1 from public.students s where s.id=p_student_id and s.teacher_id=teacher and not s.archived for share;
    if not found then
      raise exception 'Diagnostic unavailable' using errcode='42501';
    end if;
    select a.* into assignment from diagnostic_private.assignments a
      where a.teacher_id=teacher and a.request_id=assignment_request;
    if not found then
      select m.* into material from diagnostic_private.materials m where m.id=p_id and m.teacher_id=teacher for share;
      if not found then
        raise exception 'Diagnostic unavailable' using errcode='42501';
      end if;
      select a.* into assignment from diagnostic_private.assignments a
        where a.teacher_id=teacher and a.request_id=assignment_request;
      if not found then
        if jsonb_typeof(p_payload->'revision') is distinct from 'number' or (p_payload->>'revision') !~ '^[0-9]+$' then
          raise exception 'Diagnostic material revision required' using errcode='22023';
        end if;
        expected_revision := (p_payload->>'revision')::integer;
        if expected_revision<>material.revision then
          raise exception 'Diagnostic material revision conflict' using errcode='PT409';
        end if;
        perform diagnostic_private.validate(material.package,true);
        insert into diagnostic_private.assignments(teacher_id,student_id,material_id,material_revision,request_id,snapshot)
          values(teacher,p_student_id,p_id,material.revision,assignment_request,material.package->'test')
          on conflict(teacher_id,request_id) do nothing returning * into assignment;
        if not found then
          select a.* into strict assignment from diagnostic_private.assignments a
            where a.teacher_id=teacher and a.request_id=assignment_request;
        end if;
      end if;
    end if;
    if assignment.student_id is distinct from p_student_id or assignment.material_id is distinct from p_id then
      raise exception 'Assignment request conflict' using errcode='PT409';
    end if;
    insert into diagnostic_private.attempts(assignment_id,attempt_number) values(assignment.id,1)
      on conflict(assignment_id,attempt_number) do nothing returning * into attempt;
    if not found then
      select x.* into strict attempt from diagnostic_private.attempts x
        where x.assignment_id=assignment.id and x.attempt_number=1;
    end if;
    return jsonb_build_object('id',attempt.id);
  when 'history' then
    perform 1 from public.students s where s.id=p_student_id and s.teacher_id=teacher;
    if not found then
      raise exception 'Diagnostic unavailable' using errcode='42501';
    end if;
    select coalesce(jsonb_agg(diagnostic_private.teacher_result(x,a.snapshot,false)
      order by x.assigned_at desc,x.id),'[]'::jsonb) into result
    from diagnostic_private.assignments a join diagnostic_private.attempts x on x.assignment_id=a.id
    where a.teacher_id=teacher and a.student_id=p_student_id;
    return result;
  when 'result', 'review' then
    select x.* into attempt from diagnostic_private.attempts x
      join diagnostic_private.assignments a on a.id=x.assignment_id
      join public.students s on s.id=a.student_id and s.teacher_id=a.teacher_id
      where x.id=p_id and a.teacher_id=teacher;
    if not found then
      raise exception 'Diagnostic unavailable' using errcode='42501';
    end if;
    select a.* into strict assignment from diagnostic_private.assignments a where a.id=attempt.assignment_id;
    if p_action='review' then
      select x.* into strict attempt from diagnostic_private.attempts x
        join public.students s on s.id=assignment.student_id and s.teacher_id=teacher
        where x.id=attempt.id for update of x for share of s;
      if attempt.status not in ('submitted','completed') or jsonb_typeof(p_payload) is distinct from 'object'
        or p_payload='{}'::jsonb or octet_length(p_payload::text)>32768 then
        raise exception 'Invalid diagnostic review' using errcode='22023';
      end if;
      if exists (select 1 from jsonb_each_text(p_payload) decision
        where decision.value is null or decision.value not in ('correct','incorrect')
          or not exists (select 1 from diagnostic_private.units(assignment.snapshot) u
            where u.unit->>'id'=decision.key and u.unit->>'kind'='manual')
          or (attempt.grades->>decision.key is distinct from 'manual'
            and attempt.grades->>decision.key is distinct from decision.value)) then
        raise exception 'Invalid diagnostic review' using errcode='22023';
      end if;
      next_grades := attempt.grades || p_payload;
      if next_grades is distinct from attempt.grades then
        next_stats := diagnostic_private.stats(next_grades);
        update diagnostic_private.attempts x set grades=next_grades,stats=next_stats,
          status=case when next_stats->>'manual'='0' then 'completed' else 'submitted' end,
          completed_at=case when next_stats->>'manual'='0' then now() else null end
        where x.id=attempt.id returning x.* into attempt;
      end if;
    end if;
    return diagnostic_private.teacher_result(attempt,assignment.snapshot,true);
  else
    raise exception 'Unknown diagnostic operation' using errcode='22023';
  end case;
end;
$$;

create function public.diagnostic_student(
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
  if p_action='list' then
    select coalesce(jsonb_agg(diagnostic_private.summary(x,a.snapshot) order by x.assigned_at desc,x.id),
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
    result := diagnostic_private.summary(attempt,assignment.snapshot)
      || jsonb_build_object('revision',attempt.revision);
    if attempt.status='in_progress' then
      result := result || jsonb_build_object(
        'answers',diagnostic_private.student_answers(assignment.id,assignment.snapshot,attempt.answers,false),
        'exercises',diagnostic_private.public_exercises(assignment.id,assignment.snapshot));
    end if;
    return result;
  when 'save', 'submit' then
    if attempt.status in ('submitted','completed') then
      if p_action='submit' then
        return jsonb_build_object('id',attempt.id,'status',attempt.status,'revision',attempt.revision,
          'stats',attempt.stats);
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
    return jsonb_build_object('id',attempt.id,'status',attempt.status,'revision',attempt.revision,
      'stats',attempt.stats);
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

revoke all on all functions in schema diagnostic_private from public, anon, authenticated;
revoke all on function public.diagnostic_teacher(text,uuid,uuid,jsonb) from public, anon, authenticated;
revoke all on function public.diagnostic_student(text,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.diagnostic_teacher(text,uuid,uuid,jsonb) to authenticated;
grant execute on function public.diagnostic_student(text,uuid,uuid,jsonb) to anon, authenticated;
notify pgrst,'reload schema';
commit;
