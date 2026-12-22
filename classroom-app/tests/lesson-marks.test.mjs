import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connectLessonMarks} from '../src/builder/lessonMarks.ts';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const scope={session:'s',snapshot:'m',participant:'p',student:false,readOnly:false,token:null};
const mark={id:'a',blockId:'block',start:3,end:6,tool:'text-underline'};
function context(t,rpc){
 globalThis.window=new EventTarget();
 globalThis.document=new EventTarget();
 const cache=new Map();
 const storage={getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
 const clients=[];t.after(()=>{clients.forEach(c=>c.close());delete globalThis.window;delete globalThis.document;});
 return (overrides={})=>{
  const model=new Map(),history=[];
  const api={apply(changes,replace){if(replace)model.clear();for(const c of changes)c.tool==='erase'?model.delete(c.id):model.set(c.id,c);}};
  const sync=connectLessonMarks({rpc},{...scope,...overrides},api,storage,value=>history.push(value));
  clients.push(sync);
  return {api,sync,model,history,cache};
 };
}

test('failed save blocks Finish, survives reload and retries in order without credentials or text',async t=>{
 let offline=true;
 const sent=[];
 const open=context(t,async(name,args)=>{
  if(name==='pp133_read_marks')return {data:[]};
  assert.equal(name,'pp133_write_mark');
  if(offline)throw Error('offline');
  sent.push(args);
  return {data:sent.length};
 });
 const a=open();await tick();
 a.api.onChange(mark);
 a.api.onChange({id:'a',tool:'erase'});
 assert.equal(await a.api.flush(),false);
 assert.equal(a.history.at(-1),'save-error');
 assert.equal(a.cache.size,1);
 a.sync.close();
 const b=open({session:'other'});await tick();
 assert.equal(b.model.size,0);assert.equal(await b.api.flush(),true);
 offline=false;
 const c=open();await tick();
 assert.equal(await c.api.flush(),true);
 assert.equal(c.cache.size,0);assert.equal(c.model.size,0);
 assert.deepEqual(sent,[
  {p_session_id:'s',p_snapshot_id:'m',p_student_id:'p',p_id:'a',p_tool:'text-underline',p_block_id:'block',p_start:3,p_end:6},
  {p_session_id:'s',p_snapshot_id:'m',p_student_id:'p',p_id:'a',p_tool:'erase'}
 ]);
});

test('student catches up after offline erase and ignores stale hints, history only reads',async t=>{
 let rows=[{...mark,revision:1}];
 const reads=[];
 const open=context(t,async(name,args)=>{
  assert.equal(name,'pp133_read_marks');
  assert.equal(args.p_access_token,'token');
  reads.push(args.p_after);
  return {data:rows.filter(r=>r.revision>args.p_after)};
 });
 const viewer={student:true,token:'token'};
 const a=open(viewer);await tick();
 assert.equal(a.api.onChange(mark),false);
 assert.equal(a.model.size,1);
 await a.sync.refresh(1);
 rows=[{id:'a',tool:'erase',revision:2}];
 window.dispatchEvent(new Event('online'));await tick();
 assert.equal(a.model.size,0);
 a.sync.close();
 const b=open({...viewer,readOnly:true});await tick();
 assert.equal(b.api.onChange(mark),false);
 window.dispatchEvent(new Event('online'));await tick();
 assert.deepEqual(reads,[0,1,0]);
});

test('a late read cannot resurrect erased marks and concurrent hints are coalesced',async t=>{
 let resume;
 let reads=0;
 const open=context(t,async()=>{
  if(++reads===1)return new Promise(resolve=>{resume=resolve;});
  return {data:[{id:mark.id,tool:'erase',revision:2}]};
 });
 const a=open({student:true,token:'token'});
 await a.sync.refresh(1);await a.sync.refresh(2);
 resume({data:[{...mark,revision:1}]});
 await tick();
 assert.equal(reads,2);assert.equal(a.model.size,0);
});
