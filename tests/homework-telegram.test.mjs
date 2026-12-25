import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliver,message} from '../legacy/supabase/functions/notify-homework/message.mjs';

const row={name:'Alex',title:'My evening',status:'submitted',web_origin:'https://example.test',student:'s',assignment:'h',chat:'1'};
for(const [lang,start,submit] of [['ru','Начато','сдано'],['en','started','submitted'],['pl','Rozpoczęto','oddana']]){
  test('Teacher message '+lang,async()=>{
    const text=message({...row,lang});
    assert.ok(text.includes(submit));
    const actions={ru:['Открыть домашку','Проверить домашку'],en:['Open homework','Review homework'],pl:['Otwórz pracę domową','Sprawdź pracę domową']};
    for(const [i,status] of ['in_progress','submitted'].entries()){
      let payload;
      await deliver('test',{...row,lang,status,portal_token:'private'},async(_,req)=>{
        payload=JSON.parse(req.body);
        return Response.json({ok:true});
      });
      assert.equal(payload.chat_id,row.chat);
      assert.doesNotMatch(payload.text,/https?:|private/);
      assert.deepEqual(payload.reply_markup.inline_keyboard,[[{text:actions[lang][i],url:'https://example.test/?hwReview=s.h'}]]);
    }
    assert.ok(text.endsWith('Alex\nMy evening'));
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

test('student assignment button reuses existing personal Student Link without exposing it in text',async()=>{
  const token='00000000-0000-0000-0000-000000000099';
  const base={...row,lang:'ru',portal_token:token};
  const get=async r=>{
    let sent;
    await deliver('test',r,async(_url,request)=>{sent=JSON.parse(request.body);return Response.json({ok:true})});
    return sent;
  };
  const msg=await get({...base,status:'assigned',chat:'567'});
  assert.equal(msg.chat_id,'567');
  assert.equal(msg.disable_web_page_preview,true);
  assert.deepEqual(msg.reply_markup.inline_keyboard,[[{text:'Открыть кабинет',url:'https://example.test/?token='+token}]]);
  assert.ok(!msg.text.includes(token));
  for(const r of [{...base,status:'submitted',assignment:null},{...base,status:'assigned',portal_token:null},
    {...base,status:'assigned',portal_token:'invalid'},{...base,status:'assigned',web_origin:'https://example.test/path'}]){
    assert.equal((await get(r)).reply_markup,undefined);
    assert.ok(!(await get(r)).text.includes(token));
  }
});
test('assignments never infer a missing notification language from another field',async()=>{
  for (const lang of [null,'','de',undefined]){
    let count=0;
    await deliver('fixture',{...row,lang,status:'assigned',learning_language:'en'},async()=>{count++;return Response.json({ok:true})});
    assert.equal(count,0);
  }
});
