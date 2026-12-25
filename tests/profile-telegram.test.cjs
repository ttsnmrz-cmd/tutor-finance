const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../legacy/js/app.js'),'utf8');
const code=source.slice(source.indexOf('function setTeacherTelegramState('),source.indexOf('async function setTeacherTimezone('));

function fixture(){
  const elements={},writes=[],messages=[];
  const el=id=>elements[id]??={value:'',dataset:{},select(){},classList:{toggle(name,hidden){this[name]=hidden}}};
  const user={id:'teacher'};
  const ctx={
    document:{getElementById:el},window:{currentUser:user,teacherProfile:{homework_telegram:'auto'},ppSharedMessage:key=>key},
    supabaseClient:{auth:{getUser:async()=>({data:{user}})}},headers:{},
    db:async(path,options)=>writes.push([path,JSON.parse(options.body)]),
    crypto:{randomUUID:()=>'sample'},showError:e=>messages.push(e.message),ppNotify:text=>messages.push(text),
    clearTimeout(){},setTimeout(fn){ctx.expire=fn}
  };
  vm.runInNewContext(code,ctx);
  return {ctx,el,writes,messages};
}

test('link actions follow the saved token and chat state, with no change to the token payload',async()=>{
  const {ctx,el,writes}=fixture();
  const badge=el('teacher-telegram-status'),copy=el('teacher-telegram-copy'),link=el('teacher-telegram-link');
  ctx.renderTeacherTelegramStatus();
  assert.equal(badge.dataset.state,'disconnected');
  assert.equal(copy.hidden,true);
  const pending=ctx.createTeacherTelegramLink();
  assert.equal(badge.dataset.state,'connecting');
  assert.equal(copy.hidden,true);
  await ctx.createTeacherTelegramLink();
  await pending;
  assert.deepEqual(writes,[['/profiles?on_conflict=id',{id:'teacher',telegram_link_token:'sample',telegram_chat_id:null,telegram_connected_at:null}]]);
  assert.equal(link.value,'https://t.me/ProfiProfitMonitorBot?start=teacher_sample');
  assert.equal(copy.hidden,false);
  ctx.renderTeacherTelegramStatus({telegram_chat_id:1,telegram_link_token:'sample'});
  assert.equal(badge.dataset.state,'connected');
  assert.equal(copy.hidden,true);
  assert.equal(link.value,'');
});

test('failed connection leaves no new link and allows retry',async()=>{
  const {ctx,el}=fixture();
  ctx.renderTeacherTelegramStatus();
  ctx.db=async()=>{throw Error('offline')};
  await ctx.createTeacherTelegramLink();
  assert.equal(el('teacher-telegram-status').dataset.state,'error');
  assert.equal(el('teacher-telegram-copy').hidden,true);
  assert.equal(el('teacher-telegram-connect').disabled,false);
});

test('automatic notification language writes are independent of contact edits and roll back on failure',async()=>{
  const {ctx,el,writes,messages}=fixture();
  const notice=el('homework-tg'),feedback=el('homework-tg-feedback');
  el('teacher-telegram-username').value='@x';
  notice.value='pl';
  const save=ctx.saveTeacherTelegramUsername(true);
  assert.equal(notice.disabled,true);
  await save;
  assert.equal(notice.disabled,false);
  assert.equal(feedback.textContent,'settings.saved');
  ctx.expire();
  assert.equal(feedback.textContent,'');
  el('teacher-telegram-username').value='@tester';
  await ctx.saveTeacherTelegramUsername();
  assert.deepEqual(writes,[
    ['/profiles?on_conflict=id',{id:'teacher',homework_telegram:'pl'}],
    ['/profiles?on_conflict=id',{id:'teacher',telegram_username:'tester'}]
  ]);
  assert.deepEqual(messages,['homework.telegram.saved']);
  ctx.db=async()=>{throw Error('offline')};
  notice.value='off';
  await ctx.saveTeacherTelegramUsername(true);
  assert.equal(notice.value,'pl');
  assert.equal(notice.disabled,false);
  assert.equal(feedback.textContent,'settings.saveFailed');
});

test('switching accounts while auth resolves never posts a setting for the next teacher',async()=>{
  const {ctx,el,writes}=fixture();
  el('homework-tg').value='off';
  const pending=ctx.saveTeacherTelegramUsername(true);
  ctx.window.currentUser={id:'another'};
  await pending;
  assert.equal(writes.length,0);
});
