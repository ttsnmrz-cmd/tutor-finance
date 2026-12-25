// Isolated UI → Postgres harness. Route all requests locally, no live API.
import {createRequire} from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright-core');
export async function checkActivityBrowser(db,id,get){
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox']});
 const server=http.createServer();
 try{
  const context=await browser.newContext();
  const app=fs.readFileSync('legacy/js/app.js','utf8');
  const code=app.slice(app.indexOf('const ppHomeworkSaveDelay='),app.indexOf('/* Teacher wallpaper picker.'));
  const saved=[];
  const base=Date.now()-86400000;
  server.on('request',async(request,res)=>{
   if(request.url.startsWith('/?'))return res.end(`<!doctype html><body><script>
    const API='',headers={'Content-Type':'application/json'},supabaseClient={};
    const ppCanOpenNotebook=()=>false,homeworkText=en=>en,createAppHeader=()=>document.createElement('header'),prepareAppHeader=()=>{},ppBindStudentDashboardLogo=()=>{};
    const switchPublicStudentTab=()=>{},refreshPublicHomework=()=>{},ppConfirmAction=async()=>true;
    window.mountProfiProfitHomework=(host,plan,client,options)=>{
     host.innerHTML='<input>';
     host.oninput=event=>options.onChange({a:event.target.value});
     return ()=>{};
    };
    async function ppStudentRpc(name,args){
     delete args.p_student_id;
     const res=await fetch('/rpc/save_secure_student_homework',{method:'POST',headers,body:JSON.stringify({...args,p_access_token:'${id(6)}'})});
     return res.json();
    }
    ${code}
    showPublicHomeworkMaterial({id:'${id(5)}',title:'Test',plan:{stages:[]}},'${id(1)}');
   </script>`);
   if(request.url!=='/rpc/save_secure_student_homework')return res.end();
   let data='';
   for await (const chunk of request)data+=chunk;
   const a=JSON.parse(data);
   await db.query('select save_secure_student_homework($1,$2,$3,$4,$5)',
    [a.p_access_token,a.p_assignment_id,a.p_answers&&JSON.stringify(a.p_answers),a.p_submit,JSON.stringify(a.p_active_ranges||[])]);
   saved.push(a);
   res.end('{}');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  await context.clock.install({time:base-1000});
  await context.clock.pauseAt(base);
  const open=async()=>{
   const p=await context.newPage();
   p.setDefaultTimeout(3000);
   p.on('pageerror',e=>console.error(e.message));
   await p.goto('http://127.0.0.1:'+server.address().port+'/?token='+id(6));
   await p.locator('input').waitFor();
   return p;
  };
  const wait=async n=>{
   for(let i=0;i<100&&saved.length<n;i++)await new Promise(r=>setTimeout(r,20));
   assert.equal(saved.length,n);
  };
  const a=await open(),b=await open();
  await a.clock.runFor(10000);
  assert.equal(saved.length,0);
  await a.locator('input').fill('hello');
  await a.clock.runFor(2000);
  await b.locator('input').dispatchEvent('pointerdown');
  await a.clock.runFor(3000);
  await wait(1);
  assert.equal(saved[0].p_answers.a,'hello');
  assert.equal((await get(5)).active_ms,5000);
  await b.clock.runFor(5000);
  await b.reload();
  await wait(2);
  assert.equal((await get(5)).active_ms,10000);
  await a.clock.fastForward(600000);
  await wait(3);
  assert.equal((await get(5)).active_ms,300000);
  await a.clock.fastForward(600000);
  assert.equal(saved.length,3);
  await b.clock.fastForward(1200000);
  await b.locator('input').dispatchEvent('pointerdown');
  await b.clock.runFor(6000);
  await b.locator('.pp-homework-close').evaluate(button=>button.click());
  await wait(4);
  assert.equal((await get(5)).active_ms,306000);
  assert.equal((await get(5)).answers.a,'hello');
  const visible=hidden=>a.evaluate(hidden=>{
   Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
   document.dispatchEvent(new Event('visibilitychange'));
  },hidden);
  await a.locator('input').dispatchEvent('pointerdown');
  await a.clock.runFor(4000);
  await visible(true);
  await wait(5);
  await a.clock.fastForward(3600000);
  await visible(false);
  await a.clock.runFor(7000);
  await a.locator('.pp-homework-submit').evaluate(button=>button.click());
  await wait(6);
  assert.equal((await get(5)).active_ms,317000);
  assert.equal((await get(5)).status,'submitted');
  assert.equal(saved[5].p_submit,true);
  console.log('Browser timer, overlapping tabs, reload, idle, back, visibility and submission passed');
 }finally{server.close();await browser.close();}
}
