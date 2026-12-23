import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {createSnapshotProgress,mergeProgress} from '../src/builder/snapshotProgress.ts';
import {createDurableProgressJournal} from '../src/builder/durableProgressJournal.ts';

const state = (answer, position = 'first') => ({
  answers: {'first:text': answer}, position, passed: [],
});

test('durable records reopen in another window without overwriting or erasing a different draft', () => {
  const data=new Map();
  const storage={
    get length(){return data.size;},key:index=>[...data.keys()][index]??null,
    getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)
  };
  const tab1=createDurableProgressJournal(storage,'tab1');
  const tab2=createDurableProgressJournal(storage,'tab2');
  const scope='lesson:immutable-version:student:teacher-view';
  const other='lesson:immutable-version:other-student:teacher-view';
  tab1.setItem(scope,'first');
  assert.equal(tab2.getItem(scope),'first');
  assert.equal(tab2.getItem(other),null);
  tab1.setItem(scope,'newer in first window');
  tab2.setItem(scope,'second window');
  tab2.removeItem(scope);
  assert.equal(createDurableProgressJournal(storage,'reopened').getItem(scope),'newer in first window');
  tab2.setItem(scope,'another draft');
  const reopened=createDurableProgressJournal(storage,'conflict');
  assert.equal(JSON.parse(reopened.getItem(scope)).revision,-1);
  reopened.removeItem(scope);
  assert.equal(data.size,0);
});

test('pending exercise answers survive reopening and never overwrite a newer revision', async () => {
  const storage = new Map();
  const journal = {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key,value),
    removeItem: key => storage.delete(key)};
  const scope = {sessionId:'lesson', snapshotId:'snapshot', studentId:'learner', accessToken:'private-token'};
  let revision = 3, calls = 0, offline = true, saved = state('baseline');
  const api = {async rpc(name, args) {
    if(name === 'get_snapshot_progress_with_status') return {data:{revision,state:saved}};
    calls++;
    if(offline) return {error:{code:'offline'}};
    assert.equal(args.p_revision, revision);
    saved = args.p_state;
    return {data:++revision};
  }};
  const statuses = [];
  const open = () => createSnapshotProgress(api, scope, s => statuses.push(s), journal);
  const first = open();
  await first.load();
  const pending = {answers:{
    'text:writing':'paragraph', 'gap:answers':{x:'missing'}, 'match:pairs':['a','b'],
    'quiz:options':['second'], 'tf:selection':false, 'inline:choice':'option',
    'columns:placements':{word:'column'}, 'sentence:order':['tile-b','tile-a'],
    'word:letters':['a','a','b'], 'ordering:order':['z','x'], 'media:answer':'response',
    'image-labeling:labels':{pin:'label'}
  },position:'ordering',passed:['text','gap']};
  await first.enqueue(pending);
  assert.equal(storage.size,1);
  assert.ok(!JSON.stringify([...storage]).includes('private-token'));
  const reload = open();
  await reload.load();
  offline = false;
  assert.deepEqual(reload.resume(),pending);
  await reload.retry();
  assert.deepEqual(saved,pending);
  assert.equal(storage.size,0);
  offline = true;
  await reload.enqueue(state('unsent'));
  revision++;
  saved = state('fresh');
  const competingTab = open();
  assert.deepEqual(await competingTab.load(),state('fresh'));
  const before = calls;
  assert.equal(competingTab.resume(),null);
  assert.equal(statuses.at(-1),'conflict');
  await competingTab.retry();
  assert.equal(calls,before);
  assert.equal(storage.size,1);
  await competingTab.recoverRemote();
  assert.equal(storage.size,0);
});

test('unacknowledged writes can be exported during flight and after reopening a closed lesson',async()=>{
 const records=new Map();
 const journal={getItem:key=>records.get(key)??null,setItem:(key,value)=>records.set(key,value),removeItem:key=>records.delete(key)};
 const scope={sessionId:'session',snapshotId:'material',studentId:'student',accessToken:'secret-token'};
 let resolveWrite;
 const request=new Promise(resolve=>{resolveWrite=resolve});
 let writeCalls=0;
 const api={async rpc(name,args){
  if(name==='get_snapshot_progress_with_status')return {data:{revision:7,state:state('confirmed')}};
  writeCalls++;return request;
 }};
 const first=createSnapshotProgress(api,scope,()=>{},journal);
 await first.load();
 assert.equal(first.confirmedRevision(),7);
 const pending=first.enqueue(state('last unsaved answer'));
 assert.equal(first.confirmedRevision(),null);
 assert.deepEqual(first.exportPending(),[{revision:7,state:state('last unsaved answer'),base:state('confirmed'),held:[]}]);
 resolveWrite({error:{code:'42501'}});
 await pending;
 assert.equal(first.hasPending(),true);
 assert.equal(first.confirmedRevision(),null);
 const historical=createSnapshotProgress(api,scope,()=>{},journal);
 assert.deepEqual(await historical.load(),state('confirmed'));
 // Historical preview deliberately never calls resume(), retry() or enqueue().
 assert.deepEqual(historical.exportPending(),[{revision:7,state:state('last unsaved answer'),base:state('confirmed'),held:[]}]);
 assert.equal(writeCalls,1);
 assert.equal(records.size,1);
 assert.ok(!JSON.stringify(historical.exportPending()).includes('secret-token'));
 const memoryOnly=createSnapshotProgress(api,scope,()=>{});
 await memoryOnly.load();
 await memoryOnly.enqueue(state('memory-only'));
 assert.deepEqual(memoryOnly.exportPending(),[{revision:7,state:state('memory-only'),base:state('confirmed'),held:[]}]);
});

test('transport hydrates before writes, retains conflicts and rejects stale refreshes', async () => {
  let stored = state('initial');
  let revision = 0;
  let offline = false;
  const statuses = [];
  const client = createSnapshotProgress({
    async rpc(name, args) {
      if (name === 'get_snapshot_progress_with_status') return {data: {state: stored, revision}};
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

test('teacher and student concurrent independent answer changes merge without losing text',async()=>{
 const stored={revision:0,state:{answers:{},position:'first',passed:[]}};
 const scope={sessionId:'lesson',snapshotId:'material',studentId:'learner'};
 const api={async rpc(name,args){
  if(name==='get_snapshot_progress_with_status')return {data:structuredClone(stored)};
  if(args.p_revision!==stored.revision)return {error:{code:'PT409'}};
  const next=structuredClone(args.p_state);
  if(!args.p_access_token){next.position=stored.state.position;next.passed=stored.state.passed;}
  stored.state=next;return {data:++stored.revision};
 }};
 const teacher=createSnapshotProgress(api,scope,()=>{},undefined,()=>{});
 const student=createSnapshotProgress(api,{...scope,accessToken:'token'},()=>{},undefined,()=>{});
 await Promise.all([teacher.load(),student.load()]);
 await student.enqueue({answers:{'first:free-field:a':'student answer'},position:'second',passed:['first']});
 await teacher.enqueue({answers:{'first:free-field:b':'teacher answer'},position:null,passed:[]});
 assert.equal(teacher.hasConflict(),false);
 assert.deepEqual(stored.state,{answers:{'first:free-field:a':'student answer','first:free-field:b':'teacher answer'},position:'second',passed:['first']});
});
test('same-field conflict retains further keystrokes and resolves explicitly without deleting other answers',async()=>{
 const stored={revision:0,state:state('baseline')},journalData=new Map();
 const journal={getItem:k=>journalData.get(k)??null,setItem:(k,v)=>journalData.set(k,v),removeItem:k=>journalData.delete(k)};
 const api={async rpc(name,args){if(name==='get_snapshot_progress_with_status')return {data:structuredClone(stored)};if(args.p_revision!==stored.revision)return {error:{code:'PT409'}};stored.state=structuredClone(args.p_state);return {data:++stored.revision};}};
 const statuses=[],client=createSnapshotProgress(api,{sessionId:'s',snapshotId:'m',studentId:'l',accessToken:'token'},s=>statuses.push(s),journal,()=>{});
 await client.load();stored.revision++;stored.state={...state('other'),answers:{'first:text':'other','second:text':'keep'}};
 await client.enqueue(state('my'));assert.equal(client.hasConflict(),true);
 await client.enqueue(state('my complete text'));assert.equal(statuses.at(-1),'conflict');assert.equal(client.exportPending()[0].state.answers['first:text'],'my complete text');
 assert.equal(stored.state.answers['first:text'],'other');assert.equal(await client.resolveLocal(),true);
 assert.deepEqual(stored.state.answers,{'first:text':'my complete text','second:text':'keep'});assert.equal(journalData.size,0);
});
test('coupled exercise keys do not merge silently when two writers change one exercise',()=>{
 const base={answers:{'a:answers':{0:'old'},'a:checked':false},position:'a',passed:[]};
 const local={...base,answers:{...base.answers,'a:checked':true}},remote={...base,answers:{...base.answers,'a:answers':{0:'new'}}};
 assert.equal(mergeProgress(base,local,remote,true),null);
});
test('reset and simultaneous exercise edit are not silently merged',()=>{
 const base={answers:{'a:free-field:1':'old'},position:'a',passed:[]};
 const local={...base,answers:{'a:reset-epoch':'reset'}},remote={...base,answers:{'a:free-field:1':'new','a:free-field:2':'extra'}};
 assert.equal(mergeProgress(base,local,remote,true),null);
 assert.deepEqual(mergeProgress(base,local,remote,true,true).answers,{'a:reset-epoch':'reset'});
});

test('conflicting first image exercise does not block second exercise, navigation, refresh or reload',async()=>{
 const initial={answers:{'first:placements':{0:{zone:'a',x:10,y:10}},'first:checked':false},position:'first',passed:[]};
 const stored={revision:0,state:structuredClone(initial)},data=new Map();
 const journal={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const api={async rpc(name,args){
  if(name==='get_snapshot_progress_with_status')return {data:structuredClone(stored)};
  if(args.p_revision!==stored.revision)return {error:{code:'PT409'}};
  const next=structuredClone(args.p_state);
  if(!args.p_access_token){next.position=stored.state.position;next.passed=stored.state.passed;}
  stored.state=next;return {data:++stored.revision};
 }};
 const scope={sessionId:'s',snapshotId:'m',studentId:'l'};
 let teacherView=initial,studentView=initial;
 const teacher=createSnapshotProgress(api,scope,()=>{},undefined,s=>teacherView=s);
 const student=createSnapshotProgress(api,{...scope,accessToken:'token'},()=>{},journal,s=>studentView=s);
 await Promise.all([teacher.load(),student.load()]);
 const teacherPlacement={0:{zone:'b',x:30,y:30}};
 const studentPlacement={0:{zone:'c',x:50,y:50}};
 teacherView={...initial,answers:{...initial.answers,'first:placements':teacherPlacement}};
 studentView={...initial,answers:{...initial.answers,'first:placements':studentPlacement}};
 await teacher.enqueue(teacherView);
 await student.enqueue(studentView);
 assert.equal(student.hasIsolatedConflict(),true);
 assert.equal(student.hasConflict('first'),true);assert.equal(student.hasConflict('second'),false);
 assert.equal(student.hasPending(),true);assert.equal(student.hasWritesPending(),false);
 assert.equal(student.confirmedRevision(),null);
 assert.deepEqual(stored.state.answers['first:placements'],teacherPlacement);
 const secondPlacement={1:{zone:'d',x:70,y:70}};
 studentView={...studentView,answers:{...studentView.answers,'second:placements':secondPlacement,'second:checked':true},position:'second',passed:['first']};
 await student.enqueue(studentView);
 assert.deepEqual(stored.state.answers['second:placements'],secondPlacement);
 assert.deepEqual(stored.state.answers['first:placements'],teacherPlacement);
 assert.equal(stored.state.position,'second');assert.deepEqual(stored.state.passed,['first']);
 teacherView=await teacher.refresh(()=>true);
 assert.deepEqual(teacherView.answers['second:placements'],secondPlacement);
 await teacher.enqueue({...teacherView,answers:{...teacherView.answers,'third:free-field:1':'teacher text'}});
 studentView=await student.refresh(()=>true);
 assert.deepEqual(studentView.answers['first:placements'],studentPlacement);
 assert.equal(studentView.answers['third:free-field:1'],'teacher text');
 // Reload after an additional remote revision; the known base permits safe replay.
 await teacher.enqueue({...stored.state,answers:{...stored.state.answers,'fourth:free-field:1':'new remote text'}});
 const reopened=createSnapshotProgress(api,{...scope,accessToken:'token'},()=>{},journal,()=>{});
 await reopened.load();
 const restored=reopened.resume();await reopened.retry();
 assert.equal(reopened.hasIsolatedConflict(),true);
 assert.equal(restored.answers['fourth:free-field:1'],'new remote text');
 assert.deepEqual(restored.answers['first:placements'],studentPlacement);
 assert.deepEqual(reopened.exportPending()[0].state.answers['first:placements'],studentPlacement);
 assert.equal(await reopened.resolveLocal(),true);
 assert.deepEqual(stored.state.answers['first:placements'],studentPlacement);
 assert.deepEqual(stored.state.answers['second:placements'],secondPlacement);
 assert.equal(stored.state.answers['third:free-field:1'],'teacher text');
 assert.equal(stored.state.answers['fourth:free-field:1'],'new remote text');
 assert.equal(reopened.hasPending(),false);assert.equal(data.size,0);
});

test('same-field conflict permits later text and reset of independent exercise, discard is explicit',async()=>{
 const initial={answers:{'a:free-field:1':'old','b:free-field:1':'old'},position:'a',passed:[]};
 let stored=structuredClone(initial),revision=0,view=initial;
 const api={async rpc(name,args){
  if(name==='get_snapshot_progress_with_status')return {data:{state:structuredClone(stored),revision}};
  if(args.p_revision!==revision)return {error:{code:'PT409'}};
  stored=structuredClone(args.p_state);return {data:++revision};
 }};
 const client=createSnapshotProgress(api,{sessionId:'s',snapshotId:'m',studentId:'l',accessToken:'token'},()=>{},undefined,s=>view=s);
 await client.load();
 stored={...initial,answers:{...initial.answers,'a:free-field:1':'remote'}};revision++;
 await client.enqueue({...initial,answers:{...initial.answers,'a:free-field:1':'local'}});
 await client.enqueue({...view,answers:{'a:free-field:1':'local more','b:reset-epoch':'reset','c:free-field:1':'next'},position:'c',passed:['a','b']});
 assert.equal(stored.answers['a:free-field:1'],'remote');
 assert.equal(stored.answers['b:free-field:1'],undefined);
 assert.equal(stored.answers['b:reset-epoch'],'reset');
 assert.equal(stored.answers['c:free-field:1'],'next');
 assert.equal(client.hasConflict('b'),false);assert.equal(client.hasConflict('a'),true);
 assert.equal(client.exportPending()[0].state.answers['a:free-field:1'],'local more');
 const recovered=await client.recoverRemote();
 assert.equal(recovered.answers['a:free-field:1'],'remote');
 assert.equal(recovered.answers['c:free-field:1'],'next');
 assert.equal(client.hasPending(),false);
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
const offlineFinishMigration=await readFile(new URL('../../legacy/supabase/migrations/20261204_finish_with_saved_progress.sql',import.meta.url),'utf8');
const calendarFinishMigration=await readFile(new URL('../../legacy/supabase/drafts/20261212_finish_calendar_status.sql',import.meta.url),'utf8');
const scheduledFinishMigration=await readFile(new URL('../../legacy/supabase/migrations/20261204_schedule_snapshot_finish.sql',import.meta.url),'utf8');
const completionStatusMigration=await readFile(new URL('../../legacy/supabase/migrations/20261204_snapshot_progress_completion_status.sql',import.meta.url),'utf8');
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
    CREATE TABLE lessons(id bigint PRIMARY KEY, teacher_id uuid, student_id uuid, status text DEFAULT 'pending', price numeric DEFAULT 25, duration int DEFAULT 60, date date DEFAULT '2099-01-01');
    CREATE TABLE lesson_members(lesson_id bigint, student_id uuid);
    CREATE TABLE live_sessions(id uuid PRIMARY KEY, calendar_lesson_id bigint, teacher_id uuid,
      status text, material_plan_id uuid, material_version_id uuid, started_at timestamptz, ended_at timestamptz, updated_at timestamptz);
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
  await db.exec(offlineFinishMigration);
  await db.exec(calendarFinishMigration);
  await db.exec(completionStatusMigration);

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
  const finishState=()=>value('SELECT get_snapshot_finish_state($1) AS value',[session]);
  const finish=(id,revisions)=>db.query('SELECT finish_calendar_live_session($1,$2,$3)',[session,id,revisions]);
  await assert.rejects(finishState,{code:'42501'});
  await assert.rejects(()=>finish(original.id,{}),{code:'42501'});
  await auth('authenticated',otherTeacher);
  await assert.rejects(finishState,{code:'42501'});
  await assert.rejects(()=>finish(original.id,{}),{code:'42501'});
  await auth('authenticated',teacher);
  const review=await finishState();
  assert.deepEqual(review,{snapshot_id:original.id,status:'active',revisions:{[student]:2,[peer]:0}});
  await assert.rejects(()=>finish(selectedDraft.id,review.revisions),{code:'PT409'});
  await assert.rejects(()=>finish(original.id,{}),{code:'PT409'});
  await assert.rejects(()=>finish(original.id,null),{code:'22023'});
  await auth('anon');
  assert.equal(Number(await save(original.id,2,state('teacher','third'),replacement)),3);
  await auth('authenticated',teacher);
  await assert.rejects(()=>finish(original.id,review.revisions),{code:'PT409'});
  const finalReview=await finishState();
  await assert.rejects(()=>finish(original.id,finalReview.revisions),{code:'PT412'});
  const peerToken=uuid(98);
  await db.exec('RESET ROLE');
  await db.query('INSERT INTO student_portal_access VALUES ($1,$2,$3)',[peer,teacher,peerToken]);
  const ack=(who,revision,token)=>db.query('SELECT acknowledge_snapshot_finish($1,$2,$3,$4,$5)',[session,original.id,who,revision,token]);
  await auth('anon');
  await assert.rejects(()=>ack(student,3,peerToken),{code:'42501'});
  await assert.rejects(()=>ack(student,2,replacement),{code:'PT409'});
  await ack(student,3,replacement);
  await ack(peer,0,peerToken);
  assert.equal(Number(await save(original.id,3,state('teacher','third'),replacement)),4);
  await auth('authenticated',teacher);
  await assert.rejects(async()=>finish(original.id,(await finishState()).revisions),{code:'PT412'});
  await auth('anon');
  await ack(student,4,replacement);
  await auth('authenticated',teacher);
  finalReview.revisions=(await finishState()).revisions;
  await finish(original.id,finalReview.revisions);
  const afterFinish=await finishState();
  assert.equal(afterFinish.status,'completed');
  await db.exec('RESET ROLE');
  assert.deepEqual((await db.query('SELECT status,price::int,duration FROM lessons WHERE id=1')).rows,[{status:'conducted',price:25,duration:60}]);
  await auth('authenticated',teacher);
  await finish(original.id,finalReview.revisions);
  await assert.rejects(()=>db.query('SELECT start_calendar_live_session($1)',[session]));
  await assert.rejects(()=>change(null));
  const nextSession = uuid(10), nextSnapshot = uuid(11), editedSnapshot = uuid(12);
  await db.exec('RESET ROLE');
  await db.query("UPDATE live_sessions SET status='active' WHERE id=$1",[session]);
  await db.query("UPDATE lessons SET status='pending' WHERE id=1");
  await db.query('DELETE FROM live_snapshot_finish_ack WHERE session_id=$1 AND student_id=$2',[session,peer]);
  const finishSaved=(revisions,missing)=>db.query('SELECT finish_calendar_live_session_with_saved_progress($1,$2,$3,$4)',[session,original.id,revisions,missing]);
  await auth('anon');
  await assert.rejects(()=>finishSaved(finalReview.revisions,[peer]),{code:'42501'});
  await auth('authenticated',otherTeacher);
  await assert.rejects(()=>finishSaved(finalReview.revisions,[peer]),{code:'42501'});
  await auth('authenticated',teacher);
  await assert.rejects(()=>finishSaved(finalReview.revisions,[uuid(99)]),{code:'22023'});
  await assert.rejects(()=>finishSaved({...finalReview.revisions,[peer]:1},[peer]),{code:'PT409'});
  await assert.rejects(()=>finishSaved(finalReview.revisions,[student]),{code:'PT412'});
  await finishSaved(finalReview.revisions,[peer]);
  assert.equal((await finishState()).status,'completed');
  await db.exec('RESET ROLE');
  assert.equal(await value('SELECT status AS value FROM lessons WHERE id=1'),'conducted');
  const ended=await value('SELECT ended_at IS NOT NULL AS value FROM live_sessions WHERE id=$1',[session]);
  assert.equal(ended,true);
  await db.query("UPDATE live_sessions SET started_at='2026-11-29' WHERE id=$1",[session]);
  await db.query('INSERT INTO lessons VALUES (2,$1,$2)',[teacher,student]);
  await db.query("INSERT INTO live_sessions(id,calendar_lesson_id,teacher_id,status,started_at) VALUES($1,2,$2,'active','2026-11-30')",[nextSession,teacher]);
  await db.query('INSERT INTO live_session_participants VALUES($1,$2)',[nextSession,student]);
  await db.query('INSERT INTO live_material_snapshots(id,session_id,teacher_id,source_plan_id,source_revision,source_version_id,body) VALUES($1,$2,$3,$4,1,$5,$6),($7,$2,$3,$4,2,$5,$8)',[nextSnapshot,nextSession,teacher,plan,version,versionBody,editedSnapshot,{...versionBody,title:'Edited'}]);
  await db.query('UPDATE live_sessions SET material_snapshot_id=$1 WHERE id=$2',[nextSnapshot,nextSession]);
  const nextRead = (id=nextSnapshot) => value('SELECT get_snapshot_progress_with_status($1,$2,$3,$4) AS value',[nextSession,id,student,replacement]);
  await auth('anon');
  assert.deepEqual(await nextRead(),{state:state('teacher','third'),revision:0});
  assert.deepEqual((await nextRead(editedSnapshot)).state,{answers:{},position:null,passed:[]});
  await assert.rejects(() => value('SELECT previous_snapshot_state($1,$2,$3) AS value',[nextSession,nextSnapshot,student]),{code:'42501'});
  await auth('authenticated',teacher);
  assert.equal(Number(await value('SELECT save_snapshot_progress($1,$2,$3,0,$4,null) AS value',[nextSession,nextSnapshot,student,state('new','first')])),1);
  assert.equal((await nextRead()).state.position,'third');
  await assert.rejects(() => value('SELECT save_snapshot_progress($1,$2,$3,0,$4,null) AS value',[nextSession,nextSnapshot,student,state('stale')]),{code:'PT409'});
  await db.exec('RESET ROLE');
  await db.query("UPDATE live_sessions SET status='completed' WHERE id=$1",[session]);
  await auth('anon');
  const historical=await read(replacement);
  assert.equal(historical.snapshot_id,original.id);
  assert.equal(historical.status,'completed');
  assert.equal((await load(original.id,student,replacement)).state.answers['first:text'],'teacher');
  await assert.rejects(()=>save(original.id,3,state('historical overwrite'),replacement),{code:'42501'});
  await db.exec(`
    RESET ROLE;
    -- Date, duration and status already exist for the early-finish regression.
    ALTER TABLE lessons ADD COLUMN time text, ADD COLUMN timezone text;
    CREATE SCHEMA cron;
    CREATE FUNCTION cron.schedule(text,text,text) RETURNS bigint LANGUAGE sql AS 'SELECT 1::bigint';
    UPDATE lessons SET date=current_date-1,time='23:99',timezone='UTC',duration=45,status='conducted' WHERE id=2;
  `);
  await db.exec(scheduledFinishMigration);
  const sweep=()=>db.exec("SELECT finish_due_snapshot_sessions('2026-11-30Z')");
  await auth('authenticated',teacher);
  await assert.rejects(sweep,{code:'42501'});
  await db.exec('RESET ROLE');
  await sweep();
  assert.equal(await value('SELECT status AS value FROM live_sessions WHERE id=$1',[nextSession]),'active');
  await db.exec("UPDATE lessons SET time='00:00',date=current_date+2 WHERE id=2");
  await sweep();
  assert.equal(await value('SELECT status AS value FROM live_sessions WHERE id=$1',[nextSession]),'active');
  await db.exec("UPDATE lessons SET date=current_date-2 WHERE id=2");
  await db.exec("SELECT finish_due_snapshot_sessions('2026-12-01Z')");
  assert.equal(await value('SELECT status AS value FROM live_sessions WHERE id=$1',[nextSession]),'active');
  await db.exec(`UPDATE lessons SET duration=0,
    date=((now() AT TIME ZONE 'UTC')-interval '14 minutes')::date,
    time=to_char((now() AT TIME ZONE 'UTC')-interval '14 minutes','HH24:MI') WHERE id=2`);
  await sweep();
  assert.equal(await value('SELECT status AS value FROM live_sessions WHERE id=$1',[nextSession]),'active');
  await db.exec(`UPDATE lessons SET
    date=((now() AT TIME ZONE 'UTC')-interval '15 minutes')::date,
    time=to_char((now() AT TIME ZONE 'UTC')-interval '15 minutes','HH24:MI') WHERE id=2`);
  await sweep();
  assert.equal(await value('SELECT status AS value FROM live_sessions WHERE id=$1',[nextSession]),'completed');
  await auth('anon');
  assert.equal((await nextRead()).revision,1);
  assert.equal((await nextRead()).status,'completed');
  assert.equal((await nextRead()).state.answers['first:text'],'new');
  await assert.rejects(()=>db.query('SELECT save_snapshot_progress($1,$2,$3,1,$4,$5)',[
    nextSession,nextSnapshot,student,state('late draft'),replacement
  ]),{code:'42501'});
});


test('linked calendar completion is atomic, scoped, idempotent and does not backfill', async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE TABLE lessons(id bigint PRIMARY KEY,teacher_id uuid,status text,price numeric,duration int);
 CREATE TABLE live_sessions(id int PRIMARY KEY,calendar_lesson_id bigint,teacher_id uuid,status text,ended_at timestamptz,material_snapshot_id uuid);
 INSERT INTO lessons VALUES (1,'${teacher}','pending',30,60),(2,'${teacher}','cancelled_free',40,45),(3,'${otherTeacher}','pending',50,90),(4,'${teacher}','pending',60,30),(5,'${teacher}','pending',70,50),(6,'${teacher}','conducted',80,70);
 INSERT INTO live_sessions SELECT id,id,'${teacher}',CASE WHEN id=4 THEN 'completed' ELSE 'active' END,NULL,CASE WHEN id=5 THEN NULL ELSE '${version}'::uuid END FROM lessons;
 `);
 await db.exec(calendarFinishMigration);
 await db.exec("BEGIN; UPDATE live_sessions SET status='completed',ended_at=now() WHERE id=1; ROLLBACK;");
 assert.equal((await db.query('SELECT status FROM lessons WHERE id=1')).rows[0].status,'pending');
 await db.exec("UPDATE live_sessions SET status='completed',ended_at=now();");
 assert.deepEqual((await db.query('SELECT status FROM lessons ORDER BY id')).rows.map(r=>r.status),['conducted','cancelled_free','pending','pending','pending','conducted']);
 assert.deepEqual((await db.query('SELECT price::int,duration FROM lessons WHERE id=1')).rows,[{price:30,duration:60}]);
 await db.exec("UPDATE lessons SET status='cancelled_charge' WHERE id=1; UPDATE live_sessions SET status='completed' WHERE id=1;");
 assert.equal((await db.query('SELECT status FROM lessons WHERE id=1')).rows[0].status,'cancelled_charge');
 assert.equal((await db.query("SELECT has_function_privilege('authenticated','public.pp_finish_linked_calendar_lesson()','EXECUTE') AS allowed")).rows[0].allowed,false);
});

test('F5 after typing and Check: advance only over the exact intermediate write, never a competing edit', async()=>{
 for(const scenario of ['accepted','other','later','late-ack','aborted']){
  const data=new Map(),storage={get length(){return data.size;},key:i=>[...data.keys()][i]??null,
   getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const answer=(value,checked)=>({answers:{'ending:answers':{0:value},'ending:checked':checked},position:'ending',passed:['one']});
  const stored={revision:16,state:answer('om',true)},scope={sessionId:'s',snapshotId:'m',studentId:'l',accessToken:'token'};
  let sent,abort;
  const first=createSnapshotProgress({async rpc(name,args){
   if(name==='get_snapshot_progress_with_status')return {data:structuredClone(stored)};
   sent=structuredClone(args.p_state);
   return new Promise(resolve=>{abort=()=>resolve({error:{message:'navigation aborted'}});});
  }},scope,()=>{},createDurableProgressJournal(storage,'first'),()=>{});
  await first.load();
  void first.enqueue(answer('e',false));
  void first.enqueue(answer('em',false));
  void first.enqueue(answer('em',true));
  const commit=()=>{stored.revision=scenario==='later'?18:17;stored.state=scenario==='other'?answer('x',false):sent;};
  if(scenario!=='late-ack')commit();
  if(scenario==='aborted'){abort();await new Promise(resolve=>setImmediate(resolve));}
  const next=createSnapshotProgress({async rpc(name,args){
   if(name==='get_snapshot_progress_with_status')return {data:structuredClone(stored)};
   if(args.p_revision!==stored.revision)return {error:{code:'PT409'}};
   stored.state=args.p_state;
   return {data:++stored.revision};
  }},scope,()=>{},createDurableProgressJournal(storage,'next'),()=>{});
  await next.load();
  if(scenario==='late-ack')commit();
  assert.deepEqual(next.resume(),answer('em',true));
  await next.retry();
  const conflict=scenario==='other'||scenario==='later';
  assert.equal(next.hasConflict(),conflict,scenario);
  assert.deepEqual(stored.state,conflict?answer(scenario==='other'?'x':'e',false):answer('em',true));
  assert.equal(data.size===0,!conflict);
 }
});
