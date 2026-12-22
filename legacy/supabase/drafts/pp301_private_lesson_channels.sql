CREATE OR REPLACE FUNCTION public.platform_live_can_receive(p_topic text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT EXISTS(
  SELECT 1 FROM public.platform_live_topics t JOIN public.live_sessions ls ON ls.id=t.session_id AND ls.status='active'
  WHERE p_topic IN ('platform-v1:'||t.channel_id::text||':lesson-navigation','platform-v1:'||t.channel_id::text||':finish-sync','platform-v1:'||t.channel_id::text||':pointer-sync') AND
   ((t.student_id IS NULL AND ls.teacher_id=auth.uid() AND public.platform_teacher_access_mode()='active')
   OR (t.student_id IS NOT NULL
    AND auth.jwt()->>'pp_session'=ls.id::text
    AND auth.jwt()->>'pp_topic'=('platform-v1:'||t.channel_id::text)
    AND EXISTS(
    SELECT 1 FROM public.live_session_participants lp JOIN public.students st ON st.id=lp.student_id
    JOIN public.student_portal_access a ON a.student_id=st.id AND a.teacher_id=st.teacher_id AND a.access_token=t.portal_token
    WHERE lp.session_id=t.session_id AND st.id=t.student_id AND st.teacher_id=ls.teacher_id AND NOT st.archived
   )))
 )
$$;
