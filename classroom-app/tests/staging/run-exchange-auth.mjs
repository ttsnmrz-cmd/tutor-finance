import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const chrome=process.argv[2];
const fixture=process.argv[3]||'exchange-auth';
assert(['lesson-mark-selection','exchange-auth','full-lesson-exchange','p1-exercises','typed-word-parts','snapshot-finish','snapshot-offline-gateway','shared-answer-live','diagnostic-student','diagnostic-teacher','material-order'].includes(fixture),'Unknown browser fixture');
const width=Number(process.argv[4]??390);
assert(Number.isInteger(width)&&width>=320&&width<=1920,'Invalid browser fixture width');
const authenticated=['exchange-auth','snapshot-offline-gateway'].includes(fixture);
const key=process.env.SNAPSHOT_ANON_JWT;
assert(chrome&&(!authenticated||key),'Load the isolated test environment and supply Chrome executable');
const stagePortOffset=process.env.SNAPSHOT_PR203_FULL_STAGE==='1'?200:0;
const proxy=Object.fromEntries([['auth',55491],['rest',55492],['storage',55494],['realtime',55493]].map(([route,port])=>[
 '/'+route+'/v1',{target:'http://127.0.0.1:'+(port+stagePortOffset),changeOrigin:true,ws:route==='realtime',rewrite:path=>path.replace('/'+route+'/v1','')}
]));
const edgePort=process.env.SNAPSHOT_TEST_EDGE_PORT;
if(edgePort){
 assert(/^\d{1,5}$/.test(edgePort)&&Number(edgePort)>0&&Number(edgePort)<65536,'Invalid local Edge port');
 proxy['/functions/v1']={target:'http://127.0.0.1:'+edgePort,changeOrigin:true};
}
const vite=await createServer({server:{host:'127.0.0.1',port:8775,strictPort:true,proxy:authenticated?proxy:{}},plugins:authenticated?[{
 name:'exchange-local-stage-key',
 configureServer(server){
  server.middlewares.use('/__exchange_stage_student',async (_req,res)=>{
   res.setHeader('Cache-Control','no-store');
   res.end(process.env.SNAPSHOT_TEST_BROWSER_FILE?await readFile(process.env.SNAPSHOT_TEST_BROWSER_FILE,'utf8'):'null');
  });
  server.middlewares.use('/__exchange_stage_key',(_req,res)=>{res.setHeader('Cache-Control','no-store');res.end(key);});
 }
}]:[]});
const profile=await mkdtemp(join(tmpdir(),'pp-exchange-browser-'));
await vite.listen();
const browser=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--no-sandbox','--disable-dev-shm-usage',
 ...(authenticated?['--autoplay-policy=no-user-gesture-required']:[]),
 '--remote-debugging-port=0',`--window-size=${width},844`,'--user-data-dir='+profile,
 'http://127.0.0.1:8775/tests/staging/'+fixture+'.fixture.html'],
 {windowsHide:true,stdio:'ignore'});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let socket;
try{
 let port;
 for(let attempt=0;attempt<80&&!port;attempt++){
  try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0];}catch{await wait(100);}
 }
 assert(port,'Chrome did not start');
 const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 socket=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
 let next=0;
 if(process.argv[4]){
  await new Promise(resolve=>{
   const id=++next;
   socket.onmessage=event=>{if(JSON.parse(event.data).id===id)resolve();};
   socket.send(JSON.stringify({id,method:'Emulation.setDeviceMetricsOverride',params:{width,height:844,deviceScaleFactor:1,mobile:width<600}}));
  });
 }
 const readResult=()=>new Promise(resolve=>{
  const id=++next;
  socket.onmessage=event=>{const message=JSON.parse(event.data);if(message.id===id)resolve(message.result?.result?.value);};
  socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression:"document.getElementById('result')?.textContent",returnByValue:true}}));
 });
 let result;
 for(let attempt=0;attempt<400;attempt++){result=await readResult();if(/^(PASS|FAIL)/.test(result||''))break;await wait(100);}
 assert.match(result||'',/^PASS/,result||'Browser did not report a result');
 console.log(result);
}finally{
 socket?.close();browser.kill();await vite.close();
 await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:200}).catch(()=>{});
}
