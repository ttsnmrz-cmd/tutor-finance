# Platform Administration RPC inventory

Baseline: 2 December 2026 verified database catalog, restored public schema. No live database connection. Effective authenticated execution verified before the isolated no-hook experiment. Teacher requests are authenticated. Student links ordinarily use the anon transport and prove authorization inside RPCs using an access token; the legacy UUID and PIN routes use different capabilities. An EXECUTE grant is not evidence that the underlying function authorizes the operation.

The 56 Guard entries are pinned by signature and SHA-256 in the opt-in experiment. The two Realtime RLS predicates remain guarded by their topic and table policies. Internal and trigger functions are classified separately. Legacy public student UUID/PIN routes still require a dedicated compatibility and capability review before release.

| Function signature | Path | Authenticated grant | Anon grant | Uses auth.uid | Token parameter | Experiment |
| --- | --- | --- | --- | --- | --- | --- |
| `access_snapshot_progress(p_session_id uuid, p_snapshot_id uuid, p_student_id uuid, p_access_token uuid, p_write boolean)` | Internal/service | False | False | True | True | Unchanged |
| `acknowledge_snapshot_finish(p_session_id uuid, p_snapshot_id uuid, p_student_id uuid, p_revision bigint, p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `add_secure_student_vocabulary_word(p_access_token uuid, p_word text)` | Student or shared lesson path | True | True | False | True | Guard |
| `assign_homework(p_student_id uuid, p_plan_id uuid, p_section_id text, p_due_date date, p_instructions text)` | Teacher / platform API | True | False | True | False | Guard |
| `assign_homework_selected(p_student_id uuid, p_plan_id uuid, p_section_id text, p_exercise_ids text[], p_instructions text)` | Teacher / platform API | True | False | True | False | Guard |
| `assign_teacher_material_number()` | Trigger | False | False | False | False | Unchanged |
| `can_access_live_progress(p_session_id uuid, p_student_id uuid)` | Internal/service | False | False | True | False | Unchanged |
| `can_access_student_progress(p_session_id uuid, p_student_id uuid, p_access_token uuid)` | Internal/service | False | False | False | True | Unchanged |
| `can_access_teacher_realtime(p_topic text)` | Realtime RLS predicate | True | False | True | False | Unchanged |
| `can_receive_student_realtime(p_topic text)` | Realtime RLS predicate | True | True | False | False | Unchanged |
| `capture_live_material_snapshot(p_session_id uuid, p_plan_id uuid, p_version_id uuid)` | Internal/service | False | False | True | False | Unchanged |
| `capture_platform_registration()` | Trigger | True | True | False | False | Unchanged |
| `change_calendar_live_material(p_session_id uuid, p_material_plan_id uuid, p_material_version_id uuid)` | Teacher / platform API | True | False | True | False | Guard |
| `check_live_realtime_rate(p_session_id uuid, p_actor_id uuid, p_actor_role text)` | Internal/service | False | False | False | False | Unchanged |
| `check_secure_student_homework(p_access_token uuid, p_assignment_id uuid, p_block_id text, p_answers jsonb)` | Student or shared lesson path | True | True | False | True | Guard |
| `edit_homework_exercises(p_assignment_id uuid, p_add_ids text[], p_remove_ids text[])` | Teacher / platform API | True | False | True | False | Guard |
| `enforce_payment_operation()` | Trigger | False | False | False | False | Unchanged |
| `enforce_teacher_student_limit()` | Trigger | True | True | False | False | Unchanged |
| `finish_calendar_live_session(p_session_id uuid, p_snapshot_id uuid, p_revisions jsonb)` | Teacher / platform API | True | False | True | False | Guard |
| `get_assigned_homework_exercises(p_student_id uuid, p_plan_id uuid)` | Teacher / platform API | True | False | True | False | Guard |
| `get_live_exercise_progress(p_session_id uuid, p_student_id uuid)` | Teacher / platform API | True | False | False | False | Guard |
| `get_platform_admin_dashboard()` | Teacher / platform API | True | False | True | False | Guard |
| `get_public_calendar_notes(p_student_id uuid, p_calendar_lesson_id bigint)` | Student or shared lesson path | True | True | False | False | Guard |
| `get_public_student_cabinet(p_student_id uuid)` | Student or shared lesson path | True | True | False | False | Guard |
| `get_public_student_homework(p_student_id uuid)` | Student or shared lesson path | True | True | False | False | Guard |
| `get_public_student_homework_material(p_student_id uuid, p_assignment_id uuid)` | Student or shared lesson path | True | True | False | False | Guard |
| `get_public_student_lesson_material(p_student_id uuid, p_calendar_lesson_id bigint)` | Student or shared lesson path | True | True | False | False | Guard |
| `get_public_student_live_status(p_student_id uuid)` | Student or shared lesson path | True | True | False | False | Guard |
| `get_secure_calendar_notes(p_access_token uuid, p_calendar_lesson_id bigint)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_secure_student_appearance(p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_secure_student_cabinet(p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_secure_student_homework(p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_secure_student_homework_material(p_access_token uuid, p_assignment_id uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_secure_student_homework_practice_material(p_access_token uuid, p_assignment_id uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_secure_student_lesson_material(p_access_token uuid, p_calendar_lesson_id bigint)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_secure_student_live_status(p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_secure_student_notebook(p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_secure_student_vocabulary(p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_snapshot_finish_state(p_session_id uuid)` | Teacher / platform API | True | False | True | False | Guard |
| `get_snapshot_progress(p_session_id uuid, p_snapshot_id uuid, p_student_id uuid, p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_student_appearance(p_student_id uuid)` | Student or shared lesson path | True | True | False | False | Guard |
| `get_student_exercise_progress(p_session_id uuid, p_student_id uuid, p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_student_notebook(p_student_id uuid)` | Internal/service | False | False | False | False | Unchanged |
| `get_student_portal(p_student text, p_pin text)` | Student or shared lesson path | True | True | False | False | Guard |
| `get_student_portal_by_token(p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_student_realtime_channel(p_session_id uuid, p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `get_teacher_calendar_session_notes(p_session_id uuid)` | Teacher/notes path | True | True | True | False | Guard |
| `get_teacher_live_snapshot(p_session_id uuid)` | Teacher/notes path | True | False | True | False | Guard |
| `issue_student_portal_token(p_student_id uuid, p_rotate boolean)` | Teacher / platform API | True | False | True | False | Guard |
| `manage_homework(p_assignment_id uuid, p_action text, p_instructions text)` | Teacher / platform API | True | False | True | False | Guard |
| `notebook_token_student(p_access_token uuid)` | Internal/service | False | False | False | True | Unchanged |
| `open_calendar_live_session(p_calendar_lesson_id bigint, p_material_plan_id uuid, p_material_version_id uuid)` | Teacher / platform API | True | False | True | False | Guard |
| `previous_snapshot_state(p_session_id uuid, p_snapshot_id uuid, p_student_id uuid)` | Internal/service | False | False | False | False | Unchanged |
| `reconcile_payment_operation(p_operation_id uuid)` | Teacher / platform API | True | False | True | False | Guard |
| `record_teacher_activity()` | Teacher / platform API | True | False | True | False | Guard |
| `remember_payment_operation()` | Trigger | False | False | False | False | Unchanged |
| `resolve_student_portal_token(p_access_token uuid)` | Internal/service | False | False | False | True | Unchanged |
| `review_homework(p_assignment_id uuid, p_feedback text, p_return boolean)` | Teacher / platform API | True | False | True | False | Guard |
| `revoke_inactive_session_realtime()` | Trigger | False | False | False | False | Unchanged |
| `revoke_inactive_student_realtime()` | Trigger | False | False | False | False | Unchanged |
| `revoke_student_realtime_channels()` | Trigger | False | False | False | False | Unchanged |
| `save_calendar_session_notes(p_session_id uuid, p_plain text, p_html text)` | Teacher/notes path | True | True | True | False | Guard |
| `save_live_exercise_progress(p_session_id uuid, p_student_id uuid, p_answer_key text, p_answer_value jsonb)` | Teacher / platform API | True | False | True | False | Guard |
| `save_public_student_homework(p_student_id uuid, p_assignment_id uuid, p_answers jsonb, p_submit boolean)` | Student or shared lesson path | True | True | False | False | Guard |
| `save_secure_student_appearance(p_access_token uuid, p_theme text, p_wallpaper text, p_language text, p_initialize boolean)` | Student or shared lesson path | True | True | False | True | Guard |
| `save_secure_student_homework(p_access_token uuid, p_assignment_id uuid, p_answers jsonb, p_submit boolean)` | Student or shared lesson path | True | True | False | True | Guard |
| `save_secure_student_notebook_entry(p_access_token uuid, p_entry_date date, p_content_html text, p_expected_revision bigint)` | Student or shared lesson path | True | True | False | True | Guard |
| `save_secure_student_vocabulary(p_access_token uuid, p_words jsonb, p_expected_revision bigint)` | Student or shared lesson path | True | True | False | True | Guard |
| `save_snapshot_progress(p_session_id uuid, p_snapshot_id uuid, p_student_id uuid, p_revision bigint, p_state jsonb, p_access_token uuid)` | Student or shared lesson path | True | True | False | True | Guard |
| `save_student_appearance(p_student_id uuid, p_theme text, p_wallpaper text, p_language text, p_initialize boolean)` | Student or shared lesson path | True | True | False | False | Guard |
| `save_student_exercise_progress(p_session_id uuid, p_student_id uuid, p_access_token uuid, p_answer_key text, p_answer_value jsonb)` | Student or shared lesson path | True | True | False | True | Guard |
| `save_student_notebook_entry(p_student_id uuid, p_entry_date date, p_content_html text, p_expected_revision bigint)` | Internal/service | False | False | False | False | Unchanged |
| `send_student_realtime_event(p_session_id uuid, p_access_token uuid, p_payload jsonb)` | Student or shared lesson path | True | True | False | True | Guard |
| `send_teacher_realtime_event(p_session_id uuid, p_payload jsonb)` | Teacher/notes path | True | False | True | False | Guard |
| `send_teacher_realtime_event_to_student(p_session_id uuid, p_student_id uuid, p_payload jsonb)` | Teacher/notes path | True | False | True | False | Guard |
| `start_calendar_live_session(p_session_id uuid)` | Teacher / platform API | True | False | True | False | Guard |
| `validate_live_realtime_event(p_session_id uuid, p_actor_id uuid, p_actor_role text, p_payload jsonb)` | Internal/service | False | False | False | False | Unchanged |
