-- Staging after #384 and any #467 changes. Leave the existing RPC intact.
BEGIN;
CREATE FUNCTION public.pp384_read_transport(
 p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,p_writer uuid,p_if_revision bigint
) RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 -- The ordinary reader still checks access, completion and renews the writer
 -- permit. A caller without EXECUTE on that reader cannot use this overload.
 WITH checked AS MATERIALIZED (
   SELECT public.pp384_read_transport(p_session_id,p_snapshot_id,p_student_id,p_access_token,p_writer) AS body
 )
 SELECT CASE WHEN p_if_revision>0 AND (body->>'revision')::bigint=p_if_revision
   THEN (body-'state') || '{"unchanged":true}'::jsonb ELSE body END FROM checked;
$$;
REVOKE ALL ON FUNCTION public.pp384_read_transport(uuid,uuid,uuid,uuid,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pp384_read_transport(uuid,uuid,uuid,uuid,uuid,bigint) TO anon,authenticated;

-- A write already holds the progress row lock. For its acknowledgement only,
-- read the actual revision without building and discarding the full answer JSON.
-- Reuse the installed reader's checks and permit rules in a private helper.
DO $$
DECLARE
 reader regprocedure := 'public.pp384_read_transport(uuid,uuid,uuid,uuid,uuid)'::regprocedure;
 sender regprocedure := 'public.pp384_send_transport(uuid,uuid,uuid,uuid,uuid,bigint,uuid,uuid,bigint,jsonb,uuid)'::regprocedure;
 body text; original text;
 anchor text := 'progress:=public.get_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token);';
 callsite text := 'public.pp384_read_transport(p_session_id,p_snapshot_id,p_student_id,p_access_token,p_writer)';
BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE oid IN (reader,sender) AND prosecdef
     AND proowner=current_user::regrole AND prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql'))<>2 THEN
   RAISE EXCEPTION 'Unexpected transport owner/security';
 END IF;
 SELECT replace(prosrc,chr(13),'') INTO body FROM pg_proc WHERE oid=reader;
 original:=replace(pg_get_functiondef(sender),chr(13),'');
 IF length(body)-length(replace(body,anchor,''))<>length(anchor)
    OR position('public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,false)' in body)=0
    OR position('public.pp384_require_platform_access()' in body)=0
    OR position('public.pp384_enabled_scopes' in body)=0
    OR length(original)-length(replace(original,callsite,''))<>length(callsite)
    OR position('public.pp384_apply_answer_op_internal(' in original)=0
 THEN RAISE EXCEPTION 'Unexpected transport source'; END IF;
 body:=replace(body,anchor,$sql$
 SELECT jsonb_build_object('revision',p.revision) INTO STRICT progress
 FROM public.live_snapshot_progress p
 WHERE p.session_id=p_session_id AND p.snapshot_id=p_snapshot_id AND p.student_id=p_student_id;
 $sql$);
 EXECUTE format('CREATE FUNCTION public.pp416_ack_metadata(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,p_writer uuid)
   RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='''' AS %L',body);
 REVOKE ALL ON FUNCTION public.pp416_ack_metadata(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN
   REVOKE ALL ON FUNCTION public.pp416_ack_metadata(uuid,uuid,uuid,uuid,uuid) FROM service_role;
 END IF;
 EXECUTE replace(original,callsite,replace(callsite,'pp384_read_transport','pp416_ack_metadata'));
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
