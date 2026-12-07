-- #384 follow-up: shared Check and stored media playback. No new tables,
-- no durable playback commands, no full snapshot replacement from a client.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION public.pp384_publish_presentation(
 p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,
 p_writer uuid,p_base bigint,p_permit uuid,p_block text,p_kind text,
 p_media_id text DEFAULT NULL,p_value jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 progress public.live_snapshot_progress%ROWTYPE;
 block jsonb; answers jsonb; next_state jsonb; next_revision bigint;
 actor_role text:=CASE WHEN p_access_token IS NULL THEN 'teacher' ELSE 'student' END;
BEGIN
 PERFORM public.pp384_require_platform_access();
 PERFORM 1 FROM public.live_sessions WHERE id=p_session_id FOR SHARE;
 IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,true)
 THEN RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.pp384_enabled_scopes WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id)
 THEN RAISE EXCEPTION 'Shared transport not enabled' USING ERRCODE='22023'; END IF;
 IF p_writer IS NULL OR p_base IS NULL OR p_base<0 OR p_block IS NULL OR length(p_block) NOT BETWEEN 1 AND 160
 OR position(':' in p_block)>0 OR p_kind IS NULL OR p_kind NOT IN ('check','media')
 THEN RAISE EXCEPTION 'Invalid presentation command' USING ERRCODE='22023'; END IF;
 SELECT b.value INTO block FROM public.live_material_snapshots m
 CROSS JOIN LATERAL jsonb_array_elements(public.pp384_effective_material(m.id,m.body)->'blocks') b(value)
 WHERE m.id=p_snapshot_id AND m.session_id=p_session_id AND b.value->>'id'=p_block
 AND coalesce(b.value->>'hiddenFromStudent','false')<>'true'
 AND coalesce(b.value->>'scope','lesson')<>'homework';
 IF block IS NULL THEN RAISE EXCEPTION 'Presentation target unavailable' USING ERRCODE='22023'; END IF;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state)
 VALUES(p_session_id,p_snapshot_id,p_student_id,coalesce(public.previous_snapshot_state(p_session_id,p_snapshot_id,p_student_id),
 '{"answers":{},"position":null,"passed":[]}'::jsonb)) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT progress FROM public.live_snapshot_progress
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id FOR UPDATE;
 -- A live command must be sent with a recent credential; never journal/replay it.
 IF NOT EXISTS(SELECT 1 FROM public.pp384_live_permits p WHERE p.id=p_permit AND p.session_id=p_session_id
 AND p.snapshot_id=p_snapshot_id AND p.student_id=p_student_id AND p.writer=p_writer AND p.actor=actor_role
 AND p.revision=p_base AND p.expires_at>clock_timestamp()) OR p_base>progress.revision
 THEN RAISE EXCEPTION 'Presentation command expired' USING ERRCODE='PT409'; END IF;
 answers:=progress.state->'answers';
 IF p_kind='check' THEN
  -- Grade only the exact revision the participant has freshly read.
  IF p_media_id IS NOT NULL OR p_value IS NOT NULL THEN RAISE EXCEPTION 'Invalid check' USING ERRCODE='22023'; END IF;
  IF p_base<>progress.revision THEN RAISE EXCEPTION 'Check revision changed' USING ERRCODE='PT409'; END IF;
  answers:=jsonb_set(answers,ARRAY[p_block||':checked'],'true'::jsonb,true);
  answers:=jsonb_set(answers,ARRAY[p_block||':imageGapChecked'],'true'::jsonb,true);
 ELSE
  IF block->>'type' IS DISTINCT FROM 'video' OR p_media_id IS NULL OR length(p_media_id) NOT BETWEEN 1 AND 160
  OR position(':' in p_media_id)>0 OR NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(coalesce(block->'mediaFiles','[]'::jsonb)) m
   WHERE m->>'id'=p_media_id AND m->>'kind' IN ('audio','video'))
  THEN RAISE EXCEPTION 'Media target unavailable' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_value) IS DISTINCT FROM 'object' OR octet_length(p_value::text)>512
  OR jsonb_typeof(p_value->'paused') IS DISTINCT FROM 'boolean'
  OR jsonb_typeof(p_value->'position') IS DISTINCT FROM 'number'
  OR jsonb_typeof(p_value->'rate') IS DISTINCT FROM 'number'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_value) k WHERE k NOT IN ('paused','position','rate','at'))
  THEN RAISE EXCEPTION 'Invalid playback state' USING ERRCODE='22023'; END IF;
  IF (p_value->>'position')::numeric NOT BETWEEN 0 AND 86400
  OR (p_value->>'rate')::numeric NOT BETWEEN 0.0625 AND 16
  THEN RAISE EXCEPTION 'Invalid playback range' USING ERRCODE='22023'; END IF;
  answers:=jsonb_set(answers,ARRAY[p_block||':media:'||p_media_id],
   jsonb_build_object('paused',p_value->'paused','position',p_value->'position','rate',p_value->'rate',
    'at',floor(extract(epoch from clock_timestamp())*1000)::bigint),true);
 END IF;
 next_state:=jsonb_set(progress.state,'{answers}',answers,false);
 IF octet_length(next_state::text)>2000000 THEN RAISE EXCEPTION 'Progress exceeds limit' USING ERRCODE='22023'; END IF;
 IF next_state IS NOT DISTINCT FROM progress.state THEN
  RETURN jsonb_build_object('revision',progress.revision);
 END IF;
 next_revision:=progress.revision+1;
 UPDATE public.live_snapshot_progress SET state=next_state,revision=next_revision,updated_at=now()
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id;
 -- Presentation changes must not create a replay barrier or touch answer versions.
 UPDATE public.pp384_answer_versions SET revision=next_revision
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id AND revision=progress.revision;
 RETURN jsonb_build_object('revision',next_revision);
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_publish_presentation(uuid,uuid,uuid,uuid,uuid,bigint,uuid,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp384_publish_presentation(uuid,uuid,uuid,uuid,uuid,bigint,uuid,text,text,text,jsonb) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
