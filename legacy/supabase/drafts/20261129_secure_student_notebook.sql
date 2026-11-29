-- Review and test in an isolated Supabase before applying. Phase 1 installs locked RPCs.
BEGIN;
ALTER TABLE public.student_notebook_entries ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.student_notebook_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_notebook_entries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_student_notebook(uuid),
 public.save_student_notebook_entry(uuid,date,text,bigint) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.notebook_token_student(p_access_token uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE student uuid;
BEGIN
 SELECT s.id INTO STRICT student
 FROM public.student_portal_access a
 JOIN public.students s ON s.id=a.student_id AND s.teacher_id=a.teacher_id
 WHERE a.access_token=p_access_token AND NOT s.archived
 FOR SHARE OF a,s;
 RETURN student;
EXCEPTION WHEN NO_DATA_FOUND OR TOO_MANY_ROWS THEN
 RAISE EXCEPTION 'Notebook unavailable' USING ERRCODE='42501';
END;
$$;
REVOKE ALL ON FUNCTION public.notebook_token_student(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_secure_student_notebook(p_access_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE student uuid:=public.notebook_token_student(p_access_token);
BEGIN
 RETURN (
  SELECT jsonb_build_object(
   'today',(now() AT TIME ZONE coalesce(t.name,'UTC'))::date,
   'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('entry_date',n.entry_date,
    'content_html',CASE WHEN n.deleted_at IS NULL THEN n.content_html END,
    'revision',n.revision) ORDER BY n.entry_date DESC)
    FROM public.student_notebook_entries n WHERE n.student_id=student),'[]'::jsonb))
  FROM public.students s LEFT JOIN pg_catalog.pg_timezone_names t ON t.name=s.timezone WHERE s.id=student
 );
END;
$$;

CREATE FUNCTION public.save_secure_student_notebook_entry(
 p_access_token uuid,p_entry_date date,p_content_html text,p_expected_revision bigint
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE student uuid:=public.notebook_token_student(p_access_token); today date; next_revision bigint;
BEGIN
 SELECT (now() AT TIME ZONE coalesce(t.name,'UTC'))::date INTO today
 FROM public.students s LEFT JOIN pg_catalog.pg_timezone_names t ON t.name=s.timezone WHERE s.id=student;
 IF p_entry_date IS NULL OR NOT isfinite(p_entry_date) OR p_entry_date>today
 OR p_expected_revision IS NULL OR p_expected_revision<0
 OR octet_length(p_content_html)>262144 THEN
  RAISE EXCEPTION 'Invalid notebook entry' USING ERRCODE='22023';
 END IF;
 IF p_expected_revision=0 THEN
  IF p_entry_date<>today OR p_content_html IS NULL THEN
   RAISE EXCEPTION 'Only today can be created' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.student_notebook_entries(student_id,entry_date,content_html)
  VALUES(student,p_entry_date,p_content_html) ON CONFLICT DO NOTHING
  RETURNING revision INTO next_revision;
 ELSE
  UPDATE public.student_notebook_entries
  SET content_html=coalesce(p_content_html,''), revision=revision+1, updated_at=now(),
      deleted_at=CASE WHEN p_content_html IS NULL THEN now() ELSE NULL END
  WHERE student_id=student AND entry_date=p_entry_date AND revision=p_expected_revision
  RETURNING revision INTO next_revision;
 END IF;
 IF next_revision IS NULL THEN RAISE EXCEPTION 'Notebook revision conflict' USING ERRCODE='PT409'; END IF;
 RETURN next_revision;
END;
$$;
REVOKE ALL ON FUNCTION public.get_secure_student_notebook(uuid),
 public.save_secure_student_notebook_entry(uuid,date,text,bigint) FROM PUBLIC, anon, authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
