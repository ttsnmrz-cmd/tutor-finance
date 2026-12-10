-- Add planned-game events without replacing unrelated changes to the installed gateway.
-- Apply on an isolated staging database first; abort if the installed function differs
-- from the known allowlist/recipient anchors. Transaction is atomic.
BEGIN;
DO $patch$
DECLARE
 definition text;
 teacher_old text := $a$kind IN ('request-student-position','teacher-position','live-answer','reset-exercise','filler')$a$;
 teacher_new text := $a$kind IN ('request-student-position','teacher-position','live-answer','reset-exercise','filler','planned-game-state')$a$;
 student_old text := $a$kind IN ('student-position','live-answer','bingo-turn','memory-turn')$a$;
 student_new text := $a$kind IN ('student-position','live-answer','bingo-turn','memory-turn','planned-game-request','planned-game-turn')$a$;
 target_old text := $a$kind IN ('live-answer','reset-exercise') AND p_target IS NULL$a$;
 target_new text := $a$kind IN ('live-answer','reset-exercise','planned-game-state') AND p_target IS NULL$a$;
BEGIN
 SELECT pg_get_functiondef('public.platform_live_dispatch(uuid,uuid,text,jsonb,uuid)'::regprocedure) INTO STRICT definition;
 IF position(teacher_new in definition)>0 AND position(student_new in definition)>0 AND position(target_new in definition)>0 THEN
  RETURN;
 END IF;
 IF position(teacher_old in definition)=0 OR position(student_old in definition)=0 OR position(target_old in definition)=0 THEN
  RAISE EXCEPTION 'Unexpected platform_live_dispatch definition; review installed gateway before applying';
 END IF;
 definition:=replace(replace(replace(definition,teacher_old,teacher_new),student_old,student_new),target_old,target_new);
 EXECUTE definition;
END
$patch$;
COMMIT;
