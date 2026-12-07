// Active live lessons share one authoritative state. CAS is still enforced by SQL;
// the client replays only the actual changed elements, never a stale full answer map.
import type {SupabaseClient} from '@supabase/supabase-js';
import type {ProgressState} from './snapshotProgress';
import type {ProgressJournal} from './durableProgressJournal';

type Scope={sessionId:string;snapshotId:string;studentId:string;accessToken?:string;matchingBlocks?:readonly string[]};
type Status='saving'|'saved'|'error';
type Edit={id:string;kind:'edit';key:string;before:unknown;after:unknown;epoch:unknown;stale?:boolean};
type Reset={id:string;kind:'reset';block:string;before:Record<string,unknown>;epoch:string;stale?:boolean};
type Navigate={id:string;kind:'navigate';before:Pick<ProgressState,'position'|'passed'>;after:Pick<ProgressState,'position'|'passed'>;stale?:boolean};
type Check={id:string;kind:'check';key:string;epoch:unknown;stale?:boolean};
type Action=Edit|Reset|Navigate|Check;
type RecordV2={version:2;revision:number;state:ProgressState;base:ProgressState;actions:Action[];archived?:unknown[]};
const copy=<T,>(v:T):T=>structuredClone(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const equal=(a:unknown,b:unknown):boolean=>{
 if(Object.is(a,b))return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const x=a as Record<string,unknown>,y=b as Record<string,unknown>;
 const keys=Object.keys(x);return keys.length===Object.keys(y).length&&keys.every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]));
};
const valid=(s:unknown):s is ProgressState=>object(s)&&object(s.answers)&&(s.position===null||typeof s.position==='string')&&Array.isArray(s.passed)&&s.passed.every(x=>typeof x==='string');
const blockOf=(key:string)=>key.split(':',1)[0];
const epochKey=(block:string)=>block+':reset-epoch';
const checkedKey=(key:string)=>blockOf(key)+(key.includes(':imageGap')?':imageGapChecked':':checked');
const isCheck=(key:string)=>key.endsWith(':checked')||key.endsWith(':imageGapChecked');
const isSelection=(key:string)=>key.endsWith(':selected');
const isMap=(key:string)=>[':answers',':placements',':imageGapAnswers',':imageGapPlaced'].some(s=>key.endsWith(s));
const isGraded=(key:string)=>isMap(key)||key.endsWith(':order')||key.includes(':free-field:');
const blockAnswers=(answers:Record<string,unknown>,block:string)=>Object.fromEntries(Object.entries(answers).filter(([k])=>k.startsWith(block+':')));
const set=(target:Record<string,unknown>,key:string,value:unknown)=>{if(value===undefined)delete target[key];else Object.defineProperty(target,key,{value:copy(value),writable:true,enumerable:true,configurable:true});};
const keysOf=(a:Record<string,unknown>,b:Record<string,unknown>)=>[...new Set([...Object.keys(a),...Object.keys(b)])];
function uniqueTarget(key:string,value:unknown,matching:ReadonlySet<string>):string|undefined{
 if(key.endsWith(':placements')&&object(value))return typeof value.zone==='string'&&value.zone?'zone:'+value.zone:undefined;
 if((key.endsWith(':placements')||key.endsWith(':imageGapPlaced')||key.endsWith(':answers')&&matching.has(blockOf(key)))&&typeof value==='number')return 'token:'+value;
 return undefined;
}
function applyMap(current:unknown,before:unknown,after:unknown,key:string,matching:ReadonlySet<string>,stale:boolean){
 const b=object(before)?before:{},a=object(after)?after:{},out=object(current)?{...current}:{};
 const changed=keysOf(b,a).filter(k=>!equal(b[k],a[k]));
 const additions=changed.filter(k=>a[k]!==undefined),deletions=changed.filter(k=>a[k]===undefined);
 let skipped=false;
 // A move into an occupied target may have removed the former occupant as a
 // side effect in the originating view. Do not remove it if it moved elsewhere.
 const coupled=additions.some(k=>uniqueTarget(key,a[k],matching)!==undefined);
 const allowed=new Set<string>();
 for(const k of additions){
  if(equal(out[k],a[k])){allowed.add(k);continue;}
  if(stale&&!equal(out[k],b[k])){skipped=true;continue;}
  const target=uniqueTarget(key,a[k],matching);
  if(stale&&target&&Object.keys(out).some(j=>j!==k&&uniqueTarget(key,out[j],matching)===target&&!equal(out[j],b[j]))){skipped=true;continue;}
  allowed.add(k);
 }
 for(const k of deletions){
  if(out[k]===undefined)continue;
  if((stale||coupled)&&!equal(out[k],b[k])){skipped=true;continue;}
  // If a move was rejected, do not apply its secondary removal.
  if(coupled&&!additions.some(j=>allowed.has(j)&&uniqueTarget(key,a[j],matching)===uniqueTarget(key,b[k],matching))){skipped=true;continue;}
  delete out[k];
 }
 for(const k of additions){
  if(!allowed.has(k))continue;
  const target=uniqueTarget(key,a[k],matching);
  if(target)for(const j of Object.keys(out))if(j!==k&&uniqueTarget(key,out[j],matching)===target)delete out[j];
  set(out,k,a[k]);
 }
 return {value:out,skipped};
}
function apply(base:ProgressState,actions:readonly Action[],teacher:boolean,matching:ReadonlySet<string>,optimistic=false){
 const state=copy(base),skipped:Action[]=[];
 for(const a of actions){
  if(a.kind==='navigate'){
   if(teacher)continue;
   if(!a.stale||equal(state.position,a.before.position)||equal(state.position,a.after.position))state.position=a.after.position;
   else skipped.push(a);
   // Passed steps are additive; never delete a step completed in another tab.
   state.passed=[...new Set([...state.passed,...a.after.passed.filter(p=>!a.before.passed.includes(p))])];continue;
  }
  if(a.kind==='reset'){
   if(a.stale&&!equal(blockAnswers(state.answers,a.block),a.before)){skipped.push(a);continue;}
   for(const k of Object.keys(state.answers))if(k.startsWith(a.block+':'))delete state.answers[k];
   set(state.answers,epochKey(a.block),a.epoch);continue;
  }
  if(a.kind==='check'){
   if(optimistic)continue; // No green/red grading from an unconfirmed local Check.
   if(a.stale||!equal(state.answers[epochKey(blockOf(a.key))],a.epoch)){skipped.push(a);continue;}
   set(state.answers,a.key,true);continue;
  }
  if(isSelection(a.key)||isCheck(a.key)&&a.after===true)continue;
  if(!equal(state.answers[epochKey(blockOf(a.key))],a.epoch)){skipped.push(a);continue;}
  const current=state.answers[a.key];
  let next=a.after;
  if(isMap(a.key)&&(object(a.before)||object(a.after))){
   const result=applyMap(current,a.before,a.after,a.key,matching,!!a.stale);
   next=result.value;if(result.skipped)skipped.push(a);
  }else if(a.stale&&!equal(current,a.before)&&!equal(current,a.after)){skipped.push(a);continue;}
  if(!equal(current,next)){
   set(state.answers,a.key,next);
   if(isGraded(a.key))set(state.answers,checkedKey(a.key),false);
  }
 }
 return {state,skipped};
}
function parsed(raw:string){try{return JSON.parse(raw) as unknown;}catch{return null;}}
function validAction(value:unknown):value is Action{
 if(!object(value)||typeof value.id!=='string')return false;
 switch(value.kind){
  case 'edit':return typeof value.key==='string'&&value.key.includes(':');
  case 'reset':return typeof value.block==='string'&&typeof value.epoch==='string'&&object(value.before);
  case 'navigate':return object(value.before)&&object(value.after)&&[value.before,value.after].every(v=>object(v)&&(v.position===null||typeof v.position==='string')&&Array.isArray(v.passed)&&v.passed.every(p=>typeof p==='string'));
  default:return false; // Never replay an unacknowledged Check.
 }
}
const id=()=>crypto.randomUUID();

export function createSharedSnapshotProgress(supabase:Pick<SupabaseClient,'rpc'>,scope:Scope,onStatus:(status:Status)=>void,storage?:ProgressJournal,onView?:(state:ProgressState)=>void,onCompleted?:()=>void){
 const args={p_session_id:scope.sessionId,p_snapshot_id:scope.snapshotId,p_student_id:scope.studentId,p_access_token:scope.accessToken??null};
 const prefix='pp-snapshot-pending:',parts=[scope.sessionId,scope.snapshotId,scope.studentId,!!scope.accessToken];
 const legacyKey=prefix+JSON.stringify(parts),key=prefix+JSON.stringify([...parts,'shared-v2']);
 const matching=new Set(scope.matchingBlocks??[]),teacher=!scope.accessToken;
 let base:ProgressState|null=null,view:ProgressState|null=null,revision:number|null=null,queue:Action[]=[],archived:unknown[]=[];
 let running:Promise<void>|null=null,offline=false,completed=false,closed=false,version=0;
 function observe(data:{status?:string}){
  if(data.status==='completed'&&!completed){completed=true;onCompleted?.();}
 }
 function journal(){
  if(!base||!view||revision===null)return;
  try{
   const actions=queue.filter(a=>a.kind!=='check');
   if(actions.length||archived.length){
    const record:RecordV2={version:2,revision,state:view,base,actions,...(archived.length?{archived}: {})};
    storage?.setItem(key,JSON.stringify(record));
   }else storage?.removeItem(key);
  }catch{/* The in-memory queue is retained and beforeunload still warns. */}
 }
 function retain(items:unknown[]){if(items.length)archived.push(...items.map(copy));}
 function publish(notify=true){
  if(!base)return;
  view=apply(base,queue,teacher,matching,true).state;
  journal();if(notify&&!closed)onView?.(view);
 }
 async function read(){
  const {data,error}=await supabase.rpc('get_snapshot_progress_with_status',args);
  if(error)throw error;
  const state:unknown=data?.state;
  if(!data||!Number.isSafeInteger(data.revision)||!valid(state))throw Error('Invalid shared progress response');
  observe(data);return {state,revision:Number(data.revision)};
 }
 function adopt(next:{state:ProgressState;revision:number}){
  base=copy(next.state);revision=next.revision;version++;
 }
 function markOffline(){
  offline=true;queue=queue.filter(a=>a.kind!=='check').map(a=>({...a,stale:true}));version++;
  publish();if(!closed)onStatus('error');
 }
 async function load(){
  const next=await read();adopt(next);view=copy(next.state);offline=false;
  return view;
 }
 function settle(batch:Action[],next:ProgressState,newRevision:number,skipped:Action[]){
  const ids=new Set(batch.map(a=>a.id));
  queue=queue.filter(a=>!ids.has(a.id));
  retain(skipped.filter(a=>a.kind!=='check'));
  adopt({state:next,revision:newRevision});offline=false;publish();
 }
 async function drain(){
  if(!base||revision===null||completed||closed)return;
  let retries=0;
  while(queue.length&&!completed&&!closed){
   try{
    if(offline||queue.some(a=>a.kind==='check')){
     const next=await read();
     if(completed||closed)return;
     adopt(next);offline=false;
    }
    const batch=queue.slice(),result=apply(base!,batch,teacher,matching);
    if(equal(result.state,base)){settle(batch,base!,revision!,result.skipped);continue;}
    const {data,error}=await supabase.rpc('save_snapshot_progress',{...args,p_revision:revision,p_state:result.state});
    if(error)throw error;
    if(typeof data!=='number'||!Number.isSafeInteger(data))throw Error('Invalid shared progress revision');
    settle(batch,result.state,data,result.skipped);retries=0;
   }catch(e){
    if(closed||completed)return;
    if((e as {code?:string}).code==='PT409'&&retries++<8){
     try{const next=await read();if(completed||closed)return;adopt(next);publish();continue;}catch{/* Retry later from the durable queue. */}
    }
    markOffline();return;
   }
  }
  if(!closed&&!completed)onStatus('saved');
 }
 function flush(){
  if(!running&&queue.length&&!closed&&!completed){
   onStatus('saving');
   // Batch all setters belonging to the same synchronous UI action.
   running=Promise.resolve().then(drain).finally(()=>{running=null;});
  }
  return running??Promise.resolve();
 }
 function append(action:Action){
  if(closed||completed||!base||!view)return Promise.resolve();
  queue.push({...action,...(offline?{stale:true}: {})});version++;publish();return flush();
 }
 function edit(key:string,after:unknown,before:unknown){
  if(!view||isSelection(key))return Promise.resolve();
  if(isCheck(key)&&after===true)return check(key);
  if(equal(before,after))return Promise.resolve();
  return append({id:id(),kind:'edit',key,before:copy(before),after:copy(after),epoch:view.answers[epochKey(blockOf(key))]});
 }
 function check(key:string){
  if(!view||!isCheck(key)||completed||closed)return Promise.resolve();
  // Check is a fresh CAS operation against the latest shared revision, not a local toggle.
  // An offline check is never replayed later without another click.
  return append({id:id(),kind:'check',key,epoch:view.answers[epochKey(blockOf(key))]});
 }
 function reset(block:string){
  if(!view)return Promise.resolve();
  return append({id:id(),kind:'reset',block,before:blockAnswers(view.answers,block),epoch:id()});
 }
 function navigate(position:string|null,passed:string[]){
  if(teacher||!view||equal([position,passed],[view.position,view.passed]))return Promise.resolve();
  return append({id:id(),kind:'navigate',before:{position:view.position,passed:view.passed},after:{position,passed}});
 }
 function records(k:string){
  try{const observed=storage?.getItem(k);return storage?.getDrafts?.(k)??(observed?[observed]:[]);}catch{return [];}
 }
 function restoreLegacy(value:unknown){
  if(!object(value)||!valid(value.state)||!base)return;
  const old=valid(value.base)?value.base:value.revision===revision?base:null;
  if(!old)return;
  const held=new Set(Array.isArray(value.held)?value.held:[]);
  const before=old.answers,after=value.state.answers;
  for(const block of new Set(keysOf(before,after).map(blockOf))){
   if(held.has('block:'+block))continue;
   const epoch=epochKey(block);
   if(!equal(before[epoch],after[epoch])&&typeof after[epoch]==='string'){
    queue.push({id:id(),kind:'reset',block,before:blockAnswers(before,block),epoch:after[epoch],stale:true});
   }
   for(const k of keysOf(before,after)){
    if(blockOf(k)!==block||k===epoch||isSelection(k)||isCheck(k)||equal(before[k],after[k]))continue;
    queue.push({id:id(),kind:'edit',key:k,before:copy(before[k]),after:copy(after[k]),epoch:after[epoch],stale:true});
   }
  }
  if(!teacher&&!held.has('navigation:position')&&!held.has('navigation:passed')&&!equal([old.position,old.passed],[value.state.position,value.state.passed])){
   queue.push({id:id(),kind:'navigate',before:{position:old.position,passed:old.passed},after:{position:value.state.position,passed:value.state.passed},stale:true});
  }
 }
 function resume(){
  if(!base||completed||closed)return null;
  const old=records(legacyKey),seen=new Set<string>();
  for(const raw of records(key)){
   const value=parsed(raw);
   if(!object(value)||value.version!==2||!Array.isArray(value.actions)){retain([value??raw]);continue;}
   if(Array.isArray(value.archived))retain(value.archived);
   for(const action of value.actions){
    if(!validAction(action)){retain([action]);continue;}
    if(seen.has(action.id))continue;seen.add(action.id);queue.push({...action,stale:true});
   }
  }
  // Old conflict records are preserved internally. Known independent changes
  // can be replayed; unknown or held changes cannot overwrite the shared state.
  for(const raw of old){const value=parsed(raw);retain([value??raw]);restoreLegacy(value);}
  if(queue.length||archived.length){
   version++;publish(false);
   // Only delete the observed old journal after retaining an actual v2 copy.
   try{if(old.length&&storage?.getDrafts?.(key).some(raw=>{const v=parsed(raw);return object(v)&&Array.isArray(v.archived)&&v.archived.length>=old.length;}))storage.removeItem(legacyKey);}catch{}
   if(queue.length)void flush();
   return view;
  }
  return null;
 }
 async function refresh(canApply:()=>boolean=()=>true){
  if(closed||completed||!base||revision===null)return null;
  const start=version;
  try{
   const next=await read();
   if(closed||completed||running||queue.length||version!==start||!canApply())return null;
   offline=false;
   if(next.revision!==revision){adopt(next);publish();onStatus('saved');return view;}
   onStatus('saved');return null;
  }catch(e){
   if(!closed&&!completed){markOffline();}
   throw e;
  }
 }
 function exportPending(){
  const pending:unknown[]=[];
  for(const raw of records(key)){
   const value=parsed(raw);
   if(object(value)&&Array.isArray(value.actions)&&value.actions.length)pending.push(value);
  }
  if(queue.some(a=>a.kind!=='check')&&base&&view&&revision!==null){
   const record={version:2,revision,state:view,base,actions:queue.filter(a=>a.kind!=='check')};
   if(!pending.some(v=>object(v)&&equal(v.actions,record.actions)))pending.push(record);
  }
  // For a read-only historical view, retain the existing unacknowledged legacy journal.
  if(completed)for(const raw of records(legacyKey)){const v=parsed(raw);if(v)pending.push(v);}
  return pending;
 }
 return {load,resume,edit,reset,check,navigate,refresh,retry:flush,exportPending,
  isCompleted:()=>completed,confirmedRevision:()=>queue.length||running||offline?null:revision,
  hasPending:()=>queue.length>0||!!running,hasWritesPending:()=>queue.length>0||!!running,
  close(){closed=true;journal();}};
}
