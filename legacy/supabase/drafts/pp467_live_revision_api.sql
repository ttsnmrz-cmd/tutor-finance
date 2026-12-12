-- #467 staged API candidate. Apply only in isolated staging after the
-- core, transaction, readers and transport candidates. Never run on production
-- merely because this file exists in a PR.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('public.pp467_retired_block(uuid,text)') IS NULL
 OR to_regprocedure('public.pp467_effective_material(uuid,jsonb)') IS NULL
 OR to_regprocedure('public.pp467_save_revision_private(uuid,uuid,integer,integer,jsonb,uuid)') IS NULL
 THEN RAISE EXCEPTION 'Install and verify all #467 prerequisites first'; END IF;
END $$;
CREATE FUNCTION public.get_live_revision_context(p_session_id uuid,p_snapshot_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.platform_teacher_access_mode() IS DISTINCT FROM 'active'
 THEN RAISE EXCEPTION 'Teacher account unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('generation',coalesce(r.generation,0),'identity',coalesce(r.identity_map,'{}'::jsonb),'sourceRevision',p.revision)
 INTO result
 FROM public.live_sessions s JOIN public.live_material_snapshots m ON m.session_id=s.id AND m.id=s.material_snapshot_id AND m.teacher_id=s.teacher_id
 JOIN public.teaching_lesson_plans p ON p.id=m.source_plan_id AND p.teacher_id=s.teacher_id
 LEFT JOIN LATERAL (SELECT generation,identity_map FROM public.pp467_live_revisions WHERE snapshot_id=m.id ORDER BY generation DESC LIMIT 1) r ON true
 WHERE s.id=p_session_id AND m.id=p_snapshot_id AND s.teacher_id=auth.uid() AND s.status='active';
 IF result IS NULL THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.get_live_revision_context(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_live_revision_context(uuid,uuid) TO authenticated;

CREATE FUNCTION public.save_live_material_revision(p_session_id uuid,p_snapshot_id uuid,p_expected_generation integer,p_source_revision integer,p_body jsonb,p_operation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; source jsonb; material jsonb;
BEGIN
 -- The private writer checks owner, active teacher, snapshot, source CAS and
 -- operation receipt under the session lock, before any mutation.
 result:=public.pp467_save_revision_private(p_session_id,p_snapshot_id,p_expected_generation,p_source_revision,p_body,p_operation_id);
 SELECT jsonb_build_object('id',p.id,'teacher_id',p.teacher_id,'body',p.body,'revision',p.revision,'updated_at',p.updated_at)
 INTO STRICT source FROM public.live_material_snapshots m JOIN public.teaching_lesson_plans p ON p.id=m.source_plan_id AND p.teacher_id=m.teacher_id
 WHERE m.id=p_snapshot_id AND m.session_id=p_session_id AND m.teacher_id=auth.uid();
 material:=public.get_teacher_live_snapshot(p_session_id);
 IF material IS NULL OR material->>'id' IS DISTINCT FROM p_snapshot_id::text THEN RAISE EXCEPTION 'Lesson changed' USING ERRCODE='PT409'; END IF;
 RETURN result||jsonb_build_object('source',source,'snapshot',material,'identity',coalesce((SELECT identity_map FROM public.pp467_live_revisions WHERE snapshot_id=p_snapshot_id ORDER BY generation DESC LIMIT 1),'{}'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.save_live_material_revision(uuid,uuid,integer,integer,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_live_material_revision(uuid,uuid,integer,integer,jsonb,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
