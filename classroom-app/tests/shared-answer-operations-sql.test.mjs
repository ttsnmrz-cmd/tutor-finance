import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const teacher=uuid(1),student=uuid(2),peer=uuid(3),session=uuid(4),snapshot=uuid(5),token=uuid(6),other=uuid(7);
const source=await readFile(new URL('../../legacy/supabase/drafts/20261129_snapshot_progress_combined.sql',import.meta.url),'utf8');
const candidate=await readFile(new URL('../../legacy/supabase/drafts/20261207_pp384_private_answer_operations.sql',import.meta.url),'utf8');
const transportMigration=await readFile(new URL('../../legacy/supabase/drafts/20261207_pp384_gated_answer_transport.sql',import.meta.url),'utf8');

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
 await db.query('INSERT INTO live_material_snapshots VALUES ($1,$2,$3,$4,null,$5)',[snapshot,session,teacher,uuid(8),{blocks:[{id:'gap',type:'gaps',choiceMode:'typed',items:[{},{},{},{}]},{id:'match',type:'matching',items:[{},{},{}]},{id:'image',type:'text',choiceMode:'image_labeling',labelZones:[{id:'zone',answer:'word'}],labelDistractors:['two','three','four']},{id:'order',type:'ranking',items:[{},{},{}]},{id:'free',type:'text',editorFormatting:{content:{plain:'Write □',html:'<p>Write <span data-answer-field="12345678-1234-4123-8123-123456789012">□</span></p>'}}},
 {id:'sentence',type:'ranking',choiceMode:'sentence',items:[{sentenceId:'s1',sentenceTiles:[{id:'a'},{id:'b'},{id:'c'}]},{sentenceId:'s2',sentenceTiles:[{id:'d'},{id:'e'}]}]},
 {id:'letters',type:'ranking',choiceMode:'letters',items:[{letterWordId:'w1',expected:'été'}]},
 {id:'bank',type:'gaps',content:'____ ____',items:[{expected:'one'},{expected:'two'}]},
 {id:'drag',type:'gaps',content:'____ ____',items:[{options:['one','two']},{options:['two','three']}]},
 {id:'media',type:'video',mediaFiles:[{id:'audio1',kind:'audio'},{id:'video1',kind:'video'}]},{id:'hidden',hiddenFromStudent:true},{id:'hw',scope:'homework'}]}]);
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

 // Gated transport is installed only after the private core. Exercise it as
 // database owner; the actual roles cannot call it until explicit activation.
 await db.exec(await readFile(new URL('../../legacy/supabase/migrations/20261204_snapshot_progress_completion_status.sql',import.meta.url),'utf8'));
 await db.exec(transportMigration);
 const boardSQL=await readFile(new URL('../../legacy/supabase/drafts/20261229_free_board.sql',import.meta.url),'utf8');
 await db.exec(boardSQL);
 await db.exec(boardSQL);
 const board={id:'board',type:'text',choiceMode:'gallery',freeBoard:true,items:[{prompt:'Hi'}]};
 const boardMove={x:.25,y:.75,round:'board',z:1};
 const validateBoard=(item,value,block=board)=>db.query('SELECT public.pp384_validate_intent($1,$2)',[block,{block:'board',field:'answers',kind:'set',item,value}]);
 await validateBoard('t0',boardMove);
 await validateBoard('a1',{...boardMove,text:'Hello'});
 await validateBoard('shuffle',boardMove);
 await assert.rejects(validateBoard('t1',boardMove));
 await assert.rejects(validateBoard('t0',{...boardMove,x:2}));
 await assert.rejects(validateBoard('t0',boardMove,{...board,freeBoard:false}));
 const imageGapMigration=await readFile(new URL('../../legacy/supabase/drafts/20261218_image_gap_typing.sql',import.meta.url),'utf8');
 const oldGap={id:'old',type:'text',choiceMode:'image_gap',imageGapMode:'drag',labelZones:[{id:'z',answer:'word'}]};
 const validateGap=change=>db.query('SELECT public.pp384_validate_intent($1,$2)',[oldGap,{block:'old',kind:'set',field:'imageGapAnswers',item:'z',value:'word',...change}]);
 const legacyPlacement={kind:'place',field:'imageGapPlaced',value:0,exclusive:'value'};

 await validateGap(legacyPlacement);
 await assert.rejects(validateGap({}),/Unsupported or invalid answer intent/);
 await db.exec(imageGapMigration);
 await validateGap({});
 await validateGap(legacyPlacement);
 await assert.rejects(validateGap({item:'unknown'}),/Unsupported or invalid answer intent/);
 await assert.rejects(validateGap({value:2}),/Unsupported or invalid answer intent/);

 // A release retry must preserve the validator and its existing privileges.
 const validator=await query("SELECT pg_get_functiondef('public.pp384_validate_intent(jsonb,jsonb)'::regprocedure) AS value");
 await db.exec(imageGapMigration);
 assert.equal(await query("SELECT pg_get_functiondef('public.pp384_validate_intent(jsonb,jsonb)'::regprocedure) AS value"),validator);
 for(const role of ['anon','authenticated']){
  assert.equal(await query("SELECT has_function_privilege($1,'public.pp384_validate_intent(jsonb,jsonb)','EXECUTE') AS value",[role]),false);
  assert.equal(await query("SELECT has_function_privilege($1,'public.pp384_read_transport(uuid,uuid,uuid,uuid,uuid)','EXECUTE') AS value",[role]),false);
  assert.equal(await query("SELECT has_function_privilege($1,'public.pp384_send_transport(uuid,uuid,uuid,uuid,uuid,bigint,uuid,uuid,bigint,jsonb,uuid)','EXECUTE') AS value",[role]),false);
  assert.equal(await query("SELECT has_table_privilege($1,'public.pp384_live_permits','SELECT') AS value",[role]),false);
 }
 await db.query("UPDATE public.live_sessions SET status='active' WHERE id=$1",[session]);
 const w1=uuid(101),w2=uuid(102),w3=uuid(103),w4=uuid(104),w5=uuid(105);
 const read=(writer,key=token,learner=student)=>query('SELECT public.pp384_read_transport($1,$2,$3,$4,$5) AS value',[session,snapshot,learner,key,writer]);
 const send=(writer,seq,previous,id,base,intent,permit=null,key=token,learner=student)=>query(
  'SELECT public.pp384_send_transport($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS value',
  [session,snapshot,learner,key,writer,seq,previous===null?null:uuid(previous),uuid(id),base,intent,permit]);
 const intent=(item,value)=>({block:'gap',kind:'set',field:'answers',item,value});
 await assert.rejects(read(w1),/not enabled/);
 await query('SELECT public.pp384_enable_scope($1,$2,$3) AS value',[session,snapshot,student]);
 assert.equal((await query('SELECT public.get_snapshot_progress_with_status($1,$2,$3,$4) AS value',[session,snapshot,student,token])).protocol,'shared-answers-v1');
 assert.equal((await query('SELECT public.get_snapshot_progress_with_status($1,$2,$3,null) AS value',[session,snapshot,peer])).protocol,undefined);
 await assert.rejects(read(w1,other),/Progress unavailable/);
 await assert.rejects(read(w1,token,peer),/Progress unavailable/);
 // Simulate the installed platform access check without requiring the
 // full administration schema in this minimal PGlite fixture.
 await db.exec("CREATE FUNCTION public.platform_teacher_access_mode() RETURNS text LANGUAGE sql AS 'SELECT ''blocked''::text';");
 await assert.rejects(read(w2,null),/Teacher account restricted/);
 await assert.rejects(send(w2,1,null,109,0,intent('0','blocked teacher'),null,null),/Teacher account restricted/);
 await db.exec("DROP FUNCTION public.platform_teacher_access_mode();");
 const initial=await read(w1),second=await read(w2,null),third=await read(w3);
 assert.equal(initial.revision,second.revision);assert.ok(initial.permit&&second.permit);
 assert.notEqual(initial.permit,second.permit);
 await assert.rejects(query('SELECT public.save_snapshot_progress($1,$2,$3,$4,$5,$6) AS value',[session,snapshot,student,initial.revision,initial.state,token]),/Shared answer protocol required/);
 const peerRead=await query('SELECT public.get_snapshot_progress($1,$2,$3,null) AS value',[session,snapshot,peer]);
 assert.equal(await query('SELECT public.save_snapshot_progress($1,$2,$3,$4,$5,null) AS value',[session,snapshot,peer,peerRead.revision,peerRead.state]),1);
 await assert.rejects(send(w1,1,null,110,initial.revision,intent('999','invalid'),initial.permit),/Unsupported or invalid/);
 await assert.rejects(send(w1,2,null,110,initial.revision,intent('0','invalid'),initial.permit),/Missing operation predecessor/);
 const first=await send(w1,1,null,111,initial.revision,intent('0','student first'),initial.permit);
 assert.equal(first.outcome,'accepted');
 const last=await send(w2,1,null,112,second.revision,intent('0','teacher last'),second.permit,null);
 assert.equal(last.state.answers['gap:answers']['0'],'teacher last');assert.ok(last.permit);
 const stale=await send(w3,1,null,113,third.revision,intent('0','old'),null);
 assert.equal(stale.outcome,'superseded');assert.equal(stale.revision,last.revision);
 const independent=await send(w3,2,113,114,third.revision,intent('1','offline independent'),null);
 assert.equal(independent.outcome,'accepted');
 const causal=await send(w3,3,114,115,third.revision,intent('1','offline followup'),null);
 assert.equal(causal.outcome,'accepted');assert.equal(causal.state.answers['gap:answers']['1'],'offline followup');
 const duplicate=await send(w3,3,114,115,third.revision,intent('1','offline followup'),null);
 assert.equal(duplicate.duplicate,true);assert.equal(duplicate.revision,causal.revision);
 const freshTeacher=await read(w2,null);
 const peerEdit=await send(w2,2,112,116,freshTeacher.revision,intent('1','teacher newer'),freshTeacher.permit,null);
 const blocked=await send(w3,4,115,117,third.revision,intent('1','offline stale after peer'),null);
 assert.equal(blocked.outcome,'superseded');assert.equal(blocked.state.answers['gap:answers']['1'],'teacher newer');
 // Borrowed and expired permits do not allow stale overwrites.
 const borrowed=await send(w4,1,null,118,third.revision,intent('0','borrowed'),third.permit);
 assert.equal(borrowed.outcome,'superseded');
 const expiring=await read(w5);
 const teacherNow=await read(w2,null);
 const newer=await send(w2,3,116,119,teacherNow.revision,intent('2','new teacher'),teacherNow.permit,null);
 await db.query("UPDATE public.pp384_live_permits SET expires_at=now()-interval '1 second' WHERE id=$1",[expiring.permit]);
 const expired=await send(w5,1,null,120,expiring.revision,intent('2','expired'),expiring.permit);
 assert.equal(expired.outcome,'superseded');assert.equal(expired.revision,newer.revision);
 // A replayed reset cannot hide intervening peer writes even if the same
 // writer later touched a different item in the block.
 const ownAfterPeer=await send(w3,5,117,121,third.revision,intent('3','independent last'),null);
 assert.equal(ownAfterPeer.outcome,'accepted');
 const reset=await send(w3,6,121,122,third.revision,{block:'gap',kind:'reset'},null);
 assert.equal(reset.outcome,'superseded');
 assert.equal(reset.state.answers['gap:answers']['1'],'teacher newer');
 // Validate actual material IDs and apply only explicit tile movements.
 const w6=uuid(106);
 let current=await read(w6);
 const free={block:'free',kind:'scalar',field:'free-field:12345678-1234-4123-8123-123456789012',value:'written'};
 await assert.rejects(send(w6,1,null,130,current.revision,{...free,field:'free-field:99999999-9999-9999-9999-999999999999'},current.permit),/Unsupported or invalid/);
 current=await send(w6,1,null,130,current.revision,free,current.permit);
 assert.equal(current.state.answers['free:free-field:12345678-1234-4123-8123-123456789012'],'written');
 const tile=(block,item,tile,slot,size)=>({block,kind:'tile',field:'answers',item,tile,slot,size});
 await assert.rejects(send(w6,2,130,131,current.revision,tile('sentence','s1','foreign',0,3),current.permit),/Unsupported or invalid/);
 current=await send(w6,2,130,131,current.revision,tile('sentence','s1','a',0,3),current.permit);
 current=await send(w6,3,131,132,current.revision,tile('sentence','s1','b',1,3),current.permit);
 current=await send(w6,4,132,133,current.revision,tile('sentence','s1','a',1,3),current.permit);
 assert.deepEqual(current.state.answers['sentence:answers'].s1,['b','a',null]);
 current=await send(w6,5,133,134,current.revision,tile('sentence','s1','a',null,3),current.permit);
 assert.deepEqual(current.state.answers['sentence:answers'].s1,['b',null,null]);
 current=await send(w6,6,134,135,current.revision,tile('sentence','s2','e',0,2),current.permit);
 assert.deepEqual(current.state.answers['sentence:answers'],{s1:['b',null,null],s2:['e',null]});
 current=await send(w6,7,135,136,current.revision,tile('letters','w1','w1-2',0,3),current.permit);
 assert.deepEqual(current.state.answers['letters:answers'].w1,['w1-2',null,null]);
 await assert.rejects(send(w6,8,136,137,current.revision,tile('letters','w1','w1-3',0,3),current.permit),/Unsupported or invalid/);
 const bank=(block,item,value)=>({block,kind:'place',field:'placements',exclusive:'value',item,value});
 current=await send(w6,8,136,137,current.revision,bank('bank','0',1),current.permit);
 current=await send(w6,9,137,138,current.revision,bank('bank','1',1),current.permit);
 assert.deepEqual(current.state.answers['bank:placements'],{'1':1});
 current=await send(w6,10,138,139,current.revision,bank('drag','0',2),current.permit);
 assert.deepEqual(current.state.answers['drag:placements'],{'0':2});
 await assert.rejects(send(w6,11,139,140,current.revision,bank('drag','0',3),current.permit),/Unsupported or invalid/);
 const navigation=await read(w6);
 await assert.rejects(send(w2,4,119,150,navigation.revision,{block:'bank',kind:'navigate'},null,null),/Student navigation only/);
 current=await send(w6,11,139,150,navigation.revision,{block:'bank',kind:'navigate'},navigation.permit);
 assert.equal(current.state.position,'bank');
 current=await send(w6,12,150,151,current.revision,{block:'bank',kind:'pass'},current.permit);
 assert.ok(current.state.passed.includes('bank'));
 assert.deepEqual(current.state.answers['drag:placements'],{'0':2});
 // Shared presentation hotfix, both roles, stale Check, independent edits and media.
 await db.exec(await readFile(new URL('../../legacy/supabase/drafts/20261207_pp384_shared_presentation.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../../legacy/supabase/drafts/pp527_persistent_check_feedback.sql',import.meta.url),'utf8'));
 for(const role of ['anon','authenticated'])assert.equal(await query("SELECT has_function_privilege($1,'public.pp527_retain_check_feedback(jsonb,jsonb,text,text,text)','EXECUTE') AS value",[role]),false);
 const publish=(writer,observed,block,kind='check',id=null,value=null,key=token,learner=student)=>query(
  'SELECT public.pp384_publish_presentation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS value',
  [session,snapshot,learner,key,writer,observed.revision,observed.permit,block,kind,id,value]);
 const studentView=await read(w6),teacherView=await read(w2,null);
 await publish(w6,studentView,'gap');
 assert.equal((await read(w2,null)).state.answers['gap:checked'],true);
 assert.deepEqual((await read(w2,null)).state.answers['gap:check-feedback'],{version:1,dirty:{}});
 await assert.rejects(publish(w2,teacherView,'gap','check',null,null,null),/Check revision changed/);
 await publish(w2,await read(w2,null),'match','check',null,null,null);
 assert.equal((await read(w6)).state.answers['match:checked'],true);
 const preMedia=await read(w6);
 await publish(w6,preMedia,'media','media','audio1',{paused:false,position:6,rate:1,at:0});
 let shared=await read(w2,null);
 assert.equal(shared.state.answers['media:media:audio1'].paused,false);
 assert.equal(shared.state.answers['media:media:audio1'].position,6);
 assert.ok(shared.state.answers['media:media:audio1'].at>0);
 assert.equal(shared.state.answers['gap:checked'],true);
 await publish(w2,shared,'media','media','audio1',{paused:true,position:10,rate:1},null);
 assert.equal((await read(w6)).state.answers['media:media:audio1'].paused,true);
 await assert.rejects(publish(w6,await read(w6),'media','media','foreign',{paused:false,position:0,rate:1}),/Media target unavailable/);
 await assert.rejects(publish(w6,await read(w6),'hidden'),/Presentation target unavailable/);
 await assert.rejects(publish(w6,await read(w6),'gap','check',null,null,other),/Progress unavailable/);
 await assert.rejects(publish(w6,await read(w6),'gap','check',null,null,null,peer),/not enabled/);
 await assert.rejects(publish(w6,{...await read(w6),permit:null},'gap'),/expired/);
 let editBase=await read(w6);
 current=await send(w6,13,151,152,editBase.revision,intent('0','after check'),editBase.permit);
 assert.equal(current.state.answers['gap:checked'],undefined);
 assert.deepEqual(current.state.answers['gap:check-feedback'],{version:1,dirty:{answers:{'0':true}}});
 assert.equal(current.state.answers['match:checked'],true);
 assert.equal(current.state.answers['media:media:audio1'].paused,true);
 await db.query("UPDATE public.live_sessions SET status='completed' WHERE id=$1",[session]);
 await assert.rejects(publish(w6,editBase,'gap'),/Progress unavailable/);
 assert.equal((await read(w1)).completed,true);
 await assert.rejects(send(w1,2,111,123,reset.revision,intent('0','late'),null),/Progress unavailable/);
});

test('rollout is default-off, enrolls new pilot lessons only and preserves active lessons when paused',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 const query=async(sql,params=[]) => (await db.query(sql,params)).rows[0]?.value;
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE TABLE public.live_sessions(id uuid PRIMARY KEY,teacher_id uuid,status text,started_at timestamptz,material_snapshot_id uuid);
 CREATE TABLE public.live_material_snapshots(session_id uuid,id uuid,PRIMARY KEY(session_id,id));
 CREATE TABLE public.live_session_participants(session_id uuid REFERENCES public.live_sessions ON DELETE CASCADE,student_id uuid,PRIMARY KEY(session_id,student_id));
 CREATE TABLE public.pp384_enabled_scopes(session_id uuid,snapshot_id uuid,student_id uuid,PRIMARY KEY(session_id,snapshot_id,student_id),
 FOREIGN KEY(session_id,snapshot_id) REFERENCES public.live_material_snapshots(session_id,id) ON DELETE CASCADE,
 FOREIGN KEY(session_id,student_id) REFERENCES public.live_session_participants(session_id,student_id) ON DELETE CASCADE);
 `);
 const pilot=uuid(501),nonPilot=uuid(502),old=uuid(503),fresh=uuid(504),otherSession=uuid(505),later=uuid(506),off=uuid(507),first=uuid(510),second=uuid(511);
 const create=async(id,owner,status='ready')=>{
  await db.query("INSERT INTO public.live_sessions VALUES($1,$2,$3,CASE WHEN $3='active' THEN clock_timestamp() ELSE NULL END,NULL)",[id,owner,status]);
  await db.query('INSERT INTO public.live_material_snapshots VALUES($1,$2),($1,$3)',[id,first,second]);
  await db.query('INSERT INTO public.live_session_participants VALUES($1,$2)',[id,student]);
  await db.query('UPDATE public.live_sessions SET material_snapshot_id=$2 WHERE id=$1',[id,first]);
 };
 const start=async id=>db.query("UPDATE public.live_sessions SET status='active',started_at=coalesce(started_at,clock_timestamp()) WHERE id=$1",[id]);
 const count=async id=>Number(await query('SELECT count(*) AS value FROM public.pp384_enabled_scopes WHERE session_id=$1',[id]));
 await create(old,pilot,'active');
 await db.exec(await readFile(new URL('../../legacy/supabase/drafts/20261207_pp384_rollout.sql',import.meta.url),'utf8'));
 await create(off,pilot);await start(off);assert.equal(await count(off),0);
 await db.query('INSERT INTO public.pp384_rollout_teachers(teacher_id) VALUES($1)',[pilot]);
 for(const role of ['anon','authenticated']){
  assert.equal(await query("SELECT has_table_privilege($1,'public.pp384_rollout_teachers','INSERT') AS value",[role]),false);
  assert.equal(await query("SELECT has_function_privilege($1,'public.pp384_rollout_session_trigger()','EXECUTE') AS value",[role]),false);
 }
 await start(old);
 await db.query('UPDATE public.live_sessions SET material_snapshot_id=$2 WHERE id=$1',[old,second]);
 await db.query('INSERT INTO public.live_session_participants VALUES($1,$2)',[old,peer]);
 assert.equal(await count(old),0);
 await start(off);assert.equal(await count(off),0);
 await create(otherSession,nonPilot);await start(otherSession);assert.equal(await count(otherSession),0);
 await create(fresh,pilot);assert.equal(await count(fresh),0);await start(fresh);assert.equal(await count(fresh),1);
 await db.query('INSERT INTO public.live_session_participants VALUES($1,$2)',[fresh,peer]);assert.equal(await count(fresh),2);
 await db.query('DELETE FROM public.pp384_rollout_teachers WHERE teacher_id=$1',[pilot]);
 await db.query('UPDATE public.live_sessions SET material_snapshot_id=$2 WHERE id=$1',[fresh,second]);assert.equal(await count(fresh),4);
 await create(later,pilot);await start(later);assert.equal(await count(later),0);
 await db.query("UPDATE public.live_sessions SET status='completed' WHERE id=$1",[fresh]);assert.equal(await count(fresh),4);
});
