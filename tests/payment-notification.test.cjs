const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const original=fs.readFileSync(path.join(__dirname,'../legacy/supabase/functions/notify-payment/index.ts'),'utf8');
const buttons=require('../legacy/supabase/functions/_shared/telegramButtons.mjs');
const code=stripTypeScriptTypes(original.replace(/^import .*;\r?\n/gm,''));
const portalToken='00000000-0000-0000-0000-000000000099';
function setup({portal={data:{access_token:portalToken}},timeout=false,studentAlso=false,claims=new Map(),claimUnavailable=false,statusWriteFails=false,rejected=false,accessStatus='active',accessUnavailable=false,studentName='Synthetic'}={}){
  let handler,sendCalls=0;const deliveries=[];
  const db={from(table){
    let payload,columns,mode='select';
    const filters={};
    const query={
      select(fields){columns=fields;return query;},eq(field,value){filters[field]=value;return query;},
      insert(row){payload=row;mode='insert';return query;},
      update(row){payload=row;mode='update';return query;},
      delete(){throw Error('A delivery claim must never be released automatically');},
      async maybeSingle(){
        if(table==='student_portal_access'){
          assert.equal(mode,'select');
          assert.equal(columns,'access_token');
          assert.deepEqual(filters,{student_id:'student-test',teacher_id:'teacher-test'});
          if(portal instanceof Error)throw portal;
          return portal;
        }
        if(table==='payments')return {data:{id:42,student_id:'student-test',student:'Synthetic',amount:40,teacher_id:'teacher-test'}};
        if(table==='students')return {data:{id:'student-test',notification_language:'ru',learning_language:'en',name:studentName,price:40,telegram_chat_id:studentAlso?'student-chat':null,telegram_notify_payments:studentAlso}};
        if(table==='teacher_appearance')return {data:{language:'pl'}};
        if(table==='profiles')return {data:{telegram_chat_id:'teacher-chat'}};
        assert.equal(table,'telegram_payment_notifications');
        if(mode==='select')return {data:claims.get(filters.payment_id+':'+filters.recipient_type)};
        if(mode==='update'){
          if(statusWriteFails)return {error:{code:'test-unavailable'}};
          const row=claims.get(filters.id);Object.assign(row,payload);return {data:row};
        }
        if(claimUnavailable)return {error:{code:'08006'}};
        const key=payload.payment_id+':'+payload.recipient_type;
        if(claims.has(key))return {error:{code:'23505'}};
        const row={id:key,...payload};claims.set(key,row);return {data:row};
      },
      then(resolve,reject){
        return Promise.resolve({data:table==='payments'?[{amount:40}]:[]}).then(resolve,reject);
      }
    };return query;
  }};
  const ctx=vm.createContext({notices:require("../legacy/supabase/functions/_shared/telegramText.mjs"),...buttons,Request,Response,Map,Intl,Date,console:{error(){}},
    Deno:{env:{get:()=> 'local-test-only'},serve:fn=>handler=fn},
    createClient:(url,key,opts)=>opts.global?{
      auth:{getUser:async()=>({data:{user:{id:'teacher-test'}}})},
      async rpc(name){
        assert.equal(name,'get_platform_access_state');
        return accessUnavailable?{error:{code:'test-unavailable'}}:{data:{access_status:accessStatus}};
      }
    }:db,
    fetch:async(url,opts)=>{
      assert.match(url,/^https:\/\/api\.telegram\.org\/botlocal-test-only\/sendMessage$/);
      deliveries.push({body:opts.body,contentType:opts.headers['Content-Type']});
      sendCalls++;
      await new Promise(r=>setTimeout(r,10));
      if(timeout)throw Error('Response lost after provider accepted message');
      return Response.json({ok:!rejected},{status:rejected?403:200});
    }
  });
  vm.runInContext(code,ctx);
  return {claims,deliveries,get sends(){return sendCalls;},async invoke(){return handler(new Request('http://local-test/functions/v1/notify-payment',{method:'POST',headers:{Authorization:'Bearer local-test','Content-Type':'application/json'},body:JSON.stringify({payment_id:'42'})}));}};
}
test('account restrictions deny notification before a delivery claim or send',async()=>{
  for(const options of [{accessStatus:'paused'},{accessStatus:'blocked'},{accessUnavailable:true}]){
    const t=setup(options);
    assert.equal((await t.invoke()).status,403);
    assert.equal(t.claims.size,0);
    assert.equal(t.sends,0);
  }
});
test('20 concurrent function calls send once to each intended recipient',async()=>{
  const t=setup({studentAlso:true});
  const responses=await Promise.all(Array.from({length:20},()=>t.invoke()));
  assert.ok(responses.every(r=>r.status===200));assert.equal(t.sends,2);assert.equal(t.claims.size,2);
  await t.invoke();assert.equal(t.sends,2);
});
test('ambiguous Telegram timeout retains claim across handler restart/retry',async()=>{
  const t=setup({timeout:true});const response=await t.invoke();
  assert.match(JSON.stringify(await response.json()),/delivery_unconfirmed:teacher/);
  assert.equal(t.sends,1);assert.equal(t.claims.size,1);
  const restarted=setup({claims:t.claims});await restarted.invoke();assert.equal(restarted.sends,0);
});
test('claim-store failure fails closed without sending',async()=>{
  const t=setup({claimUnavailable:true});const response=await t.invoke();
  assert.match(JSON.stringify(await response.json()),/claim:teacher/);assert.equal(t.sends,0);
});
test('historical notification claims prevent automatic replay',async()=>{
  const claims=new Map([['42:teacher',{id:'legacy',delivery_status:'legacy_claimed'}]]);
  const t=setup({claims});await t.invoke();assert.equal(t.sends,0);
});
test('sent status is persisted before the response counts a delivery',async()=>{
  const t=setup();const result=await(await t.invoke()).json();
  assert.equal(result.sent,1);assert.deepEqual(result.errors,[]);
  const row=t.claims.get('42:teacher');
  assert.equal(row.delivery_status,'sent');assert.ok(row.delivered_at);
  const retry=await(await t.invoke()).json();assert.equal(retry.skipped,1);assert.deepEqual(retry.errors,[]);
});
test('provider rejection and timeout both retain an unknown claim and warn on retry',async()=>{
  for(const options of [{timeout:true},{rejected:true}]){
    const t=setup(options);await t.invoke();
    assert.equal(t.claims.get('42:teacher').delivery_status,'unknown');
    assert.equal(t.claims.get('42:teacher').delivered_at,null);
    const retry=await(await t.invoke()).json();
    assert.equal(t.sends,1);assert.deepEqual(retry.errors,['delivery_unconfirmed:teacher']);
  }
});
test('failed status write never reports confirmed delivery or retries the send',async()=>{
  for(const options of [{statusWriteFails:true},{statusWriteFails:true,timeout:true}]){
    const t=setup(options);const first=await(await t.invoke()).json();
    assert.equal(first.sent,0);assert.ok(first.errors.includes('status_write:teacher'));
    assert.equal(t.claims.get('42:teacher').delivery_status,'claimed');
    const retry=await(await t.invoke()).json();
    assert.equal(t.sends,1);assert.deepEqual(retry.errors,['delivery_unconfirmed:teacher']);
  }
});

test('teacher and student notices preserve Unicode, amounts, lesson count and the cabinet link',async()=>{
  const t=setup({studentAlso:true,studentName:'Анна Żółć'});
  const response=await t.invoke();
  assert.equal(response.status,200);
  const messages=t.deliveries.map(({body})=>JSON.parse(body));
  const teacher=messages.find(m=>m.chat_id==='teacher-chat');
  const student=messages.find(m=>m.chat_id==='student-chat');
  assert.ok(teacher&&student);
  assert.equal(teacher.text, '💰 Анна Żółć — doładowanie konta o 40 BYN.\nNowe saldo: 40 BYN.\nLiczba opłaconych zajęć: 1.');
  assert.ok(student.text.startsWith('💚 Thank you for topping up your balance!'));
  assert.ok(student.text.includes('💚 Спасибо за пополнение баланса!'));
  assert.ok(student.text.includes('На ваш счёт поступило 40 BYN.'));
  assert.ok(student.text.includes('Оплаченных занятий: 1.'));
  assert.ok(student.text.includes('До встречи на занятии! 😊'));
  for (const [msg,text] of [[student,'Открыть кабинет'],[teacher,'Otwórz listę uczniów']]) {
    assert.doesNotMatch(msg.text,/https?:/);
    assert.deepEqual(msg.reply_markup.inline_keyboard,[[{text,url:msg===student?'https://profiprofit.com/?token='+portalToken:'https://profiprofit.com/students?from=payment'}]]);
  }
  for(const delivery of t.deliveries){
    assert.equal(delivery.contentType,'application/json; charset=utf-8');
    assert.match(delivery.body,/^[\x00-\x7f]*$/);
  }
  assert.equal(teacher.disable_web_page_preview,true);
  assert.equal(student.disable_web_page_preview,true);
  assert.equal((await response.json()).balance,40);
  await t.invoke();
  assert.equal(t.deliveries.length,2);
});
test('deployable notify-payment source is ASCII-safe',()=>{
  assert.equal(/[^\x00-\x7f]/.test(original),false);
});

test('student receipt stays text-only when no current personal link is available',async()=>{
  for(const portal of [{data:null},{data:{access_token:'invalid'}},{error:{code:'unavailable'}},new Error('offline')]){
    const t=setup({studentAlso:true,portal});
    const result=await (await t.invoke()).json();
    assert.equal(result.sent,2);
    const [student,teacher]=t.deliveries.map(d=>JSON.parse(d.body));
    assert.equal(student.chat_id,'student-chat');
    assert.match(student.text,/Thank you/);
    assert.doesNotMatch(student.text,/https?:/);
    assert.equal(student.reply_markup,undefined);
    assert.ok(teacher.reply_markup);
    assert.ok(!JSON.stringify(result).includes(portalToken));
  }
});
