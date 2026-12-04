-- Draft only. Verify foreign keys, RLS and concurrent live-session creation on staging.
-- Preview is a scoped definer so hidden financial history cannot evade the exclusion.
-- Apply remains invoker; no new table grants. Both require an active teacher.
BEGIN;
CREATE FUNCTION public.preview_future_student_schedule(
 p_student_id uuid,p_weekdays integer[],p_include_legacy boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_name text; v_unique boolean; v_rows jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.platform_teacher_access_mode() IS DISTINCT FROM 'active' THEN
  RAISE EXCEPTION 'Teacher account unavailable' USING ERRCODE='42501';
 END IF;
 IF p_weekdays IS NULL OR cardinality(p_weekdays)=0 OR
    EXISTS(SELECT 1 FROM unnest(p_weekdays) d WHERE d IS NULL OR d NOT BETWEEN 0 AND 6) THEN
  RAISE EXCEPTION 'Invalid selection' USING ERRCODE='22023';
 END IF;
 SELECT s.name INTO v_name FROM public.students s
 WHERE s.id=p_student_id AND s.teacher_id=auth.uid() AND s.archived IS NOT TRUE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Student unavailable' USING ERRCODE='42501'; END IF;
 SELECT count(*)=1 INTO v_unique FROM public.students s
 WHERE s.teacher_id=auth.uid() AND s.name=v_name;
 IF p_include_legacy AND NOT v_unique THEN
  RAISE EXCEPTION 'Legacy identity is ambiguous' USING ERRCODE='PT409';
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'id',l.id::text,'date',l.date,'time',l.time,'timezone',coalesce(nullif(l.timezone,''),'Europe/Minsk'),
  'duration',l.duration,'price',l.price,'legacy',l.student_id IS NULL,
  'revision',md5(to_jsonb(l)::text)
 ) ORDER BY l.date,l.time,l.id),'[]'::jsonb) INTO v_rows
 FROM public.lessons l
 WHERE l.teacher_id=auth.uid() AND l.group_id IS NULL AND l.status='pending'
   AND (l.student_id=p_student_id OR (p_include_legacy AND v_unique AND l.student_id IS NULL AND l.student=v_name))
   AND extract(dow FROM l.date)::integer=ANY(p_weekdays)
   AND CASE WHEN l.time ~ '^([01][0-9]|2[0-3])[:.][0-5][0-9]$'
       AND EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names z WHERE z.name=coalesce(nullif(l.timezone,''),'Europe/Minsk'))
     THEN (l.date+replace(l.time,'.',':')::time) AT TIME ZONE coalesce(nullif(l.timezone,''),'Europe/Minsk') > clock_timestamp()
     ELSE false END
   AND NOT EXISTS(SELECT 1 FROM public.live_sessions s WHERE s.calendar_lesson_id=l.id)
   AND NOT EXISTS(SELECT 1 FROM public.calendar_live_notes n WHERE n.lesson_id=l.id)
   AND NOT EXISTS(SELECT 1 FROM public.lesson_members m WHERE m.lesson_id=l.id)
   AND NOT EXISTS(SELECT 1 FROM public.telegram_balance_processed_events e WHERE e.lesson_id=l.id)
   AND NOT EXISTS(SELECT 1 FROM public.telegram_balance_notifications n WHERE n.lesson_id=l.id)
   AND NOT EXISTS(SELECT 1 FROM public.telegram_teacher_lesson_debt_reminders r WHERE r.lesson_id=l.id);
 RETURN v_rows;
END;
$$;
REVOKE ALL ON FUNCTION public.preview_future_student_schedule(uuid,integer[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.preview_future_student_schedule(uuid,integer[],boolean) TO authenticated;

CREATE FUNCTION public.apply_future_student_schedule(
 p_student_id uuid,p_weekdays integer[],p_include_legacy boolean,p_expected jsonb,p_action text,p_patch jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_rows jsonb; v_ids bigint[]; v_count integer; v_name text; v_time text; v_duration integer; v_price numeric; v_comment text;
BEGIN
 IF auth.uid() IS NULL OR public.platform_teacher_access_mode() IS DISTINCT FROM 'active' THEN
  RAISE EXCEPTION 'Teacher account unavailable' USING ERRCODE='42501';
 END IF;
 IF p_action NOT IN ('delete','update') OR p_action IS NULL OR
    p_expected IS NULL OR jsonb_typeof(p_expected)<>'array' THEN
  RAISE EXCEPTION 'Invalid selection' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_expected) NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Invalid selection size' USING ERRCODE='22023';
 END IF;
 SELECT s.name INTO v_name FROM public.students s WHERE s.id=p_student_id AND s.teacher_id=auth.uid() AND s.archived IS NOT TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Student unavailable' USING ERRCODE='42501'; END IF;
 SELECT array_agg((r->>'id')::bigint) INTO v_ids FROM jsonb_array_elements(p_expected) r;
 -- A live-session/notes FK must take a conflicting lock on the calendar row.
 -- Release requires verifying these actual production constraints and write paths.
 PERFORM l.id FROM public.lessons l WHERE l.teacher_id=auth.uid() AND l.id=ANY(v_ids) ORDER BY l.id FOR UPDATE;
 v_rows:=public.preview_future_student_schedule(p_student_id,p_weekdays,p_include_legacy);
 IF v_rows IS DISTINCT FROM p_expected THEN
  RAISE EXCEPTION 'Schedule changed; review again' USING ERRCODE='PT409';
 END IF;
 IF p_action='delete' THEN
  DELETE FROM public.lessons l WHERE l.teacher_id=auth.uid() AND l.id=ANY(v_ids);
 ELSE
  IF p_patch IS NULL OR jsonb_typeof(p_patch)<>'object' OR NOT (p_patch ?& ARRAY['time','duration','price','comment']) OR
     EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) k WHERE k NOT IN ('time','duration','price','comment')) THEN
   RAISE EXCEPTION 'Invalid changes' USING ERRCODE='22023';
  END IF;
  v_time:=p_patch->>'time'; v_duration:=(p_patch->>'duration')::integer; v_price:=(p_patch->>'price')::numeric; v_comment:=p_patch->>'comment';
  IF v_time IS NULL OR v_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR
     v_duration IS NULL OR v_duration NOT BETWEEN 1 AND 1440 OR v_price IS NULL OR v_price NOT BETWEEN 0 AND 1000000 OR
     length(coalesce(v_comment,''))>10000 THEN
   RAISE EXCEPTION 'Invalid changes' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=ANY(v_ids) AND l.teacher_id=auth.uid()
    AND (l.date+v_time::time) AT TIME ZONE coalesce(nullif(l.timezone,''),'Europe/Minsk') <= clock_timestamp()) THEN
   RAISE EXCEPTION 'New time is not in the future' USING ERRCODE='PT409';
  END IF;
  UPDATE public.lessons l SET student_id=p_student_id,student=v_name,time=v_time,duration=v_duration,price=v_price,comment=v_comment
  WHERE l.teacher_id=auth.uid() AND l.id=ANY(v_ids);
 END IF;
 GET DIAGNOSTICS v_count=ROW_COUNT;
 IF v_count<>jsonb_array_length(p_expected) THEN RAISE EXCEPTION 'Schedule changed; review again' USING ERRCODE='PT409'; END IF;
 RETURN jsonb_build_object('count',v_count,'rows',v_rows);
END;
$$;
REVOKE ALL ON FUNCTION public.apply_future_student_schedule(uuid,integer[],boolean,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_future_student_schedule(uuid,integer[],boolean,jsonb,text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
