import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const profile=await mkdtemp(join(tmpdir(),'pp-future-schedule-'));
const chrome=spawn(process.argv[2],['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1280,1200','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn){for(let i=0;i<120;i++){try{const result=await fn();if(result)return result;}catch{}await sleep(100);}throw Error('Browser condition timed out');}
let ws;
try{
 const port=await waitFor(async()=>Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]));
 const page=await waitFor(async()=>(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page'));
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 let id=0;const pending=new Map();
 ws.addEventListener('message',event=>{const message=JSON.parse(event.data),request=pending.get(message.id);if(!request)return;pending.delete(message.id);clearTimeout(request.timer);if(message.error)request.reject(Error(JSON.stringify(message.error)));else request.resolve(message.result);});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const requestId=++id;const timer=setTimeout(()=>{pending.delete(requestId);reject(Error(method+' timeout'));},10000);pending.set(requestId,{resolve,reject,timer});ws.send(JSON.stringify({id:requestId,method,params}));});
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};

 const source=await readFile(new URL('../../legacy/js/app.js',import.meta.url),'utf8');
 const start=source.indexOf('async function openFutureStudentSchedule('),end=source.indexOf('async function deleteThisAndFollowingFromModal(',start);
 assert.ok(start>=0&&end>start,'schedule dialog source not found');
 const stub=String.raw`
  window.futureScheduleBusy=false;window.lessonDeleteInProgress=false;
  window.students=[{id:'one',name:'First student'},{id:'two',name:'Second student'},{id:'old',name:'Archived',archived:true}];
  window.homeworkText=(en,ru)=>document.documentElement.lang==='ru'?ru:en;
  window.money=n=>String(n)+' BYN';
  window.calls=[];window.nextError=false;window.pendingPreview=null;window.deferPreview=false;window.notices=[];
  window.askTelegramChangeNotification=async()=>false;
  window.showBlockingLoader=window.hideBlockingLoader=window.closeLessonModal=window.loadData=window.renderWeek=window.renderDay=()=>{};
  window.notifyEligibleLessonChanges=async()=>{};
  window.ppNotify=async text=>window.notices.push(text);
  window.supabaseClient={rpc:async(name,args)=>{
   calls.push({name,args:structuredClone(args)});
   if(name==='preview_future_student_schedule'){
    if(nextError){nextError=false;return {error:{code:'PT409'}};}
    const data=[{id:'101',date:'2099-01-05',time:'10:00',timezone:'UTC',legacy:false,revision:'r1'},{id:'102',date:'2099-01-06',time:'10:00',timezone:'UTC',legacy:true,revision:'r2'}].filter((r,i)=>args.p_weekdays.includes(i+1)&&(!r.legacy||args.p_include_legacy));
    if(deferPreview){deferPreview=false;return new Promise(resolve=>window.pendingPreview=()=>resolve({data}));}
    return {data};
   }
   if(name==='apply_future_student_schedule')return {data:{count:args.p_expected.length}};
   throw Error('Unexpected RPC '+name);
  }};
 `;
 await evaluate(stub+'\n'+source.slice(start,end)+'\nwindow.openFutureStudentSchedule=openFutureStudentSchedule;true');
 const dialog="document.querySelector('.pp-future-schedule')";
 const count=()=>evaluate(dialog+"?.querySelectorAll('li').length");
 const action=dialog+"?.querySelector('.mb-dialog-actions button:last-child')";
 const change=async(selector,value)=>evaluate("(()=>{const e="+dialog+".querySelector("+JSON.stringify(selector)+");e.checked="+value+";e.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
 for(const language of ['en','ru']){
  await evaluate("document.documentElement.lang="+JSON.stringify(language)+";window.result=null;window.calls=[];void openFutureStudentSchedule({studentId:'one',action:'delete'}).then(v=>window.result=v);true");
  await waitFor(async()=>await count()===1);
  assert.equal(await evaluate(dialog+".querySelector('select').disabled"),true,'selected student must stay fixed');
  assert.equal(await evaluate(dialog+".querySelectorAll('fieldset input:checked').length"),7);
  assert.equal(await evaluate(dialog+".querySelector('select').options.length"),3,'archived student offered');
  await change('input[type=checkbox]:not([value])',true).catch(()=>{});
  // The legacy checkbox has the browser default value, not an explicit weekday attribute.
  await waitFor(async()=>await count()===2);
  await evaluate("window.deferPreview=true;true");
  await change('fieldset input[value="1"]',false);
  assert.equal(await evaluate(action+".disabled"),true,'apply enabled during preview');
  await change('fieldset input[value="2"]',false);
  await waitFor(async()=>await count()===0);
  await evaluate("window.pendingPreview?.();true");
  await waitFor(async()=>await evaluate("!!window.pendingPreview"));
  assert.equal(await count(),0,'stale response changed the preview');
  assert.equal(await evaluate(action+".disabled"),true);
  await evaluate("window.nextError=true;true");
  await change('fieldset input[value="1"]',true);
  await waitFor(async()=>await evaluate(dialog+".querySelector('button:not(.mb-dialog-actions button)').hidden===false"));
  assert.equal(await evaluate(action+".disabled"),true,'apply enabled after preview error');
  await evaluate(dialog+".querySelector('button:not(.mb-dialog-actions button)').click();true");
  await waitFor(async()=>await count()===1);
  await evaluate(dialog+".querySelector('.mb-dialog-actions button:first-child').click();true");
  await waitFor(async()=>await evaluate("window.result===false"));
  assert.equal(await evaluate("calls.filter(c=>c.name==='apply_future_student_schedule').length"),0,'cancel performed a write');
 }
 await evaluate("document.documentElement.lang='en';window.result=null;window.calls=[];void openFutureStudentSchedule({studentId:'one',action:'delete'}).then(v=>window.result=v);true");
 await waitFor(async()=>await count()===1);
 await evaluate(action+".click();true");
 await waitFor(async()=>await evaluate("window.result===true"));
 const applied=await evaluate("calls.filter(c=>c.name==='apply_future_student_schedule')");
 assert.equal(applied.length,1);assert.equal(applied[0].args.p_student_id,'one');assert.deepEqual(applied[0].args.p_expected.map(r=>r.id),['101']);assert.equal(applied[0].args.p_action,'delete');
 console.log('PASS future schedule dialog: both languages, weekday filters, explicit legacy opt-in, stale preview, retry, cancellation, reviewed IDs');
}finally{ws?.close();chrome.kill();await new Promise(r=>{if(chrome.exitCode!==null||chrome.signalCode!==null)r();else chrome.once('exit',r);});await rm(profile,{recursive:true,force:true,maxRetries:4});}
