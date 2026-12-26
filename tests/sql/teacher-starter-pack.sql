-- Disposable integration database with platform invitations and the materials migrations.
begin;
do $test$
declare
  fresh uuid := gen_random_uuid();
  existing uuid := gen_random_uuid();
  actor uuid := gen_random_uuid();
  uid uuid;
  vocab uuid;
  counts integer[];
begin
  foreach uid in array array[fresh,existing] loop
    insert into public.platform_teacher_invites(email,attempt_id,actor_id,state,updated_at)
      values(uid::text||'@example.invalid',gen_random_uuid(),actor,'pending',now()-interval '1 minute');
    insert into auth.users(id,email,invited_at,created_at)
      values(uid,uid::text||'@example.invalid',clock_timestamp(),
        case when uid=fresh then clock_timestamp() else '2000-01-01'::timestamptz end);
    update public.platform_teacher_invites set state='sent',teacher_id=uid
      where email=uid::text||'@example.invalid';
    counts := array[
      (select count(*) from public.teaching_lesson_plans where teacher_id=uid),
      (select count(*) from public.vocabulary_sets where teacher_id=uid),
      (select count(*) from public.filler_question_banks where teacher_id=uid),
      (select count(*) from diagnostic_private.materials where teacher_id=uid)
    ];
    if counts <> array_fill((uid=fresh)::int,array[4]) then
      raise exception 'Unexpected starter material counts %',counts;
    end if;
  end loop;

  select id into strict vocab from public.vocabulary_sets where teacher_id=fresh;
  perform set_config('request.jwt.claim.sub',fresh::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',fresh,'role','authenticated')::text,true);
  perform public.material_trash('move','vocabulary',vocab);
  update public.platform_teacher_invites set state='pending' where teacher_id=fresh;
  update public.platform_teacher_invites set state='sent' where teacher_id=fresh;
  if exists(select from public.vocabulary_sets where teacher_id=fresh and deleted_at is null)
      or (select count(*) from public.teaching_lesson_plans where teacher_id=fresh)<>1 then
    raise exception 'Repeated invitation restored or duplicated materials';
  end if;
end
$test$;
rollback;
