import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createStudioHandler} from '../../legacy/supabase/functions/ai-lesson-studio/handler.ts';
import {makeMockLesson,validateGeneratedLesson} from '../src/ai/lesson.ts';

const teacher='00000000-0000-4000-8000-000000000001';
const other='00000000-0000-4000-8000-000000000002';
const origin='https://profiprofit.com';
const config={enabled:true,teacher,origin,budget:20_000};
const input={topic:'Travel',cefr:'A2',age:'Adults',minutes:60,objectives:'',requirements:'',homework:true,reserve:true};
const request=(action,body={},token='teacher',url=origin)=>new Request(origin+'/ai',{
 method:'POST',headers:{Origin:url,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,...body})
});
function backend(generate){
 const rows=new Map();
 let calls=0;
 return {
  user:async auth=>auth.endsWith('teacher')?teacher:auth.endsWith('other')?other:null,
  reserve:async (_teacher,id)=>{if(rows.has(id))return 'existing';if([...rows.values()].some(row=>row.status==='running'))return 'busy';rows.set(id,{status:'running'});return 'reserved';},
  settle:async (_teacher,id,status,result)=>{rows.set(id,{status,result,charged_micros:0});return true;},
  get:async (_teacher,id)=>rows.get(id)??null,
  spent:async()=>0,
  generate:async input=>{calls++;return generate?generate(input):makeMockLesson(input);},
  calls:()=>calls
 };
}

test('server flag, authentication, origin and exact teacher gate precede generation',async()=>{
 const b=backend(),handler=createStudioHandler(config,b);
 const call={id:crypto.randomUUID(),input};
 assert.equal((await handler(request('generate',call,''))).status,401);
 assert.equal((await handler(request('generate',call,'other'))).status,403);
 assert.equal((await handler(request('generate',call,'teacher','https://unrelated.test'))).status,403);
 assert.equal((await createStudioHandler({...config,enabled:false},b)(request('generate',call))).status,403);
 assert.equal(b.calls(),0);
});

test('generates one valid Exchange lesson, exposes result on replay and blocks concurrent work',async()=>{
 let resume;
 const b=backend(async input=>{await new Promise(resolve=>{resume=resolve;});return makeMockLesson(input);});
 const handler=createStudioHandler(config,b);
 const id=crypto.randomUUID();
 const running=handler(request('generate',{id,input}));
 while(!resume)await new Promise(resolve=>setImmediate(resolve));
 assert.equal((await handler(request('generate',{id,input}))).status,202);
 assert.equal((await handler(request('generate',{id:crypto.randomUUID(),input}))).status,409);
 resume();
 const response=await running;
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(validateGeneratedLesson(JSON.stringify(result.exchange)).plan.duration,60);
 assert.deepEqual((await (await handler(request('result',{id}))).json()).exchange,result.exchange);
 assert.equal(b.calls(),1);
});

test('invalid input, provider failure, invalid JSON and insufficient budget fail closed',async()=>{
 let handler=createStudioHandler(config,backend(()=>'{'));
 assert.equal((await handler(request('generate',{id:crypto.randomUUID(),input:{...input,minutes:0}}))).status,400);
 assert.equal((await handler(request('generate',{id:crypto.randomUUID(),input}))).status,422);
 handler=createStudioHandler(config,backend(()=>{throw Error('private upstream details');}));
 const failure=await handler(request('generate',{id:crypto.randomUUID(),input}));
 assert.deepEqual(await failure.json(),{code:'generation_failed'});
 handler=createStudioHandler(config,{...backend(),reserve:async()=>'budget'});
 assert.equal((await handler(request('generate',{id:crypto.randomUUID(),input}))).status,429);
});

test('SQL ledger restricts access and atomically reserves before settling or replaying',async()=>{
 const db=new PGlite();
 try{
  await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls;");
  await db.query('insert into auth.users values ($1),($2)',[teacher,other]);
  await db.exec(await readFile(new URL('../../legacy/supabase/drafts/20261202_ai_lesson_studio_mock.sql',import.meta.url),'utf8'));
  const privileges=await db.query("select has_table_privilege('authenticated','public.ai_lesson_requests','SELECT') as direct,has_function_privilege('authenticated','public.reserve_ai_lesson(uuid,uuid,text,integer,integer)','EXECUTE') as rpc");
  assert.deepEqual(privileges.rows,[{direct:false,rpc:false}]);
  const reserve=async(id,budget=20000)=>(await db.query("select reserve_ai_lesson($1,$2,'mock',20000,$3) as result",[teacher,id,budget])).rows[0].result;
  const id=crypto.randomUUID();
  assert.equal(await reserve(id,19999),'budget');
  const parallel=await Promise.all([reserve(id),reserve(crypto.randomUUID())]);
  assert.deepEqual(parallel.sort(),['busy','reserved']);
  assert.equal(await reserve(id),'existing');
  await db.query("select settle_ai_lesson($1,$2,'failed',null,null,null,null)",[teacher,id]);
  assert.equal(await reserve(crypto.randomUUID()),'budget');
  const next=crypto.randomUUID();
  assert.equal(await reserve(next,40000),'reserved');
  await db.query("select settle_ai_lesson($1,$2,'succeeded',0,0,0,'{}'::jsonb)",[teacher,next]);
  assert.equal(await reserve(crypto.randomUUID(),40000),'reserved');
 }finally{await db.close();}
});

test('timeout aborts provider work, keeps the full reservation and never replays generation',async()=>{
 const b=backend(()=>new Promise(()=>{}));
 let uncertain;
 const handler=createStudioHandler({...config,timeoutMs:10},{
  ...b,settle:async (owner,id,status,result,flag)=>{uncertain=flag;return b.settle(owner,id,status,result);}
 });
 const id=crypto.randomUUID();
 assert.equal((await handler(request('generate',{id,input}))).status,422);
 assert.equal(uncertain,true);
 assert.equal((await handler(request('generate',{id,input}))).status,422);
 assert.equal(b.calls(),1);
});
