import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {existsSync,readFileSync,mkdtempSync} from 'node:fs';
import {resolve,join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const [bundleArg,tailwindArg,chromeArg,suite]=process.argv.slice(2);
const appearance=suite==='appearance';
assert(bundleArg&&tailwindArg&&chromeArg,'Usage: node ...mjs <bundle directory> <local Tailwind browser script> <Chrome executable>');
const bundle=resolve(bundleArg),tailwind=resolve(tailwindArg),chrome=resolve(chromeArg);
const source=fileURLToPath(new URL(appearance?'student-appearance-browser.fixture.js':'student-notebook-browser.fixture.js',import.meta.url));
const supabase=join(root,'classroom-app/node_modules/@supabase/supabase-js/dist/umd/supabase.js');
const contentTypes={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const rest='http://127.0.0.1:55483';
let mode='online';
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 const pathname=url.pathname;
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'none'");
 try{
  if(pathname==='/__stage/mode'){
   assert.equal(req.method,'POST');mode=url.searchParams.get('value');res.end('ok');return;
  }
  if(pathname.startsWith('/rest/v1/')){
   const write=appearance?/\/save_(?:secure_)?student_appearance$/.test(pathname):pathname.endsWith('/save_secure_student_notebook_entry');
   if(write&&mode==='offline'){req.socket.destroy();return;}
   if(write&&mode==='slow')await new Promise(r=>setTimeout(r,900));
   const body=[];for await(const chunk of req)body.push(chunk);
   const response=await fetch(rest+pathname.slice(8)+url.search,{
    method:req.method,headers:{'content-type':'application/json'},
    ...(req.method==='POST'?{body:Buffer.concat(body)}:{}),
   });
   res.writeHead(response.status,{'Content-Type':response.headers.get('content-type')||'application/json'});
   res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  let file;
  if(pathname==='/'){
   file=join(root,'index.html');
   const html=readFileSync(file,'utf8')
    .replace('https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4','/__stage/tailwind.js')
    .replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2','/__stage/supabase.js')
    .replace('</body>','<output id="stage-result">PENDING</output><script src="/__stage/fixture.js"></script></body>');
   res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;
  }
  if(pathname==='/legacy/js/config.js'){
   res.setHeader('Content-Type','text/javascript');
   res.end("const SUPABASE_URL=location.origin, SUPABASE_KEY='synthetic-local', API=SUPABASE_URL+'/rest/v1';");return;
  }
  if(pathname==='/legacy/js/app.js'){
   res.setHeader('Content-Type','text/javascript');
   res.end(readFileSync(join(root,'legacy/js/app.js'),'utf8').replace('const publicStudentNotebookEnabled=false','const publicStudentNotebookEnabled=true'));return;
  }
  if(pathname==='/__stage/fixture.js')file=source;
  else if(pathname==='/__stage/tailwind.js')file=tailwind;
  else if(pathname==='/__stage/supabase.js')file=supabase;
  else if(/^\/legacy\/classroom-assets\/classroom\.(js|css)$/.test(pathname))file=join(bundle,pathname.split('/').at(-1));
  else if(/^\/(legacy\/(js|css)\/|assets\/|legacy\/[^/]+\.svg$)/.test(pathname))file=resolve(root,'.'+decodeURIComponent(pathname));
  if(file&&existsSync(file)&&!decodeURIComponent(pathname).includes('..')){
   res.setHeader('Content-Type',contentTypes[extname(file)]||'application/octet-stream');res.end(readFileSync(file));return;
  }
  res.writeHead(404);res.end();
 }catch(error){if(!res.headersSent)res.writeHead(500);res.end(String(error));}
});
const id=n=>'60000000-0000-4000-8000-'+String(n).padStart(12,'0');
async function run(url,width){
 const profile=mkdtempSync(join(bundle,'browser-'));
 const child=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking',
  '--remote-debugging-port=0','--window-size='+width+',800','--user-data-dir='+profile,url],
 {windowsHide:true,stdio:'ignore'});
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 let socket;
 try{
  const portFile=join(profile,'DevToolsActivePort');
  for(let i=0;i<60&&!existsSync(portFile);i++)await sleep(100);
  const port=readFileSync(portFile,'utf8').split(/\r?\n/)[0];
  const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const target=targets.find(item=>item.type==='page');
  socket=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done,fail)=>{socket.onopen=done;socket.onerror=fail;});
  let id=0;
  const call=(method,params)=>new Promise(done=>{
   const request=++id;
   socket.onmessage=event=>{const response=JSON.parse(event.data);if(response.id===request)done(response.result);};
   socket.send(JSON.stringify({id:request,method,params}));
  });
  const evaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  let result;
  for(let i=0;i<300;i++){
   result=await evaluate("document.getElementById('stage-result')?.textContent");
   if(result==='ESCAPE'){await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});continue;}
   if(result&&result!=='PENDING')break;
   await sleep(100);
  }
  assert.match(result||'',/^PASS/,result||'Browser did not report a result');
  console.log(result);
 }finally{socket?.close();child.kill();}
}
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 if(appearance){
  await run(url+'/?token='+id(4)+'&stage=wallpaper-token',1050);
  await run(url+'/?student='+id(2)+'&stage=wallpaper-uuid',390);
  await run(url+'/?token='+id(4)+'&stage=wallpaper-device',820);
 }else{
  await run(url+'/?token='+id(4)+'&stage=A',1050);
  await run(url+'/?token='+id(5)+'&stage=B',390);
 }
}finally{server.close();}
