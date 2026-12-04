-- Isolated experiment. Keep out of the release until the RPC compatibility matrix is complete.
BEGIN;
CREATE TEMP TABLE pp203_reviewed_rpc(name text,args text,digest text,PRIMARY KEY(name,args)) ON COMMIT DROP;
INSERT INTO pp203_reviewed_rpc VALUES
 ('acknowledge_snapshot_finish','p_session_id uuid, p_snapshot_id uuid, p_student_id uuid, p_revision bigint, p_access_token uuid','fe163d8c77fa7092f8d1ec314a35c0fe514fb71987e5f4aeeb3093e932478aec'),
 ('add_secure_student_vocabulary_word','p_access_token uuid, p_word text','28e77528a83ab3dea6168dc2d4771609d68cd6c61a1c50b970a6b0b8f652dd7f'),
 ('assign_homework','p_student_id uuid, p_plan_id uuid, p_section_id text, p_due_date date, p_instructions text','1e864214458b19270d3acfdaea5f4dcd95b7d7dedabf1b62a3f9dce7ca554eba'),
 ('assign_homework_selected','p_student_id uuid, p_plan_id uuid, p_section_id text, p_exercise_ids text[], p_instructions text','3cfd5172736b1fb97e97e7fc92fbbc88913445e5dffc8efb6ef839685d1b6dcc'),
 ('change_calendar_live_material','p_session_id uuid, p_material_plan_id uuid, p_material_version_id uuid','1a5aa3343c37dfb49f084a5c610b167928ea03ad41619218bdba0466afcf597a'),
 ('check_secure_student_homework','p_access_token uuid, p_assignment_id uuid, p_block_id text, p_answers jsonb','f3a4729ca8c44cd43de3b818f44838f510b53c9f752fe71590aa04d60df52ec2'),
 ('edit_homework_exercises','p_assignment_id uuid, p_add_ids text[], p_remove_ids text[]','7931fad75c7c63fbe9352ea4708c8f3fba667c58c42cf184d12547249b295e36'),
 ('finish_calendar_live_session','p_session_id uuid, p_snapshot_id uuid, p_revisions jsonb','87e54e16bc73e278544980f82e5220743afe9b0cdea8ea11eb3fd38d3e07034b'),
 ('get_assigned_homework_exercises','p_student_id uuid, p_plan_id uuid','6826e4284f369fa1cd9366bbeffa4a260a8f4a96fbd52199185cff7a5be07ffa'),
 ('get_live_exercise_progress','p_session_id uuid, p_student_id uuid','6e48ccbab5e967fae247d7093258a09c40f31ae0d9741a084a2564fb966c51f8'),
 ('get_platform_admin_dashboard','','bbdb40a94e0f59be1231f8e0a717a35b3465e109735f2c73f70cc0088cc10556'),
 ('get_public_calendar_notes','p_student_id uuid, p_calendar_lesson_id bigint','556c32d1a2a3885370706216cb6fa499587bf86f4d9e996f5b1ab25c1f18a82e'),
 ('get_public_student_cabinet','p_student_id uuid','b08f97b091b0bf1e64198e6990eb7b687798eb43edcd4985f1c8e8cbd1dbbfab'),
 ('get_public_student_homework','p_student_id uuid','2adbcaaa8e81953e92496334a0f999553f6f336b5daa0db18907c8ad42f2c5fd'),
 ('get_public_student_homework_material','p_student_id uuid, p_assignment_id uuid','b1866bb53abed719a01fc4ce58249aec874aac580591012f9421a861ab916a24'),
 ('get_public_student_lesson_material','p_student_id uuid, p_calendar_lesson_id bigint','8cd05a568f5f340f7e5b450c777e8c548e48216a34f02bfd69ecef0fdea7f757'),
 ('get_public_student_live_status','p_student_id uuid','1b29ffad91833b068619c816c6faf4239f0d9c189455f15d37d67af61e1676aa'),
 ('get_secure_calendar_notes','p_access_token uuid, p_calendar_lesson_id bigint','55e0b7ac604d310a0ec252346aaae76c91bddeb0ba98567dd0aad9ac9319d9e1'),
 ('get_secure_student_appearance','p_access_token uuid','600043be1f45842bd1d8d1d37830cc15844b96621fb75ff9ec7e896a07f74a18'),
 ('get_secure_student_cabinet','p_access_token uuid','aac6b390291953b78b07e0d4ae438fb24c20b7115076ce77801d5a6a2aead2c0'),
 ('get_secure_student_homework','p_access_token uuid','1a73f44f9138777bd38d875840ba3cdcf5246f541e25b61fd811e59a1a8ce28a'),
 ('get_secure_student_homework_material','p_access_token uuid, p_assignment_id uuid','fbe1e15c5f09de8bd0dca10920b52c969d4fc0c91f588f44cccd07b996941bce'),
 ('get_secure_student_homework_practice_material','p_access_token uuid, p_assignment_id uuid','2f3193e8046c15389c877873ac2c7f9e0bb440531a1fca2b31b33ae0b224f259'),
 ('get_secure_student_lesson_material','p_access_token uuid, p_calendar_lesson_id bigint','e188430f3fa76401d03e35da014ae30b41c85269cdc44b26be3684cbfb51e92f'),
 ('get_secure_student_live_status','p_access_token uuid','97dc72143b833543141c46d26b35b6ce60a3ec8c7a4ae18df77bf9098eb0dde3'),
 ('get_secure_student_notebook','p_access_token uuid','16b30450dad17ff492b144868255443cb50e6a51b17d659c055a4c132cbd09ec'),
 ('get_secure_student_vocabulary','p_access_token uuid','e60a6cfbc7b14f63db2675e53b6599f0ab32e8994c42f4afd9ada6bba1293dbb'),
 ('get_snapshot_finish_state','p_session_id uuid','50127bccfd8e1b10dab145ed7089601a14500e23c324922d1b051081a3d999a6'),
 ('get_snapshot_progress','p_session_id uuid, p_snapshot_id uuid, p_student_id uuid, p_access_token uuid','b4eb5ea405ba3e174a15db7abb4e223405f313f9c78abdb43ec08e20682f5ff5'),
 ('get_student_appearance','p_student_id uuid','1b2d3808d65909105f1be11814f00b4c1a6a445224481f13730af66f8622dafa'),
 ('get_student_exercise_progress','p_session_id uuid, p_student_id uuid, p_access_token uuid','1c746ee97e0f499815b881e80d1603a0ab791462ca2707cbce07bb30ba2a1632'),
 ('get_student_portal','p_student text, p_pin text','e80f8f85abba024215b467f260fd5ab966339f0c11e059c9442b561ffe78f714'),
 ('get_student_portal_by_token','p_access_token uuid','bcdd44b9993ed0045b1f4a9ef98756ab649e5f4555def196986636649af4d00f'),
 ('get_student_realtime_channel','p_session_id uuid, p_access_token uuid','b43c330362e77fa159f888a71399716c88ac363fb4a6e1d42031af3566e29c07'),
 ('get_teacher_calendar_session_notes','p_session_id uuid','5de60cb6979cd348da3901719cbaac1154acb4fb4cc660ea8e4f4c7fd52abad8'),
 ('get_teacher_live_snapshot','p_session_id uuid','a5512aa855c3f64e837a6055e9a0fed33f42a4f5540a360e4fb3ca870e41ce4c'),
 ('issue_student_portal_token','p_student_id uuid, p_rotate boolean','199a39ae50200cd2a73529d6981cfdc1c63832db3377efccbbf81221b23249ca'),
 ('manage_homework','p_assignment_id uuid, p_action text, p_instructions text','8d3cd3d2ab698067876186a48eeea004160fdbf541f093197b5f194295b10398'),
 ('open_calendar_live_session','p_calendar_lesson_id bigint, p_material_plan_id uuid, p_material_version_id uuid','9cc43967c1b267911eceac3a3f905412ced7be7617132566062c175250ca9e13'),
 ('reconcile_payment_operation','p_operation_id uuid','216bd3f6a32f62eee1134bec67b9b169f2d5042165aaca00e2e7ea392bcd547b'),
 ('record_teacher_activity','','c38e6774073ea4aa8c4fd2653a034e871c90ec30f2b53b82c31c04ba6588ee51'),
 ('review_homework','p_assignment_id uuid, p_feedback text, p_return boolean','56afb9316f983bc9bb52e144764e968b91f9c3ca9a0e0b097bc3a3b44c8a8f46'),
 ('save_calendar_session_notes','p_session_id uuid, p_plain text, p_html text','e9b62834b4cec832d2ff7a48794c8a8895460eba36b4b7b8ffc024c07e5afd52'),
 ('save_live_exercise_progress','p_session_id uuid, p_student_id uuid, p_answer_key text, p_answer_value jsonb','628bb470e17e52064a9a2647a756c2ae7d8be7a079a727dba34e0fcd5c142c3f'),
 ('save_public_student_homework','p_student_id uuid, p_assignment_id uuid, p_answers jsonb, p_submit boolean','0fc3666c8b5a54dd89abd09ea2a5c9b7396d5b198e43841e88025b5ff35eb915'),
 ('save_secure_student_appearance','p_access_token uuid, p_theme text, p_wallpaper text, p_language text, p_initialize boolean','d1759753148b94cec9f38e0280581db740e3c88491ae50b3dda3c5dfadd356b3'),
 ('save_secure_student_homework','p_access_token uuid, p_assignment_id uuid, p_answers jsonb, p_submit boolean','1bcee59fb31098f6e980b9d9361d9b53816b61585b49e3b46f67ee221d906dbe'),
 ('save_secure_student_notebook_entry','p_access_token uuid, p_entry_date date, p_content_html text, p_expected_revision bigint','c30d0fbc575631c19d23783974a59c417b59fac83b50abb6c35bc9cf21fd709c'),
 ('save_secure_student_vocabulary','p_access_token uuid, p_words jsonb, p_expected_revision bigint','1c6d84013476eb801de874deb057d3ccfc1fa75b287dd227b89d1ef4255ba3b3'),
 ('save_snapshot_progress','p_session_id uuid, p_snapshot_id uuid, p_student_id uuid, p_revision bigint, p_state jsonb, p_access_token uuid','89126c6e9954d2f4437bf5c074949c43d578f227fe77a71db49176ecfbb34b32'),
 ('save_student_appearance','p_student_id uuid, p_theme text, p_wallpaper text, p_language text, p_initialize boolean','04ac1091bdcaf5e3c625bbfbc380990069d5d147551a34a24cd9690b1bc2654b'),
 ('save_student_exercise_progress','p_session_id uuid, p_student_id uuid, p_access_token uuid, p_answer_key text, p_answer_value jsonb','ea2449bf54ba801ded03259c6500863c9f3ba5893abfb8a747956f270f94b12e'),
 ('send_student_realtime_event','p_session_id uuid, p_access_token uuid, p_payload jsonb','37c86061e9d254a58fa4d6ac74fe84542e85250b6e77ef15cf1b7da267c00906'),
 ('send_teacher_realtime_event','p_session_id uuid, p_payload jsonb','a782c3940adbdef63107de55ec73caeca4f603726ce08f67a47b053740794306'),
 ('send_teacher_realtime_event_to_student','p_session_id uuid, p_student_id uuid, p_payload jsonb','60fe420ae23b042c7b0e22e87fc4c8024edcf038715360c1c7859689c25d62ad'),
 ('start_calendar_live_session','p_session_id uuid','3bd96d00691e088b75d2dd48d5cea09f1624e9910b098007378c8d39bc7029ea')
;

CREATE OR REPLACE FUNCTION public.platform_enforce_reviewed_rpc(p_paused_read_allowed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE mode text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'authenticated' THEN RETURN; END IF;
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 mode:=public.platform_teacher_access_mode();
 IF mode='blocked' OR (mode='paused' AND NOT p_paused_read_allowed) THEN
  RAISE EXCEPTION 'Teacher account restricted' USING ERRCODE='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.platform_enforce_reviewed_rpc(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.platform_enforce_reviewed_rpc(boolean) TO postgres;

DO $$
DECLARE item record; segments text[]; body text; guard text;
BEGIN
 -- No definer views or unprotected relations reachable by the teacher role.
 IF EXISTS(
  SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace
  AND c.relkind IN ('r','p','v','m','f')
  AND (has_table_privilege('authenticated',c.oid,'select') OR has_table_privilege('authenticated',c.oid,'insert')
       OR has_table_privilege('authenticated',c.oid,'update') OR has_table_privilege('authenticated',c.oid,'delete'))
  AND NOT c.relrowsecurity AND NOT coalesce(c.reloptions@>ARRAY['security_invoker=true'],false)
 ) THEN RAISE EXCEPTION 'A teacher-accessible relation lacks RLS or invoker rights'; END IF;

 IF EXISTS(
  SELECT 1 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prosecdef AND p.prokind='f'
  AND p.prorettype NOT IN ('trigger'::regtype,'event_trigger'::regtype)
  AND has_function_privilege('authenticated',p.oid,'execute')
  AND p.proname NOT IN (
   'can_access_teacher_realtime','can_receive_student_realtime',
   'get_platform_access_state','get_platform_admin_dashboard_v2','platform_admin_is_admin',
   'platform_admin_teacher_history','platform_admin_update_teacher','platform_guard_data_api',
   'platform_teacher_access_mode','platform_live_can_receive','platform_live_topic','platform_live_dispatch','platform_live_receive'
  )
  AND NOT EXISTS(SELECT 1 FROM pp203_reviewed_rpc r WHERE r.name=p.proname AND r.args=pg_get_function_identity_arguments(p.oid))
 ) THEN RAISE EXCEPTION 'An executable privileged RPC is missing from the reviewed scope'; END IF;

 FOR item IN
  SELECT r.name,r.digest,p.oid,l.lanname,pg_get_functiondef(p.oid) AS definition,
   pg_get_userbyid(p.proowner) AS owner,p.provolatile
  FROM pp203_reviewed_rpc r
  LEFT JOIN pg_proc p ON p.pronamespace='public'::regnamespace AND p.proname=r.name
   AND pg_get_function_identity_arguments(p.oid)=r.args
  LEFT JOIN pg_language l ON l.oid=p.prolang
 LOOP
  IF item.definition IS NULL OR item.digest<>encode(sha256(convert_to(replace(item.definition,chr(13),''),'UTF8')),'hex')
   OR item.owner NOT IN (current_user,'postgres') OR item.provolatile='i'
  THEN RAISE EXCEPTION 'Reviewed RPC definition or owner drift: %',item.name; END IF;
  segments:=string_to_array(item.definition,'$function$');
  IF cardinality(segments)<>3 THEN RAISE EXCEPTION 'Unexpected definition format: %',item.name; END IF;
  guard:=format('public.platform_enforce_reviewed_rpc(%L::boolean)',item.name='record_teacher_activity');
  body:=segments[2];
  CASE item.lanname
   WHEN 'sql' THEN body:='SELECT '||guard||';'||chr(10)||body;
   WHEN 'plpgsql' THEN
    -- Wrap the entire old body so its exception handler cannot swallow denial.
    IF body~'#[[:space:]]*variable_conflict' THEN RAISE EXCEPTION 'RPC directive needs manual review: %',item.name; END IF;
    body:='BEGIN PERFORM '||guard||';'||chr(10)||body||CASE WHEN rtrim(body,E'\r\n\t ')~';$' THEN '' ELSE ';' END||chr(10)||'END;';
   ELSE RAISE EXCEPTION 'Unsupported privileged RPC language: %',item.lanname;
  END CASE;
  EXECUTE segments[1]||'$function$'||body||'$function$'||segments[3];
 END LOOP;
END $$;

ALTER ROLE authenticator RESET pgrst.db_pre_request;
NOTIFY pgrst,'reload config';
NOTIFY pgrst,'reload schema';
COMMIT;
