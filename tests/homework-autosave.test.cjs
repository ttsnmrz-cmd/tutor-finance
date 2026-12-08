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
