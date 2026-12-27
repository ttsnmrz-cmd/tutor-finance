const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const path=require('node:path');
const root=path.join(__dirname,'..');
const source=readFileSync(path.join(root,'legacy/js/app.js'),'utf8');
// Original poller from 289de6eadc1f8ed4c7f18d0c4a5ac72e21d40d74. Keep it inline so shallow CI checkouts work.
const originalPoller="let publicJoinPolling=false;\nfunction startPublicJoinPolling(studentId){\n if(publicJoinPolling)return;publicJoinPolling=true;\n async function refresh(){\n  try{const {data,error}=await ppStudentRpc('get_public_student_live_status',{p_student_id:studentId});\n   if(!error&&Array.isArray(data)){const next=new Map(data.map(x=>[String(x.calendar_lesson_id),x]));const changed=JSON.stringify([...next])!==JSON.stringify([...publicStudentLiveStatuses]);publicLiveStatusReady=true;publicStudentLiveStatuses=next;renderPublicStudentCalendar();updatePublicJoinButton();}\n  }catch(e){console.warn('Live lesson status refresh failed',e);}\n  finally{setTimeout(refresh,3000);}\n }\n setTimeout(refresh,3000);\n}\n";
const start=source.indexOf('// Polling cadence only:'),end=source.indexOf('function studentPortalSidebar(',start);
assert.ok(start>=0&&end>start,'polling section not found');
const base=source.slice(0,start)+originalPoller+source.slice(end);
function fixture(source,rows=[],initial=[],search='?student=test-student&token=synthetic-token'){
 const take=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+1);if(i<0||j<0)throw Error('Missing source section: '+a);return source.slice(i,j);};
 const epoch=Date.parse('2026-12-07T12:00:00Z');
 let now=epoch,seq=0,serverRows=initial,hold=null;
 const timers=new Map(),waiting=[],calls=[],docEvents={},winEvents={},warnings=[];
 const button={hidden:true,disabled:false,setAttribute(){},removeAttribute(){},style:{setProperty(){},removeProperty(){}}},header={querySelector:s=>s==='.pp-student-join-skeleton'?null:button};
 const doc={hidden:false,addEventListener:(type,fn)=>docEvents[type]=fn};
 const win={addEventListener:(type,fn)=>winEvents[type]=fn,getLanguage:()=> 'en'};
 const network={onLine:true};
 class Clock extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
 const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
 const env={
  Date:Clock,document:doc,window:win,navigator:network,URLSearchParams:typeof URLSearchParams==='undefined'?class{constructor(s){this.params=new Map(s.slice(1).split('&').map(v=>v.split('=')));}has(k){return this.params.has(k);}get(k){return this.params.get(k)||null;}}:URLSearchParams,
  console:{warn:(...a)=>warnings.push(a)},
  location:{search},
  supabaseClient:{rpc:async(name,args)=>{calls.push({at:now-epoch,name,args});if(hold)await hold;return {data:serverRows,error:null};}},
  setTimeout:(fn,delay)=>{const id=++seq;timers.set(id,{fn,at:now+delay});return id;},
  clearTimeout:id=>timers.delete(id),
  ppWaitForLesson:(_,id)=>waiting.push(id),ensureStudentQuickActions:()=>header,renderPublicStudentCalendar:()=>{},
  publicStudentLessons:rows,publicStudentCalendarLessons:rows,publicStudentLiveStatuses:new Map(initial.map(x=>[String(x.calendar_lesson_id),x])),
  publicStudent:{timezone:'UTC'},publicLiveStatusReady:true,publicQuickActionsLoading:false
 };
 const script=take('function isValidTimezone(','function getTeacherTimezone(')+
 take('function dateTimePartsInTimezone(','function lessonDateTimeInTimezone(')+
 take('function publicCalendarTimeStatus(','function renderPublicStudentCalendar(')+
 take('const ppSecureStudentRpcNames=','async function initPublicStudent(')+
 take('async function openPublicCalendarLesson(','function ppCanJoinProtectedLesson(')+
 take('function updatePublicJoinButton(','function studentPortalSidebar(');
 const api=new Function(...Object.keys(env),script+'\nreturn {start:startPublicJoinPolling,update:updatePublicJoinButton,join:ppCurrentJoinLesson,eligible:ppIsCurrentActiveLesson,status:publicCalendarTimeStatus};')(...Object.values(env));
 api.update();api.start('test-student');
 return {calls,waiting,button,timers,warnings,join:api.join,eligible:api.eligible,status:api.status,
  server:rows=>serverRows=rows,
  hide:async value=>{doc.hidden=value;docEvents.visibilitychange?.();await flush();},
  online:async value=>{network.onLine=value;winEvents[value?'online':'offline']?.();await flush();},
  start:()=>api.start('test-student'),
  block:()=>{let release;hold=new Promise(r=>release=r);return async()=>{hold=null;release();await flush();};},
  advance:async ms=>{const target=now+ms;while(true){const next=[...timers].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;const [id,t]=next;timers.delete(id);now=t.at;t.fn();await flush();}now=target;await flush();if(warnings.length)throw Error(String(warnings[0][1]));}
 };
}
async function runCases(source,base,assert){
 const row=(time,status='scheduled',id=1,timezone='UTC')=>({id,date:'2026-12-07',time,timezone,status,duration:60});
 const live=(status='active',id=1,has_material=true)=>({calendar_lesson_id:id,status,has_material});
 const far=[row('18:00')],old=fixture(base,far),idle=fixture(source,far);
 await old.advance(180000);await idle.advance(180000);
 assert.equal(old.calls.length,60,'baseline requests in 180 seconds');assert.equal(idle.calls.length,6,'idle requests in 180 seconds');
 assert.ok(idle.calls.every(c=>c.name==='get_secure_student_live_status'&&c.args.p_access_token==='synthetic-token'&&!('p_student_id' in c.args)));
 idle.start();await idle.advance(30000);assert.equal(idle.calls.length,7,'duplicate start must not add another poller');
 const near=fixture(source,[row('12:10')],[live('ready',1,false)]);
 assert.equal(near.button.disabled,true);assert.match(near.button.title,/calendar/);near.server([live()]);
 await near.advance(2999);assert.equal(near.button.disabled,true);
 await near.advance(1);assert.equal(near.button.disabled,false);assert.equal(near.button.title,'');assert.equal(near.calls.length,1);
 await near.advance(177000);assert.equal(near.calls.length,60,'near lesson remains fast');
 const terminal=fixture(source,[row('12:10','conducted'),row('11:30','pending',2),row('12:30','pending',3),row('11:30','cancelled_free',4)],[live('completed',2),live('completed',3),live('completed',4)]);
 assert.equal(terminal.status(row('12:10','conducted')),'conducted','early persisted completion must win over time');
 assert.equal(terminal.status(row('11:30','conducted')),'conducted','persisted completion during scheduled interval must win');
 assert.equal(terminal.status(row('11:30','pending',2)),'conducted','confirmed live completion overrides stale pending display');
 assert.equal(terminal.status(row('12:30','pending',3)),'conducted','early live completion overrides stale future display');
 assert.equal(terminal.status(row('11:30','cancelled_free',4)),'cancelled_free','explicit cancellation retains priority');
 const during=fixture(source,[row('11:30')]);await during.advance(9000);assert.equal(during.calls.length,3);
 const active=fixture(source,far,[live('active',1,false)]);await active.advance(9000);assert.equal(active.calls.length,3,'active session remains fast even outside schedule');
 active.server([live('completed')]);await active.advance(3000);assert.equal(active.calls.length,4);await active.advance(30000);assert.equal(active.calls.length,5,'completed distant lesson becomes idle');assert.equal(active.button.disabled,true,'completed material cannot be joined');assert.equal(active.button.hidden,false,'Join remains visible');
 const boundary=fixture(source,[row('15:16','scheduled',1,'Europe/Minsk')]);await boundary.advance(59999);assert.equal(boundary.calls.length,1);await boundary.advance(1);assert.equal(boundary.calls.length,2,'enter fast window in lesson timezone');await boundary.advance(3000);assert.equal(boundary.calls.length,3);
 const hidden=fixture(source,[row('12:10')]);await hidden.hide(true);await hidden.advance(180000);assert.equal(hidden.calls.length,0);hidden.server([live()]);await hidden.hide(false);assert.equal(hidden.calls.length,1);assert.equal(hidden.button.disabled,false,'visible tab refreshes Join immediately');
 const offline=fixture(source,far);await offline.online(false);await offline.advance(180000);assert.equal(offline.calls.length,0);await offline.online(true);assert.equal(offline.calls.length,1,'online event refreshes immediately');await offline.hide(true);await offline.online(false);await offline.online(true);await offline.advance(30000);assert.equal(offline.calls.length,1,'reconnect in hidden tab stays paused');await offline.hide(false);assert.equal(offline.calls.length,2);
 const busy=fixture(source,[row('12:10')]),release=busy.block();await busy.advance(3000);assert.equal(busy.calls.length,1);await busy.hide(true);await busy.hide(false);await busy.online(true);await busy.advance(30000);assert.equal(busy.calls.length,1,'no parallel RPCs');await release();assert.equal(busy.calls.length,2,'one queued refresh after in-flight response');assert.deepEqual([...busy.timers.values()].map(t=>t.at-Date.parse('2026-12-07T12:00:00Z')).sort((a,b)=>a-b),
  [36000,300000],'one status poll and one local T−5 boundary');
 const ignored=fixture(source,[row('12:10','cancelled_free',1),row('12:10','cancelled_charge',2),row('12:10','rescheduled',3),row('11:00','completed',4)],[live('completed',4)]);
 await ignored.advance(180000);assert.equal(ignored.calls.length,6,'cancelled/rescheduled/historical rows do not force fast polling');
 const noMaterial=fixture(source,[row('12:10')]);noMaterial.server([live('active',1,false)]);await noMaterial.advance(3000);assert.equal(noMaterial.button.disabled,true,'active session without material still not joinable');
 const historical=fixture(source,[{...row('12:00','conducted',4),date:'2026-11-27'},row('12:10','scheduled',5)],[live('active',4),live('active',5)]);
 assert.equal(historical.join()?.id,5,'old active session cannot beat current');assert.equal(historical.eligible(4),false);
 historical.server([live('active',4),live('completed',5)]);await historical.advance(3000);assert.equal(historical.button.disabled,true,'no current active lesson means disabled Join');
 const ongoing=fixture(source,[row('10:50')],[live()]);assert.equal(ongoing.button.disabled,false,'overtime within grace remains joinable');
 const grace=fixture(source,[row('10:40','conducted')],[{...live(),active_snapshot:true}]);
 assert.equal(grace.eligible(1),true,'server-confirmed snapshot remains accessible until the finish job runs');
 grace.server([live('completed')]);await grace.advance(3000);
 assert.equal(grace.eligible(1),false,'completed history is never joinable for editing');
 const late=fixture(source,[row('10:40')],[live()]);assert.equal(late.button.disabled,true,'expired session cannot be joined');
 return {intervalSeconds:180,before:old.calls.length,after:6,near:near.calls.length,hidden:0,resumeImmediate:1,reconnectImmediate:1,checks:'all assertions passed'};
}
test('student live status cadence, access, visibility and reconnect (synthetic RPC)',async()=>{
 const report=await runCases(source,base,assert);
 console.log(JSON.stringify(report));
});

test('personal link unlocks waiting at T−5 by local clock, without a status response',async()=>{
 const row={id:1,date:'2026-12-07',time:'15:06',timezone:'Europe/Minsk',status:'scheduled',duration:30};
 for(const initial of [[],[{calendar_lesson_id:1,status:'ready',has_material:true}]]){
  const f=fixture(source,[row],initial);
  const title=f.button.textContent;
  assert.equal(f.button.disabled,true);
  const release=f.block();
  await f.advance(59999);
  assert.equal(f.button.disabled,true);
  assert.equal(f.calls.length,1);
  await f.advance(1);
  assert.equal(f.button.disabled,false);
  assert.equal(f.button.textContent,title);
  assert.equal(f.calls.length,1,'no extra request at the boundary');
  await f.button.onclick();
  assert.deepEqual(f.waiting,[1]);
  await release();
  assert.equal(f.calls.length,1);
 }
});
test('waiting excludes cancelled lessons, ends with the slot, and never replaces an active snapshot',async()=>{
 const row={id:2,date:'2026-12-07',time:'12:05',timezone:'UTC',status:'pending',duration:30};
 for(const status of ['cancelled_free','cancelled_charge','rescheduled','conducted','completed']){
  assert.equal(fixture(source,[{...row,status}]).button.disabled,true);
 }
 for(const status of ['cancelled','completed','finished']){
  assert.equal(fixture(source,[row],[{calendar_lesson_id:2,status}]).button.disabled,true);
 }
 assert.equal(fixture(source,[row],[],'?student=test-student').button.disabled,true);
 const cancelled=fixture(source,[row]);
 cancelled.server([{calendar_lesson_id:2,status:'cancelled'}]);
 await cancelled.advance(3000);
 await cancelled.button.onclick();
 assert.equal(cancelled.button.disabled,true);
 assert.deepEqual(cancelled.waiting,[]);
 const prior={...row,id:1,time:'11:05',status:'conducted',duration:60};
 const noMaterial=fixture(source,[row,prior],[{calendar_lesson_id:1,status:'active',has_material:false}]);
 assert.equal(noMaterial.button.disabled,true,'next slot cannot take over an active lesson without materials');
 const f=fixture(source,[row,prior],[{calendar_lesson_id:1,status:'active',active_snapshot:true,has_material:true}]);
 assert.equal(f.join().id,1);
 await f.advance(301000);
 assert.equal(f.join().id,1);
 f.server([{calendar_lesson_id:1,status:'completed'}]);
 await f.advance(3000);
 assert.equal(f.join().id,2);
 const end=fixture(source,[{...row,time:'11:30'}]);
 assert.equal(end.button.disabled,true);
});
