import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {RealtimeClient} from '@supabase/supabase-js';

const address=port=>'http://127.0.0.1:'+port;
const auth=address(55491), rest=address(55492), storage=address(55494);
const anon=process.env.SNAPSHOT_ANON_JWT, admin=process.env.SNAPSHOT_SERVICE_JWT;
assert.ok(anon&&admin,'Load the synthetic acceptance environment first');
const db='pp-snapshot-acceptance-db-1';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function http(base,path,{key,method='POST',body}={}){
 const response=await fetch(base+path,{method,headers:{
  ...(key?{Authorization:'Bearer '+key,apikey:key}:{}),
  'Content-Type':typeof body==='string'?'text/plain':'application/json'
 },body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)});
 const raw=await response.text();
 let data;try{data=JSON.parse(raw);}catch{data=raw;}
 return {status:response.status,data};
}
function sql(input){
 const identity=spawnSync('docker',['inspect','--format','{{index .Config.Labels "com.docker.compose.project"}}',db],{encoding:'utf8'});
 assert.equal(identity.stdout.trim(),'pp-snapshot-acceptance');
 const result=spawnSync('docker',['exec','-i','-u','postgres',db,'psql','-d','postgres','-U','supabase_admin','-XqAt','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 return result.stdout.trim();
}
async function teacherAccount(){
 const credentials={email:randomUUID()+'@example.test',password:'Test-only-'+randomUUID()};
 const signed=await http(auth,'/signup',{key:anon,body:credentials});
 assert.equal(signed.status,200);
 const login=await http(auth,'/token?grant_type=password',{key:anon,body:credentials});
 assert.equal(login.status,200);
 return login.data;
}

test('GoTrue, PostgREST, PostgreSQL policies and concurrent snapshot progress',async()=>{
 const teacher=await teacherAccount(), other=await teacherAccount();
 const [student,peer,plan,session,nextSession,token,peerToken,changedPlan]=Array.from({length:8},()=>randomUUID());
 const lessonId=Number(String(Date.now()).slice(-9))*2;
 const body={title:'Synthetic snapshot',blocks:[{id:'first'},{id:'next'}],stages:[]};
 sql(`
 CREATE TABLE IF NOT EXISTS public.students(id uuid PRIMARY KEY,teacher_id uuid,archived boolean DEFAULT false);
 CREATE TABLE IF NOT EXISTS public.lessons(id bigint PRIMARY KEY,teacher_id uuid,student_id uuid);
 CREATE TABLE IF NOT EXISTS public.lesson_members(lesson_id bigint,student_id uuid);
 CREATE TABLE IF NOT EXISTS public.live_sessions(id uuid PRIMARY KEY,calendar_lesson_id bigint,teacher_id uuid,status text,
 material_plan_id uuid,material_version_id uuid,started_at timestamptz,ended_at timestamptz,updated_at timestamptz);
 CREATE TABLE IF NOT EXISTS public.live_session_participants(session_id uuid,student_id uuid,PRIMARY KEY(session_id,student_id));
 CREATE TABLE IF NOT EXISTS public.student_portal_access(student_id uuid,teacher_id uuid,access_token uuid);
 CREATE TABLE IF NOT EXISTS public.teaching_lesson_plans(id uuid PRIMARY KEY,teacher_id uuid,revision integer,body jsonb);
 CREATE TABLE IF NOT EXISTS public.teaching_lesson_versions(id uuid PRIMARY KEY,teacher_id uuid,plan_id uuid,body jsonb);
 INSERT INTO students VALUES ('${student}','${teacher.user.id}'),('${peer}','${teacher.user.id}');
 INSERT INTO lessons VALUES (${lessonId},'${teacher.user.id}','${student}'),(${lessonId+1},'${teacher.user.id}','${student}');
 INSERT INTO lesson_members VALUES (${lessonId},'${peer}');
 INSERT INTO live_sessions(id,calendar_lesson_id,teacher_id,status,material_plan_id,started_at)
 VALUES ('${session}',${lessonId},'${teacher.user.id}','ready','${plan}','2026-11-29Z'),
 ('${nextSession}',${lessonId+1},'${teacher.user.id}','ready','${plan}','2026-11-30Z');
 INSERT INTO live_session_participants VALUES ('${session}','${student}'),('${session}','${peer}'),('${nextSession}','${student}');
 INSERT INTO student_portal_access VALUES ('${student}','${teacher.user.id}','${token}'),('${peer}','${teacher.user.id}','${peerToken}');
 INSERT INTO teaching_lesson_plans VALUES ('${plan}','${teacher.user.id}',1,'${JSON.stringify(body)}');
 INSERT INTO teaching_lesson_plans VALUES ('${changedPlan}','${teacher.user.id}',1,'{"title":"Changed material","blocks":[]}');
 `);
 if(sql("SELECT to_regclass('public.live_snapshot_progress') IS NULL;")==='t'){
 sql(await readFile(new URL('../../../legacy/supabase/migrations/027_public_student_lesson_material.sql',import.meta.url),'utf8'));
 sql(`CREATE FUNCTION get_secure_student_lesson_material(p_access_token uuid,p_calendar_lesson_id bigint)
 RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.get_public_student_lesson_material(student_id,p_calendar_lesson_id)
 FROM public.student_portal_access WHERE access_token=p_access_token
 $$;
 REVOKE ALL ON FUNCTION get_secure_student_lesson_material(uuid,bigint) FROM public;
 GRANT EXECUTE ON FUNCTION get_secure_student_lesson_material(uuid,bigint) TO anon,authenticated;`);
 sql(await readFile(new URL('../../../legacy/supabase/drafts/20261129_snapshot_progress_combined.sql',import.meta.url),'utf8'));
 }
 const rpc=(name,body,key=anon)=>http(rest,'/rpc/'+name,{body,key});
 for(let i=0;i<20;i++){
  const health=await rpc('get_teacher_live_snapshot',{p_session_id:session},teacher.access_token);
  if(health.status===200)break;
  if(i===19)assert.equal(health.status,200);
  await wait(250);
 }
 assert.equal((await rpc('start_calendar_live_session',{p_session_id:session},teacher.access_token)).status,204);
 assert.equal((await rpc('get_teacher_live_snapshot',{p_session_id:session},other.access_token)).data,null);
 const view=await rpc('get_secure_student_lesson_material',{p_access_token:token,p_calendar_lesson_id:lessonId});
 assert.equal(view.status,200);
 const snapshot=view.data.snapshot_id;
 const args={p_session_id:session,p_snapshot_id:snapshot,p_student_id:student,p_access_token:token};
 const state={answers:{
  'first:answers':{0:'typed answer'},'bank:placements':{0:2},'matching:answers':{0:1},
  'quiz:answers':{0:[1,2]},'inline:answers':{group:1},'truth:answers':{0:false},
  'columns:answers':{item:'column'},'sentence:answers':{sentence:['tile',null]},
  'letters:answers':{word:['letter-1','letter-2']},'ranking:order':[2,0,1],
  'image:placements':{0:{x:5,y:7,zone:'zone'}},'image-gap:imageGapAnswers':{gap:'word'},
  'media:response':'write after listening'
 },position:'next',passed:['first']};
 const write=(revision,value,ctx=args,key=anon)=>rpc('save_snapshot_progress',{...ctx,p_revision:revision,p_state:value},key);
 const outcomes=await Promise.all([write(0,state),write(0,state)]);
 assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,409]);
 assert.equal(outcomes.find(x=>x.status===409).data.code,'PT409');
 assert.equal((await rpc('get_snapshot_progress',{...args,p_student_id:peer})).data.code,'42501');
 assert.equal((await http(rest,'/live_snapshot_progress',{key:anon,method:'GET'})).data.code,'42501');
 const peerState=await rpc('get_snapshot_progress',{...args,p_student_id:peer,p_access_token:peerToken});
 assert.equal(peerState.data.revision,0);
 assert.equal((await write(1,{...state,position:'first'},{...args,p_access_token:null},teacher.access_token)).status,200);
 assert.deepEqual((await rpc('get_snapshot_progress',args)).data.state,state);
 const review=await rpc('get_snapshot_finish_state',{p_session_id:session},teacher.access_token);
 assert.equal(review.status,200);
 assert.deepEqual(review.data.revisions,{[student]:2,[peer]:0});
 const finishArgs={p_session_id:session,p_snapshot_id:snapshot,p_revisions:review.data.revisions};
 assert.equal((await rpc('finish_calendar_live_session',finishArgs)).data.code,'42501');
 assert.equal((await rpc('finish_calendar_live_session',{...finishArgs,p_revisions:{}},teacher.access_token)).status,409);
 assert.equal((await rpc('finish_calendar_live_session',finishArgs,teacher.access_token)).status,412);
 const acknowledge=(p_student_id,p_revision,p_access_token)=>rpc('acknowledge_snapshot_finish',{p_session_id:session,p_snapshot_id:snapshot,p_student_id,p_revision,p_access_token});
 assert.equal((await acknowledge(student,2,peerToken)).data.code,'42501');
 assert.equal((await acknowledge(student,1,token)).status,409);
 assert.equal((await acknowledge(student,2,token)).status,204);
 assert.equal((await acknowledge(peer,0,peerToken)).status,204);
 assert.equal((await rpc('finish_calendar_live_session',finishArgs,teacher.access_token)).status,204);
 assert.equal((await rpc('finish_calendar_live_session',finishArgs,teacher.access_token)).status,204);
 const historical=await rpc('get_secure_student_lesson_material',{p_access_token:token,p_calendar_lesson_id:lessonId});
 assert.equal(historical.data.status,'completed');
 assert.equal(historical.data.snapshot_id,snapshot);
 assert.equal((await write(2,state)).data.code,'42501');
 assert.equal((await rpc('start_calendar_live_session',{p_session_id:nextSession},teacher.access_token)).status,204);
 const next=await rpc('get_secure_student_lesson_material',{p_access_token:token,p_calendar_lesson_id:lessonId+1});
 const resumed=await rpc('get_snapshot_progress',{...args,p_session_id:nextSession,p_snapshot_id:next.data.snapshot_id});
 assert.deepEqual(resumed.data,{state,revision:0});
 const change=p_material_plan_id=>rpc('change_calendar_live_material',{p_session_id:nextSession,p_material_plan_id,p_material_version_id:null},teacher.access_token);
 assert.equal((await change(changedPlan)).status,204);
 const changed=await rpc('get_secure_student_lesson_material',{p_access_token:token,p_calendar_lesson_id:lessonId+1});
 assert.notEqual(changed.data.snapshot_id,next.data.snapshot_id);
 assert.equal((await write(0,state,{...args,p_session_id:nextSession,p_snapshot_id:next.data.snapshot_id})).data.code,'42501');
 assert.deepEqual((await rpc('get_snapshot_progress',{...args,p_session_id:nextSession,p_snapshot_id:changed.data.snapshot_id})).data.state,{answers:{},position:null,passed:[]});
 assert.equal((await change(plan)).status,204);
 assert.equal((await rpc('get_secure_student_lesson_material',{p_access_token:randomUUID(),p_calendar_lesson_id:lessonId+1})).data,null);
 if(process.env.SNAPSHOT_TEST_BROWSER_FILE){
  const clean={answers:{},position:'first',passed:[]};
  assert.equal((await write(0,clean,{...args,p_session_id:nextSession,p_snapshot_id:next.data.snapshot_id})).status,200);
  await writeFile(process.env.SNAPSHOT_TEST_BROWSER_FILE,JSON.stringify({
   token,session:nextSession,snapshot:next.data.snapshot_id,student
  }),{flag:'wx'});
 }
});

test('Storage signs a private synthetic object and rejects unsigned read',async()=>{
 const bucket='snapshot-'+randomUUID();
 assert.equal((await http(storage,'/bucket',{key:admin,body:{id:bucket,name:bucket,public:false}})).status,200);
 const path='/object/'+bucket+'/sample.txt';
 assert.equal((await http(storage,path,{key:admin,body:'synthetic media'})).status,200);
 assert.ok((await http(storage,path,{key:anon,method:'GET'})).status>=400);
 const signed=await http(storage,'/object/sign/'+bucket+'/sample.txt',{key:admin,body:{expiresIn:60}});
 assert.equal(signed.status,200);
 const result=await http(storage,signed.data.signedURL,{method:'GET'});
 assert.equal(result.status,200);
 assert.equal(result.data,'synthetic media');
});

test('Realtime transports live navigation between two independent clients',async()=>{
 const endpoint='ws://127.0.0.1:55493/socket';
 const clients=Array.from({length:2},()=>new RealtimeClient(endpoint,{params:{apikey:anon}}));
 const topic='classroom-follow:'+randomUUID();
 const channels=clients.map(client=>client.channel(topic));
 try{
  const received=new Promise(resolve=>channels[1].on('broadcast',{event:'lesson-navigation'},resolve));
  await Promise.all(channels.map(channel=>new Promise((resolve,reject)=>{
   channel.subscribe(status=>{if(status==='SUBSCRIBED')resolve();else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')reject(Error(status));});
  })));
  await channels[0].send({type:'broadcast',event:'lesson-navigation',payload:{type:'teacher-position',exerciseId:'next'}});
  const message=await Promise.race([received,wait(6000).then(()=>{throw Error('No navigation received');})]);
  assert.equal(message.payload.exerciseId,'next');
 }finally{for(const client of clients)client.disconnect();}
});
