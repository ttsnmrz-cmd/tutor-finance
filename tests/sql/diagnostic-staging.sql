-- Run against an isolated staging PostgreSQL after the diagnostic migration.
-- All synthetic rows and role changes are transaction-scoped and rolled back.
begin;
do $$
declare
  teacher uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  student uuid := gen_random_uuid();
  peer_student uuid := gen_random_uuid();
  token uuid := gen_random_uuid();
  peer_token uuid := gen_random_uuid();
  material uuid := gen_random_uuid();
  request_id uuid := gen_random_uuid();
  attempt uuid;
  repeat_attempt uuid;
  opened jsonb;
  submitted jsonb;
  answers jsonb;
  response jsonb;
  package jsonb := '{
    "schema":"profiprofit-diagnostic","version":1,"test":{
      "title":"Syntetyczny test diagnostyczny","language":"pl","explanationLanguage":"pl",
      "catalogId":"dt-staging-smoke","difficultyId":"B1",
      "topics":[{"id":"internal-topic","number":"1","title":"Private staging topic","rule":"Zachowuj znaki diakrytyczne","example":"źródło","source":"ProfiProfit staging fixture"}],
      "exercises":[{"id":"internal-exercise","number":"1","prompt":"Uzupełnij wyraz.","topicIds":["internal-topic"],"units":[
        {"id":"internal-gap","number":"1a","prompt":"Za lasem bije ___.","kind":"text","explanation":"Private staging explanation",
         "key":{"provenance":"teacher-verified","accepted":["źródło","strumień"],"caseSensitive":false,"ignorePunctuation":true,"ignoreDiacritics":false}}
      ]}]
    }
  }'::jsonb;
begin
  insert into auth.users(id,aud,role,email)
    values(teacher,'authenticated','authenticated','diagnostic-stage-'||teacher||'@example.invalid'),
          (peer,'authenticated','authenticated','diagnostic-stage-'||peer||'@example.invalid');
  insert into public.students(id,teacher_id,name)
    values(student,teacher,'Diagnostic staging student'),(peer_student,peer,'Diagnostic staging peer');
  insert into public.student_portal_access(student_id,teacher_id,access_token)
    values(student,teacher,token),(peer_student,peer,peer_token)
    on conflict(student_id) do update set access_token=excluded.access_token;

  perform set_config('request.jwt.claim.sub',teacher::text,true);
  set local role authenticated;
  assert public.platform_teacher_access_mode()='active';
  response:=public.diagnostic_teacher('save',material,null,jsonb_build_object('revision',0,'package',package));
  assert response->>'revision'='1';
  attempt:=(public.diagnostic_teacher('assign',material,student,jsonb_build_object('revision',1,'requestId',request_id))->>'id')::uuid;
  assert (public.diagnostic_teacher('assign',material,student,jsonb_build_object('revision',1,'requestId',request_id))->>'id')::uuid=attempt;
  package:=jsonb_set(package,'{test,exercises,0,units,0,key,accepted}','["zmiana"]');
  response:=public.diagnostic_teacher('save',material,null,jsonb_build_object('revision',1,'package',package));
  assert response->>'revision'='2';
  if to_regprocedure('public.material_trash(text,text,uuid,timestamptz)') is not null then
    response:=public.material_trash('move','diagnostic',material);
    begin
      perform public.diagnostic_teacher('assign',material,student,jsonb_build_object('revision',2,'requestId',gen_random_uuid()));
      raise exception 'Assigned a trashed test';
    exception when insufficient_privilege then null;
    end;
    perform public.material_trash('purge','diagnostic',material,(response->>'deleted_at')::timestamptz);
  end if;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  begin
    perform public.diagnostic_teacher('get',material);
    raise exception 'Diagnostic material leaked to another teacher';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  begin
    perform public.diagnostic_student('open',peer_token,attempt);
    raise exception 'Diagnostic attempt leaked to another cabinet';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from diagnostic_private.attempts;
    raise exception 'Diagnostic data readable by anon directly';
  exception when insufficient_privilege then null;
  end;
  opened:=public.diagnostic_student('open',token,attempt);
  assert opened->>'status'='in_progress';
  assert opened::text !~ 'accepted|provenance|Private staging|internal-gap|internal-exercise|internal-topic';
  answers:=jsonb_build_object(opened#>>'{exercises,0,units,0,id}',U&' Z\0301RO\0301DŁO！');
  response:=public.diagnostic_student('save',token,attempt,jsonb_build_object('revision',0,'answers',answers));
  assert response->>'revision'='1';
  assert public.diagnostic_student('open',token,attempt)->'answers'=answers;
  submitted:=public.diagnostic_student('submit',token,attempt,jsonb_build_object('revision',1,'answers',answers));
  assert submitted->>'status'='completed' and submitted#>>'{stats,correct}'='1';
  assert public.diagnostic_student('submit',token,attempt,jsonb_build_object('revision',1,'answers',answers))=submitted;
  repeat_attempt:=(public.diagnostic_student('retry',token,attempt)->>'id')::uuid;
  assert repeat_attempt<>attempt and public.diagnostic_student('open',token,repeat_attempt)->>'attemptNumber'='2';
  reset role;
  perform set_config('request.jwt.claim.sub',teacher::text,true);
  set local role authenticated;
  response:=public.diagnostic_teacher('result',attempt,student);
  assert response#>>'{units,0,accepted,0}'='źródło' and response#>>'{topics,0,correct}'='1';
  assert jsonb_array_length(public.diagnostic_teacher('history',null,student))=2;
  reset role;
  delete from public.students where id=student;
  assert not exists(select 1 from diagnostic_private.attempts where id in (attempt,repeat_attempt));
end
$$;
rollback;
select 'diagnostic staging smoke passed' as outcome;
