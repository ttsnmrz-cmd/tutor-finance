import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createAnswerJournal,createSharedAnswerQueue} from '../src/builder/sharedAnswerQueue.ts';

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
function memoryStorage(){
 const map=new Map();
 return {get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
}
const scope={sessionId:'session',snapshotId:'snapshot',studentId:'student',role:'teacher'};
const progress=(revision,answers={},completed=false)=>({revision,completed,state:{answers,position:null,passed:[]}});
const set=(item,value)=>({block:'gap',kind:'set',field:'answers',item,value});
const ids=()=>{let i=0;return ()=>`op-${++i}`;};
function setup(api,journal=createAnswerJournal(memoryStorage(),scope),options={}){
 return createSharedAnswerQueue(api,journal,{writer:'teacher-tab',newId:ids(),...options});
}
const ack=(op,revision,answers={},outcome='accepted',completed=false)=>({...progress(revision,answers,completed),operationId:op.id,outcome});

test('serial queue journals before sending; preserves explicit intent, base and causal predecessor',async()=>{
 const journal=createAnswerJournal(memoryStorage(),scope),first=deferred(),calls=[];
 const q=setup({read:async()=>progress(4),send:async(op,credential)=>{
  calls.push({op,credential});assert.ok(journal.list().some(x=>x.id===op.id));
  if(calls.length===1)return first.promise;
  return ack(op,6,{'gap:answers':{a:'one',b:'two'}});
 }},journal);
 await q.load();
 const a=q.enqueue(set('a','one'),'permit-a');
 const b=q.enqueue(set('b','two'),'permit-b');
 assert.equal(journal.list().length,2);
 await Promise.resolve();
 assert.equal(calls.length,1);assert.equal(calls[0].credential,'permit-a');
 first.resolve(ack(calls[0].op,5,{'gap:answers':{a:'one'}}));
 await q.flush();
 assert.deepEqual(calls.map(x=>[x.op.id,x.op.base,x.op.predecessor,x.credential]),[[a,4,null,'permit-a'],[b,4,a,'permit-b']]);
 assert.equal(journal.list().length,0);
 assert.deepEqual(q.view().confirmed.state.answers,{'gap:answers':{a:'one',b:'two'}});
 assert.equal(q.view().status,'saved');
});

test('lost response and reload preserve IDs and discard ephemeral credentials',async()=>{
 const storage=memoryStorage(),journal=createAnswerJournal(storage,scope),calls=[];
 const first=setup({read:async()=>progress(2),send:async(op,credential)=>{calls.push({op,credential});throw Error('lost response');}},journal);
 await first.load();
 const id=first.enqueue(set('a','one'),'secret-lease');
 await first.flush();assert.equal(first.view().status,'offline');
 assert.equal(journal.list()[0].id,id);
 assert.ok(!JSON.stringify(journal.list()).includes('secret-lease'));
 first.close();
 const recovered=setup({read:async()=>progress(3,{'gap:answers':{a:'one'}}),send:async(op,credential)=>{
  calls.push({op,credential});return ack(op,3,{'gap:answers':{a:'one'}});
 }},journal,{writer:'reopened-tab'});
 await recovered.load();
 assert.equal(calls.length,2);assert.equal(calls[1].op.id,id);assert.equal(calls[1].credential,undefined);
 assert.equal(journal.list().length,0);
 assert.equal(recovered.view().status,'saved');
});

test('superseded replay displays only confirmed shared answers and removes acknowledged operation',async()=>{
 const journal=createAnswerJournal(memoryStorage(),scope),superseded=[];
 journal.put({id:'stale',writer:'old-tab',sequence:1,predecessor:null,base:1,intent:set('a','old')});
 const current={'gap:answers':{a:'new'}};
 const q=setup({read:async()=>progress(5,current),send:async(op,credential)=>{
  assert.equal(credential,undefined);return ack(op,5,current,'superseded');
 }},journal,{onSuperseded:op=>superseded.push(op.id)});
 await q.load();
 assert.deepEqual(superseded,['stale']);assert.deepEqual(q.view().confirmed.state.answers,current);
 assert.equal(journal.list().length,0);assert.equal(q.view().status,'saved');
});

test('Check flushes, reads authoritative answers, invalidates on later edits and refuses stale read',async()=>{
 const waiting=deferred(),calls=[];let readCount=0,revision=1;
 let current={'gap:answers':{a:'student'},'other:answers':{x:'excluded'}};
 const q=setup({read:async()=>{
  readCount++;
  if(readCount===3)return waiting.promise;
  return progress(revision,current);
 },send:async(op)=>{
  calls.push(op);revision++;current={...current,'gap:answers':{a:'edited'}};
  return ack(op,revision,current);
 }});
 await q.load();
 const checked=await q.check('gap');
 assert.deepEqual(checked.answers,{'gap:answers':{a:'student'}});
 assert.ok(q.isCheckCurrent(checked));
 const checkInFlight=q.check('gap');await Promise.resolve();
 q.enqueue(set('a','edited'),'permit');assert.equal(q.isCheckCurrent(checked),false);
 await q.flush();waiting.resolve(progress(1,{'gap:answers':{a:'student'}}));
 assert.equal(await checkInFlight,null);
 assert.equal(calls.length,1);
 const latest=await q.check('gap');assert.equal(latest.revision,2);
 assert.deepEqual(latest.answers,{'gap:answers':{a:'edited'}});
 revision++;current={'gap:answers':{a:'remote'}};
 await q.refresh();assert.equal(q.isCheckCurrent(latest),false);
});

test('idle polling can reuse the previous view while reading each time and publishing changes',async()=>{
 const updates=[];
 let reads=0,next=progress(3);
 const q=setup({read:async()=>{reads++;return next;},send:async()=>{throw Error('unexpected');}},undefined,{
  onChange:view=>updates.push(view.status)
 });
 let reused=0;
 const poll=()=>q.refresh(()=>{reused++;});
 await q.load();
 assert.equal(await poll(),true);
 assert.equal(await poll(),true);
 assert.equal(reads,3);
 assert.equal(reused,2);
 assert.deepEqual(updates,['saved']);

 q.disconnect();
 assert.equal(await poll(),true);
 assert.deepEqual(updates,['saved','offline','saved']);
 await q.refresh(); // Explicit recovery continues to publish the view.
 next=progress(2);
 assert.equal(await poll(),false);
 next=progress(4,{'gap:checked':true});
 assert.equal(await poll(),true);
 assert.equal(q.view().confirmed.state.answers['gap:checked'],true);
 next=progress(4,{'gap:checked':true},true);
 assert.equal(await poll(),true);
 assert.equal(reused,2);
 assert.deepEqual(updates,['saved','offline','saved','saved','saved','completed']);
});

test('failed Check cannot fall back to local snapshot; offline queue stays durable',async()=>{
 let offline=false;const journal=createAnswerJournal(memoryStorage(),scope);
 const q=setup({read:async()=>{if(offline)throw Error('offline');return progress(1);},send:async()=>{throw Error('offline');}},journal);
 await q.load();offline=true;
 assert.equal(await q.check('gap'),null);assert.equal(q.view().status,'offline');
 q.enqueue(set('a','one'),'unusable');
 await q.flush();assert.equal(await q.check('gap'),null);
 assert.equal(journal.list().length,1);
});

test('completed scope does not send recovered drafts or accept new edits',async()=>{
 const journal=createAnswerJournal(memoryStorage(),scope);let sends=0;
 journal.put({id:'draft',writer:'old-tab',sequence:1,predecessor:null,base:1,intent:set('a','one')});
 const q=setup({read:async()=>progress(2,{},true),send:async()=>{sends++;throw Error('unexpected');}},journal);
 await q.load();await q.flush();
 assert.equal(q.view().status,'completed');assert.equal(sends,0);assert.equal(journal.list().length,1);
 assert.throws(()=>q.enqueue(set('a','two')),/unavailable/);assert.equal(await q.check('gap'),null);
});

test('storage failure blocks dispatch and never silently falls back to memory',async()=>{
 let sends=0;const journal={list:()=>[],put:()=>{throw Error('quota');},remove:()=>{}};
 const q=setup({read:async()=>progress(1),send:async()=>{sends++;throw Error('unexpected');}},journal);
 await q.load();assert.throws(()=>q.enqueue(set('a','one')),/quota/);
 await q.flush();assert.equal(sends,0);assert.equal(q.view().status,'storage-error');
 assert.equal(await q.check('gap'),null);
});

test('journal is scoped by role and participant; acknowledging one record keeps others',()=>{
 const storage=memoryStorage(),teacher=createAnswerJournal(storage,scope);
 const student=createAnswerJournal(storage,{...scope,role:'student'});
 const other=createAnswerJournal(storage,{...scope,studentId:'other'});
 const rec={id:'a',writer:'t1',sequence:1,predecessor:null,base:1,intent:set('a','one')};
 teacher.put(rec);teacher.put({...rec,id:'b',writer:'t2'});
 student.put({...rec,id:'c'});other.put({...rec,id:'d'});
 teacher.remove('a');
 assert.deepEqual(teacher.list().map(x=>x.id),['b']);
 assert.deepEqual(student.list().map(x=>x.id),['c']);assert.deepEqual(other.list().map(x=>x.id),['d']);
});


// Web Locks stand-in: a live writer holds its exclusive draft lock until close.
function memoryLocks(){
 const held=new Set();
 return {async request(name,options,callback){
  if(held.has(name))return callback(null);
  held.add(name);try{return await callback({name});}finally{held.delete(name);}
 }};
}
test('100 adjacent text edits are optimistic and durable but send one final immutable operation',async()=>{
 const storage=memoryStorage(),locks=memoryLocks(),journal=createAnswerJournal(storage,scope,locks),calls=[];
 const q=setup({read:async()=>progress(1),send:async(op,permit)=>{calls.push({op,permit});return ack(op,2,{'gap:answers':{a:op.intent.value}});}},journal);
 await q.load();
 const first=q.enqueue(set('a','x'),'permit',true);
 for(let i=2;i<=100;i++)assert.equal(q.enqueue(set('a','x'.repeat(i)),'permit',true),first);
 assert.equal(calls.length,0);assert.equal(journal.list().length,0);
 assert.equal(q.view().pending[0].intent.value.length,100);
 assert.ok([...Array(storage.length)].some((_,i)=>storage.getItem(storage.key(i)).includes('x'.repeat(100))));
 await q.flushReady();assert.equal(calls.length,0,'poll released text before idle');
 await q.flush();
 assert.equal(calls.length,1);assert.equal(calls[0].op.id,first);assert.equal(calls[0].op.intent.value.length,100);
 assert.equal(calls[0].permit,'permit');assert.equal(storage.length,0);q.close();
});
test('text draft seals at action boundaries; peer cannot recover a living mutable writer',async()=>{
 const storage=memoryStorage(),locks=memoryLocks(),journal=createAnswerJournal(storage,scope,locks),calls=[];
 const api={read:async()=>progress(1),send:async(op,permit)=>{calls.push({op,permit});return ack(op,2);}};
 const q=setup(api,journal);await q.load();
 q.enqueue(set('a','a'),'permit',true);q.enqueue(set('a','ab'),'permit',true);
 const other=setup(api,createAnswerJournal(storage,scope,locks),{writer:'other-tab'});
 await other.load();assert.equal(calls.length,0,'peer replayed a live mutable draft');other.close();
 q.enqueue({block:'gap',kind:'reset'},'permit');await q.flush();
 assert.deepEqual(calls.map(x=>x.op.intent.kind),['set','reset']);
 assert.equal(calls[0].op.intent.value,'ab');assert.equal(calls[1].op.predecessor,calls[0].op.id);q.close();
});
test('text idle delay and refresh recovery preserve original operation and no fresh permit',async()=>{
 const storage=memoryStorage(),locks=memoryLocks(),journal=createAnswerJournal(storage,scope,locks),calls=[];
 const api={read:async()=>progress(1),send:async(op,permit)=>{calls.push({op,permit});return ack(op,2);}};
 const q=setup(api,journal);await q.load();q.enqueue(set('a','first'),'permit',true);
 await new Promise(r=>setTimeout(r,1100));assert.equal(calls.length,1);
 const id=q.enqueue(set('b','unsent'),'permit',true);q.close();
 const recovered=setup(api,createAnswerJournal(storage,scope,locks),{writer:'reload-tab'});await recovered.load();
 assert.equal(calls.length,2);assert.equal(calls[1].op.id,id);assert.equal(calls[1].permit,undefined);recovered.close();
});
test('abandoned staged text can recover without a live permit; changed revisions never coalesce',async()=>{
 const storage=memoryStorage(),locks=memoryLocks(),journal=createAnswerJournal(storage,scope,locks),calls=[];
 const stage=await journal.openStaging('crashed-tab');
 stage.put({id:'crash-op',writer:'crashed-tab',sequence:1,predecessor:null,base:1,intent:set('a','draft')});stage.close();
 let revision=2;
 const q=setup({read:async()=>progress(revision),send:async(op,permit)=>{calls.push({op,permit});return ack(op,revision);}},journal);
 await q.load();assert.equal(calls[0].op.id,'crash-op');assert.equal(calls[0].permit,undefined);
 const a=q.enqueue(set('b','old base'),'permit-a',true);revision=3;await q.refresh();
 const b=q.enqueue(set('b','new base'),'permit-b',true);assert.notEqual(a,b);await q.flush();
 assert.deepEqual(calls.slice(1).map(x=>[x.op.base,x.op.intent.value]),[[2,'old base'],[3,'new base']]);q.close();
});
