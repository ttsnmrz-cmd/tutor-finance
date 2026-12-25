import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliver,message} from '../legacy/supabase/functions/notify-homework/message.mjs';

const row={name:'Alex',title:'My evening',status:'submitted',web_origin:'https://example.test',student:'s',assignment:'h',chat:'1'};
for(const [lang,start,submit] of [['ru','Начато','сдано'],['en','started','submitted'],['pl','Rozpoczęto','oddana']]){
  test('Teacher message '+lang,()=>{
    const text=message({...row,lang});
    assert.ok(text.includes(submit));
    assert.ok(text.endsWith('Alex\nMy evening\nhttps://example.test/?hwReview=s.h'));
    assert.ok(message({...row,lang,status:'in_progress'}).includes(start));
  });
}
test('Unknown outcome never retries',async()=>{
  let calls=0;
  assert.equal(await deliver('test',row,async()=>{calls++;throw Error('timeout')}),'unknown');
  assert.equal(calls,1);
});
test('One retry on explicit rate limit',async()=>{
  let calls=0;
  const send=async()=>++calls===1?Response.json({error_code:429,parameters:{retry_after:1}},{status:429}):Response.json({ok:true});
  assert.equal(await deliver('test',row,send,async ms=>assert.equal(ms,1000)),'sent');
  assert.equal(calls,2);
});

for(const [lang, heading] of [['ru','Назначено'],['en','New homework assigned'],['pl','Przydzielono']]){
  test('Student assignment message '+lang,async()=>{
    const assignment={...row,lang,status:'assigned',chat:'567',name:'Private name',title:'My evening\n<test>'};
    let sent;
    assert.equal(await deliver('test',assignment,async(url,request)=>{
      sent=JSON.parse(request.body);
      return Response.json({ok:true});
    }),'sent');
    assert.equal(sent.chat_id,'567');
    assert.ok(sent.text.startsWith('📝 '+heading));
    assert.ok(sent.text.includes('My evening <test>'));
    if(lang==='ru')assert.equal(sent.text.split('\n')[2],'Открой домашнее задание в своём кабинете ProfiProfit.');
    assert.doesNotMatch(sent.text,/undefined|Private name|https?:|hwReview/);
  });
}
