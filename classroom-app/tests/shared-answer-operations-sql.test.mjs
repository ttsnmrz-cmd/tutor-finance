import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const teacher=uuid(1),student=uuid(2),peer=uuid(3),session=uuid(4),snapshot=uuid(5),token=uuid(6),other=uuid(7);
const source=await readFile(new URL('../../legacy/supabase/drafts/20261129_snapshot_progress_combined.sql',import.meta.url),'utf8');
const candidate=await readFile(new URL('../../legacy/supabase/drafts/20261207_pp384_private_answer_operations.sql',import.meta.url),'utf8');

test('private #384 SQL transaction: atomic edits, receipts, replay, permissions and completion',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 const query=async(sql,params=[]) => (await db.query(sql,params)).rows[0]?.value;
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
 $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE TABLE students(id uuid PRIMARY KEY,teacher_id uuid,archived boolean DEFAULT false);
 CREATE TABLE lessons(id bigint PRIMARY KEY,teacher_id uuid,student_id uuid);
 CREATE TABLE lesson_members(lesson_id bigint,student_id uuid);
 CREATE TABLE live_sessions(id uuid PRIMARY KEY,calendar_lesson_id bigint,teacher_id uuid,status text,material_snapshot_id uuid,started_at timestamptz);
 CREATE TABLE live_material_snapshots(id uuid PRIMARY KEY,session_id uuid,teacher_id uuid,source_plan_id uuid,source_version_id uuid,body jsonb,UNIQUE(session_id,id));
 CREATE TABLE live_session_participants(session_id uuid,student_id uuid,PRIMARY KEY(session_id,student_id));
 CREATE TABLE student_portal_access(student_id uuid,teacher_id uuid,access_token uuid);
 INSERT INTO students VALUES ('${student}','${teacher}'),('${peer}','${teacher}');
 INSERT INTO lessons VALUES (1,'${teacher}','${student}');
 INSERT INTO lesson_members VALUES (1,'${peer}');
 INSERT INTO live_sessions VALUES ('${session}',1,'${teacher}','active','${snapshot}',now());
 INSERT INTO live_session_participants VALUES ('${session}','${student}'),('${session}','${peer}');
 INSERT INTO student_portal_access VALUES ('${student}','${teacher}','${token}');
 `);
 await db.query('INSERT INTO live_material_snapshots VALUES ($1,$2,$3,$4,null,$5)',[snapshot,session,teacher,uuid(8),{blocks:['gap','match','image','order'].map(id=>({id,scope:'lesson'})).concat([{id:'hidden',hiddenFromStudent:true},{id:'hw',scope:'homework'}])}]);
 // Install the real repository progress schema, authorization and legacy writer.
 const start=source.indexOf('CREATE TABLE public.live_snapshot_progress (');
 const end=source.indexOf('CREATE TABLE public.live_snapshot_finish_ack (');
 assert.ok(start>=0&&end>start);
 await db.exec(source.slice(start,end));
 await db.exec(candidate);
 const auth=subject=>query("SELECT set_config('request.jwt.claim.sub',$1,false) AS value",[subject]);
 const apply=(id,op,replay=false,key=token,learner=student)=>query(
  'SELECT public.pp384_apply_answer_op_internal($1,$2,$3,$4,$5,$6,$7) AS value',
  [session,snapshot,learner,key,uuid(id),op,replay]);
 const set=(base,item,value)=>({block:'gap',field:'answers',kind:'set',base,item,value});
 const get=()=>query('SELECT public.get_snapshot_progress($1,$2,$3,$4) AS value',[session,snapshot,student,token]);
 for(const role of ['anon','authenticated']){
  assert.equal(await query("SELECT has_function_privilege($1,'public.pp384_apply_answer_op_internal(uuid,uuid,uuid,uuid,uuid,jsonb,boolean)','EXECUTE') AS value",[role]),false);
  assert.equal(await query("SELECT has_function_privilege($1,'public.pp384_reduce_answer_op(jsonb,jsonb,bigint,bigint,jsonb,boolean)','EXECUTE') AS value",[role]),false);
  assert.equal(await query("SELECT has_table_privilege($1,'public.pp384_answer_receipts','SELECT') AS value",[role]),false);
 }
 await assert.rejects(apply(10,set(0,'a','bad'),false,other),/Progress unavailable/);
 await assert.rejects(apply(10,set(0,'a','bad'),false,token,peer),/Progress unavailable/);
 await auth(other);
 await assert.rejects(apply(10,set(0,'a','bad'),false,null),/Progress unavailable/);
 await auth(teacher);
 await assert.rejects(apply(10,{...set(0,'a','bad'),block:'hidden'}),/Answer target unavailable/);
 await assert.rejects(apply(10,{...set(0,'a','bad'),block:'hw'}),/Answer target unavailable/);
 let r=await apply(11,set(0,'a','student'));assert.equal(r.revision,1);
 r=await apply(12,set(0,'b','teacher'),false,null);
 assert.deepEqual(r.state.answers['gap:answers'],{a:'student',b:'teacher'});
 r=await apply(13,set(0,'a','latest'),false,null);assert.equal(r.state.answers['gap:answers'].a,'latest');
 r=await apply(14,set(0,'a','stale'),true);assert.equal(r.status,'superseded');assert.equal(r.revision,3);
 r=await apply(15,set(0,'c','offline independent'),true);assert.equal(r.status,'accepted');
 r=await apply(15,set(0,'c','offline independent'),true);assert.equal(r.duplicate,true);assert.equal(r.revision,4);
 await assert.rejects(apply(15,set(0,'c','changed payload'),true),/Operation ID already used/);
 assert.equal(await query("SELECT operation->>'value' AS value FROM public.pp384_answer_receipts WHERE operation_id=$1",[uuid(14)]),'stale');
 const place=(base,item,value)=>({block:'match',field:'answers',kind:'place',exclusive:'value',base,item,value});
 await apply(16,place(4,'0',0));
 r=await apply(17,place(4,'1',0));assert.deepEqual(r.state.answers['match:answers'],{'1':0});
 r=await apply(18,place(4,'2',0),true);assert.equal(r.status,'superseded');
 const image=(item,zone)=>({block:'image',field:'placements',kind:'place',exclusive:'zone',base:6,item,value:{x:1,y:2,zone}});
 await apply(19,image('0','zone'));await apply(20,image('1','zone'));await apply(21,image('2',null));r=await apply(22,image('3',null));
 assert.deepEqual(Object.keys(r.state.answers['image:placements']).sort(),['1','2','3']);
 const move=(item,before,initial)=>({block:'order',field:'order',kind:'move',base:10,item,before,...(initial?{initial}:{})});
 await apply(23,move('c','a',['a','b','c']));r=await apply(24,move('b','c'));
 assert.deepEqual(r.state.answers['order:order'],['b','c','a']);
 r=await apply(25,move('a','b'),true);assert.equal(r.status,'superseded');
 r=await apply(26,{block:'gap',kind:'reset',base:12});
 assert.equal(r.state.answers['gap:answers'],undefined);assert.deepEqual(r.state.answers['match:answers'],{'1':0});
 r=await apply(27,set(12,'d','old'),true);assert.equal(r.status,'superseded');
 // Existing writer may still be active during this private-only slice.
 const before=await get();
 const legacy={...before.state,answers:{...before.state.answers,'gap:checked':true},position:'order',passed:['gap']};
 await query('SELECT public.save_snapshot_progress($1,$2,$3,$4,$5,$6) AS value',[session,snapshot,student,before.revision,legacy,token]);
 r=await apply(28,set(before.revision,'z','stale legacy'),true);assert.equal(r.status,'superseded');
 r=await apply(29,set(r.revision,'z','current'),false,null);
 assert.equal(r.state.answers['gap:checked'],undefined);assert.equal(r.state.position,'order');assert.deepEqual(r.state.passed,['gap']);
 assert.deepEqual((await get()).state,r.state);
 await db.query("UPDATE public.live_sessions SET status='completed' WHERE id=$1",[session]);
 await assert.rejects(apply(30,set(r.revision,'z','late')),/Progress unavailable/);
 assert.deepEqual((await get()).state,r.state);
});
