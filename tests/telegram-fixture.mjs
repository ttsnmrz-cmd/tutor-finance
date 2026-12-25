import * as notices from '../legacy/supabase/functions/_shared/telegramText.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {cabinetButtons, telegramButtons, teacherLanguages} from '../legacy/supabase/functions/_shared/telegramButtons.mjs';

const portalToken='00000000-0000-0000-0000-000000000099';
export const cabinet='https://profiprofit.com/?student=demo-student';
export const meet='https://meet.google.com/abc-defg-hij?authuser=1&hl=en';
export const lesson={id:'demo',teacher_id:'t',student_id:'demo-student',date:'2026-12-10',time:'12:10',timezone:'UTC',price:40,status:'pending'};
class Clock extends Date {static now(){return Date.parse('2026-12-10T12:00:15Z')}}

// Exercise the deployed entry points with local stand-ins for both network clients.
export async function simulate(name, body, lang, time=lesson.time, meeting=meet,study="en",teacherLang=lang){
  const source=readFileSync(new URL('../legacy/supabase/functions/'+name+'/index.ts',import.meta.url),'utf8');
  const code=stripTypeScriptTypes(source.replace(/^import .*;$/gm,''));
  const student={id:lesson.student_id,name:'Alex',notification_language:lang,learning_language:study,price:40,telegram_chat_id:101,
    telegram_notify_1h:true,telegram_notify_10m:true,telegram_notify_payments:true,google_meet_url:meeting};
  const tables={
    student_portal_access:[{access_token:portalToken}],
    lessons:[{...lesson,time}],students:[student],profiles:[{telegram_chat_id:202}],
    teacher_appearance:[{language:teacherLang}],lesson_members:[],payments:name==='notify-payment'?[{id:1,teacher_id:lesson.teacher_id,student_id:student.id,amount:80}]:[]
  };
  const db={
    auth:{getUser:()=>({data:{user:{id:'t'}}})},rpc:()=>({data:{access_status:'active'}}),
    from(table){
      const rows=tables[table]??[{id:1,delivery_status:'sent'}];
      return {
        select(){return this},eq(){return this},in(){return this},gte(){return this},lte(){return this},
        insert(){return this},upsert(){return this},update(){return this},
        maybeSingle(){return {data:rows[0]}},then(resolve){resolve({data:rows})}
      };
    }
  };
  const messages=[];
  let handler;
  const deno={serve:fn=>handler=fn,env:{get:k=>k.startsWith('ENABLE_')?'true':'fixture'}};
  const capture=async (url,options)=>{
    assert.equal(url,'https://api.telegram.org/botfixture/sendMessage');
    messages.push(JSON.parse(options.body));
    return Response.json({ok:true,result:{message_id:1}});
  };
  new Function('notices','Deno','createClient','fetch','Date','cabinetButtons','telegramButtons','teacherLanguages',code)(
    notices,deno,()=>db,capture,Clock,cabinetButtons,telegramButtons,teacherLanguages);
  const response=await handler(new Request('https://example.test',{method:'POST',body:JSON.stringify(body),
    headers:{'x-cron-secret':'fixture','x-telegram-bot-api-secret-token':'fixture'}}));
  assert.equal(response.status,200);
  for(const msg of messages)assert.doesNotMatch(msg.text,/https?:|<a href/);
  return messages;
}


import {deliver} from '../legacy/supabase/functions/notify-homework/message.mjs';

export async function samples(preferred, study='en', teacher='pl') {
  const events={};
  const run=(name,body,time)=>simulate(name,body,preferred,time,meet,study,teacher);
  for(const [key,time] of [['10m','12:10'],['1h','13:00']]){
    events[key]=await run('notify-lesson-reminders',{},time);
  }
  for(const event of ['created','rescheduled','cancelled','updated','deleted']){
    events[event]=await run('notify-lesson-change',{event,lesson_ids:['demo'],
      deleted_lessons:[{...lesson,lesson_id:'demo',student_ids:[lesson.student_id]}]});
  }
  events.payment=await run('notify-payment',{payment_id:1});
  events.connected=await run('telegram-student-bot',{message:{chat:{id:101},text:'/start fixture'}});
  for(const status of ['assigned','in_progress','submitted']){
    const assigned=status==='assigned';
    events[status]=[];
    await deliver('fixture',{web_origin:assigned?'https://profiprofit.com':'https://example.test',student:'demo-student',assignment:'demo-homework',
      portal_token:assigned?portalToken:null,
      chat:assigned?101:202,name:'Alex',title:'Winter holidays',lang:assigned?preferred:teacher,
      learning_language:study,status},async(_,req)=>{
        events[status].push(JSON.parse(req.body));
        return Response.json({ok:true});
      });
  }
  return events;
}
