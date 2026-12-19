import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {PGlite} from '@electric-sql/pglite';

const source=readFileSync(new URL('../../legacy/js/app.js',import.meta.url),'utf8');
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
function client(rpc,search='?token=test'){
 const context={supabaseClient:{rpc},location:{search},URLSearchParams,document:{hidden:false},
  navigator:{onLine:true},publicStudent:{id:'s'},publicStudentPayments:[],console:{warn(){}},
  time:5000,paints:0};
 context.Date={now:()=>context.time};
 context.renderPublicStudentFinances=()=>context.paints++;
 return Object.assign(context,runInNewContext(
  part('const ppSecureStudentRpcNames=','async function initPublicStudent(')+
  part('async function* ppHistoryPages','async function renderPublicLessonsHistory')+
  part('let publicFinanceRefreshStarted','function startPublicFinanceRefresh(')+
  ';({pages:ppHistoryPages,refresh:refreshPublicStudentFinances})',context));
}
const lessons=Array.from({length:100},(_,i)=>({id:i+1}));
test('100 lessons use two authorized pages, preserve order and stop after unmount',async()=>{
 const calls=[];
 const c=client(async(name,args)=>{calls.push([name,args]);return {data:{2:{plain:'excerpt'}}};});
 const layout={isConnected:true};
 const rows=(await Array.fromAsync(c.pages(lessons,'s',layout))).flat();
 assert.equal(calls.length,2);
 assert.deepEqual(Array.from(rows,r=>r.l.id),lessons.map(l=>l.id));
 assert.equal(rows[1].data.plain,'excerpt');
 for(const [name,args] of calls){
  assert.equal(name,'get_secure_calendar_note_summaries');
  assert.equal(args.p_access_token,'test');
  assert.equal(args.p_lesson_ids.length,50);
  assert.ok(!('p_student_id' in args));
 }
 for await(const page of c.pages(lessons,'s',layout)){layout.isConnected=false;}
 assert.equal(calls.length,3);
});
test('only missing RPCs allow legacy fallback, never retry denial via another path',async()=>{
 for(const code of ['42501','PGRST202']){
  const calls=[];
  const c=client(async(name,args)=>{calls.push(name);return {error:{code}};},'');
  await Array.fromAsync(c.pages(lessons.slice(0,9),'s',{isConnected:true}));
  await c.refresh();
  assert.equal(calls.filter(n=>n==='get_public_calendar_notes').length,code==='42501'?0:9);
  assert.equal(calls.filter(n=>n==='get_public_student_cabinet').length,code==='42501'?0:1);
 }
});
test('unchanged financial snapshot skips painting, replacement student resets version',async()=>{
 const versions=[];
 const c=client(async(name,args)=>{
  assert.equal(name,'get_secure_student_finances');
  versions.push(args.p_if_version);
  return {data:{student:{id:'s'},version:'v',...(args.p_if_version?{unchanged:true}:{payments:[],lessons:[]})}};
 });
 await c.refresh();c.time+=30000;await c.refresh();
 assert.equal(c.paints,1);
 c.publicStudent={id:'s'};c.time+=30000;await c.refresh();
 assert.deepEqual(versions,[null,'v',null]);
});

test('isolated cabinet SQL checks scope, page size, compact payload, corrections and ACLs',async()=>{
 const db=new PGlite();
 const id='00000000-0000-4000-8000-000000000001';
 try{
  await db.exec(`
   CREATE ROLE anon; CREATE ROLE authenticated;
   CREATE TABLE students(id uuid,teacher_id int,archived boolean);
   CREATE TABLE lessons(id bigint,teacher_id int,student_id uuid,date date,time text,status text,price numeric);
   CREATE TABLE lesson_members(lesson_id bigint,student_id uuid);
   CREATE TABLE live_sessions(calendar_lesson_id bigint,teacher_id int,status text);
   CREATE TABLE calendar_live_notes(lesson_id bigint,teacher_id int,plain text,title text,html text,updated_at timestamptz);
   CREATE TABLE payments(id bigint,student_id uuid,teacher_id int,date date,amount numeric);
   CREATE FUNCTION resolve_student_portal_token(uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT CASE WHEN $1='${id}' THEN $1 END $$;
   CREATE FUNCTION get_public_calendar_notes(uuid,bigint) RETURNS jsonb LANGUAGE sql AS $$SELECT NULL::jsonb$$;
   CREATE FUNCTION get_secure_calendar_notes(uuid,bigint) RETURNS jsonb LANGUAGE sql AS $$SELECT NULL::jsonb$$;
   CREATE FUNCTION get_public_student_cabinet(uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT NULL::jsonb$$;
   CREATE FUNCTION get_secure_student_cabinet(uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT NULL::jsonb$$;
   REVOKE EXECUTE ON FUNCTION get_public_calendar_notes(uuid,bigint) FROM PUBLIC;
   INSERT INTO students VALUES ('${id}',1,false);
   INSERT INTO lessons VALUES (1,1,'${id}',current_date,'11','conducted',10),
    (2,1,NULL,current_date,'12','cancelled_charge',20),(3,1,NULL,current_date,'13','pending',50),
    (4,2,'${id}',current_date,'14','conducted',99);
   INSERT INTO lesson_members VALUES(2,'${id}');
   INSERT INTO live_sessions SELECT id,teacher_id,'completed' FROM lessons;
   INSERT INTO calendar_live_notes SELECT id,teacher_id,repeat('a',180),'title','private html',now() FROM lessons;
   INSERT INTO payments VALUES (1,'${id}',1,current_date,100),(2,'${id}',2,current_date,999);`);
  await db.exec(readFileSync(new URL('../../legacy/supabase/drafts/20261219_pp416_cabinet_reads.sql',import.meta.url),'utf8'));
  const get=async sql=>(await db.query('SELECT '+sql+' AS v')).rows[0].v;
  assert.equal(await get("has_function_privilege('anon','get_public_calendar_note_summaries(uuid,bigint[])','EXECUTE')"),false);
  const notes=`get_secure_calendar_note_summaries('${id}',array[1,2,3,4])`;
  const result=await get(notes);
  assert.deepEqual(Object.keys(result),['1','2']);
  assert.deepEqual(result[1],{plain:'a'.repeat(141),title:'title'});
  assert.deepEqual(await get('get_secure_calendar_note_summaries(NULL,array[1])'),{});
  await assert.rejects(get(`get_secure_calendar_note_summaries('${id}',array(select generate_series(1,51)))`),/Invalid history page/);
  const finance=version=>get(`get_secure_student_finances('${id}',${version?"'"+version+"'":'NULL'})`);
  const first=await finance();
  assert.equal(first.lessons.length,2);
  assert.equal(first.payments.length,1);
  const unchanged=await finance(first.version);
  assert.equal(unchanged.unchanged,true);assert.ok(!unchanged.lessons&&!unchanged.payments);
  await db.exec('UPDATE payments SET amount=55 WHERE id=1');
  assert.equal((await finance(first.version)).payments[0].amount,55);
  await db.exec('UPDATE students SET archived=true');
  assert.equal(await finance(),null);assert.deepEqual(await get(notes),{});
 }finally{await db.close();}
});
