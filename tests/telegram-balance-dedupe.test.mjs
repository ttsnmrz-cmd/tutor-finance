import * as notices from '../legacy/supabase/functions/_shared/telegramText.mjs';
import { cabinetButtons, teacherLanguages } from '../legacy/supabase/functions/_shared/telegramButtons.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = readFileSync(new URL('../legacy/supabase/functions/notify-student-balance/index.ts', import.meta.url), 'utf8');
const code = stripTypeScriptTypes(source.replace(/^import .*?;\s*$/gm, ''));
const date = new Date(Date.now() - 2*86400000).toISOString().slice(0,10);
const lesson = (id, student_id='s1', group_id=null) => ({id,student_id,group_id,date,time:'11:00',timezone:'UTC',duration:60,status:'conducted',teacher_id:'t1',price:40});
const event = (lesson_id,student_id='s1') => ({lesson_id,student_id});
const keys = {telegram_balance_processed_events:['lesson_id','student_id'],telegram_balance_notifications:['lesson_id','student_id','recipient_type']};
function fixture({lessons=[lesson(1)],processed=[],members=[],race=false,failLookup=false,failSend=false,failClaim=false,failStateRead=false,queue=false,ambiguousStudent=false,knownTeacher=false}={}) {
  const tables = {
    lessons, lesson_members:members, students:['s1','s2'].map(id=>({id,name:id,price:40,teacher_id:'t1',notification_language:'ru',learning_language:'en',telegram_chat_id:id,telegram_notify_balance:true})),
    teacher_appearance:[{teacher_id:"t1",language:"pl"}],profiles:[{id:'t1',telegram_chat_id:'teacher'}],payments:[],
    telegram_balance_processed_events:processed,telegram_student_balance_state:[],telegram_balance_notifications:[],
  };
  const calls=[], sends=[]; let handler,seq=0;
  let lookupError=failLookup, sendError=failSend, claimError=failClaim, stateError=failStateRead;
  class Query {
    constructor(table){this.table=table;this.op='select';this.filters=[];this.single=false;}
    select(){return this;}
    in(k,v){this.filters.push(r=>v.includes(r[k]));return this;}
    eq(k,v){this.filters.push(r=>r[k]===v);return this;}
    gte(k,v){this.filters.push(r=>r[k]>=v);return this;}
    lte(k,v){this.filters.push(r=>r[k]<=v);return this;}
    order(){return this;}
    range(a,b){this.slice=[a,b];return this;}
    maybeSingle(){this.single=true;return this;}
    upsert(row,opts){this.op='upsert';this.row=row;this.opts=opts;return this;}
    delete(){this.op='delete';return this;}
    then(resolve,reject){try{resolve(this.exec());}catch(e){reject(e);}}
    exec(){
      const {table,op,row,opts}=this;
      calls.push({table,op,opts,row});
      const rows=tables[table];
      let selected=rows.filter(r=>this.filters.every(f=>f(r)));
      if(op==='select'&&table==='telegram_balance_processed_events'&&lookupError) {lookupError=false;return {error:{code:'503'}};}
      if(op==='select'&&table==='telegram_student_balance_state'&&stateError) {stateError=false;return {error:{code:'503'}};}
      if(op==='delete'){tables[table]=rows.filter(r=>!selected.includes(r));return {data:null};}
      if(op==='upsert'){
        if(keys[table]){
          assert.equal(opts.ignoreDuplicates,true);
          assert.equal(opts.onConflict,keys[table].join(','));
          if(table==='telegram_balance_processed_events'&&race){race=false;rows.push({...row});}
          if(table==='telegram_balance_notifications'&&claimError){claimError=false;return {error:{code:'503'}};}
          if(rows.some(r=>keys[table].every(k=>r[k]===row[k])))return {data:null};
        }
        const inserted={id:++seq,...row};
        if(table==='telegram_student_balance_state'){
          const i=rows.findIndex(r=>r.student_id===row.student_id&&r.teacher_id===row.teacher_id);
          if(i>=0)rows.splice(i,1);
        }
        rows.push(inserted);return {data:inserted};
      }
      if(this.slice)selected=selected.slice(this.slice[0],this.slice[1]+1);
      return {data:this.single?selected[0]??null:selected};
    }
  }
  const attempts = new Map(), queueJobs = queue ? [1] : [];
  function rpc(name,args={}){
    calls.push({rpc:name,args});
    if(name==='pp497_claim'){
      const id=queueJobs[0];
      return {data:id?[{lesson_id:id,version:'v',lease_token:'l'}]:[]};
    }
    if(name==='pp497_finish'){
      if(!args.p_retry)queueJobs.shift();
      return {data:true};
    }
    if(name==='pp497_complete_member'){
      tables.telegram_balance_processed_events.push(event(args.p_lesson_id,args.p_student_id));
      return {data:true};
    }
    if(name==='pp497_begin_delivery'){
      if(tables.telegram_balance_notifications.some(r=>r.lesson_id===args.p_lesson_id&&r.student_id===args.p_student_id&&r.recipient_type===args.p_recipient))return {data:null};
      const token='attempt-'+(++seq);
      const receipt={lesson_id:args.p_lesson_id,student_id:args.p_student_id,recipient_type:args.p_recipient};
      attempts.set(token,receipt);
      tables.telegram_balance_notifications.push(receipt);
      return {data:token};
    }
    if(name==='pp497_resolve_delivery'){
      if(args.p_outcome==='rejected'){
        const receipt=attempts.get(args.p_attempt);
        tables.telegram_balance_notifications=tables.telegram_balance_notifications.filter(r=>r!==receipt);
      }
      return {data:true};
    }
    assert.fail('Unexpected RPC '+name);
  }
  const db={from:table=>new Query(table),rpc};
  const env={TELEGRAM_BOT_TOKEN:'test',SUPABASE_URL:'https://invalid.test',SUPABASE_SERVICE_ROLE_KEY:'test',LESSON_REMINDERS_CRON_SECRET:'test',ENABLE_TELEGRAM_LESSON_REMINDERS:'true',BALANCE_QUEUE_ENABLED:String(queue)};
  new Function('notices','cabinetButtons','teacherLanguages','Deno','createClient','fetch',code)(notices,cabinetButtons,teacherLanguages,{env:{get:k=>env[k]},serve:fn=>handler=fn},()=>db,async(_,options)=>{
    const {chat_id:chat,text,reply_markup}=JSON.parse(options.body);
    assert.doesNotMatch(text,/https?:/);
    assert.equal(reply_markup.inline_keyboard.length,1);
    assert.match(reply_markup.inline_keyboard[0][0].url,/^https:\/\/profiprofit\.com\/\?student=s[12]$/);
    assert.equal(reply_markup.inline_keyboard[0][0].text,chat==='teacher'?'Otwórz panel ucznia':'Открыть кабинет');
    if(ambiguousStudent&&chat==='s1'){sends.push(chat);throw new Error('Telegram response lost');}
    if(knownTeacher&&chat==='teacher'){knownTeacher=false;return Response.json({ok:false,error_code:429},{status:429});}
    if(sendError&&chat==='teacher'){sendError=false;return new Response(JSON.stringify({ok:false}),{status:500});}
    sends.push(chat);return new Response(JSON.stringify({ok:true}));
  });
  const run=async(secret='test',requestMode=queue?{'x-balance-mode':'queue'}:{})=>{const response=await handler(new Request('https://invalid.test',{method:'POST',headers:{'x-cron-secret':secret,...requestMode}}));return {status:response.status,body:[401,409].includes(response.status)?null:await response.json()};};
  return {run,tables,calls,sends};
}
test('ten already processed individual lessons: only candidates and batched claims read',async()=>{
  const lessons=Array.from({length:10},(_,i)=>lesson(i+1));
  const f=fixture({lessons,processed:lessons.map(l=>event(l.id))});
  const r=await f.run();
  assert.equal(r.status,200);assert.equal(r.body.skipped,10);
  assert.deepEqual(f.calls.map(c=>c.table),['lessons','telegram_balance_processed_events']);
  assert.deepEqual(f.sends,[]);
});
test('new lesson notifies student and teacher once; replay makes no balance reads',async()=>{
  const f=fixture();
  const r=await f.run();assert.equal(r.body.sent,2);assert.deepEqual(f.sends,['s1','teacher']);
  assert.equal(f.tables.telegram_balance_processed_events.length,1);
  f.calls.length=0;assert.equal((await f.run()).body.sent,0);
  assert.deepEqual(f.calls.map(c=>c.table),['lessons','telegram_balance_processed_events']);
});
test('group with one processed member still handles unprocessed charged member',async()=>{
  const f=fixture({lessons:[lesson(1,null,'g1')],processed:[event(1,'s1')],members:[
    {lesson_id:1,student_id:'s1',charged:true,price:40},
    {lesson_id:1,student_id:'s2',charged:true,price:40}
  ]});
  assert.equal((await f.run()).body.sent,2);
  assert.deepEqual(f.sends,['s2','teacher']);
});
test('concurrent event claim returns no row; no duplicate notification',async()=>{
  const f=fixture({race:true});const r=await f.run();
  assert.equal(r.body.sent,0);assert.deepEqual(r.body.errors,[]);assert.deepEqual(f.sends,[]);
});
test('failed lookup fails closed, no writes or Telegram',async()=>{
  const f=fixture({failLookup:true});assert.equal((await f.run()).status,500);
  assert.equal(f.calls.some(c=>c.op!=='select'),false);assert.deepEqual(f.sends,[]);
  assert.equal((await f.run()).body.sent,2);
});
test('failed Telegram delivery retries only missing recipient',async()=>{
  const f=fixture({failSend:true});assert.equal((await f.run()).body.sent,1);
  assert.equal(f.tables.telegram_balance_processed_events.length,0);
  assert.equal((await f.run()).body.sent,1);
  assert.deepEqual(f.sends,['s1','teacher']);
});
test('recipient claim error releases event for a safe retry',async()=>{
  const f=fixture({failClaim:true});assert.equal((await f.run()).body.sent,1);
  assert.equal(f.tables.telegram_balance_processed_events.length,0);
  assert.equal((await f.run()).body.sent,1);assert.deepEqual(f.sends,['teacher','s1']);
});
test('state read error releases event without sending',async()=>{
  const f=fixture({failStateRead:true});assert.equal((await f.run()).body.sent,0);
  assert.equal(f.tables.telegram_balance_processed_events.length,0);
  assert.equal((await f.run()).body.sent,2);
});
test('wrong cron secret denies without database work',async()=>{
  const f=fixture();assert.equal((await f.run('wrong')).status,401);assert.equal(f.calls.length,0);
});
test('empty eligible set does not query processed events',async()=>{
  const f=fixture({lessons:[]});assert.equal((await f.run()).body.sent,0);
  assert.deepEqual(f.calls.map(c=>c.table),['lessons']);
});
test('batch lookup uses bounded chunks',async()=>{
  const lessons=Array.from({length:205},(_,i)=>lesson(i+1));
  const f=fixture({lessons,processed:lessons.map(l=>event(l.id))});
  assert.equal((await f.run()).body.skipped,205);
  assert.equal(f.calls.filter(c=>c.table==='telegram_balance_processed_events').length,3);
  assert.equal(f.calls.length,4);
});

test('queued worker processes only the claimed lesson and fences old requests',async()=>{
  const f=fixture({queue:true,lessons:[lesson(1),lesson(2)]});
  assert.equal((await f.run('test',{})).status,409);
  assert.deepEqual(f.calls,[]);
  assert.equal((await f.run()).body.considered,1);
  assert.deepEqual(f.sends,['s1','teacher']);
  assert.deepEqual(f.tables.telegram_balance_processed_events,[event(1)]);
});

test('unknown receipt blocks replay while independently rejected recipient retries',async()=>{
  const f=fixture({queue:true,ambiguousStudent:true,knownTeacher:true});
  assert.equal((await f.run()).body.sent,0);
  assert.deepEqual(f.sends,['s1']);
  assert.equal((await f.run()).body.sent,1);
  assert.deepEqual(f.sends,['s1','teacher']);
  assert.equal((await f.run()).body.considered,0);
  assert.equal(f.tables.telegram_balance_notifications.length,2);
});
test('missing student language suppresses student delivery only, including queue mode', async()=>{
  for (const queue of [false,true]) {
    const f=fixture({queue});
    f.tables.students[0].notification_language=null;
    f.tables.students[0].native_language='pl';
    await f.run();
    assert.deepEqual(f.sends,['teacher']);
  }
});
