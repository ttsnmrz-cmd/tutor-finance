import {createServer} from 'vite';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const host='ffwhgvhdrsbyqcxtwris.supabase.co',url='https://'+host;
const local='http://127.0.0.1:8775';
const report={checks:[],http:{},sockets:{},frames:{},failures:0};
const compare=process.argv.includes('--revision-416');
const shared=process.argv.includes('--compat-384');
const pilot=shared||compare&&process.argv.includes('--hints');
const idle=process.argv.includes('--idle-416');
const verify=process.argv.includes('--verify-416');
let phase='setup',browser,server,start,measured;
function monitor(c,role){
 const pending=new Map(),ws=new Set();
 const stats=report.sockets[role]={opened:0,closed:0,joined:0,broadcast:0,received:0};
 c.on('Network.requestWillBeSent',({requestId,request:r})=>{
  const u=new URL(r.url);
  if(u.origin!==url)return;
  const name=u.pathname.split('/').pop();
  const group=r.method==='OPTIONS'?'preflight':name.startsWith('platform_live_')?'live':name.includes('progress')?'progress':'other';
  const row=start?(report.http[group]??={requests:0,sent:0,decoded:0,transfer:0,failed:0}):null;
  if(row){row.requests++;row.sent+=Buffer.byteLength(r.postData||'');}
  if(row&&r.method!=='OPTIONS'){
   row.calls??={};
   const rpc=['get_snapshot_progress_with_status','save_snapshot_progress','platform_live_dispatch','platform_live_receive','platform_live_topic'].includes(name)?name:'other';
   row.calls[rpc]=(row.calls[rpc]||0)+1;
  }
  pending.set(requestId,{row,name});
 });
 c.on('Network.responseReceived',({requestId,response})=>{
  const p=pending.get(requestId);
  if(!p)return;
  if(response.status>=400){
   report.failures++;
   if(p.row){
    p.row.failed++;
    p.row.statuses??={};
    p.row.statuses[response.status]=(p.row.statuses[response.status]||0)+1;
   }
  }
  else if(p.name==='platform_live_receive'&&response.status===200)stats.received++;
 });
 c.on('Network.dataReceived',({requestId,dataLength})=>{
  const row=pending.get(requestId)?.row;
  if(row)row.decoded+=dataLength;
 });
 for(const event of ['loadingFinished','loadingFailed'])c.on('Network.'+event,({requestId,encodedDataLength})=>{
  const row=pending.get(requestId)?.row;
  if(row){if(event==='loadingFailed')row.failed++;else row.transfer+=encodedDataLength;}
  pending.delete(requestId);
 });
 c.on('Network.webSocketCreated',e=>{if(new URL(e.url).hostname===host)ws.add(e.requestId);});
 c.on('Network.webSocketHandshakeResponseReceived',e=>{if(ws.has(e.requestId)&&e.response.status===101)stats.opened++;});
 c.on('Network.webSocketClosed',e=>{if(ws.delete(e.requestId))stats.closed++;});
 for(const dir of ['Sent','Received'])c.on('Network.webSocketFrame'+dir,({requestId,response:r})=>{
  if(!ws.has(requestId))return;
  const data=r.payloadData;
  if(start){
   const row=report.frames[dir]??={count:0,bytes:0};
   row.count++;row.bytes+=Buffer.byteLength(data,r.opcode===2?'base64':'utf8');
  }
  const payload=r.opcode===2?Buffer.from(data,'base64').toString():data;
  if(dir==='Received'&&payload.includes(':lesson-navigation')){
   if(data.includes('phx_reply')&&data.includes('"ok"'))stats.joined++;
   if(payload.includes('event_id'))stats.broadcast++;
  }
 });
}
async function until(test){
 const deadline=Date.now()+14000;
 while(!await test()){assert(Date.now()<deadline);await sleep(100);}
}
try{
 const {session,snapshot,student,teacher,email,password,token}=JSON.parse(await readFile(process.env.PP511_FILE,'utf8'));
 const key=process.env.PP511_KEY;
 assert(email==='pp511-'+teacher+'@example.invalid'&&key.startsWith('sb_publishable_'));
 server=await createServer({configFile:false,
  define:{'import.meta.env.PP416_REVISION':JSON.stringify(pilot)},
  logLevel:'silent',server:{host:'127.0.0.1',port:8775,strictPort:true,hmr:false}});
 await server.listen();
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:[...(process.env.PP511_SPKI?["--ignore-certificate-errors-spki-list="+process.env.PP511_SPKI]:[]),'--disable-background-networking']});
 async function open(role){
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1600,height:1000}});
  await ctx.route('**/*',route=>[local,url].includes(new URL(route.request().url()).origin)?route.continue():route.abort());
  const page=await ctx.newPage(),c=await ctx.newCDPSession(page);
  page.setDefaultTimeout(14000);
  await c.send('Network.enable');monitor(c,role);
  await page.addInitScript(config=>{if(location.origin===config.local)window.__pp511=config;},
   {local,url,key,scope:{session,snapshot,student},...(role==='teacher'?{teacher,credentials:{email,password}}:{token})});
  await page.goto(local+'/tests/staging/shared-answer-real.fixture.html?role='+role,{waitUntil:"domcontentloaded",timeout:14000});
  const fields=page.locator('.mb-typed-gap-preview input');
  await fields.first().waitFor();
  return {page,ctx,c,fields};
 }
 phase='hydrate';
 const [t,s]=await Promise.all(['teacher','student'].map(open));
 phase='private navigation subscription';
 const {teacher:T,student:S}=report.sockets;
 await until(()=>T.joined&&S.joined);
 report.checks.push(phase);
 const follow=t.page.locator('button[data-lesson-follow]:visible').first();
 await t.page.locator('[data-lesson-follow]').first().waitFor({state:'attached'});
 const edit=async(view,i,value)=>{
  await view.fields.nth(i).fill(value);
  await view.fields.nth(i).blur();
 };
 const expectAnswer=(view,i,value)=>until(async()=>await view.fields.nth(i).inputValue()===value);
 const step=(view,i)=>view.page.locator('.mb-preview-progress:visible').first().locator('button').nth(i).click();
 const at=i=>s.page.locator('.mb-preview-progress[aria-label^="'+i+' /"]').first().waitFor({state:'attached'});
 const navigate=async action=>{
  const before={...S};
  await action();
  await at(2);
  await until(()=>S.broadcast>before.broadcast&&S.received>before.received);
 };
 let navigations=0;
 for(const view of [s,t])view.page.on('load',()=>navigations++);
 await sleep(1500);
 start=Date.now();
 async function loss(){
  phase='position loss';
  const badge=t.page.locator('.mb-student-presence').first();
  await until(async()=>await badge.getAttribute('data-present')==='true');
  await badge.evaluate(el=>{
   window.presenceDrops=[];
   new MutationObserver(()=>{
    if(el.dataset.present==='false')window.presenceDrops.push(performance.now());
    else if(window.presenceDrops.length===1)window.presenceDrops.push(performance.now());
   }).observe(el,{attributes:true,attributeFilter:['data-present']});
  });
  const loss=report.loss={dropped:0,delayMs:1500};
  let index=0,received=T.received;
  await s.page.route(url+'/rest/v1/rpc/platform_live_dispatch',async route=>{
   const r=route.request();
   if(r.method()!=='POST'||r.postDataJSON()?.p_payload?.type!=='student-position')return route.fallback();
   index++;
   if(index===2||index===3){loss.dropped++;return route.abort('failed');}
   if(index===4)await sleep(loss.delayMs);
   return route.fallback();
  });
  await until(()=>index>=1&&T.received>received);
  const first=Date.now();
  received=T.received;
  await until(()=>index===4);
  await until(()=>T.received>received);
  loss.gapMs=Date.now()-first;
  await sleep(350);
  const times=await badge.evaluate(el=>el.isConnected?window.presenceDrops:null);
  assert(times&&index===4&&loss.dropped===2);
  loss.falseOfflineMs=times.length===2?Math.round(times[1]-times[0]):null;
  loss.present=await badge.getAttribute('data-present')==='true';
  assert(loss.present&&times.length===0&&navigations===0&&T.closed===0&&S.closed===0);
  report.checks.push(phase);
 }
 async function closeSocket(){
  // Offline emulation may leave established sockets alive. Close the student socket only.
  const {result}=await s.c.send('Runtime.evaluate',{expression:'WebSocket.prototype'});
  const {objects}=await s.c.send('Runtime.queryObjects',{prototypeObjectId:result.objectId});
  await s.c.send('Runtime.callFunctionOn',{objectId:objects.objectId,functionDeclaration:
   'function(host){for(const ws of this)if(new URL(ws.url).hostname===host)ws.close()}',arguments:[{value:host}]});
 }
 async function compareRevision(){
  const five=process.argv.includes('--five-minutes');
  report.pilot=pilot;
  const metrics=report.revision={sent:0,dropped:0};
  let lose=false;
  for(const view of [s,t]){
   await view.page.route(url+'/rest/v1/rpc/platform_live_dispatch',async route=>{
    const req=route.request();
    const data=req.method()==='POST'?req.postDataJSON()?.p_payload:null;
    if(data?.revisionChanged===true){
     metrics.sent++;
     if(data.type!=='live-answer'||Object.keys(data).length!==2){
      metrics.invalid=true;
      return route.abort();
     }
     if(lose&&view===t){
      lose=false;
      metrics.dropped++;
      return route.abort('failed');
     }
    }
    return route.fallback();
   });
  }
  phase='warm idle';
  await sleep(five?240000:30000);
  report.quiet=structuredClone({http:report.http,frames:report.frames,ms:Date.now()-start});
  const atMs=async ms=>{
   const remaining=start+ms-Date.now();
   assert(remaining>=0,'Window exceeded');
   await sleep(remaining);
  };
  phase='first answer';
  const first=Date.now();
  await edit(s,0,'drink');
  await expectAnswer(t,0,'drink');
  metrics.firstMs=Date.now()-first;
  await atMs(five?250000:35000);
  phase=five?'teacher answer':'missed hint';
  lose=pilot&&!five;
  const lost=Date.now();
  await edit(t,1,'tea');
  await expectAnswer(s,1,'tea');
  metrics.fallbackMs=Date.now()-lost;
  assert.equal(metrics.dropped,(!five&&pilot)?1:0);
  await atMs(five?260000:41000);
  phase='Check';
  const check=Date.now();
  await t.page.locator('.mb-inline-check button.primary').click();
  for(const v of [t,s])await until(async()=>await v.page.locator('.mb-typed-answer[data-result="correct"]').count()===2);
  metrics.checkMs=Date.now()-check;
  await atMs(five?270000:47000);
  phase='reload';
  const reload=Date.now();
  await Promise.all([t,s].map(v=>v.page.reload({waitUntil:'domcontentloaded'})));
  for(const v of [t,s]){
   await expectAnswer(v,0,'drink');
   await expectAnswer(v,1,'tea');
   await until(async()=>await v.page.locator('.mb-typed-answer[data-result="correct"]').count()===2);
  }
  await until(()=>T.joined>=2&&S.joined>=2);
  metrics.reloadMs=Date.now()-reload;
  await atMs(five?280000:55000);
  phase='network loss';
  const before={...S};
  await s.ctx.setOffline(true);
  await closeSocket();
  await until(()=>S.closed>before.closed);
  await edit(t,1,'coffee');
  await sleep(2500);
  assert.equal(await s.fields.nth(1).inputValue(),'tea');
  phase='reconnect';
  const returned=Date.now();
  const read=s.page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/get_snapshot_progress_with_status')).then(()=>Date.now()-returned);
  await s.ctx.setOffline(false);
  metrics.readMs=await read;
  await expectAnswer(s,1,'coffee');
  metrics.answerMs=Date.now()-returned;
  await until(()=>S.joined>before.joined);
  metrics.rejoinedMs=Date.now()-returned;
  await atMs(five?300000:70000);
  assert(!metrics.invalid&&navigations===2);
  assert.equal(metrics.sent,pilot?4:0);
  report.checks.push('idle','answers','Check','F5','offline','reconnect');
 }
 if(shared){
  phase='shared hydration';
  const views=[t,s];
  report.shared={reads:0,conditional:0,writes:0,checks:0,legacy:0,hints:0};
  const counts=report.shared;
  for(const v of views){
   await v.page.locator('.mb-shared-sync').first().waitFor({state:'attached'});
   v.page.on('request',req=>{
    if(req.method()!=='POST'||!req.url().startsWith(url+'/rest/v1/rpc/'))return;
    const name=req.url().split('/').pop();
    if(name==='pp384_read_transport'){
     counts.reads++;
     if(req.postDataJSON()?.p_if_revision)counts.conditional++;
    }
    if(name==='pp384_send_transport')counts.writes++;
    if(name==='pp384_publish_presentation')counts.checks++;
    if(name==='save_snapshot_progress')counts.legacy++;
    if(name==='platform_live_dispatch'&&req.postDataJSON()?.p_payload?.revisionChanged)counts.hints++;
   });
  }
  phase='shared concurrent edits';
  await Promise.all([edit(t,0,'drink'),edit(s,1,'tea')]);
  const answers=async v=>{
   await expectAnswer(v,0,'drink');
   await expectAnswer(v,1,'tea');
  };
  await Promise.all(views.map(answers));
  phase='shared Check';
  await t.page.locator('.mb-inline-check button.primary').click();
  const graded=v=>until(async()=>await v.page.locator('.mb-typed-answer[data-result="correct"]').count()===2);
  await Promise.all(views.map(graded));
  phase='shared reload';
  await Promise.all(views.map(v=>v.page.reload({waitUntil:'domcontentloaded'})));
  await Promise.all(views.map(answers));
  await Promise.all(views.map(graded));
  phase='shared transport isolation';
  await until(()=>counts.conditional>0);
  assert(counts.writes>=2&&counts.checks>0&&!counts.legacy&&!counts.hints&&!report.failures);
  report.checks.push('shared edits','shared Check','shared F5','no legacy writes or hints');
 }else if(compare)await compareRevision();
 else if(process.argv.includes('--loss-416'))await loss();
 else if(idle){
  phase='idle';
  const visible=async()=>Promise.all([s,t].map(v=>v.page.evaluate(()=>document.visibilityState==='visible'&&navigator.onLine)));
  assert((await visible()).every(Boolean));
  await sleep(900000);
  assert((await visible()).every(Boolean));
  assert.equal(navigations,0);
  report.checks.push(phase);
 }else await active();
 async function active(){
  phase='student to teacher';
  await edit(s,0,'drink');await expectAnswer(t,0,'drink');
  report.studentAnswerMs=Date.now()-start;
  report.checks.push(phase);
  phase='teacher to student';
  const teacherStart=Date.now();
  await edit(t,1,'tea');await expectAnswer(s,1,'tea');
  report.teacherAnswerMs=Date.now()-teacherStart;
  report.checks.push(phase);
  phase='follow';
  await follow.click();
  await sleep(1200);
  await navigate(()=>step(t,1));
  report.checks.push(phase);
  phase='bring here';
  await sleep(1200);
  await step(s,0);await at(1);
  await navigate(()=>t.page.locator('.mb-bring-here:visible').first().click());
  report.checks.push(phase);
  phase='disconnect';
  const before={...S};
  await s.ctx.setOffline(true);
  await closeSocket();
  await until(()=>S.closed>before.closed);
  await edit(t,0,'offline');
  await sleep(3500);
  assert.equal(await s.fields.first().inputValue(),'');
  report.checks.push(phase);
  phase='automatic recovery';
  const reconnectStart=Date.now();
  await s.ctx.setOffline(false);
  await until(()=>S.opened>before.opened&&S.joined>before.joined);
  await expectAnswer(s,0,'offline');
  report.reconnectMs=Date.now()-reconnectStart;
  assert.equal(navigations,0);
  report.checks.push(phase);
  if(verify){
   // Freeze the #511 window before reload, authentication and grading.
   report.ms=Date.now()-start;
   measured=structuredClone(report);
   start=undefined;
   phase='reload';
   await Promise.all([t,s].map(v=>v.page.reload({waitUntil:'domcontentloaded'})));
   for(const i of [1,0]){
    for(const v of [t,s]){
     await v.fields.first().waitFor();
     if(!await v.page.locator('.mb-preview-progress[aria-label^="'+(i+1)+' /"]').count())await step(v,i);
     await expectAnswer(v,0,i?'offline':'drink');
     if(!i)await expectAnswer(v,1,'tea');
    }
   }
   report.checks.push(phase);
   phase='Check';
   await t.page.locator('.mb-inline-check button.primary').click();
   await until(async()=>await t.page.locator('.mb-typed-answer[data-result="correct"]').count()===2);
   await until(async()=>await s.page.locator('.mb-typed-answer[data-result="correct"]').count()===2);
   report.checks.push(phase);
  }
 }
}catch(e){report.blocked=phase;report.error=e.name;process.exitCode=1;}
finally{
 if(start)report.ms=Date.now()-start;
 console.log(JSON.stringify(measured?{...measured,checks:report.checks,blocked:report.blocked,error:report.error}:report));
 await browser?.close();await server?.close();
}
