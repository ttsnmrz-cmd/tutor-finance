import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {createSnapshotProgress} from '../src/builder/snapshotProgress.ts';

const state = (answer, position = 'first') => ({
  answers: {'first:text': answer}, position, passed: [],
});

test('transport hydrates before writes, retains conflicts and rejects stale refreshes', async () => {
  let stored = state('initial');
  let revision = 0;
  let offline = false;
  const statuses = [];
  const client = createSnapshotProgress({
    async rpc(name, args) {
      if (name === 'get_snapshot_progress') return {data: {state: stored, revision}};
      if (offline) return {error: {code: 'offline'}};
      if (args.p_revision !== revision) return {error: {code: 'PT409'}};
      stored = args.p_state;
      return {data: ++revision};
    },
  }, {sessionId: 'session', snapshotId: 'snapshot', studentId: 'student'}, s => statuses.push(s));

  assert.throws(() => client.enqueue(state('premature')), /Load progress/);
  assert.deepEqual(await client.load(), stored);
  offline = true;
  await client.enqueue(state('local'));
  assert.equal(statuses.at(-1), 'error');
  assert.equal(client.hasPending(), true);
  offline = false;
  await client.retry();
  assert.deepEqual(stored, state('local'));
  assert.equal(client.hasPending(), false);

  stored = state('remote');
  revision++;
  assert.equal(await client.refresh(() => false), null);
  await client.enqueue(state('concurrent'));
  assert.equal(statuses.at(-1), 'conflict');
  assert.equal(client.hasPending(), true);
  await client.retry();
  assert.deepEqual(stored, state('remote'));
  assert.deepEqual(await client.recoverRemote(), state('remote'));
  assert.equal(client.hasPending(), false);

  stored = state('refreshed');
  revision++;
  assert.deepEqual(await client.refresh(() => true), stored);
  await Promise.all([client.enqueue(state('one')), client.enqueue(state('two'))]);
  assert.deepEqual(stored, state('two'));
});

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const teacher = uuid(1), otherTeacher = uuid(2), student = uuid(3), peer = uuid(4);
const token = uuid(5), replacement = uuid(6), plan = uuid(7), version = uuid(8), session = uuid(9);
const draft = {
  title: 'Draft',
  teacherNote: 'private',
  blocks: [
    {id:'first', correctAnswer:'work', teacherNote:'private block note', privateNotes:'private block data', items:[{id:'one', expected:'work', answer:'works', privateNotes:'private item data', teacherNote:'private item note'},{id:'two'}]},
    {id:'second', hiddenFromStudent:true},
    {id:'third'},
  ],
};
const versionBody = {...draft, title:'Published'};
const migration = await readFile(new URL('../../legacy/supabase/drafts/20261129_snapshot_progress_combined.sql', import.meta.url), 'utf8');
const oldReader = await readFile(new URL('../../legacy/supabase/migrations/027_public_student_lesson_material.sql', import.meta.url), 'utf8');

test('SQL snapshots, legacy reads, authorization, conflicts, and material version changes', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const value = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.value;
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE students(id uuid PRIMARY KEY, teacher_id uuid, archived boolean DEFAULT false);
    CREATE TABLE lessons(id bigint PRIMARY KEY, teacher_id uuid, student_id uuid);
    CREATE TABLE lesson_members(lesson_id bigint, student_id uuid);
    CREATE TABLE live_sessions(id uuid PRIMARY KEY, calendar_lesson_id bigint, teacher_id uuid,
      status text, material_plan_id uuid, material_version_id uuid, started_at timestamptz, updated_at timestamptz);
    CREATE TABLE live_session_participants(session_id uuid, student_id uuid, PRIMARY KEY(session_id,student_id));
    CREATE TABLE student_portal_access(student_id uuid, teacher_id uuid, access_token uuid);
    CREATE TABLE teaching_lesson_plans(id uuid PRIMARY KEY, teacher_id uuid, revision integer, body jsonb);
    CREATE TABLE teaching_lesson_versions(id uuid PRIMARY KEY, teacher_id uuid, plan_id uuid, body jsonb);
    INSERT INTO students VALUES ('${student}','${teacher}'),('${peer}','${teacher}');
    INSERT INTO lessons VALUES (1,'${teacher}','${student}');
    INSERT INTO lesson_members VALUES (1,'${peer}');
    INSERT INTO live_sessions (id,calendar_lesson_id,teacher_id,status,material_plan_id,material_version_id)
      VALUES ('${session}',1,'${teacher}','active','${plan}','${version}');
    INSERT INTO live_session_participants VALUES ('${session}','${student}'),('${session}','${peer}');
    INSERT INTO student_portal_access VALUES ('${student}','${teacher}','${token}');
  `);
  await db.query('INSERT INTO teaching_lesson_plans VALUES ($1,$2,1,$3)', [plan,teacher,draft]);
  await db.query('INSERT INTO teaching_lesson_versions VALUES ($1,$2,$3,$4)', [version,teacher,plan,versionBody]);
  // Production retains grading data for client-side checking.
  await db.exec(oldReader.replace("(b - 'teacherNote' - 'expected' - 'answer' - 'correctAnswer')","(b - 'teacherNote' - 'privateNotes')").replace("i - 'expected' - 'answer' - 'correctAnswer'","i - 'privateNotes'"));
  await db.exec(`
    CREATE FUNCTION public.get_secure_student_lesson_material(p_access_token uuid,p_calendar_lesson_id bigint)
    RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
      SELECT public.get_public_student_lesson_material(student_id,p_calendar_lesson_id)
      FROM public.student_portal_access WHERE access_token=p_access_token
    $$;
  `);
  await db.exec(migration);

  const read = (key = token) => value('SELECT get_secure_student_lesson_material($1,1) AS value',[key]);
  const auth = async (role, subject = '') => {
    await db.exec('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[subject]);
    await db.exec('SET ROLE '+role);
  };
  const teacherRead = () => value('SELECT get_teacher_live_snapshot($1) AS value',[session]);
  const change = ver => db.query('SELECT change_calendar_live_material($1,$2,$3)',[session,plan,ver]);
  const load = (id, user = student, key = token) => value('SELECT get_snapshot_progress($1,$2,$3,$4) AS value',[session,id,user,key]);
  const save = (id, rev, body, key = token) => value('SELECT save_snapshot_progress($1,$2,$3,$4,$5,$6) AS value',[session,id,student,rev,body,key]);

  await auth('anon');
  const legacy = await read();
  assert.equal(legacy.snapshot_id,null);
  assert.equal(legacy.title,'Published');
  assert.equal(legacy.plan.blocks[0].correctAnswer,'work');
  assert.equal(legacy.plan.blocks[0].items[0].expected,'work');
  assert.equal(legacy.plan.blocks[0].items[0].answer,'works');
  assert.equal(legacy.plan.blocks[0].teacherNote,undefined);
  assert.equal(legacy.plan.blocks[0].privateNotes,undefined);
  assert.equal(legacy.plan.blocks[0].items[0].privateNotes,undefined);
  await assert.rejects(teacherRead,{code:'42501'});
  await assert.rejects(() => db.query('SELECT * FROM live_snapshot_progress'),{code:'42501'});

  await auth('authenticated',otherTeacher);
  assert.equal(await teacherRead(),null);
  await assert.rejects(() => change(null));
  await auth('authenticated',teacher);
  await db.query('SELECT start_calendar_live_session($1)',[session]);
  const original = await teacherRead();
  assert.equal(original.body.title,'Published');
  assert.deepEqual(original.participants,[student,peer]);
  await db.exec('RESET ROLE');
  await db.query("UPDATE teaching_lesson_versions SET body=jsonb_set(body,'{title}','\"Changed\"') WHERE id=$1",[version]);

  await auth('anon');
  const published = await read();
  assert.equal(published.snapshot_id,original.id);
  assert.equal(published.title,'Published');
  assert.deepEqual(published.plan.blocks.map(b=>b.id),['first','third']);
  assert.equal(published.plan.teacherNote,undefined);
  assert.equal(published.plan.blocks[0].teacherNote,undefined);
  assert.equal(published.plan.blocks[0].privateNotes,undefined);
  assert.equal(published.plan.blocks[0].items[0].teacherNote,undefined);
  assert.equal(published.plan.blocks[0].items[0].privateNotes,undefined);
  assert.equal(published.plan.blocks[0].correctAnswer,'work');
  assert.equal(published.plan.blocks[0].items[0].expected,'work');
  assert.equal(published.plan.blocks[0].items[0].answer,'works');
  assert.equal(await read(replacement),null);
  assert.deepEqual(await load(original.id),{state:{answers:{},position:null,passed:[]},revision:0});
  assert.equal(Number(await save(original.id,0,state('student','third'))),1);
  await assert.rejects(() => save(original.id,0,state('stale')),{code:'PT409'});
  await assert.rejects(() => save(original.id,1,{answers:[],position:null,passed:[]}),{code:'22023'});
  await assert.rejects(() => load(original.id,peer),{code:'42501'});
  assert.equal((await load(original.id)).state.answers['first:text'],'student');

  await auth('authenticated',teacher);
  assert.equal(Number(await save(original.id,1,state('teacher','first'),null)),2);
  assert.equal((await load(original.id,student,null)).state.position,'third');
  assert.equal((await load(original.id,peer,null)).revision,0);
  await change(null);
  const selectedDraft = await teacherRead();
  assert.notEqual(selectedDraft.id,original.id);
  assert.equal(selectedDraft.body.title,'Draft');
  assert.equal((await load(selectedDraft.id,student,null)).revision,0);
  await assert.rejects(() => save(original.id,2,state('late'),null),{code:'42501'});
  await change(version);
  assert.equal((await teacherRead()).id,original.id);
  assert.equal((await load(original.id,student,null)).revision,2);

  await db.exec('RESET ROLE');
  await db.query('UPDATE student_portal_access SET access_token=$1 WHERE student_id=$2',[replacement,student]);
  await auth('anon');
  await assert.rejects(() => load(original.id),{code:'42501'});
  assert.equal((await load(original.id,student,replacement)).revision,2);
  await db.exec('RESET ROLE');
  await db.query("UPDATE live_sessions SET status='completed' WHERE id=$1",[session]);
  await auth('anon');
  const historical=await read(replacement);
  assert.equal(historical.snapshot_id,original.id);
  assert.equal(historical.status,'completed');
  assert.equal((await load(original.id,student,replacement)).state.answers['first:text'],'teacher');
  await assert.rejects(()=>save(original.id,2,state('historical overwrite'),replacement),{code:'42501'});
});
