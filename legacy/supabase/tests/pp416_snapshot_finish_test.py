import ctypes as C
import json
import os
from pathlib import Path
import socket
import subprocess
import time

ROOT = Path.cwd()
NATIVE = Path(os.environ.get('PP416_TEST_PGBIN', str(ROOT / 'pp416-native' / 'package' / 'native' / 'bin'))).resolve()
DATA = Path(os.environ.get('PP416_TEST_PGDATA', str(ROOT / 'pp416-native' / 'data'))).resolve()

class Postgres:
    def __init__(self):
        self.dll_dir = os.add_dll_directory(str(NATIVE))
        self.pq = C.CDLL(str(NATIVE / 'libpq.dll'))
        types = {
            'PQconnectdb': ([C.c_char_p], C.c_void_p),
            'PQstatus': ([C.c_void_p], C.c_int),
            'PQerrorMessage': ([C.c_void_p], C.c_char_p),
            'PQexec': ([C.c_void_p, C.c_char_p], C.c_void_p),
            'PQresultStatus': ([C.c_void_p], C.c_int),
            'PQresultErrorMessage': ([C.c_void_p], C.c_char_p),
            'PQntuples': ([C.c_void_p], C.c_int),
            'PQnfields': ([C.c_void_p], C.c_int),
            'PQgetvalue': ([C.c_void_p, C.c_int, C.c_int], C.c_char_p),
            'PQclear': ([C.c_void_p], None), 'PQfinish': ([C.c_void_p], None),
        }
        for name, (args, ret) in types.items():
            fn = getattr(self.pq, name)
            fn.argtypes, fn.restype = args, ret

    def __enter__(self):
        with socket.socket() as reserve:
            reserve.bind(('127.0.0.1', 0))
            self.port = reserve.getsockname()[1]
        subprocess.run([NATIVE/'pg_ctl.exe','-D', DATA,'-l', DATA/'test.log',
                        '-o',f'-h 127.0.0.1 -p {self.port}', '-w','start'],check=True)
        return self

    def __exit__(self, *_):
        subprocess.run([NATIVE/'pg_ctl.exe','-D',DATA,'-m','fast','-w','stop'],check=True)
        self.dll_dir.close()

    def connect(self, name='test'):
        return Connection(self.pq, self.port, name)

class Connection:
    def __init__(self, pq, port, name):
        self.pq = pq
        self.conn = pq.PQconnectdb(f'host=127.0.0.1 port={port} dbname=postgres user=pp416_test application_name={name}'.encode())
        if pq.PQstatus(self.conn):
            raise RuntimeError(pq.PQerrorMessage(self.conn).decode())

    def __enter__(self):
        self.sql("SET statement_timeout='10s'")
        return self

    def __exit__(self, *_):
        self.pq.PQfinish(self.conn)

    def sql(self, sql):
        pq = self.pq
        r = pq.PQexec(self.conn, sql.encode())
        try:
            if pq.PQresultStatus(r) not in (1, 2):
                raise RuntimeError(pq.PQresultErrorMessage(r).decode())
            return [tuple(pq.PQgetvalue(r,i,j).decode() for j in range(pq.PQnfields(r)))
                    for i in range(pq.PQntuples(r))]
        finally:
            pq.PQclear(r)

def wait_locked(db, name):
    stop = time.monotonic() + 4
    while time.monotonic() < stop:
        if db.sql(f"SELECT 1 FROM pg_stat_activity WHERE application_name='{name}' AND wait_event_type='Lock'"):
            return
        time.sleep(.025)
    raise AssertionError(f'No lock wait observed for {name}')

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import math
import statistics
import sys

root=Path('legacy/supabase')
old=(root/'drafts/20261210_pp416_snapshot_finish_rollback.sql').read_text()
new=(root/'drafts/20261210_pp416_snapshot_finish_guard.sql').read_text()
manual=(root/'migrations/20261204_finish_with_saved_progress.sql').read_text()
strict_source=(root/'drafts/20261129_snapshot_progress_combined.sql').read_text()
strict=strict_source[strict_source.index('CREATE FUNCTION public.finish_calendar_live_session('):].split('GRANT EXECUTE ON FUNCTION public.finish_calendar_live_session(uuid,uuid,jsonb) TO authenticated;')[0]+'GRANT EXECUTE ON FUNCTION public.finish_calendar_live_session(uuid,uuid,jsonb) TO authenticated;'
uid=lambda i:f'00000000-0000-0000-0000-{i:012}'
cutoff="timestamptz '2026-01-01 00:00Z'"
sid=f"'{uid(1)}'"
snapshot=f"'{uid(30000)}'"
student=f"'{uid(40000)}'"
teacher=f"'{uid(50000)}'"
cron=f'SELECT public.finish_due_snapshot_sessions({cutoff})'
finish=f"""SET ROLE authenticated; SELECT public.finish_calendar_live_session_with_saved_progress(
 {sid},{snapshot},jsonb_build_object({student},0),ARRAY[{student}::uuid]);"""
strict_finish=finish.replace('finish_calendar_live_session_with_saved_progress','finish_calendar_live_session').replace(',ARRAY['+student+'::uuid]','')
state="""SELECT s.id,s.status,s.ended_at::text,s.updated_at::text,
 (SELECT count(*) FROM audit a WHERE a.id=s.id AND a.kind='row')
 FROM live_sessions s ORDER BY s.id"""
audit="SELECT kind,id,old_status,new_status FROM audit ORDER BY kind,id"
ddl="""
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE cron_runner;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT current_setting('fixture.uid')::uuid$$;
CREATE FUNCTION public.platform_teacher_access_mode() RETURNS text LANGUAGE sql AS $$SELECT current_setting('fixture.access')$$;
CREATE TABLE lessons(id bigint PRIMARY KEY,teacher_id uuid,timezone text,status text,time text,date date,duration int);
CREATE TABLE live_sessions(id uuid PRIMARY KEY,calendar_lesson_id bigint UNIQUE,teacher_id uuid,status text,material_snapshot_id uuid,started_at timestamptz,ended_at timestamptz,updated_at timestamptz);
CREATE INDEX ON live_sessions(teacher_id);
CREATE TABLE students(id uuid,teacher_id uuid,archived boolean);
CREATE TABLE live_session_participants(session_id uuid,student_id uuid);
CREATE TABLE live_snapshot_progress(session_id uuid,snapshot_id uuid,student_id uuid,revision bigint);
CREATE TABLE live_snapshot_finish_ack(session_id uuid,snapshot_id uuid,student_id uuid,revision bigint);
CREATE TABLE session_channel_grants(session_id uuid PRIMARY KEY);
CREATE FUNCTION revoke_fixture_access() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fixture$
BEGIN
 IF new.status <> 'active' OR new.teacher_id IS DISTINCT FROM old.teacher_id THEN
  DELETE FROM public.session_channel_grants WHERE session_id=new.id;
 END IF;
 RETURN NEW;
END$fixture$;
CREATE TRIGGER revoke_fixture_access AFTER UPDATE OF status,teacher_id ON live_sessions
 FOR EACH ROW EXECUTE FUNCTION revoke_fixture_access();
CREATE TABLE audit(kind text,id uuid,old_status text,new_status text);
CREATE FUNCTION capture_row() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN INSERT INTO public.audit VALUES('row',new.id,old.status,new.status); RETURN NEW; END$$;
CREATE FUNCTION capture_statement() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN INSERT INTO public.audit VALUES('statement',NULL,NULL,NULL); RETURN NULL; END$$;
CREATE TRIGGER mark_row AFTER UPDATE ON live_sessions FOR EACH ROW EXECUTE FUNCTION capture_row();
CREATE TRIGGER mark_statement AFTER UPDATE ON live_sessions FOR EACH STATEMENT EXECUTE FUNCTION capture_statement();
GRANT SELECT ON lessons,live_sessions TO cron_runner;
GRANT UPDATE ON live_sessions TO cron_runner;
GRANT INSERT ON audit TO cron_runner;
"""
def seed(db,n, active=False):
    active_sql = "UPDATE live_sessions SET status='active' WHERE calendar_lesson_id<=3;" if active else ''
    db.sql(f"""TRUNCATE live_sessions,lessons,audit,students,live_session_participants,live_snapshot_progress,live_snapshot_finish_ack,session_channel_grants;
    INSERT INTO lessons SELECT i,{teacher},'UTC','pending','10:00','2026-01-02',30 FROM generate_series(1,{n}) i;
    INSERT INTO live_sessions SELECT ('00000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,
    i,{teacher},'completed',{snapshot},{cutoff},NULL,NULL FROM generate_series(1,{n}) i;
    INSERT INTO students VALUES({student},{teacher},false);
    INSERT INTO live_session_participants VALUES({sid},{student});
    {active_sql}
    INSERT INTO live_snapshot_finish_ack VALUES({sid},{snapshot},{student},0);
    INSERT INTO session_channel_grants SELECT id FROM live_sessions WHERE status='active';
    TRUNCATE audit; ANALYZE lessons; ANALYZE live_sessions;""")
def set_actor(c, access='active'):
    c.sql(f"SET fixture.uid={teacher}; SET fixture.access='{access}'")
def assert_denied(db, query):
    try:
        db.sql(query)
    except RuntimeError as err:
        assert 'permission denied' in str(err) or 'unavailable' in str(err), err
    else:
        raise AssertionError('Expected access denied')
def run_race(server,db,first, resolution, manual_call):
    seed(db,1,True)
    with ThreadPoolExecutor(1) as pool, server.connect('lock_holder') as holder:
        holder.sql('BEGIN')
        set_actor(holder)
        holder.sql(manual_call if first=='manual' else cron)
        def waiting():
            with server.connect('lock_waiter') as other:
                set_actor(other)
                other.sql(cron if first=='manual' else manual_call)
        future=pool.submit(waiting)
        try:
            wait_locked(db,'lock_waiter')
        finally:
            holder.sql(resolution)
        future.result()
    assert db.sql("SELECT status,ended_at IS NOT NULL FROM live_sessions")==[('completed','t')]
    assert db.sql('SELECT * FROM session_channel_grants')==[]
    return db.sql(audit)
def compare_behavior(server,db,definition):
    db.sql(definition)
    seed(db,12)
    db.sql(f"""UPDATE live_sessions SET status='active';
      UPDATE live_sessions SET material_snapshot_id=NULL WHERE calendar_lesson_id=2;
      UPDATE live_sessions SET started_at={cutoff}-interval '1 microsecond' WHERE calendar_lesson_id=3;
      UPDATE live_sessions SET ended_at={cutoff} WHERE calendar_lesson_id=4;
      UPDATE lessons SET timezone='Invalid' WHERE id=5;
      UPDATE lessons SET timezone='Europe/Minsk',time='12:15' WHERE id=6;
      UPDATE lessons SET timezone='Europe/London',date='2026-10-25',time='01:30' WHERE id=7;
      UPDATE lessons SET time='9:00' WHERE id=8;
      UPDATE lessons SET status='cancelled_free' WHERE id=9;
      UPDATE lessons SET teacher_id='{uid(50001)}' WHERE id=10;
      UPDATE lessons SET time='11:16' WHERE id=11;
      UPDATE lessons SET time='11:15' WHERE id=12;
      TRUNCATE audit;""")
    # Freeze now in the actual statement so transaction timings cannot change comparisons.
    update=definition.split('$$')[1].strip().rstrip(';').replace('p_started_since',cutoff).replace('now()', "timestamptz '2026-01-02 12:00Z'")
    db.sql(f"SET ROLE cron_runner; {update}; RESET ROLE")
    rows=db.sql(state)
    assert [int(r[0][-12:]) for r in rows if r[1]=='completed']==[1,4,6,12]
    assert rows[3][2].startswith('2026-01-01')
    side=db.sql(audit)
    assert sum(r[0]=='row' for r in side)==4 and sum(r[0]=='statement' for r in side)==1
    db.sql(update.replace('2026-01-02 12:00Z','2026-10-25 02:14:59Z').replace('l.id=s.calendar_lesson_id','l.id=7 AND l.id=s.calendar_lesson_id'))
    assert db.sql("SELECT status FROM live_sessions WHERE calendar_lesson_id=7")==[('active',)]
    db.sql(update.replace('2026-01-02 12:00Z','2026-10-25 02:15:00Z').replace('l.id=s.calendar_lesson_id','l.id=7 AND l.id=s.calendar_lesson_id'))
    assert db.sql("SELECT status FROM live_sessions WHERE calendar_lesson_id=7")==[('completed',)]
    seed(db,1,True)
    set_actor(db, 'blocked')
    assert_denied(db,finish)
    db.sql('RESET ROLE')
    assert_denied(db,f'SET ROLE authenticated; {cron}')
    db.sql('RESET ROLE')
    assert db.sql("SELECT status FROM live_sessions")==[('active',)]
    with server.connect('pending_save') as saving, ThreadPoolExecutor(1) as pool:
        saving.sql(f'BEGIN; SELECT id FROM live_sessions WHERE id={sid} FOR SHARE;')
        saving.sql(f'INSERT INTO live_snapshot_progress VALUES({sid},{snapshot},{student},1)')
        def finish_after_save():
            with server.connect('snapshot_waiter') as waiter:
                waiter.sql(cron)
        future=pool.submit(finish_after_save)
        try:
            wait_locked(db,'snapshot_waiter')
        finally:
            saving.sql('COMMIT')
        future.result()
    assert db.sql("SELECT revision FROM live_snapshot_progress")==[('1',)]
    assert db.sql("SELECT status FROM live_sessions")==[('completed',)]
    races=[run_race(server,db,first,resolution,manual_call) for manual_call in [finish,strict_finish] for first in ['manual','cron'] for resolution in ['COMMIT','ROLLBACK']]
    return rows,side,races

def timings(db, definition):
    update=definition.split('$$')[1].strip().rstrip(';').replace('p_started_since',cutoff)
    values=[]
    zone=[]
    for i in range(32):
        db.sql('BEGIN')
        try:
            p=json.loads(db.sql('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+update)[0][0])[0]
            if i>=2:
                values.append(p['Execution Time'])
                todo=[p['Plan']]
                while todo:
                    node=todo.pop()
                    todo.extend(node.get('Plans',[]))
                    if node.get('Function Name')=='pg_timezone_names':
                        zone.append(node['Actual Loops'])
        finally:
            db.sql('ROLLBACK')
    return {'p50':statistics.median(values),'p95':sorted(values)[math.ceil(.95*len(values))-1],'tzLoops':sorted(set(zone))}

def main():
    with Postgres() as server, server.connect() as db:
        db.sql(ddl)
        db.sql(manual)
        db.sql(strict)
        db.sql(old)
        db.sql("""REVOKE ALL ON FUNCTION public.finish_due_snapshot_sessions(timestamptz) FROM PUBLIC, anon, authenticated;
         GRANT EXECUTE ON FUNCTION public.finish_due_snapshot_sessions(timestamptz) TO cron_runner;""")
        assert compare_behavior(server,db,old)==compare_behavior(server,db,new)
        print('Matched row values, row/statement side effects, eight real Finish/cron lock races, progress lock and revoked access',flush=True)
        for n in ([] if '--functional-only' in sys.argv else [100,1000,10000]):
            for active in [False,True]:
                seed(db,n,active)
                print(json.dumps({'n':n,'active':active,'old':timings(db,old),'new':timings(db,new)}),flush=True)
        expected=db.sql("SELECT proacl::text FROM pg_proc WHERE oid='public.finish_due_snapshot_sessions(timestamptz)'::regprocedure")
        db.sql(old)
        assert expected==db.sql("SELECT proacl::text FROM pg_proc WHERE oid='public.finish_due_snapshot_sessions(timestamptz)'::regprocedure")
        print('Rollback preserves cron function privileges',flush=True)

if __name__=='__main__':
    main()
