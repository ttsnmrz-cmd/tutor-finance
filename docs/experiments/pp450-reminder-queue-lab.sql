-- #450: disposable staging experiment. Uses synthetic fixtures only. No HTTP, cron, or production tables.
BEGIN;
CREATE SCHEMA pp450_lab;
REVOKE ALL ON SCHEMA pp450_lab FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE pp450_lab.lesson(id integer PRIMARY KEY, starts timestamptz NOT NULL, pending boolean NOT NULL, revision integer NOT NULL DEFAULT 1);
CREATE TABLE pp450_lab.recipient(id integer PRIMARY KEY, is_teacher boolean NOT NULL, wants_hour boolean NOT NULL, wants_ten boolean NOT NULL);
CREATE TABLE pp450_lab.work(
 lesson integer REFERENCES pp450_lab.lesson ON DELETE CASCADE,
 kind integer CHECK(kind IN(10,60)), revision integer NOT NULL,
 due timestamptz NOT NULL, expires timestamptz NOT NULL,
 fence bigint NOT NULL DEFAULT 0, lease_until timestamptz, done boolean NOT NULL DEFAULT false,
 PRIMARY KEY(lesson,kind)
);
CREATE TABLE pp450_lab.delivery(
 lesson integer, kind integer, recipient integer REFERENCES pp450_lab.recipient,
 fence bigint NOT NULL, send_until timestamptz NOT NULL, state text CHECK(state IN ('sending','confirmed','retry','uncertain')),
 PRIMARY KEY(lesson,kind,recipient)
);

CREATE FUNCTION pp450_lab.version_lesson() RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $$ BEGIN NEW.revision:=OLD.revision+1; RETURN NEW; END $$;
CREATE TRIGGER version_lesson BEFORE UPDATE OF starts,pending ON pp450_lab.lesson
 FOR EACH ROW WHEN ((OLD.starts,OLD.pending) IS DISTINCT FROM (NEW.starts,NEW.pending))
 EXECUTE FUNCTION pp450_lab.version_lesson();
CREATE FUNCTION pp450_lab.write_work() RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $$ BEGIN
 IF NEW.pending THEN
  INSERT INTO pp450_lab.work AS w(lesson,kind,revision,due,expires)
  SELECT NEW.id,k,NEW.revision,NEW.starts-make_interval(mins=>k),
         NEW.starts-make_interval(mins=>CASE k WHEN 60 THEN 10 ELSE 0 END)
  FROM (VALUES(60),(10)) kinds(k)
  ON CONFLICT(lesson,kind) DO UPDATE SET revision=excluded.revision,due=excluded.due,
   expires=excluded.expires,lease_until=NULL,done=false,fence=w.fence+1;
 ELSE
  UPDATE pp450_lab.work SET revision=NEW.revision,done=true,lease_until=NULL,fence=fence+1 WHERE lesson=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER write_work AFTER INSERT ON pp450_lab.lesson
 FOR EACH ROW EXECUTE FUNCTION pp450_lab.write_work();
CREATE TRIGGER write_changed_schedule AFTER UPDATE OF starts,pending ON pp450_lab.lesson
 FOR EACH ROW WHEN ((OLD.starts,OLD.pending) IS DISTINCT FROM (NEW.starts,NEW.pending))
 EXECUTE FUNCTION pp450_lab.write_work();

CREATE FUNCTION pp450_lab.has_ready(t timestamptz) RETURNS boolean LANGUAGE sql STABLE SET search_path=''
AS $$ SELECT EXISTS (
 SELECT FROM pp450_lab.work WHERE NOT done AND due<=t AND t<expires AND (lease_until IS NULL OR lease_until<=t)
) $$;
CREATE FUNCTION pp450_lab.claim(t timestamptz) RETURNS SETOF pp450_lab.work LANGUAGE sql SET search_path=''
AS $$
 WITH next_item AS (
  SELECT lesson,kind FROM pp450_lab.work WHERE NOT done AND due<=t AND t<expires
   AND (lease_until IS NULL OR lease_until<=t) ORDER BY due,lesson,kind FOR UPDATE SKIP LOCKED LIMIT 1
 )
 UPDATE pp450_lab.work w SET fence=w.fence+1,lease_until=t+interval '1 minute'
 FROM next_item n WHERE (w.lesson,w.kind)=(n.lesson,n.kind) RETURNING w.*;
$$;
CREATE FUNCTION pp450_lab.reserve(p_lesson integer,p_kind integer,p_recipient integer,p_revision integer,p_fence bigint,t timestamptz)
RETURNS boolean LANGUAGE sql SET search_path='' AS $$
 WITH current_work AS (
  SELECT w.lesson,w.kind,w.fence FROM pp450_lab.work w
  JOIN pp450_lab.recipient r ON r.id=p_recipient AND (r.is_teacher OR (w.kind=60 AND r.wants_hour) OR (w.kind=10 AND r.wants_ten))
  WHERE (w.lesson,w.kind,w.revision,w.fence)=(p_lesson,p_kind,p_revision,p_fence)
   AND NOT done AND t<expires AND lease_until>t FOR UPDATE OF w
 ), saved AS (
  INSERT INTO pp450_lab.delivery AS d(lesson,kind,recipient,fence,send_until,state)
  SELECT lesson,kind,p_recipient,fence,t+interval '1 minute','sending' FROM current_work
  ON CONFLICT(lesson,kind,recipient) DO UPDATE SET fence=excluded.fence,send_until=excluded.send_until,state='sending' WHERE d.state='retry'
  RETURNING 1
 ) SELECT EXISTS(SELECT FROM saved);
$$;
CREATE FUNCTION pp450_lab.outcome(p_lesson integer,p_kind integer,p_recipient integer,p_fence bigint,p_outcome text)
RETURNS boolean LANGUAGE sql SET search_path='' AS $$
 WITH saved AS (
  UPDATE pp450_lab.delivery SET state=p_outcome WHERE (lesson,kind,recipient,fence)=(p_lesson,p_kind,p_recipient,p_fence)
    AND ((state='sending' AND p_outcome IN ('confirmed','retry','uncertain')) OR (state='uncertain' AND p_outcome='confirmed'))
  RETURNING 1
 ) SELECT EXISTS(SELECT FROM saved);
$$;
CREATE FUNCTION pp450_lab.expire_send(t timestamptz) RETURNS bigint LANGUAGE sql SET search_path=''
AS $expire$ WITH aged AS (
 UPDATE pp450_lab.delivery SET state='uncertain' WHERE state='sending' AND send_until<=t RETURNING 1
) SELECT count(*) FROM aged $expire$;
REVOKE ALL ON ALL TABLES IN SCHEMA pp450_lab FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA pp450_lab FROM PUBLIC, anon, authenticated, service_role;

CREATE TEMP TABLE pp450_lab_results(name text PRIMARY KEY, value jsonb);
INSERT INTO pp450_lab.recipient VALUES (1,true,false,false),(2,false,false,true),(3,false,true,false);
DO $$
DECLARE t CONSTANT timestamptz:='2028-07-07 12:00Z'; item pp450_lab.work%ROWTYPE; moved pp450_lab.work%ROWTYPE;
DECLARE delayed pp450_lab.work%ROWTYPE;
BEGIN
 BEGIN
  INSERT INTO pp450_lab.lesson(id,starts,pending) VALUES(90,t+interval '10 minutes',true);
  RAISE EXCEPTION 'synthetic rollback';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'synthetic rollback' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT FROM pp450_lab.work) THEN RAISE EXCEPTION 'Queue survived rolling back the lesson write'; END IF;
 INSERT INTO pp450_lab.lesson(id,starts,pending) VALUES(1,t+interval '2 hours',true);
 IF pp450_lab.has_ready(t) THEN RAISE EXCEPTION 'initial empty'; END IF;
 -- Source change after an empty dispatcher tick persists its own obligation.
 UPDATE pp450_lab.lesson SET starts=t+interval '10 minutes' WHERE id=1;
 SELECT * INTO STRICT item FROM pp450_lab.claim(t+interval '1 minute');
 IF item.kind<>10 OR item.revision<>2 THEN RAISE EXCEPTION 'move was not retained'; END IF;
 UPDATE pp450_lab.lesson SET starts=t+interval '20 minutes' WHERE id=1;
 IF pp450_lab.reserve(1,10,1,item.revision,item.fence,t+interval '1 minute') THEN RAISE EXCEPTION 'stale delivery after repeated move'; END IF;
 SELECT * INTO STRICT moved FROM pp450_lab.claim(t+interval '13 minutes');
 IF moved.kind<>10 OR moved.revision<>3 THEN RAISE EXCEPTION 'late worker lost due obligation'; END IF;
 IF pp450_lab.reserve(1,10,3,moved.revision,moved.fence,t+interval '13 minutes') THEN RAISE EXCEPTION 'student opt-out ignored'; END IF;
 IF NOT pp450_lab.reserve(1,10,1,moved.revision,moved.fence,t+interval '13 minutes') THEN RAISE EXCEPTION 'teacher dropped'; END IF;
 IF NOT pp450_lab.outcome(1,10,1,moved.fence,'confirmed') THEN RAISE EXCEPTION 'teacher ack lost'; END IF;
 IF NOT pp450_lab.reserve(1,10,2,moved.revision,moved.fence,t+interval '13 minutes') THEN RAISE EXCEPTION 'student work missing'; END IF;
 IF NOT pp450_lab.outcome(1,10,2,moved.fence,'retry') THEN RAISE EXCEPTION 'known student failure not recorded'; END IF;
 SELECT * INTO STRICT delayed FROM pp450_lab.claim(t+interval '14 minutes');
 IF delayed.fence=moved.fence THEN RAISE EXCEPTION 'stale lease reused after restart'; END IF;
 IF pp450_lab.reserve(1,10,1,delayed.revision,delayed.fence,t+interval '14 minutes') THEN RAISE EXCEPTION 'acked teacher replay'; END IF;
 IF NOT pp450_lab.reserve(1,10,2,delayed.revision,delayed.fence,t+interval '14 minutes') THEN RAISE EXCEPTION 'student retry lost'; END IF;
 IF pp450_lab.expire_send(t+interval '15 minutes')<>1 THEN RAISE EXCEPTION 'expired unacknowledged send not kept'; END IF;
 SELECT * INTO STRICT item FROM pp450_lab.claim(t+interval '15 minutes');
 IF pp450_lab.reserve(1,10,2,item.revision,item.fence,t+interval '15 minutes') THEN RAISE EXCEPTION 'unknown automatically replayed'; END IF;
 UPDATE pp450_lab.lesson SET pending=false WHERE id=1;
 IF pp450_lab.has_ready(t+interval '15 minutes') THEN RAISE EXCEPTION 'cancelled work still ready'; END IF;
 IF NOT pp450_lab.outcome(1,10,2,delayed.fence,'confirmed') THEN RAISE EXCEPTION 'late ack of same attempt lost'; END IF;
 UPDATE pp450_lab.lesson SET pending=true,starts=t+interval '25 minutes' WHERE id=1;
 SELECT * INTO STRICT item FROM pp450_lab.claim(t+interval '16 minutes');
 IF pp450_lab.reserve(1,10,2,item.revision,item.fence,t+interval '16 minutes') THEN RAISE EXCEPTION 'repeat move replayed confirmed key'; END IF;
 INSERT INTO pp450_lab_results VALUES ('behavior',jsonb_build_object('atomic_rollback',true,'move_after_tick',true,'repeat_move_invalidates_lease',true,'retained_at_180_seconds',true,'teacher_independent',true,'student_opt_out',true,'retry_and_restart',true,'unknown_retained',true,'no_confirmed_replay',true,'cancel',true));
END $$;

TRUNCATE pp450_lab.delivery,pp450_lab.work,pp450_lab.lesson;
INSERT INTO pp450_lab.lesson(id,starts,pending) VALUES(1,'2028-07-07 13:00Z',true);
DO $$
DECLARE t CONSTANT timestamptz:='2028-07-07 12:00Z'; i integer; s timestamptz; observed double precision[]:='{}';
DECLARE item pp450_lab.work%ROWTYPE; calls integer:=0; claim_count integer:=0; p50 double precision; p95 double precision;
BEGIN
 FOR i IN 0..59 LOOP
  s:=clock_timestamp();
  IF pp450_lab.has_ready(t+i*interval '1 minute') THEN
   calls:=calls+1;
   SELECT * INTO STRICT item FROM pp450_lab.claim(t+i*interval '1 minute');
   UPDATE pp450_lab.work SET done=true WHERE (lesson,kind)=(item.lesson,item.kind);
   claim_count:=claim_count+1;
  END IF;
  observed:=array_append(observed,1000*extract(epoch FROM clock_timestamp()-s));
 END LOOP;
 IF calls<>2 OR claim_count<>2 THEN RAISE EXCEPTION 'unexpected dispatch count'; END IF;
 SELECT percentile_cont(.50) WITHIN GROUP (ORDER BY x),percentile_cont(.95) WITHIN GROUP (ORDER BY x)
 INTO p50,p95 FROM unnest(observed) x;
 INSERT INTO pp450_lab_results VALUES ('one_hour',jsonb_build_object('legacy_edge',60,'modeled_queue_edge',calls,'claims',claim_count,'sql_p50_ms',p50,'sql_p95_ms',p95));
END $$;
SELECT jsonb_object_agg(name,value) AS result FROM pp450_lab_results;
ROLLBACK;
