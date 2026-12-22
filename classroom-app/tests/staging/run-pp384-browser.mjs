// Default: Docker staging. Explicit --online-511 uses only the isolated online project.
import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
if(process.argv.includes("--online-511")){
 await import("./online-511.mjs");
 process.exit(process.exitCode ?? 0);
}
const f=JSON.parse(process.env.PP384_FIXTURE||'null');
assert.ok(f?.teacherKey&&f?.session&&f?.snapshot&&f?.student&&f?.token,'Missing isolated fixture');
const base='http://rest:3000/rpc/';
const allowed=new Set(['get_snapshot_progress_with_status','pp384_read_transport','pp384_send_transport','pp384_publish_presentation']);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function gateway(who,name,payload){
 assert.ok(allowed.has(name)&&['student','teacher'].includes(who),'Unexpected fixture RPC');
 assert.equal(payload.p_session_id,f.session);assert.equal(payload.p_snapshot_id,f.snapshot);assert.equal(payload.p_student_id,f.student);
 assert.equal(payload.p_access_token??null,who==='student'?f.token:null);
 if(name==='pp384_publish_presentation')assert.equal(payload.p_kind,'check');
 const res=await fetch(base+name,{method:'POST',headers:{'Content-Type':'application/json',...(who==='teacher'?{Authorization:'Bearer '+f.teacherKey}:{})},body:JSON.stringify(payload),signal:AbortSignal.timeout(8000)});
 const raw=await res.text(),data=raw?JSON.parse(raw):null;
 if(!res.ok){
  console.log('Gateway '+who+' '+name+' HTTP '+res.status+' '+(data?.code||''));
  return {error:data};
 }
 return {data};
}
const args={p_session_id:f.session,p_snapshot_id:f.snapshot,p_student_id:f.student,p_access_token:f.token};
let ready=false;
for(let i=0;i<40;i++){
 try{const r=await gateway('student','get_snapshot_progress_with_status',args);if(r.data?.protocol==='shared-answers-v1'){ready=true;break;}}catch{}
 await sleep(250);
}
assert.ok(ready,'Real staging protocol not advertised');
const vite=await createServer({server:{host:'127.0.0.1',port:8775,strictPort:true},plugins:[{
 name:'pp384-local-browser-gateway',
 configureServer(server){
  server.middlewares.use('/__pp384/scope',(_req,res)=>{
   res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
   res.end(JSON.stringify({session:f.session,snapshot:f.snapshot,student:f.student,token:f.token}));
  });
  server.middlewares.use('/__pp384/rpc',async(req,res)=>{
   res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
   try{
    assert.equal(req.method,'POST');
    const parts=[];let size=0;for await(const chunk of req){size+=chunk.length;assert.ok(size<250000);parts.push(chunk);}
    const {who,name,payload}=JSON.parse(Buffer.concat(parts).toString('utf8'));
    res.end(JSON.stringify(await gateway(who,name,payload)));
   }catch(error){res.statusCode=500;res.end(JSON.stringify({error:{code:'LOCAL_GATEWAY',message:error.message}}));}
  });
 }
}]});
const profile=await mkdtemp(join(tmpdir(),'pp384-real-browser-'));
let browser,socket;
try{
 await vite.listen();
 browser=spawn('/usr/bin/chromium',['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--window-size=1600,1000','--user-data-dir='+profile,'http://127.0.0.1:8775/tests/staging/shared-answer-real.fixture.html'],{stdio:'ignore'});
 let port;
 for(let i=0;i<100&&!port;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0];}catch{await sleep(100);}}
 assert.ok(port,'Chromium did not start');
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
 let next=0;const pending=new Map();
 socket.onmessage=event=>{
  const msg=JSON.parse(event.data),request=pending.get(msg.id);
  if(request){pending.delete(msg.id);clearTimeout(request.timer);if(msg.error)request.reject(Error(msg.error.message));else request.resolve(msg.result);}
  else if(msg.method==='Runtime.consoleAPICalled'){
   const line=msg.params.args.map(a=>a.value||'').join(' ');if(line.startsWith('PASS real browser'))console.log(line);
  }else if(msg.method==='Runtime.exceptionThrown'){console.log('Browser exception: '+msg.params.exceptionDetails.text);}
 };
 const call=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timeout'));},5000);
  pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));
 });
 await call('Runtime.enable');
 let result;
 for(let i=0;i<900;i++){
  const r=await call('Runtime.evaluate',{expression:"document.getElementById('result')?.textContent",returnByValue:true});
  result=r.result?.value;if(/^(PASS|FAIL)/.test(result||''))break;await sleep(100);
 }
 assert.match(result||'',/^PASS/,result||'Browser did not report a result');
 console.log(result);
 console.log('PP384 STAGING BROWSER PASS');
}finally{
 socket?.close();browser?.kill();await vite.close();
 await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:200}).catch(()=>{});
}
