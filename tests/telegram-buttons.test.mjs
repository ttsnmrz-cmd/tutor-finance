import test from 'node:test';
import assert from 'node:assert/strict';
import {cabinetButtons, teacherLanguages} from '../legacy/supabase/functions/_shared/telegramButtons.mjs';
import {simulate, samples, cabinet, meet, lesson} from './telegram-fixture.mjs';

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
    assert.deepEqual(bot.map(m=>m.chat_id),[101]);
    assert.deepEqual(bot[0].reply_markup.inline_keyboard,[account]);
    const payment=await simulate('notify-payment',{payment_id:1},lang);
    assert.deepEqual(payment.map(m=>m.chat_id),[101,202]);
    const [assignment]=(await samples(lang)).assigned;
    assert.deepEqual(payment[0].reply_markup,assignment.reply_markup);
    assert.equal(payment[0].reply_markup.inline_keyboard[0][0].text,label);
    const text={ru:'Открыть список учеников',en:'Open student list',pl:'Otwórz listę uczniów'}[lang];
    assert.deepEqual(payment[1].reply_markup.inline_keyboard,[[{text,url:'https://profiprofit.com/students?from=payment'}]]);
  });
}

test('Missing link and unavailable language preference',async()=>{
  assert.deepEqual(cabinetButtons('ru',null),{});
  let reads=0;
  const languageFor=teacherLanguages({from(){reads++;throw Error('offline')}});
  assert.equal(await languageFor('teacher'),'en');
  assert.equal(await languageFor('teacher'),'en');
  assert.equal(reads,1);
});

test('PL teacher, EN lesson: compare every captured student body with its single-language blocks',async()=>{
  const texts={};
  for(const lang of ['en','pl','ru']) texts[lang]=await samples(lang,lang);
  const teacherMessages=events=>Object.values(events).flat().filter(m=>m.chat_id===202);
  const baseline=teacherMessages(texts.pl);
  assert.equal(baseline.length,6);
  assert.match(baseline[0].text,/Zajęcia za 10 minut/);
  assert.match(baseline[1].text,/Ujemne saldo/);
  assert.match(baseline[2].text,/Zajęcia za godzinę/);
  assert.match(baseline[3].text,/doładowanie konta/);
  assert.match(baseline[4].text,/Rozpoczęto pracę domową/);
  assert.match(baseline[5].text,/Praca domowa oddana/);
  for(const msg of baseline)assert.doesNotMatch(msg.text,/Homework|Lesson|balance|[а-яЁё]/i);
  for(const lang of ['en','pl','ru',null,'xx']){
    const events=await samples(lang);
    assert.deepEqual(teacherMessages(events),baseline);
    for(const [type,all] of Object.entries(events)){
      const student=all.filter(m=>m.chat_id===101);
      if(!texts[lang] && type==='connected'){
        assert.equal(student.length,1);assert.match(student[0].text,/Notifications are off until/);continue;
      }
      if(!texts[lang] || ['in_progress','submitted'].includes(type)){
        assert.equal(student.length,0);continue;
      }
      assert.equal(student.length,1,type);
      const block=l=>texts[l][type].find(m=>m.chat_id===101);
      const expected=lang==='en'?block('en').text:block('en').text+'\n\n'+block(lang).text;
      assert.equal(student[0].text,expected,type);
      assert.deepEqual(student[0].reply_markup,block(lang).reply_markup);
      assert.ok((student[0].reply_markup?.inline_keyboard.length||0)<=1);
    }
  }
  assert.deepEqual(await samples('pl','de'),texts.pl);
  assert.deepEqual(await samples('ru',null),texts.ru);
  assert.deepEqual(await samples('pl','en','xx'),await samples('pl','en','en'));
});

test('Direct Telegram connection confirms in client language without configuring background notifications',async()=>{
  for(const [code,expected] of [['pl-PL',/Powiadomienia są wyłączone/],['ru',/Уведомления отключены/],['de',/Notifications are off until/]]){
    const msgs=await simulate('telegram-student-bot',{message:{chat:{id:101},from:{language_code:code},text:'/start fixture'}},null);
    assert.equal(msgs.length,1);assert.match(msgs[0].text,expected);
    assert.ok(msgs[0].reply_markup.inline_keyboard.length===1);
  }
  const events=await samples(null);
  for(const [key,msgs] of Object.entries(events))if(key!=='connected')assert.equal(msgs.filter(m=>m.chat_id===101).length,0,key);
});
