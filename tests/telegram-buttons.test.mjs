import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {cabinetButtons, telegramButtons, teacherLanguages} from '../legacy/supabase/functions/_shared/telegramButtons.mjs';

const cabinet='https://profiprofit.com/?student=demo-student';
const meet='https://meet.google.com/abc-defg-hij?authuser=1&hl=en';
const lesson={id:'demo',teacher_id:'t',student_id:'demo-student',date:'2026-12-10',time:'12:10',timezone:'UTC',price:40,status:'pending'};
class Clock extends Date {static now(){return Date.parse('2026-12-10T12:00:15Z')}}

// Exercise the deployed entry points with local stand-ins for both network clients.
async function simulate(name, body, lang, time=lesson.time, meeting=meet){
  const source=readFileSync(new URL('../legacy/supabase/functions/'+name+'/index.ts',import.meta.url),'utf8');
  const code=stripTypeScriptTypes(source.replace(/^import .*;$/gm,''));
  const student={id:lesson.student_id,name:'Alex',native_language:lang,price:40,telegram_chat_id:101,
    telegram_notify_1h:true,telegram_notify_10m:true,telegram_notify_payments:true,google_meet_url:meeting};
  const tables={
    lessons:[{...lesson,time}],students:[student],profiles:[{telegram_chat_id:202}],
    teacher_appearance:[{language:lang}],lesson_members:[],payments:name==='notify-payment'?[{id:1,student_id:student.id,amount:80}]:[]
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
  new Function('Deno','createClient','fetch','Date','cabinetButtons','telegramButtons','teacherLanguages',code)(
    deno,()=>db,capture,Clock,cabinetButtons,telegramButtons,teacherLanguages);
  const response=await handler(new Request('https://example.test',{method:'POST',body:JSON.stringify(body),
    headers:{'x-cron-secret':'fixture','x-telegram-bot-api-secret-token':'fixture'}}));
  assert.equal(response.status,200);
  for(const msg of messages)assert.doesNotMatch(msg.text,/https?:|<a href/);
  return messages;
}

for(const [lang,label,join] of [
  ['ru','Открыть кабинет','Войти в Google Meet'],
  ['en','Open student cabinet','Join Google Meet'],
  ['pl','Otwórz panel ucznia','Dołącz do Google Meet']
]){
  const account=[{text:label,url:cabinet}];
  test('Reminder links and link-free messages '+lang,async()=>{
    const [teacher,debt,student]=await simulate('notify-lesson-reminders',{},lang);
    assert.deepEqual([teacher.chat_id,debt.chat_id,student.chat_id],[202,202,101]);
    assert.equal(teacher.reply_markup,undefined);
    assert.deepEqual(debt.reply_markup.inline_keyboard,[account]);
    assert.deepEqual(student.reply_markup.inline_keyboard,[[{text:join,url:meet}]]);
    const noMeet=await simulate('notify-lesson-reminders',{},lang,'12:10','https://example.test');
    assert.equal(noMeet.at(-1).reply_markup,undefined);
    const hour=await simulate('notify-lesson-reminders',{},lang,'13:00');
    assert.equal(hour.length,2);
    for(const m of hour)assert.equal(m.reply_markup,undefined);
  });
  test('Schedule changes, account connection and payment '+lang,async()=>{
    for(const body of [{event:'created',lesson_ids:['demo']},
      {event:'deleted',deleted_lessons:[{...lesson,lesson_id:'demo',student_ids:[lesson.student_id]}]}]){
      const msgs=await simulate('notify-lesson-change',body,lang);
      assert.deepEqual(msgs.map(m=>m.chat_id),[101]);
      assert.deepEqual(msgs[0].reply_markup.inline_keyboard,[account]);
    }
    const bot=await simulate('telegram-student-bot',{message:{chat:{id:101},text:'/start fixture'}},lang);
    assert.deepEqual(bot.map(m=>m.chat_id),[101,101]);
    assert.equal(bot[0].reply_markup,undefined);
    assert.deepEqual(bot[1].reply_markup.inline_keyboard,[account]);
    const payment=await simulate('notify-payment',{payment_id:1},lang);
    assert.deepEqual(payment.map(m=>m.chat_id),[101,202]);
    for(const msg of payment)assert.deepEqual(msg.reply_markup.inline_keyboard,[account]);
  });
}

test('Missing link and unavailable language preference',async()=>{
  assert.deepEqual(cabinetButtons('ru',null),{});
  let reads=0;
  const languageFor=teacherLanguages({from(){reads++;throw Error('offline')}});
  assert.equal(await languageFor('teacher'),'ru');
  assert.equal(await languageFor('teacher'),'ru');
  assert.equal(reads,1);
});
