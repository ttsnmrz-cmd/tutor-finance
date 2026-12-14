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
