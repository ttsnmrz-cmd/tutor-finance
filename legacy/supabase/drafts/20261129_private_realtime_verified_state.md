# Private Realtime — verified database state, 2026-11-29

Manual SQL applied in production; frontend cutover pending. This is an audit record, not an executable migration.

Verified: both live_realtime_channels and live_realtime_rate_limits have RLS enabled and no effective anon/authenticated table privileges (28 checks). Only realtime.messages policies are pp_student_realtime_receive (SELECT anon/authenticated, broadcast, can_receive_student_realtime(realtime.topic())) and pp_teacher_realtime_receive (SELECT authenticated, broadcast, can_access_teacher_realtime(realtime.topic())). No INSERT policy.

All 11 Realtime functions are SECURITY DEFINER with empty search_path. Client EXECUTE: can_access_teacher_realtime authenticated only; can_receive_student_realtime, get_student_realtime_channel, send_student_realtime_event both roles; send_teacher_realtime_event and send_teacher_realtime_event_to_student authenticated only. Internal check_live_realtime_rate, validate_live_realtime_event and three revoke trigger functions inaccessible to both roles. resolve_student_portal_token likewise inaccessible.

Student events: live-answer, student-position, bingo-turn, memory-turn. Teacher events: teacher-position, live-answer, reset-exercise, filler. General teacher broadcast only teacher-position and filler. Addressed RPC required for individual answers/reset. Both sending directions call validator; 32768 byte payload, answer key 1–512 chars, fixed one-second rate windows 20 student / 30 teacher. Student topics random UUID capability; teacher topic classroom-private:<session id>.

Release blockers: capture executable schema migration from actual database definitions, verify triggers and concurrency (token rotation vs channel issuance, session ownership changes vs cached teacher subscriptions), validate all event schemas against frontend, group isolation, actual anon/authenticated negative tests, public/private isolation, reconnect and delivery tests. No production frontend switch until resolved. Old public transport remains active. No claim of complete security.
