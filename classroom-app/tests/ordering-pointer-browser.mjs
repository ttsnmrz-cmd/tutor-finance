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
  const points=await evaluate("(()=>{const rows=document.querySelectorAll('[data-order-item]'),a=rows[0].getBoundingClientRect(),b=rows[3].getBoundingClientRect();return {x:a.x+a.width/2,y:a.y+a.height/2,tx:b.x+Math.min(100,b.width/2),ty:b.bottom-8}})()");
  const {x,y,tx,ty}=points;
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=12;i++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+(tx-x)*i/12,y:y+(ty-y)*i/12,button:'left',buttons:1});
  assert.equal(await evaluate("document.querySelectorAll('.mb-drop-after').length"),1,mode+' missing drop indicator');
  assert.equal(await evaluate("(()=>{const ghost=document.querySelector('.mb-exercise-drag-feedback');if(!ghost)return false;const s=getComputedStyle(ghost);return Number(s.opacity)===0.45&&s.pointerEvents==='none';})()"),true,mode+' dragged copy must be translucent and not intercept hit testing');
  assert.equal(await evaluate("(()=>{const marker=document.querySelector('.mb-drop-after');const s=getComputedStyle(marker,'::after');return parseFloat(s.height)>=3&&s.content!=='none'&&s.pointerEvents==='none';})()"),true,mode+' insertion marker missing');
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.mb-order-dragging'),el=>Number(el.dataset.orderItem))"),[initial[0]],mode+' dragged item not highlighted');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.mb-order-dragging')).boxShadow.includes('inset')"),true,mode+' pressed effect missing');
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:tx,y:ty,button:'left',buttons:0,clickCount:1});
  const expected=[...initial];expected.splice(3,0,expected.shift());
  await waitFor(async()=>JSON.stringify(await order())===JSON.stringify(expected));
  assert.deepEqual(await evaluate("JSON.parse(document.querySelector('#saved').textContent)['ordering-pointer:order']"),expected,mode+' did not persist reordered answer to shared state');
  assert.equal(await evaluate("document.querySelectorAll('.mb-drop-after,.mb-drop-before,.mb-order-dragging').length"),0);
  assert.equal(await evaluate("document.querySelectorAll('.mb-exercise-drag-feedback').length"),0,mode+' drag ghost not cleared');
 }
 console.log('PASS: trusted Chrome mouse input reorders both free and scored exercises');

 // Exercise real mouse press and release, not synthetic DOM events.
 await call('Page.navigate',{url:new URL('../../tests/sidebar-press-browser.html',import.meta.url).href});
 await waitFor(async()=>await evaluate("!!document.querySelector('#reference')"));
 for(const theme of ['light','dark']){
  await evaluate("document.documentElement.dataset.theme="+JSON.stringify(theme));
  for(const collapsed of [false,true]){
   await evaluate("document.querySelector('.native-layout').classList.toggle('sidebar-collapsed',"+collapsed+")");
   for(const selector of ['#reference','#student-join','#student-notebook','#student-homework','[data-native-tab="students"]','[data-native-tab="dashboard"]']){
    const query=JSON.stringify(selector);
    const point=await evaluate("(()=>{const r=document.querySelector("+query+").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    await call('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',buttons:1,clickCount:1});
    // Ordinary controls now use color/brightness, not elevation. The
    // ordering drag indicator above still requires its original inset effect.
    const expected=await evaluate("(()=>{const probe=document.createElement('span');probe.style.backgroundColor='var(--pp-violet-active-bg)';document.body.append(probe);const value={background:getComputedStyle(probe).backgroundColor,brightness:'brightness('+Number(getComputedStyle(document.documentElement).getPropertyValue('--pp-control-active-brightness'))+')',shadow:getComputedStyle(document.documentElement).getPropertyValue('--pp-violet-active-shadow').trim()};probe.remove();return value;})()");
    assert.equal(expected.shadow,'none',theme+' shared pressed state must be flat');
    await waitFor(async()=>await evaluate("(()=>{const el=document.querySelector("+query+"),s=getComputedStyle(el);return el.matches(':active') && s.boxShadow==='none' && (s.backgroundColor==="+JSON.stringify(expected.background)+" || s.filter==="+JSON.stringify(expected.brightness)+");})()"));
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',buttons:0,clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:1100,y:700});
    await waitFor(async()=>await evaluate("(()=>{const el=document.querySelector("+query+");return !el.matches(':active') && getComputedStyle(el).boxShadow==='none';})()"));
    if(selector.includes('data-native-tab'))assert.equal(await evaluate("document.querySelector("+query+").classList.contains('is-active')"),true);
   }
   // The desktop toggle is now deliberately invisible, behind the actual
   // navigation buttons. Press the empty bottom area, not the center of the
   // rail (which may be occupied by a navigation button).
   const railPoint=await evaluate("(()=>{const r=document.querySelector('.native-sidebar').getBoundingClientRect();return {x:r.x+r.width/2,y:r.bottom-8}})()");
   assert.equal(await evaluate("document.elementFromPoint("+railPoint.x+","+railPoint.y+").matches('.classroom-sidebar-toggle')"),true,theme+' empty rail hit target');
   await call('Input.dispatchMouseEvent',{type:'mouseMoved',...railPoint});
   await call('Input.dispatchMouseEvent',{type:'mousePressed',...railPoint,button:'left',buttons:1,clickCount:1});
   await waitFor(async()=>await evaluate("(()=>{const el=document.querySelector('.classroom-sidebar-toggle'),s=getComputedStyle(el);return el.matches(':active') && s.boxShadow==='none' && s.backgroundColor==='rgba(0, 0, 0, 0)' && s.filter==='none';})()"));
   assert.equal(await evaluate("document.querySelector('.native-layout').classList.contains('sidebar-collapsed')"),collapsed,theme+' rail toggled before release');
   await call('Input.dispatchMouseEvent',{type:'mouseReleased',...railPoint,button:'left',buttons:0,clickCount:1});
   await waitFor(async()=>await evaluate("document.querySelector('.native-layout').classList.contains('sidebar-collapsed') === "+String(!collapsed)));
   assert.equal(await evaluate("localStorage.getItem('pp-sidebar-collapsed')"),!collapsed?'1':'0',theme+' rail preference not persisted');
   assert.equal(await evaluate("document.querySelector('[data-native-tab=dashboard]').classList.contains('is-active')"),true,theme+' rail click changed active page');
   await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:1100,y:700});
   assert.equal(await evaluate("getComputedStyle(document.querySelector('.classroom-sidebar-toggle')).backgroundColor"),'rgba(0, 0, 0, 0)',theme+' rail toggle became visible after release');
  }
 }
 console.log('PASS: sidebar hover/press/release and selected state in both themes and rail widths');

}finally{ws?.close();chrome.kill();await new Promise(r=>{if(chrome.exitCode!==null||chrome.signalCode!==null)r();else chrome.once('exit',r);});await rm(profile,{recursive:true,force:true,maxRetries:4});}
