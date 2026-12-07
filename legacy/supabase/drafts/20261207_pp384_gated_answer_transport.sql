-- #384 transport protocol, gated private staging candidate.
-- Install after 20261207_pp384_private_answer_operations.sql. No scope is
-- enabled and no client EXECUTE privilege is granted by this transaction.
BEGIN;

CREATE TABLE public.pp384_enabled_scopes (
 session_id uuid NOT NULL,snapshot_id uuid NOT NULL,student_id uuid NOT NULL,
 PRIMARY KEY(session_id,snapshot_id,student_id),
 FOREIGN KEY(session_id,snapshot_id) REFERENCES public.live_material_snapshots(session_id,id) ON DELETE CASCADE,
 FOREIGN KEY(session_id,student_id) REFERENCES public.live_session_participants(session_id,student_id) ON DELETE CASCADE
);
CREATE TABLE public.pp384_writer_chain (
 session_id uuid NOT NULL,snapshot_id uuid NOT NULL,student_id uuid NOT NULL,
 writer uuid NOT NULL,actor text NOT NULL CHECK(actor IN ('teacher','student')),
 sequence bigint NOT NULL CHECK(sequence>0),last_operation uuid NOT NULL,
 PRIMARY KEY(session_id,snapshot_id,student_id,writer),
 FOREIGN KEY(session_id,snapshot_id,student_id) REFERENCES public.pp384_enabled_scopes ON DELETE CASCADE
);
CREATE TABLE public.pp384_live_permits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 session_id uuid NOT NULL,snapshot_id uuid NOT NULL,student_id uuid NOT NULL,
 writer uuid NOT NULL,actor text NOT NULL CHECK(actor IN ('teacher','student')),
 revision bigint NOT NULL CHECK(revision>=0),expires_at timestamptz NOT NULL,
 FOREIGN KEY(session_id,snapshot_id,student_id) REFERENCES public.pp384_enabled_scopes ON DELETE CASCADE
);
CREATE INDEX pp384_permit_scope_idx ON public.pp384_live_permits(session_id,snapshot_id,student_id,writer,revision);
ALTER TABLE public.pp384_enabled_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pp384_writer_chain ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pp384_live_permits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pp384_enabled_scopes,public.pp384_writer_chain,public.pp384_live_permits FROM PUBLIC,anon,authenticated;

-- Fail closed for legacy full-state writes only on opted-in scopes. Preserve
-- the installed function and ACL, including unrelated platform checks.
DO $$
DECLARE target regprocedure:=to_regprocedure('public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid)');
 original text; anchor text:='IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,true) THEN RAISE EXCEPTION ''Progress unavailable'' USING ERRCODE=''42501''; END IF;';
 guard text:=' IF EXISTS(SELECT 1 FROM public.pp384_enabled_scopes WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id) THEN RAISE EXCEPTION ''Shared answer protocol required; refresh lesson'' USING ERRCODE=''PT409''; END IF;';
BEGIN
 IF target IS NULL THEN RAISE EXCEPTION 'Missing legacy writer'; END IF;
 original:=pg_get_functiondef(target);
 IF position('FOR SHARE' in original)=0 OR (length(original)-length(replace(original,anchor,'')))<>length(anchor)
 THEN RAISE EXCEPTION 'Unexpected legacy writer definition; review before migration'; END IF;
 EXECUTE replace(original,anchor,anchor||E'\n'||guard);
END;
$$;

-- Advertise the protocol through the already-authorized progress read.
-- Existing tabs ignore the additional property; new tabs never fall back to
-- the legacy writer once this property is present.
DO $pp384$
DECLARE target regprocedure:=to_regprocedure('public.get_snapshot_progress_with_status(uuid,uuid,uuid,uuid)');
 original text; anchor text:='progress:=public.get_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token);';
 extra text:=' IF EXISTS(SELECT 1 FROM public.pp384_enabled_scopes WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id) THEN progress:=progress||jsonb_build_object(''protocol'',''shared-answers-v1''); END IF;';
BEGIN
 IF target IS NULL THEN RAISE EXCEPTION 'Missing progress status reader'; END IF;
 original:=pg_get_functiondef(target);
 IF (length(original)-length(replace(original,anchor,'')))<>length(anchor)
 THEN RAISE EXCEPTION 'Unexpected progress status reader; review before migration'; END IF;
 EXECUTE replace(original,anchor,anchor||chr(10)||extra);
END;
$pp384$;

-- Private activation. Serialize against both old and new save paths.
CREATE FUNCTION public.pp384_enable_scope(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.live_sessions s WHERE s.id=p_session_id AND s.material_snapshot_id=p_snapshot_id AND s.status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active snapshot required' USING ERRCODE='22023'; END IF;
 INSERT INTO public.pp384_enabled_scopes VALUES(p_session_id,p_snapshot_id,p_student_id) ON CONFLICT DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_enable_scope(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pp384_valid_index(p_value jsonb,p_count integer)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
 IF jsonb_typeof(p_value) IS DISTINCT FROM 'number' OR p_count IS NULL OR (p_value#>>'{}') !~ '^(0|[1-9][0-9]{0,8})$' THEN RETURN false; END IF;
 RETURN (p_value#>>'{}')::integer<p_count;
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_valid_index(jsonb,integer) FROM PUBLIC,anon,authenticated;

-- Narrow allow-list; unsupported exercise operations fail closed until their
-- explicit adapters/validation exist. This is not a full Classroom release.
CREATE FUNCTION public.pp384_validate_intent(p_block jsonb,p_intent jsonb)
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE
 kind text:=p_intent->>'kind'; f text:=p_intent->>'field'; item text:=p_intent->>'item';
 mode text:=p_block->>'choiceMode'; typ text:=p_block->>'type';
 items jsonb:=coalesce(p_block->'items','[]'::jsonb);
 zones jsonb:=coalesce(p_block->'labelZones','[]'::jsonb);
 val jsonb:=p_intent->'value'; row_item jsonb; i jsonb; n integer;
 bank_count integer; valid boolean:=false; idx integer;
 field_id text; spoiler_key jsonb; spoiler_text text; tile_count integer; tile_ids jsonb; has_options boolean; drag_bank boolean; gap_count integer;
BEGIN
 IF jsonb_typeof(p_intent) IS DISTINCT FROM 'object' OR p_intent->>'block' IS DISTINCT FROM p_block->>'id'
 OR kind IS NULL OR kind NOT IN ('set','remove','place','scalar','move','tile','reset','navigate','pass')
 OR octet_length(p_intent::text)>60000 THEN
  RAISE EXCEPTION 'Invalid answer intent' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_intent) k WHERE k NOT IN ('block','kind','field','item','value','exclusive','before','initial','tile','slot','size')) THEN
  RAISE EXCEPTION 'Unexpected answer intent field' USING ERRCODE='22023';
 END IF;
 IF kind IN ('reset','navigate','pass') THEN
  IF p_intent= jsonb_build_object('block',p_block->>'id','kind',kind) THEN RETURN; END IF;
  RAISE EXCEPTION 'Invalid reset intent' USING ERRCODE='22023';
 END IF;
 IF jsonb_typeof(items) IS DISTINCT FROM 'array' OR jsonb_typeof(zones) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid material' USING ERRCODE='22023'; END IF;
 n:=jsonb_array_length(items);
 IF item ~ '^(0|[1-9][0-9]{0,8})$' THEN idx:=item::integer; END IF;
 IF (f LIKE 'free-field:%' OR f LIKE 'instructions:free-field:%') AND kind='scalar' THEN
  field_id:=substring(f from 'free-field:(.*)$');
  -- Only visible authored formatting may introduce free answer fields.
  -- Match the complete quoted ID, not arbitrary occurrence in prose/notes.
  valid:=field_id ~ '^[a-fA-F0-9-]{36}$' AND jsonb_typeof(val)='string'
   AND NOT(p_intent ? 'exclusive') AND EXISTS(
    SELECT 1 FROM (
     SELECT e.key,e.value FROM jsonb_each(coalesce(p_block->'editorFormatting','{}'::jsonb)) e
     UNION ALL SELECT e.key,e.value FROM jsonb_array_elements(items) x
      CROSS JOIN LATERAL jsonb_each(coalesce(x.value->'editorFormatting','{}'::jsonb)) e
    ) fmt
    WHERE (CASE WHEN f LIKE 'instructions:%' THEN fmt.key='instructions' ELSE (fmt.key IN ('content','prompt','expected','bank') OR fmt.key LIKE 'option:%') END)
      AND (position('data-answer-field="'||field_id||'"' in fmt.value->>'html')>0
       OR position('data-answer-field='||chr(39)||field_id||chr(39) in fmt.value->>'html')>0)
   );
 ELSIF (f LIKE 'spoiler:%' OR f LIKE 'instructions:spoiler:%') AND kind='scalar' THEN
  -- The existing spoiler key is JSON [authored text, ordinal]. Preserve it
  -- for compatibility; do not allow arbitrary persisted presentation keys.
  spoiler_key:=substring(f from 'spoiler:(.*)$')::jsonb;
  IF jsonb_typeof(spoiler_key)='array' AND jsonb_array_length(spoiler_key)=2
    AND jsonb_typeof(spoiler_key->0)='string' AND public.pp384_valid_index(spoiler_key->1,10000)
    AND jsonb_typeof(val)='boolean' AND NOT(p_intent ? 'exclusive') THEN
   spoiler_text:=spoiler_key->>0;
   IF f LIKE 'instructions:%' THEN valid:=spoiler_text=coalesce(p_block->>'instructions','');
   ELSE
    valid:=spoiler_text=coalesce(p_block->>'content','') OR EXISTS(
     SELECT 1 FROM jsonb_array_elements(items) x
     WHERE spoiler_text IN (x.value->>'prompt',x.value->>'expected') OR EXISTS(
      SELECT 1 FROM jsonb_array_elements(coalesce(x.value->'options','[]'::jsonb)) o WHERE o.value#>>'{}'=spoiler_text));
   END IF;
  END IF;
 ELSIF f='answers' AND typ='ranking' AND mode IN ('sentence','letters') AND kind='tile' THEN
  SELECT x.value INTO row_item FROM jsonb_array_elements(items) x
   WHERE x.value->>(CASE mode WHEN 'letters' THEN 'letterWordId' ELSE 'sentenceId' END)=item;
  IF row_item IS NOT NULL THEN
   IF mode='letters' THEN
    tile_count:=char_length(normalize(btrim(coalesce(row_item->>'expected','')),NFC));
    SELECT coalesce(jsonb_agg(to_jsonb(item||'-'||g.i)),'[]'::jsonb) INTO tile_ids
     FROM generate_series(0,tile_count-1) g(i);
   ELSIF jsonb_typeof(row_item->'sentenceTiles')='array' THEN
    tile_count:=jsonb_array_length(row_item->'sentenceTiles');
    SELECT coalesce(jsonb_agg(x.value->'id'),'[]'::jsonb) INTO tile_ids
    FROM jsonb_array_elements(row_item->'sentenceTiles') x;
   END IF;
   valid:=tile_count BETWEEN 1 AND 1000 AND jsonb_typeof(p_intent->'size')='number'
    AND p_intent->'size'=to_jsonb(tile_count) AND jsonb_typeof(p_intent->'tile')='string'
    AND tile_ids @> jsonb_build_array(p_intent->'tile')
    AND (p_intent->'slot'='null'::jsonb OR public.pp384_valid_index(p_intent->'slot',tile_count))
    AND NOT(p_intent ? 'exclusive');
  END IF;
 ELSIF f='placements' AND typ='gaps' AND coalesce(mode,'')<>'typed' THEN
  -- Mirror previewWordBank/exerciseLabel. Legacy dropdowns currently have
  -- no interactive bank; only actual rendered bank indices are accepted.
  SELECT coalesce(bool_or(jsonb_typeof(x.value->'options')='array' AND jsonb_array_length(x.value->'options')>0),false)
   INTO has_options FROM jsonb_array_elements(items) x;
  SELECT n>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(items) x WHERE
   CASE WHEN jsonb_typeof(x.value->'options')='array' THEN jsonb_array_length(x.value->'options')=0 ELSE true END)
   AND ((SELECT count(*) FROM regexp_matches(coalesce(p_block->>'content',''),'_{2,}','g'))=n
    OR btrim(coalesce(p_block->>'content',''))='' AND NOT EXISTS(
     SELECT 1 FROM jsonb_array_elements(items) x WHERE
     (SELECT count(*) FROM regexp_matches(coalesce(x.value->>'prompt',''),'_{2,}','g'))<>1))
   INTO drag_bank;
  IF drag_bank THEN
   SELECT count(DISTINCT opt.value) INTO bank_count FROM jsonb_array_elements(items) x
   CROSS JOIN LATERAL jsonb_array_elements(x.value->'options') opt;
  ELSIF NOT has_options THEN
   SELECT count(*) INTO bank_count FROM jsonb_array_elements(items) x
   WHERE btrim(coalesce(x.value->>'expected',x.value->>'prompt',''))<>'';
  ELSE bank_count:=0; END IF;
  SELECT count(*) INTO gap_count FROM regexp_matches(coalesce(p_block->>'content',''),'_{2,}','g');
  IF gap_count=0 THEN
   SELECT coalesce(sum(greatest(1,(SELECT count(*) FROM regexp_matches(coalesce(x.value->>'prompt',''),'_{2,}','g')))),0)
   INTO gap_count FROM jsonb_array_elements(items) x;
  END IF;
  valid:=bank_count>0 AND idx>=0 AND idx<gap_count AND p_intent->>'exclusive'='value'
   AND (kind='remove' OR kind='place' AND public.pp384_valid_index(val,bank_count));
 ELSIF f='answers' AND typ='gaps' AND mode='typed' AND idx>=0 AND idx<n THEN
  valid:=(kind='set' AND jsonb_typeof(val)='string' OR kind='remove') AND NOT (p_intent ? 'exclusive');
 ELSIF f='answers' AND typ='true_false' AND idx>=0 AND idx<n THEN
  valid:=(kind='set' AND val IN ('"True"'::jsonb,'"False"'::jsonb) OR kind='remove') AND NOT (p_intent ? 'exclusive');
 ELSIF f='answers' AND typ='questions' AND mode='single' AND idx>=0 AND idx<n THEN
  row_item:=items->idx;
  IF kind='remove' THEN valid:=true;
  ELSIF kind='set' AND jsonb_typeof(val)='array' AND jsonb_typeof(row_item->'options')='array' THEN
   valid:=NOT EXISTS(SELECT 1 FROM jsonb_array_elements(val) x WHERE NOT public.pp384_valid_index(x.value,jsonb_array_length(row_item->'options')))
   AND (SELECT count(*) FROM jsonb_array_elements(val))=(SELECT count(DISTINCT x.value) FROM jsonb_array_elements(val) x);
  END IF;
  valid:=valid AND NOT (p_intent ? 'exclusive');
 ELSIF f='answers' AND typ='text' AND mode='inline' THEN
  SELECT x.value INTO row_item FROM jsonb_array_elements(items) x WHERE x.value->>'inlineChoiceId'=item;
  valid:=row_item IS NOT NULL AND (kind='remove' OR kind='set' AND public.pp384_valid_index(val,jsonb_array_length(row_item->'options'))) AND NOT (p_intent ? 'exclusive');
 ELSIF f='answers' AND typ='matching' AND idx>=0 AND idx<n THEN
  valid:=p_intent->>'exclusive'='value' AND (kind='remove' OR kind='place' AND public.pp384_valid_index(val,n));
 ELSIF f='answers' AND typ='text' AND mode IN ('columns','free_columns') THEN
  valid:=EXISTS(SELECT 1 FROM jsonb_array_elements(items) x WHERE x.value->>'columnWordId'=item)
  AND (kind='remove' OR kind='set' AND jsonb_typeof(val)='string' AND EXISTS(
   SELECT 1 FROM jsonb_array_elements(coalesce(p_block->'columns','[]'::jsonb)) x WHERE x.value->>'id'=val#>>'{}'))
  AND NOT (p_intent ? 'exclusive');
 ELSIF typ='text' AND mode IN ('image_gap','image_labeling') THEN
  SELECT count(*) INTO bank_count FROM (
   SELECT x.value->>'answer' AS word FROM jsonb_array_elements(zones) x
   UNION ALL SELECT x.value#>>'{}' FROM jsonb_array_elements(coalesce(p_block->'labelDistractors','[]'::jsonb)) x
  ) w WHERE length(btrim(word))>0;
  IF mode='image_gap' AND coalesce(p_block->>'imageGapMode','type')='type' AND f='imageGapAnswers' THEN
   valid:=EXISTS(SELECT 1 FROM jsonb_array_elements(zones) x WHERE x.value->>'id'=item)
   AND (kind='remove' OR kind='set' AND jsonb_typeof(val)='string') AND NOT(p_intent ? 'exclusive');
  ELSIF mode='image_gap' AND p_block->>'imageGapMode'='drag' AND f='imageGapPlaced' THEN
   valid:=EXISTS(SELECT 1 FROM jsonb_array_elements(zones) x WHERE x.value->>'id'=item)
   AND p_intent->>'exclusive'='value' AND (kind='remove' OR kind='place' AND public.pp384_valid_index(val,bank_count));
  ELSIF mode='image_labeling' AND f='placements' AND idx>=0 AND idx<bank_count AND p_intent->>'exclusive'='zone' THEN
   valid:=kind='remove';
   IF kind='place' AND jsonb_typeof(val)='object' AND jsonb_typeof(val->'x')='number' AND jsonb_typeof(val->'y')='number'
    AND NOT EXISTS(SELECT 1 FROM jsonb_object_keys(val) k WHERE k NOT IN ('x','y','zone')) THEN
    valid:=(val->>'x')::numeric BETWEEN 0 AND 100 AND (val->>'y')::numeric BETWEEN 0 AND 100
     AND (val->'zone'='null'::jsonb OR jsonb_typeof(val->'zone')='string' AND EXISTS(
      SELECT 1 FROM jsonb_array_elements(zones) x WHERE x.value->>'id'=val->>'zone'));
   END IF;
  END IF;
 ELSIF f='order' AND typ='ranking' AND coalesce(mode,'') NOT IN ('sentence','letters') AND kind='move' THEN
  valid:=public.pp384_valid_index(p_intent->'item',n)
   AND (p_intent->'before'='null'::jsonb OR public.pp384_valid_index(p_intent->'before',n))
   AND NOT (p_intent ? 'exclusive');
  IF p_intent ? 'initial' THEN
   IF jsonb_typeof(p_intent->'initial') IS DISTINCT FROM 'array' THEN valid:=false;
   ELSE valid:=valid AND jsonb_array_length(p_intent->'initial')=n
    AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_intent->'initial') x WHERE NOT public.pp384_valid_index(x.value,n))
    AND (SELECT count(DISTINCT x.value) FROM jsonb_array_elements(p_intent->'initial') x)=n;
   END IF;
  END IF;
 END IF;
 IF valid IS DISTINCT FROM true THEN RAISE EXCEPTION 'Unsupported or invalid answer intent' USING ERRCODE='22023'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_validate_intent(jsonb,jsonb) FROM PUBLIC,anon,authenticated;

-- Match the existing platform-account restrictions even if the global
-- pre-request hook is replaced by reviewed per-RPC checks.
CREATE FUNCTION public.pp384_require_platform_access()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $pp384$
DECLARE mode text;
BEGIN
 IF auth.uid() IS NULL THEN RETURN; END IF;
 IF to_regprocedure('public.platform_enforce_reviewed_rpc(boolean)') IS NOT NULL THEN
  EXECUTE 'SELECT public.platform_enforce_reviewed_rpc(false)';
 ELSIF to_regprocedure('public.platform_teacher_access_mode()') IS NOT NULL THEN
  EXECUTE 'SELECT public.platform_teacher_access_mode()' INTO mode;
  IF mode IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'Teacher account restricted' USING ERRCODE='42501'; END IF;
 END IF;
END;
$pp384$;
REVOKE ALL ON FUNCTION public.pp384_require_platform_access() FROM PUBLIC,anon,authenticated;

-- Read authoritative revision and a short-lived credential bound to actor,
-- scope, writer and observed revision. Credentials are never stored in drafts.
CREATE FUNCTION public.pp384_read_transport(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,p_writer uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE progress jsonb; permit uuid; actor_role text:=CASE WHEN p_access_token IS NULL THEN 'teacher' ELSE 'student' END;
 rev bigint; active boolean; completed boolean; now_at timestamptz:=clock_timestamp();
BEGIN
 PERFORM public.pp384_require_platform_access();
 IF p_writer IS NULL OR NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,false)
 THEN RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.pp384_enabled_scopes WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id)
 THEN RAISE EXCEPTION 'Shared transport not enabled' USING ERRCODE='22023'; END IF;
 progress:=public.get_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token);
 rev:=(progress->>'revision')::bigint;
 SELECT s.status='active' AND s.material_snapshot_id=p_snapshot_id,s.status='completed' INTO active,completed FROM public.live_sessions s WHERE s.id=p_session_id;
 IF NOT coalesce(active,false) AND NOT coalesce(completed,false) THEN RAISE EXCEPTION 'Snapshot is no longer active; reopen lesson' USING ERRCODE='42501'; END IF;
 IF active THEN
  DELETE FROM public.pp384_live_permits WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id AND expires_at<=now_at;
  SELECT id INTO permit FROM public.pp384_live_permits WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id
   AND writer=p_writer AND actor=actor_role AND revision=rev AND expires_at>now_at+interval '3 seconds' ORDER BY expires_at DESC LIMIT 1;
  IF permit IS NULL AND (SELECT count(*) FROM public.pp384_live_permits WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id)<128 THEN
   INSERT INTO public.pp384_live_permits(session_id,snapshot_id,student_id,writer,actor,revision,expires_at)
    VALUES(p_session_id,p_snapshot_id,p_student_id,p_writer,actor_role,rev,now_at+interval '12 seconds') RETURNING id INTO permit;
  END IF;
 END IF;
 RETURN progress||jsonb_build_object('completed',coalesce(completed,false),'permit',permit);
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_read_transport(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pp384_send_transport(
 p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,
 p_writer uuid,p_sequence bigint,p_predecessor uuid,p_operation_id uuid,p_base bigint,p_intent jsonb,p_permit uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 actor_role text:=CASE WHEN p_access_token IS NULL THEN 'teacher' ELSE 'student' END;
 chain public.pp384_writer_chain%ROWTYPE; receipt public.pp384_answer_receipts%ROWTYPE;
 op jsonb; block jsonb; result jsonb; replay boolean:=true;
BEGIN
 PERFORM public.pp384_require_platform_access();
 -- Lock order shared with finish and the existing snapshot writer.
 PERFORM 1 FROM public.live_sessions WHERE id=p_session_id FOR SHARE;
 IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,true)
 THEN RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.pp384_enabled_scopes WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id)
 THEN RAISE EXCEPTION 'Shared transport not enabled' USING ERRCODE='22023'; END IF;
 IF p_writer IS NULL OR p_operation_id IS NULL OR p_sequence IS NULL OR p_sequence NOT BETWEEN 1 AND 1000000 OR p_base IS NULL OR p_base<0
 OR jsonb_typeof(p_intent) IS DISTINCT FROM 'object' OR octet_length(p_intent::text)>60000
 THEN RAISE EXCEPTION 'Invalid operation envelope' USING ERRCODE='22023'; END IF;
 SELECT b.value INTO block FROM public.live_material_snapshots m
 CROSS JOIN LATERAL jsonb_array_elements(public.pp384_effective_material(m.id,m.body)->'blocks') b(value)
 WHERE m.id=p_snapshot_id AND m.session_id=p_session_id AND b.value->>'id'=p_intent->>'block'
 AND coalesce(b.value->>'hiddenFromStudent','false')<>'true' AND coalesce(b.value->>'scope','lesson')<>'homework';
 IF block IS NULL THEN RAISE EXCEPTION 'Answer target unavailable' USING ERRCODE='22023'; END IF;
 IF p_intent->>'kind' IN ('navigate','pass') AND p_access_token IS NULL THEN RAISE EXCEPTION 'Student navigation only' USING ERRCODE='42501'; END IF;
 PERFORM public.pp384_validate_intent(block,p_intent);
 op:=p_intent||jsonb_build_object('base',p_base,'writer',p_writer,'sequence',p_sequence,'predecessor',p_predecessor);
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state)
 VALUES(p_session_id,p_snapshot_id,p_student_id,coalesce(public.previous_snapshot_state(p_session_id,p_snapshot_id,p_student_id),
 '{"answers":{},"position":null,"passed":[]}'::jsonb)) ON CONFLICT DO NOTHING;
 PERFORM 1 FROM public.live_snapshot_progress WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id FOR UPDATE;
 SELECT * INTO receipt FROM public.pp384_answer_receipts
 WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id AND operation_id=p_operation_id;
 IF NOT FOUND THEN
  SELECT * INTO chain FROM public.pp384_writer_chain WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id AND writer=p_writer;
  IF FOUND THEN
   IF chain.actor<>actor_role OR p_sequence<>chain.sequence+1 OR p_predecessor IS DISTINCT FROM chain.last_operation
   THEN RAISE EXCEPTION 'Invalid operation predecessor' USING ERRCODE='22023'; END IF;
  ELSIF p_sequence<>1 OR p_predecessor IS NOT NULL THEN
   RAISE EXCEPTION 'Missing operation predecessor' USING ERRCODE='22023';
  END IF;
  -- A missing/expired/mismatched permit never grants online overwrite rights.
  SELECT NOT EXISTS(SELECT 1 FROM public.pp384_live_permits p WHERE p.id=p_permit AND p.session_id=p_session_id
   AND p.snapshot_id=p_snapshot_id AND p.student_id=p_student_id AND p.writer=p_writer AND p.actor=actor_role
   AND p.revision=p_base AND p.expires_at>clock_timestamp()) INTO replay;
  -- Cap receipts without deleting them or allowing forgotten IDs to resurrect.
  IF (SELECT count(*) FROM public.pp384_answer_receipts WHERE session_id=p_session_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id)>=50000
  THEN RAISE EXCEPTION 'Shared answer journal capacity reached' USING ERRCODE='22023'; END IF;
 END IF;
 result:=public.pp384_apply_answer_op_internal(p_session_id,p_snapshot_id,p_student_id,p_access_token,p_operation_id,op,replay);
 IF NOT (result->>'duplicate')::boolean THEN
  INSERT INTO public.pp384_writer_chain VALUES(p_session_id,p_snapshot_id,p_student_id,p_writer,actor_role,p_sequence,p_operation_id)
  ON CONFLICT(session_id,snapshot_id,student_id,writer) DO UPDATE SET sequence=excluded.sequence,last_operation=excluded.last_operation;
 END IF;
 RETURN result||jsonb_build_object('operationId',p_operation_id,'outcome',result->>'status','completed',false,
  'permit',public.pp384_read_transport(p_session_id,p_snapshot_id,p_student_id,p_access_token,p_writer)->'permit');
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_send_transport(uuid,uuid,uuid,uuid,uuid,bigint,uuid,uuid,bigint,jsonb,uuid) FROM PUBLIC,anon,authenticated;
COMMIT;
