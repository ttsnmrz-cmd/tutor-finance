// #384 client transport foundation. Not wired to the active classroom yet.
// The adapter must implement the server freshness and predecessor protocol.
import type {ProgressState} from './snapshotProgress';

type BaseIntent={block:string};
export type AnswerIntent=BaseIntent&(
 {kind:'set';field:string;item:string;value:unknown}|
 {kind:'remove';field:string;item:string;exclusive?:'value'|'zone'}|
 {kind:'place';field:string;item:string;value:unknown;exclusive:'value'|'zone'}|
 {kind:'move';field:string;item:string|number;before:string|number|null;initial?:(string|number)[]}|
 {kind:'scalar';field:string;value:unknown}|
 {kind:'tile';field:'answers';item:string;tile:string;slot:number|null;size:number}|
 {kind:'reset'}|
 {kind:'navigate'}|
 {kind:'pass'}
);
export type QueuedAnswer={id:string;writer:string;sequence:number;predecessor:string|null;base:number;intent:AnswerIntent};
export type SharedProgress={state:ProgressState;revision:number;completed:boolean};
export type AnswerAck=SharedProgress&{operationId:string;outcome:'accepted'|'superseded'};
export type SharedAnswerApi={
 read:()=>Promise<SharedProgress>;
 // An ephemeral server-issued freshness credential captured at user action time.
 // A recovered or uncertain send has no credential. The server decides freshness.
 send:(operation:QueuedAnswer,liveCredential?:string)=>Promise<AnswerAck>;
};
type Staging={put:(operation:QueuedAnswer)=>void;seal:(operation:QueuedAnswer)=>void;close:()=>void};
export type AnswerJournal={list:()=>QueuedAnswer[];put:(operation:QueuedAnswer)=>void;remove:(id:string)=>void;openStaging?:(writer:string)=>Promise<Staging|null>};
export type QueueStatus='loading'|'saved'|'saving'|'offline'|'storage-error'|'completed';
export type QueueView={confirmed:SharedProgress|null;pending:readonly QueuedAnswer[];status:QueueStatus};
export type ConfirmedCheck={block:string;revision:number;generation:number;answers:Record<string,unknown>};

const validId=(x:unknown):x is string=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(x);
const validRevision=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
function validRecord(x:unknown):x is QueuedAnswer{
 if(!x||typeof x!=='object')return false;
 const a=x as QueuedAnswer;
 return validId(a.id)&&validId(a.writer)&&validRevision(a.sequence)&&a.sequence>0&&
  (a.predecessor===null||validId(a.predecessor))&&validRevision(a.base)&&
  !!a.intent&&typeof a.intent==='object'&&validId(a.intent.block)&&
  ['set','remove','place','move','scalar','tile','reset','navigate','pass'].includes(a.intent.kind);
}
function validateProgress(value:SharedProgress){
 if(!value||!validRevision(value.revision)||typeof value.completed!=='boolean'||!value.state||
  !value.state.answers||typeof value.state.answers!=='object'||Array.isArray(value.state.answers)||
  (value.state.position!==null&&typeof value.state.position!=='string')||
  !Array.isArray(value.state.passed)||!value.state.passed.every(k=>typeof k==='string'))
  throw Error('Invalid shared progress');
 return value;
}
type StorageLike=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
// One immutable record per operation. An acknowledgement cannot erase another
// tab's pending answer. The scope is role + session + snapshot + student, never token.
export function createAnswerJournal(storage:StorageLike,scope:{sessionId:string;snapshotId:string;studentId:string;role:'teacher'|'student'},locks:Pick<LockManager,'request'>|undefined=typeof navigator==='undefined'?undefined:navigator.locks):AnswerJournal{
 const prefix='pp384-answer:'+JSON.stringify([scope.sessionId,scope.snapshotId,scope.studentId,scope.role])+':';
 const key=(id:string)=>prefix+id;
 // Only an exclusive writer lock may mutate the unsent draft. Sealed journal
 // records remain immutable. A reloading tab can recover a draft only after
 // its original writer released the lock. Without Web Locks use immediate writes.
 const stagePrefix='pp384-text-draft:'+JSON.stringify([scope.sessionId,scope.snapshotId,scope.studentId,scope.role])+':';
 const stageKey=(writer:string)=>stagePrefix+writer;
 function put(record:QueuedAnswer){
   if(!validRecord(record))throw Error('Invalid durable answer operation');
   const raw=JSON.stringify(record),previous=storage.getItem(key(record.id));
   if(previous!==null&&previous!==raw)throw Error('Operation ID collision');
   storage.setItem(key(record.id),raw);
 }
 function seal(record:QueuedAnswer){put(record);storage.removeItem(stageKey(record.writer));}
 async function openStaging(writer:string):Promise<Staging|null>{
   if(!locks)return null;
   // Recover abandoned drafts with their original base, writer and predecessor;
   // never manufacture a new live credential for recovered text.
   const old:string[]=[];
   for(let i=0;i<storage.length;i++){
    const name=storage.key(i);if(name?.startsWith(stagePrefix)&&name!==stageKey(writer))old.push(name);
   }
   for(const name of old)await locks.request(name,{ifAvailable:true},lock=>{
    if(!lock)return;
    const raw=storage.getItem(name);if(raw===null)return;
    const record:unknown=JSON.parse(raw);
    if(!validRecord(record)||name!==stageKey(record.writer))throw Error('Invalid text answer draft');
    seal(record);
   });
   return new Promise<Staging|null>((resolve,reject)=>{
    void locks.request(stageKey(writer),{ifAvailable:true},lock=>{
     if(!lock){resolve(null);return;}
     return new Promise<void>(release=>{
      resolve({
       put(record){if(!validRecord(record)||record.writer!==writer)throw Error('Invalid staged answer');storage.setItem(stageKey(writer),JSON.stringify(record));},
       seal(record){if(record.writer!==writer)throw Error('Invalid staged writer');seal(record);},
       close:release
      });
     });
    }).catch(reject);
   });
 }
 return {openStaging,
  list(){
   const out:QueuedAnswer[]=[];
   for(let i=0;i<storage.length;i++){
    const name=storage.key(i);if(!name?.startsWith(prefix))continue;
    const raw=storage.getItem(name);if(raw===null)continue;
    const record:unknown=JSON.parse(raw);
    if(!validRecord(record)||name!==key(record.id))throw Error('Invalid durable answer operation');
    out.push(record);
   }
   // Sequence is causal within each writer, not a cross-user time ordering.
   return out.sort((a,b)=>a.writer.localeCompare(b.writer)||a.sequence-b.sequence);
  },
  put,
  remove(id){storage.removeItem(key(id));}
 };
}

export function createSharedAnswerQueue(api:SharedAnswerApi,journal:AnswerJournal,options:{
 writer?:string;newId?:()=>string;onChange?:(view:QueueView)=>void;onSuperseded?:(operation:QueuedAnswer)=>void;
}={}){
 const newId=options.newId??(()=>crypto.randomUUID());
 const writer=options.writer??newId();
 if(!validId(writer))throw Error('Invalid writer');
 let confirmed:SharedProgress|null=null, pending:QueuedAnswer[]=[];
 let status:QueueStatus='loading',running:Promise<void>|null=null,loading:Promise<void>|null=null;
 let sequence=0,predecessor:string|null=null,generation=0,storageFault=false,closed=false;
 const credentials=new Map<string,string>();
 let staging:Staging|null=null,staged:QueuedAnswer|null=null,stageTimer:ReturnType<typeof setTimeout>|undefined,stageStarted=0;
 const textTarget=(i:AnswerIntent)=>i.kind==='set'&&typeof i.value==='string'?JSON.stringify([i.block,i.field,i.item]):i.kind==='scalar'&&typeof i.value==='string'&&/^(instructions:)?free-field:/.test(i.field)?JSON.stringify([i.block,i.field]):null;
 function releaseStage(){
  clearTimeout(stageTimer);stageTimer=undefined;
  if(!staged)return true;
  try{staging!.seal(staged);staged=null;return true;}
  catch{storageFault=true;setStatus('storage-error');return false;}
 }
 function scheduleStage(){
  clearTimeout(stageTimer);
  // One second after the last edit; cap continuous typing at three seconds.
  stageTimer=setTimeout(()=>{if(releaseStage())void flushReady();},Math.max(0,Math.min(1000,3000-(Date.now()-stageStarted))));
 }
 function view():QueueView{return {confirmed:confirmed?structuredClone(confirmed):null,pending:structuredClone(pending),status};}
 function notify(){options.onChange?.(view());}
 function setStatus(s:QueueStatus){status=s;notify();}
 function adopt(next:SharedProgress){
  validateProgress(next);
  if(confirmed?.completed&&!next.completed)return false;
  if(confirmed&&next.revision<confirmed.revision)return false;
  if(!confirmed||next.revision!==confirmed.revision||next.completed!==confirmed.completed){
   confirmed=structuredClone(next);generation++;
  }
  return true;
 }
 function disconnect(){
  // Never reuse a live credential after an uncertain send or connection break.
  credentials.clear();generation++;releaseStage();
  if(!closed&&!confirmed?.completed)setStatus(storageFault?'storage-error':'offline');
 }
 async function drain(){
  while(!closed&&confirmed&&!confirmed.completed&&pending.length&&!storageFault&&pending[0].id!==staged?.id){
   const op=pending[0],credential=credentials.get(op.id);
   credentials.delete(op.id); // first attempt only, never persisted
   setStatus('saving');
   try{
    const ack=await api.send(structuredClone(op),credential);
    validateProgress(ack);
    if(ack.operationId!==op.id||!['accepted','superseded'].includes(ack.outcome))throw Error('Invalid operation acknowledgement');
    // Keep an acknowledged record until the server result and durable removal are both known.
    adopt(ack);
    try{journal.remove(op.id);}catch{storageFault=true;setStatus('storage-error');return;}
    pending=pending.filter(x=>x.id!==op.id);generation++;
    if(ack.outcome==='superseded')options.onSuperseded?.(structuredClone(op));
    notify();
   }catch{disconnect();return;}
  }
  if(!closed)setStatus(confirmed?.completed?'completed':storageFault?'storage-error':pending.length?(pending[0].id===staged?.id?'saving':'offline'):'saved');
 }
 function flushReady(){
  if(!running&&!closed&&confirmed&&!confirmed.completed&&!storageFault&&pending.length&&pending[0].id!==staged?.id){
   // Defer start so synchronous callbacks cannot start a second drain.
   running=Promise.resolve().then(drain).finally(()=>{running=null;});
  }
  return running??Promise.resolve();
 }
 function flush(){if(!releaseStage())return Promise.resolve();return flushReady();}
 function load(){
  if(loading)return loading;
  if(confirmed)return Promise.resolve();
  loading=Promise.resolve().then(async()=>{
   try{
    const next=validateProgress(await api.read());
    if(closed)return;
    adopt(next);
    try{
     // Browsers without lock support retain the old immediate-write path.
     const opened=await journal.openStaging?.(writer);
     if(closed){opened?.close();return;}
     staging=opened??null;
     pending=journal.list().map(x=>structuredClone(x));
     if(pending.some(x=>x.writer===writer))throw Error('Writer must be unique for each queue lifetime');
    }catch{storageFault=true;setStatus('storage-error');return;}
    setStatus(next.completed?'completed':pending.length?'offline':'saved');
    if(!next.completed)await flush();
   }catch{disconnect();}
  }).finally(()=>{loading=null;});
  return loading;
 }
 function enqueue(intent:AnswerIntent,liveCredential?:string,deferText=false){
  if(closed||!confirmed||confirmed.completed||storageFault)throw Error('Shared answer queue unavailable');
  const target=deferText?textTarget(intent):null;
  const batch=!!(staging&&target&&liveCredential&&status!=='offline');
  // Never merge through another action, a changed confirmed revision, or
  // a disconnected/expired credential boundary. Only the unsent tail is mutable.
  if(batch&&staged&&staged.base===confirmed.revision&&textTarget(staged.intent)===target&&credentials.get(staged.id)===liveCredential){
   if(JSON.stringify(staged.intent)===JSON.stringify(intent))return staged.id;
   const next={...staged,intent:structuredClone(intent)};
   try{staging!.put(next);}catch(e){storageFault=true;generation++;setStatus('storage-error');throw e;}
   pending[pending.length-1]=next;staged=next;generation++;
   setStatus('saving');scheduleStage();return next.id;
  }
  if(!releaseStage())throw Error('Could not seal text answer draft');
  const op:QueuedAnswer={id:newId(),writer,sequence:sequence+1,predecessor,base:confirmed.revision,intent:structuredClone(intent)};
  if(!validRecord(op))throw Error('Invalid answer operation');
  try{if(batch)staging!.put(op);else journal.put(op);}catch(e){storageFault=true;generation++;setStatus('storage-error');throw e;}
  sequence=op.sequence;predecessor=op.id;pending.push(op);generation++;
  if(liveCredential&&status!=='offline')credentials.set(op.id,liveCredential);
  if(batch){staged=op;stageStarted=Date.now();scheduleStage();}
  setStatus('saving');void flushReady();return op.id;
 }
 async function refresh(reuseIdleView?:()=>void){
  if(closed||!confirmed)return false;
  try{
   const next=validateProgress(await api.read());
   if(closed)return false;
   const previous=confirmed;
   if(!adopt(next))return false;
   if(reuseIdleView&&confirmed===previous&&status==='saved'&&!storageFault&&!pending.length&&!running)reuseIdleView();
   else setStatus(next.completed?'completed':storageFault?'storage-error':pending.length?'saving':'saved');
   return true;
  }catch{disconnect();return false;}
 }
 async function check(block:string):Promise<ConfirmedCheck|null>{
  if(!validId(block)||closed||!confirmed||confirmed.completed||storageFault)return null;
  await flush();
  if(pending.length||running||storageFault||closed||confirmed.completed||status!=='saved')return null;
  const before=generation;
  try{
   const next=validateProgress(await api.read());
   // A concurrent edit, disconnect or newer observed revision makes this read unusable.
   if(closed||before!==generation||pending.length||running||storageFault)return null;
   if(!adopt(next)||next.completed){if(next.completed)setStatus('completed');return null;}
   setStatus('saved');
   if(closed||pending.length||running||storageFault||status!=='saved'||confirmed.revision!==next.revision)return null;
   const answers=Object.fromEntries(Object.entries(next.state.answers).filter(([k])=>k.startsWith(block+':')));
   return {block,revision:next.revision,generation,answers:structuredClone(answers)};
  }catch{disconnect();return null;}
 }
 return {load,enqueue,flush,flushReady,sealText:releaseStage,refresh,check,disconnect,view,
  isCheckCurrent(result:ConfirmedCheck){return !closed&&!storageFault&&!pending.length&&!running&&status==='saved'&&!!confirmed&&!confirmed.completed&&confirmed.revision===result.revision&&generation===result.generation;},
  close(){closed=true;credentials.clear();generation++;releaseStage();staging?.close();staging=null;}
 };
}
