-- #150. Isolated staging only. Apply after the snapshot, platform and #512 readers.
-- Ready is a material selection. Only start_calendar_live_session changes it to active.
BEGIN;
SET LOCAL lock_timeout='2s';

-- Project fields individually, including array elements. A saved Plan can predate
-- the importer or come from a different client. Never copy a nested object as-is.
CREATE FUNCTION public.pp150_cover(p_body jsonb, p_teacher uuid)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SET search_path='' AS $$
DECLARE
 c jsonb := p_body->'lessonCover';
 image jsonb := c->'image';
 asset jsonb := p_body->'lessonCoverAsset';
 path text := asset->>'storagePath';
 goals jsonb;
 details jsonb;
BEGIN
 IF jsonb_typeof(c->'goals')='array' THEN
  SELECT jsonb_agg(g ORDER BY ord) INTO goals
  FROM jsonb_array_elements(c->'goals') WITH ORDINALITY AS item(g,ord)
  WHERE ord<=4 AND jsonb_typeof(g)='string' AND length(btrim(g#>>'{}')) BETWEEN 1 AND 120;
 END IF;
 IF (jsonb_typeof(image->'id')='string' AND length(image->>'id') BETWEEN 1 AND 64
     AND image->'id'=asset->'id'
     AND split_part(path,'/',1)=p_teacher::text
     AND path ~* '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](png|jpg|webp|gif|avif|svg)$') IS NOT TRUE THEN
  path:=NULL;
 END IF;
 details:=jsonb_strip_nulls(jsonb_build_object(
   'intro',CASE WHEN jsonb_typeof(c->'intro')='string' AND length(c->>'intro') BETWEEN 1 AND 300 THEN c->'intro' END,
   'goals',goals,
   'image',CASE WHEN path IS NOT NULL THEN jsonb_strip_nulls(jsonb_build_object('alt',CASE WHEN jsonb_typeof(image->'alt')='string' AND length(btrim(image->>'alt')) BETWEEN 1 AND 160 THEN image->>'alt' END)) END
 ));
 RETURN jsonb_strip_nulls(jsonb_build_object(
   'path',path,
   'cover',jsonb_build_object(
    'title',CASE WHEN jsonb_typeof(p_body->'title')='string' THEN p_body->>'title' ELSE 'Lesson' END,
    'cefr',CASE WHEN jsonb_typeof(p_body->'cefr')='string' THEN p_body->>'cefr' END,
    'duration',CASE WHEN jsonb_typeof(p_body->'duration')='number' THEN p_body->'duration' END,
    'lessonCover',nullif(details,'{}'::jsonb)
   )
 ));
END $$;
REVOKE ALL ON FUNCTION public.pp150_cover(jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Internal reader shared by the browser projection and the image signer.
-- No caller-supplied plan, version, snapshot, student ID or storage path.
CREATE FUNCTION public.pp150_waiting_room(p_access_token uuid,p_calendar_lesson_id bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE
  -- The calendar marks a lesson conducted before Classroom finishes its snapshot.
  WHEN s.status='active' AND s.started_at IS NOT NULL AND s.ended_at IS NULL
       AND l.status IN ('pending','scheduled','conducted')
   THEN jsonb_build_object('status','active','cover',NULL)
  WHEN l.status NOT IN ('pending','scheduled') OR l.status IS NULL OR
       (s.id IS NOT NULL AND (s.status NOT IN ('ready','active') OR s.ended_at IS NOT NULL))
   THEN jsonb_build_object('status','closed','cover',NULL)
  ELSE jsonb_build_object('status','ready','cover',NULL) ||
   coalesce(public.pp150_cover(
    CASE WHEN s.status='ready' AND s.started_at IS NULL AND s.material_plan_id IS NOT NULL THEN
     CASE WHEN s.material_snapshot_id IS NOT NULL THEN m.body
          WHEN s.material_version_id IS NOT NULL THEN v.body
          ELSE p.body END
    END,st.teacher_id),'{}'::jsonb)
 END
 FROM public.student_portal_access a
 JOIN public.students st ON st.id=a.student_id AND st.teacher_id=a.teacher_id AND NOT st.archived
 JOIN public.lessons l ON l.teacher_id=st.teacher_id AND l.id=p_calendar_lesson_id
 LEFT JOIN public.live_sessions s ON s.calendar_lesson_id=l.id AND s.teacher_id=l.teacher_id
 LEFT JOIN public.teaching_lesson_plans p ON p.id=s.material_plan_id AND p.teacher_id=s.teacher_id
 LEFT JOIN public.teaching_lesson_versions v ON v.id=s.material_version_id AND v.plan_id=p.id AND v.teacher_id=s.teacher_id
 LEFT JOIN public.live_material_snapshots m ON m.id=s.material_snapshot_id AND m.session_id=s.id
   AND m.teacher_id=s.teacher_id AND m.source_plan_id=s.material_plan_id
   AND m.source_version_id IS NOT DISTINCT FROM s.material_version_id
 WHERE a.access_token=p_access_token AND public.platform_live_enabled(st.teacher_id)
 AND ((l.group_id IS NULL AND l.student_id=st.id) OR EXISTS (
   SELECT 1 FROM public.lesson_members lm WHERE lm.lesson_id=l.id AND lm.student_id=st.id
 ))
 AND (s.id IS NULL OR EXISTS (
   SELECT 1 FROM public.live_session_participants lp WHERE lp.session_id=s.id AND lp.student_id=st.id
 ))
$$;
REVOKE ALL ON FUNCTION public.pp150_waiting_room(uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.get_secure_student_lesson_cover(p_access_token uuid,p_calendar_lesson_id bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('status',w->>'status','cover',w->'cover')
 FROM (SELECT public.pp150_waiting_room(p_access_token,p_calendar_lesson_id) AS w) room WHERE w IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.get_secure_student_lesson_cover(uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_secure_student_lesson_cover(uuid,bigint) TO anon,authenticated;

CREATE FUNCTION public.pp150_cover_image_path(p_access_token uuid,p_calendar_lesson_id bigint)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.pp150_waiting_room(p_access_token,p_calendar_lesson_id)->>'path'
$$;
REVOKE ALL ON FUNCTION public.pp150_cover_image_path(uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp150_cover_image_path(uuid,bigint) TO service_role;

-- Teacher-only preparation is atomic. Never let a stale picker replace the
-- material of an already started class. Preserve the existing open/change
-- authorization and participant setup. Prepare again explicitly refreshes a
-- draft, while Start alone reuses the already prepared immutable snapshot.
CREATE FUNCTION public.prepare_calendar_live_session(
 p_calendar_lesson_id bigint,p_material_plan_id uuid,p_material_version_id uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 teacher uuid:=auth.uid();
 sid uuid;
 selected jsonb;
 revision_number integer;
 snapshot uuid;
BEGIN
 IF teacher IS NULL OR public.platform_live_enabled(teacher) IS NOT TRUE THEN
  RAISE EXCEPTION 'Teacher access required' USING ERRCODE='42501';
 END IF;
 SELECT s.id INTO sid FROM public.live_sessions s
  WHERE s.calendar_lesson_id=p_calendar_lesson_id AND s.teacher_id=teacher FOR UPDATE;
 PERFORM 1 FROM public.lessons l WHERE l.id=p_calendar_lesson_id AND l.teacher_id=teacher
  AND l.status IN ('pending','scheduled') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Lesson unavailable' USING ERRCODE='42501'; END IF;
 IF p_material_plan_id IS NOT NULL THEN
  SELECT CASE WHEN p_material_version_id IS NULL THEN p.body ELSE v.body END,p.revision
   INTO selected,revision_number
   FROM public.teaching_lesson_plans p
   LEFT JOIN public.teaching_lesson_versions v ON v.id=p_material_version_id
      AND v.plan_id=p.id AND v.teacher_id=teacher
   WHERE p.id=p_material_plan_id AND p.teacher_id=teacher AND p.deleted_at IS NULL AND p.purged_at IS NULL
   FOR SHARE OF p;
  IF selected IS NULL THEN RAISE EXCEPTION 'Material unavailable' USING ERRCODE='42501'; END IF;
 ELSIF p_material_version_id IS NOT NULL THEN
  RAISE EXCEPTION 'Version requires a lesson' USING ERRCODE='22023';
 END IF;
 IF sid IS NULL THEN
  sid:=public.open_calendar_live_session(p_calendar_lesson_id,p_material_plan_id,p_material_version_id);
 END IF;
 PERFORM 1 FROM public.live_sessions s WHERE s.id=sid AND s.teacher_id=teacher
   AND s.calendar_lesson_id=p_calendar_lesson_id AND s.status='ready'
   AND s.started_at IS NULL AND s.ended_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Lesson is not waiting' USING ERRCODE='42501'; END IF;
 PERFORM public.change_calendar_live_material(sid,p_material_plan_id,p_material_version_id);
 -- The existing capture helper can reuse a previous snapshot by source IDs.
 -- A new editable revision requires a fresh row, never an update to history.
 IF selected IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM public.live_sessions s JOIN public.live_material_snapshots m
     ON m.id=s.material_snapshot_id AND m.session_id=s.id AND m.teacher_id=s.teacher_id
   WHERE s.id=sid AND m.source_plan_id=p_material_plan_id
     AND m.source_version_id IS NOT DISTINCT FROM p_material_version_id AND m.body=selected
 ) THEN
  INSERT INTO public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
  VALUES(sid,teacher,p_material_plan_id,revision_number,p_material_version_id,selected)
  RETURNING id INTO snapshot;
  UPDATE public.live_sessions SET material_snapshot_id=snapshot,updated_at=clock_timestamp() WHERE id=sid;
 END IF;
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION public.prepare_calendar_live_session(bigint,uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.prepare_calendar_live_session(bigint,uuid,uuid) TO authenticated;

-- Lock the linked appointment during start so a stale tab cannot activate a
-- cancelled/finished lesson. Preserve the existing RPC, its ACLs and snapshot logic.
CREATE FUNCTION public.pp150_guard_start() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.calendar_lesson_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status NOT IN ('ready','active') AND NEW.status IN ('ready','active') THEN
  RAISE EXCEPTION 'Closed lesson' USING ERRCODE='42501';
 END IF;
 IF NEW.status='active' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
  IF TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'ready' OR NEW.started_at IS NULL OR NEW.ended_at IS NOT NULL
     OR NEW.teacher_id IS DISTINCT FROM auth.uid() OR current_user IN ('anon','authenticated') THEN
   RAISE EXCEPTION 'Teacher start required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.lessons l WHERE l.id=NEW.calendar_lesson_id AND l.teacher_id=NEW.teacher_id
   AND l.status IN ('pending','scheduled') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lesson unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.pp150_guard_start() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER pp150_guard_start BEFORE INSERT OR UPDATE OF status ON public.live_sessions
 FOR EACH ROW EXECUTE FUNCTION public.pp150_guard_start();

-- Keep installed grants, redaction, reserve, blocking and group membership logic.
-- The token, conditional and live_resources overloads delegate to these readers.
-- Abort the transaction on drift instead of silently missing a route.
DO $guard$
DECLARE
 item record;
 definition text;
BEGIN
 FOR item IN SELECT * FROM (VALUES
  ('public.get_public_student_lesson_material(uuid,bigint)'::regprocedure,
   'WHERE st.id=p_student_id AND NOT st.archived',
   $q$WHERE st.id=p_student_id AND NOT st.archived AND s.started_at IS NOT NULL
      AND ((s.status='active' AND s.ended_at IS NULL AND l.status IN ('pending','scheduled','conducted'))
        OR (s.status='completed' AND l.status IN ('pending','scheduled','conducted','completed')))$q$),
  ('public.access_snapshot_progress(uuid,uuid,uuid,uuid,boolean)'::regprocedure,
   'WHERE s.id=p_session_id AND NOT st.archived',
   $q$WHERE s.id=p_session_id AND NOT st.archived
      AND (p_access_token IS NULL OR (s.started_at IS NOT NULL AND
       ((s.status='active' AND s.ended_at IS NULL) OR s.status='completed')
       AND EXISTS (SELECT 1 FROM public.lessons calendar WHERE calendar.id=s.calendar_lesson_id
         AND calendar.teacher_id=s.teacher_id AND (calendar.status IN ('pending','scheduled','conducted')
          OR (s.status='completed' AND calendar.status='completed')))))$q$),
  ('public.get_public_calendar_notes(uuid,bigint)'::regprocedure,
   $q$s.status in ('active','completed')$q$,
   $q$s.status in ('active','completed') AND s.started_at IS NOT NULL
     AND l.status IN ('pending','scheduled','conducted','completed')$q$),
  ('public.get_public_student_live_status(uuid)'::regprocedure,
   $q$'status',s.status$q$,
   $q$'status',CASE
      WHEN s.status='active' AND s.started_at IS NOT NULL AND s.ended_at IS NULL
        AND l.status IN ('pending','scheduled','conducted') THEN 'active'
      WHEN s.status IN ('ready','active') AND (l.status IS NULL OR l.status NOT IN ('pending','scheduled') OR s.ended_at IS NOT NULL) THEN 'cancelled'
      WHEN s.status='active' AND s.started_at IS NULL THEN 'ready' ELSE s.status::text END,
      'active_snapshot',s.status='active' AND s.started_at IS NOT NULL AND s.ended_at IS NULL
        AND s.material_snapshot_id IS NOT NULL AND l.status IN ('pending','scheduled','conducted'),
      'cover_version',CASE WHEN s.status='ready' THEN s.updated_at END$q$)
 ) AS patches(target,anchor,replacement)
 LOOP
  SELECT pg_get_functiondef(oid) INTO STRICT definition FROM pg_proc WHERE oid=item.target AND prosecdef;
  IF cardinality(string_to_array(definition,item.anchor))<>2 THEN
   RAISE EXCEPTION 'Review changed reader before applying #150: %',item.target;
  END IF;
  EXECUTE replace(definition,item.anchor,item.replacement);
 END LOOP;
 FOR item IN SELECT * FROM (VALUES
  ('public.get_secure_student_lesson_material(uuid,bigint)'::regprocedure,'get_public_student_lesson_material('),
  ('public.get_secure_calendar_notes(uuid,bigint)'::regprocedure,'get_public_calendar_notes('),
  ('public.get_secure_student_live_status(uuid)'::regprocedure,'get_public_student_live_status(')
 ) AS delegates(target,callee)
 LOOP
  IF strpos(lower(pg_get_functiondef(item.target)),item.callee)=0 THEN
   RAISE EXCEPTION 'Check independent secure reader before applying #150: %',item.target;
  END IF;
 END LOOP;
END $guard$;
NOTIFY pgrst,'reload schema';
COMMIT;
