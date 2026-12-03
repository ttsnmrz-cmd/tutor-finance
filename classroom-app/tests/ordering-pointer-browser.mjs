import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const profile=await mkdtemp(join(tmpdir(),'pp-ordering-'));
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
 const order=()=>evaluate("Array.from(document.querySelectorAll('[data-order-item]'),el=>Number(el.dataset.orderItem))");
 for(const mode of ['free','scored']){
  await call('Page.navigate',{url:'http://127.0.0.1:8769/tests/staging/ordering-pointer.fixture.html?'+mode});
  await waitFor(async()=>await evaluate("location.search==="+JSON.stringify('?'+mode)+" && document.querySelectorAll('[data-order-item]').length===7"));
  const initial=await order();
  const points=await evaluate("(()=>{const rows=document.querySelectorAll('[data-order-item]'),a=rows[0].querySelector('.mb-order-preview-grip').getBoundingClientRect(),b=rows[3].getBoundingClientRect();return {x:a.x+a.width/2,y:a.y+a.height/2,tx:b.x+Math.min(100,b.width/2),ty:b.bottom-8}})()");
  const {x,y,tx,ty}=points;
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=12;i++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+(tx-x)*i/12,y:y+(ty-y)*i/12,button:'left',buttons:1});
  assert.equal(await evaluate("document.querySelectorAll('.mb-drop-after').length"),1,mode+' missing drop indicator');
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.mb-order-dragging'),el=>Number(el.dataset.orderItem))"),[initial[0]],mode+' dragged item not highlighted');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.mb-order-dragging')).boxShadow.includes('inset')"),true,mode+' pressed effect missing');
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:tx,y:ty,button:'left',buttons:0,clickCount:1});
  const expected=[...initial];expected.splice(3,0,expected.shift());
  await waitFor(async()=>JSON.stringify(await order())===JSON.stringify(expected));
  assert.deepEqual(await evaluate("JSON.parse(document.querySelector('#saved').textContent)['ordering-pointer:order']"),expected,mode+' did not persist reordered answer to shared state');
  assert.equal(await evaluate("document.querySelectorAll('.mb-drop-after,.mb-drop-before,.mb-order-dragging').length"),0);
 }
 console.log('PASS: trusted Chrome mouse input reorders both free and scored exercises');
 let globalShadow;

 // Exercise real mouse press and release, not synthetic DOM events.
 await call('Page.navigate',{url:new URL('../../tests/sidebar-press-browser.html',import.meta.url).href});
 await waitFor(async()=>await evaluate("!!document.querySelector('#reference')"));
 for(const theme of ['light','dark']){
  await evaluate("document.documentElement.dataset.theme="+JSON.stringify(theme));
  for(const collapsed of [false,true]){
   await evaluate("document.querySelector('.native-layout').classList.toggle('sidebar-collapsed',"+collapsed+")");
   for(const selector of ['#reference','#student-join','#student-notebook','#student-homework','[data-native-tab="students"]','[data-native-tab="dashboard"]','.classroom-sidebar-toggle']){
    const query=JSON.stringify(selector);
    const point=await evaluate("(()=>{const r=document.querySelector("+query+").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    await call('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',buttons:1,clickCount:1});
    // The ordinary button animates its shadow; the navigation press is immediate.
    // Wait for the actual shared token, not an intermediate animation frame.
    const expectedShadow=await evaluate("(()=>{const probe=document.createElement('span');probe.style.boxShadow='var(--pp-violet-active-shadow)';document.body.append(probe);const value=getComputedStyle(probe).boxShadow;probe.remove();return value;})()");
    assert.ok(expectedShadow.includes('inset')&&!expectedShadow.includes('0, 0, 0, 0)'),theme+' missing shared pressed token');
    await waitFor(async()=>await evaluate("document.querySelector("+query+").matches(':active') && getComputedStyle(document.querySelector("+query+")).boxShadow==="+JSON.stringify(expectedShadow)));
    const shadow=await evaluate("getComputedStyle(document.querySelector("+query+")).boxShadow");
    if(selector==='#reference')globalShadow=shadow;
    else assert.equal(shadow,globalShadow,theme+' sidebar differs from ordinary button');
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',buttons:0,clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:1100,y:700});
    await waitFor(async()=>!(await evaluate("getComputedStyle(document.querySelector("+query+")).boxShadow")).includes('inset'));
    if(selector.includes('data-native-tab'))assert.equal(await evaluate("document.querySelector("+query+").classList.contains('is-active')"),true);
   }
  }
 }
 console.log('PASS: sidebar hover/press/release and selected state in both themes and rail widths');

}finally{ws?.close();chrome.kill();await new Promise(r=>{if(chrome.exitCode!==null||chrome.signalCode!==null)r();else chrome.once('exit',r);});await rm(profile,{recursive:true,force:true,maxRetries:4});}
