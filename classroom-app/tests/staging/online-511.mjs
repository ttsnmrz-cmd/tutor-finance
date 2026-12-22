import {createServer} from 'vite';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const host='ffwhgvhdrsbyqcxtwris.supabase.co',url='https://'+host;
const local='http://127.0.0.1:8775';
const report={checks:[],http:{},sockets:{},frames:{},failures:0};
let phase='setup',browser,server,start;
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
 server=await createServer({configFile:false,logLevel:'silent',server:{host:'127.0.0.1',port:8775,strictPort:true,hmr:false}});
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
 phase='student to teacher';
 await edit(s,0,'drink');await expectAnswer(t,0,'drink');
 report.checks.push(phase);
 phase='teacher to student';
 await edit(t,1,'tea');await expectAnswer(s,1,'tea');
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
 // Offline emulation may leave established sockets alive. Close the student socket only.
 const {result}=await s.c.send('Runtime.evaluate',{expression:'WebSocket.prototype'});
 const {objects}=await s.c.send('Runtime.queryObjects',{prototypeObjectId:result.objectId});
 await s.c.send('Runtime.callFunctionOn',{objectId:objects.objectId,functionDeclaration:
  'function(host){for(const ws of this)if(new URL(ws.url).hostname===host)ws.close()}',arguments:[{value:host}]});
 await until(()=>S.closed>before.closed);
 await edit(t,0,'offline');
 await sleep(3500);
 assert.equal(await s.fields.first().inputValue(),'');
 report.checks.push(phase);
 phase='automatic recovery';
 await s.ctx.setOffline(false);
 await until(()=>S.opened>before.opened&&S.joined>before.joined);
 await expectAnswer(s,0,'offline');
 assert.equal(navigations,0);
 report.checks.push(phase);
}catch(e){report.blocked=phase;report.error=e.name;process.exitCode=1;}
finally{
 if(start)report.ms=Date.now()-start;
 console.log(JSON.stringify(report));
 await browser?.close();await server?.close();
}
