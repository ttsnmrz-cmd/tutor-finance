-- #133. Apply before enabling the matching Classroom client.
-- Separate from answer state: previous_snapshot_state may copy answers to another lesson.
BEGIN;
DO $$
BEGIN
 IF to_regprocedure('public.access_snapshot_progress(uuid,uuid,uuid,uuid,boolean)') IS NULL
 OR to_regprocedure('public.pp384_require_platform_access()') IS NULL
 OR to_regprocedure('public.pp467_effective_material(uuid,jsonb)') IS NULL
 OR to_regprocedure('public.platform_live_dispatch(uuid,uuid,text,jsonb,uuid)') IS NULL
 THEN RAISE EXCEPTION 'Missing Classroom access, snapshot or live gateway dependency'; END IF;
END $$;
CREATE TABLE public.lesson_text_marks (
 session_id uuid NOT NULL,
 snapshot_id uuid NOT NULL,
 id uuid NOT NULL,
 block_id text NOT NULL CHECK (length(block_id) BETWEEN 1 AND 200),
 tool text NOT NULL CHECK (tool IN ('text-highlight','text-underline')),
 start_offset integer NOT NULL CHECK (start_offset BETWEEN 0 AND 10000000),
 end_offset integer NOT NULL CHECK (end_offset BETWEEN start_offset+1 AND start_offset+600),
 erased boolean NOT NULL DEFAULT false,
 revision bigint NOT NULL,
 PRIMARY KEY(session_id,snapshot_id,id),
 UNIQUE(session_id,snapshot_id,revision),
 FOREIGN KEY(session_id,snapshot_id) REFERENCES public.live_material_snapshots(session_id,id) ON DELETE CASCADE
);
ALTER TABLE public.lesson_text_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_text_marks FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pp133_read_marks(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,p_after bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM public.pp384_require_platform_access();
 IF public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,false) IS NOT TRUE
 OR NOT EXISTS(SELECT FROM public.live_sessions s WHERE s.id=p_session_id AND s.material_snapshot_id=p_snapshot_id AND s.status IN ('active','completed'))
 THEN RAISE EXCEPTION 'Marks unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(
   CASE WHEN erased THEN jsonb_build_object('id',id,'tool','erase','revision',revision)
   ELSE jsonb_build_object('id',id,'tool',tool,'blockId',block_id,'start',start_offset,'end',end_offset,'revision',revision) END
   ORDER BY revision),'[]'::jsonb) INTO result
 FROM public.lesson_text_marks
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND revision>p_after
 AND (NOT erased OR p_after>0);
 RETURN result;
END $$;

CREATE FUNCTION public.pp133_write_mark(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_id uuid,p_tool text,
 p_block_id text DEFAULT NULL,p_start integer DEFAULT NULL,p_end integer DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE prior public.lesson_text_marks%ROWTYPE; next_rev bigint;
BEGIN
 PERFORM public.pp384_require_platform_access();
 IF auth.uid() IS NULL OR public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,NULL,true) IS NOT TRUE
 THEN RAISE EXCEPTION 'Marks unavailable' USING ERRCODE='42501'; END IF;
 -- Serialize revisions, including duplicate requests after a lost response.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_snapshot_id::text,133));
 SELECT * INTO prior FROM public.lesson_text_marks
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND id=p_id;
 IF FOUND THEN
  IF prior.erased OR (prior.tool=p_tool AND prior.block_id=p_block_id AND prior.start_offset=p_start AND prior.end_offset=p_end)
  THEN RETURN prior.revision; END IF;
  IF p_tool IS DISTINCT FROM 'erase' THEN RAISE EXCEPTION 'Conflicting mark' USING ERRCODE='22023'; END IF;
 ELSIF p_tool='erase' THEN RAISE EXCEPTION 'Unknown mark' USING ERRCODE='22023';
 END IF;
 SELECT coalesce(max(revision),0)+1 INTO next_rev FROM public.lesson_text_marks
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id;
 IF p_tool='erase' THEN
  UPDATE public.lesson_text_marks SET erased=true,revision=next_rev
  WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND id=p_id;
 ELSE
  IF NOT EXISTS (
   SELECT FROM public.live_material_snapshots m
   CROSS JOIN LATERAL (SELECT public.pp467_effective_material(m.id,m.body) AS body) material
   CROSS JOIN LATERAL jsonb_array_elements(material.body->'blocks') b
   WHERE m.session_id=p_session_id AND m.id=p_snapshot_id AND b->>'id'=p_block_id
    AND coalesce(b->>'hiddenFromStudent','false')<>'true'
    AND coalesce(b->>'scope','lesson') NOT IN ('homework','reserve')
    AND NOT EXISTS(SELECT FROM jsonb_array_elements(material.body->'stages') st
     WHERE st->>'id'=b->>'stage' AND st->>'homework'='true')
  ) THEN RAISE EXCEPTION 'Invalid mark target' USING ERRCODE='22023'; END IF;
  INSERT INTO public.lesson_text_marks(session_id,snapshot_id,id,block_id,tool,start_offset,end_offset,revision)
  VALUES(p_session_id,p_snapshot_id,p_id,p_block_id,p_tool,p_start,p_end,next_rev);
 END IF;
 -- Existing authenticated delivery. No text, answer data or student identifiers in the hint.
 PERFORM public.platform_live_dispatch(p_session_id,NULL,'pointer-sync',
  jsonb_build_object('type','annotations','snapshot',p_snapshot_id,'markRevision',next_rev),NULL);
 RETURN next_rev;
END $$;

REVOKE ALL ON FUNCTION public.pp133_read_marks(uuid,uuid,uuid,uuid,bigint),public.pp133_write_mark(uuid,uuid,uuid,uuid,text,text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp133_read_marks(uuid,uuid,uuid,uuid,bigint) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp133_write_mark(uuid,uuid,uuid,uuid,text,text,integer,integer) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
