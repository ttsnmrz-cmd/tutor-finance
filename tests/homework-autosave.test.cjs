const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../legacy/js/app.js'),'utf8');
const helper=source.slice(source.indexOf('const ppHomeworkSaveDelay='),source.indexOf('async function showPublicHomeworkMaterial('));
const {ppCreateHomeworkSaver:make,ppHomeworkDraft:draft}=vm.runInNewContext(helper+';({ppCreateHomeworkSaver,ppHomeworkDraft})',{structuredClone,setTimeout,clearTimeout,JSON,Object,Array,Promise});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test('homework saves latest only after idle, suppresses no-op, submits immediately',async()=>{
 const writes=[],s=make({base:{},delay:30,write:async(a,final)=>writes.push({a,final}),checkpoint:()=>{},report:()=>{}});
 for(let i=0;i<100;i++)s.update({gap:i});
 assert.equal(writes.length,0);await wait(60);assert.equal(writes.length,1);assert.equal(writes[0].a.gap,99);
 s.update({gap:99});await s.flush();assert.equal(writes.length,1);
 s.update({gap:100});await s.flush(true);assert.equal(writes.length,2);assert.equal(writes[1].final,true);assert.equal(writes[1].a.gap,100);
});
test('homework retry and final save use newest answers without stale queued writes',async()=>{
 const writes=[],st=new Map(),storage={getItem:k=>st.get(k),setItem:(k,v)=>st.set(k,v),removeItem:k=>st.delete(k)},d=draft(storage,'assignment');
 let fail=true,release;
 const s=make({base:{},delay:1000,checkpoint:(b,a)=>d.write(b,a),report:()=>{},write:async(a,final)=>{
  writes.push({a,final});if(fail)throw Error('offline');if(writes.length===2)await new Promise(r=>release=r);
 }});
 s.update({x:'old'});await assert.rejects(s.flush());assert.equal(d.read().answers.x,'old');
 fail=false;const running=s.flush();await wait(0);s.update({x:'latest'});const final=s.flush(true);release();await running;await final;
 assert.deepEqual(writes.map(x=>[x.a.x,x.final]),[['old',false],['old',false],['latest',true]]);assert.equal(d.read(),null);
});
test('homework local recovery preserves server baseline and ignores key ordering',()=>{
 const st=new Map(),storage={getItem:k=>st.get(k),setItem:(k,v)=>st.set(k,v),removeItem:k=>st.delete(k)},d=draft(storage,'a');
 d.write({x:1,y:2},{y:2,x:1});assert.equal(d.read(),null);
 d.write({x:1},{x:2});assert.equal(d.read().base.x,1);assert.equal(d.read().answers.x,2);
});

test('reverting to the original answer while a request is in flight keeps the draft',async()=>{
 const st=new Map(),storage={getItem:k=>st.get(k),setItem:(k,v)=>st.set(k,v),removeItem:k=>st.delete(k)},d=draft(storage,'a');
 let release;
 const s=make({base:{x:'A'},delay:1000,checkpoint:(b,a,f)=>d.write(b,a,f),report:()=>{},write:async()=>new Promise(r=>release=r)});
 s.update({x:'B'});const pending=s.flush();await wait(0);s.update({x:'A'});
 assert.equal(d.read().answers.x,'A');release();await pending;
 assert.equal(d.read().base.x,'B');assert.equal(d.read().answers.x,'A');s.close();
});

test('ambiguous failed response does not erase a reverted draft or skip the next explicit save',async()=>{
 const st=new Map(),storage={getItem:k=>st.get(k),setItem:(k,v)=>st.set(k,v),removeItem:k=>st.delete(k)},d=draft(storage,'a');
 let reject,calls=0;
 const s=make({base:{x:'A'},delay:1000,checkpoint:(b,a,f)=>d.write(b,a,f),report:()=>{},write:async()=>{if(++calls===1)await new Promise((_,r)=>reject=r);}});
 s.update({x:'B'});const pending=s.flush();await wait(0);s.update({x:'A'});reject(Error('response lost'));await assert.rejects(pending);
 assert.equal(d.read().answers.x,'A');assert.equal(s.dirty(),true);await s.flush();
 assert.equal(calls,2);assert.equal(d.read(),null);
});

test('Check immediately saves whole homework including earlier exercises and checked state',async()=>{
 const writes=[],s=make({base:{'first:answers':{a:1}},delay:60000,write:async(a,final)=>writes.push({a,final}),checkpoint:()=>{},report:()=>{}});
 s.update({'first:answers':{a:1},'second:answers':{b:0}});
 assert.equal(writes.length,0);
 const checked={'first:answers':{a:1},'second:answers':{b:0},'second:checked':true};
 await s.update(checked,true);
 assert.deepEqual(writes,[{a:checked,final:false}]);assert.equal(s.dirty(),false);
 await s.update(checked,true);assert.equal(writes.length,1);s.close();
});
test('repeating Check retries a failed immediate save without changing answers',async()=>{
 const reports=[],writes=[],s=make({base:{},delay:60000,write:async(a)=>{writes.push(a);if(writes.length===1)throw Error('offline');},checkpoint:()=>{},report:v=>reports.push(v)});
 const checked={'zoo:answers':{lion:1},'zoo:checked':true};
 await assert.rejects(s.update(checked,true));assert.equal(s.dirty(),true);assert.equal(reports.at(-1),'error');
 await s.update(checked,true);assert.equal(writes.length,2);assert.deepEqual(writes[1],checked);assert.equal(reports.at(-1),'saved');s.close();
});

 test('completed homework filter hides only reviewed; returned and submitted remain visible',()=>{
 const filterSource=source.slice(source.indexOf('function ppFilterHomeworkRows('),source.indexOf('async function openPublicHomeworkList('));
 const filter=vm.runInNewContext(filterSource+';ppFilterHomeworkRows');
 const rows=['assigned','in_progress','submitted','reviewed','returned'].map(status=>({status}));
 assert.deepEqual(filter(rows).map(r=>r.status),['assigned','in_progress','submitted','returned']);
 assert.deepEqual(filter(rows,true).map(r=>r.status),rows.map(r=>r.status));
 assert.equal(filter([{status:'reviewed'}]).length,0);
 assert.equal(rows.length,5);
 });

 test('homework return uses plain localized label because the shared header provides the arrow',()=>{
 const path=require('node:path');
 for(const name of ['app.js','app.p0-20261214.js']){
  const js=fs.readFileSync(path.join(__dirname,'../legacy/js',name),'utf8');
  const homework=js.slice(js.indexOf('async function showPublicHomeworkMaterial('));
  assert.ok(homework.includes("back.textContent=(window.ppSharedMessage?.('portal.back')??homeworkText('Back to dashboard','В кабинет'));back.classList.add('pp-homework-close');"),name);
 }
 for(const locale of ['en','ru','pl']){
  const messages=JSON.parse(fs.readFileSync(path.join(__dirname,'../localization',locale+'.json'),'utf8'));
  assert.ok(messages['portal.back']&&!messages['portal.back'].includes('←'),locale);
 }
 const css=fs.readFileSync(path.join(__dirname,'../legacy/css/design-system.css'),'utf8');
 assert.ok(css.includes("#student-live-material .app-header .pp-student-return::before{content:'←'"));
 });
