// Snapshot progress transport. Requires explicit hydration before writes.
import type {SupabaseClient} from '@supabase/supabase-js';
import type {ProgressJournal} from './durableProgressJournal';
export type ProgressState={answers:Record<string,unknown>;position:string|null;passed:string[]};
type Scope={sessionId:string;snapshotId:string;studentId:string;accessToken?:string};
const equal=(a:unknown,b:unknown):boolean=>{
 if(Object.is(a,b))return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const x=a as Record<string,unknown>,y=b as Record<string,unknown>;
 const keys=Object.keys(x);return keys.length===Object.keys(y).length&&keys.every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]));
};
// Keep conflicts at exercise granularity: coupled keys must never be split
// into an inconsistent answer. Navigation has separate conflict groups.
const answerGroup=(key:string)=>'block:'+key.split(':',1)[0];
const positionGroup='navigation:position',passedGroup='navigation:passed';
const resetBlock=(key:string)=>key.endsWith(':reset-epoch')?key.slice(0,-':reset-epoch'.length):null;
function changedAnswers(base:ProgressState,other:ProgressState){
 return [...new Set([...Object.keys(base.answers),...Object.keys(other.answers)])].filter(k=>!equal(base.answers[k],other.answers[k]));
}
function conflictGroups(base:ProgressState,local:ProgressState,remote:ProgressState,teacher:boolean){
 const groups=new Set<string>(),mine=changedAnswers(base,local),theirs=changedAnswers(base,remote);
 for(const k of mine)for(const t of theirs){
  if(k===t){if(!equal(local.answers[k],remote.answers[k]))groups.add(answerGroup(k));continue;}
  if(answerGroup(k)!==answerGroup(t))continue;
  const a=resetBlock(k),b=resetBlock(t);
  if((a&&t.startsWith(a+':'))||(b&&k.startsWith(b+':'))||!(k.includes(':free-field:')&&t.includes(':free-field:')))groups.add(answerGroup(k));
 }
 if(!teacher){
  if(!equal(local.position,base.position)&&!equal(remote.position,base.position)&&!equal(local.position,remote.position))groups.add(positionGroup);
  if(!equal(local.passed,base.passed)&&!equal(remote.passed,base.passed)&&!equal(local.passed,remote.passed))groups.add(passedGroup);
 }
 return groups;
}
function overlayGroups(target:ProgressState,source:ProgressState,groups:ReadonlySet<string>):ProgressState{
 const answers={...target.answers};
 for(const k of Object.keys(answers))if(groups.has(answerGroup(k)))delete answers[k];
 for(const [k,v] of Object.entries(source.answers))if(groups.has(answerGroup(k)))answers[k]=v;
 return {answers,position:groups.has(positionGroup)?source.position:target.position,passed:groups.has(passedGroup)?source.passed:target.passed};
}
// Reconcile only independent changes against the last confirmed state.
// Reset touches the entire exercise, so overlapping reset/edit operations require a choice.
export function mergeProgress(base:ProgressState,local:ProgressState,remote:ProgressState,teacher:boolean,preferLocal=false):ProgressState|null{
 if(!preferLocal&&conflictGroups(base,local,remote,teacher).size)return null;
 const answers={...remote.answers};
 for(const k of changedAnswers(base,local)){const block=resetBlock(k);if(block&&preferLocal)for(const other of Object.keys(answers))if(other.startsWith(block+':')&&!Object.hasOwn(local.answers,other))delete answers[other];if(Object.hasOwn(local.answers,k))answers[k]=local.answers[k];else delete answers[k];}
 if(teacher)return {answers,position:remote.position,passed:remote.passed};
 return {answers,position:equal(local.position,base.position)?remote.position:local.position,passed:equal(local.passed,base.passed)?remote.passed:local.passed};
}
// Keep the local variant of each disputed exercise, but send only safe changes.
// Explicit resolution applies the selected variant of previously held groups.
function reconcile(base:ProgressState,local:ProgressState,remote:ProgressState,teacher:boolean,held:ReadonlySet<string>,preferLocal=false){
 const independent=overlayGroups(local,base,held);
 const conflicts=conflictGroups(base,independent,remote,teacher);
 const excluded=new Set([...held,...conflicts]);
 const safe=mergeProgress(base,overlayGroups(local,base,excluded),remote,teacher)!;
 const nextHeld=new Set([...(preferLocal?[]:held),...conflicts]);
 const desired=overlayGroups(preferLocal?overlayGroups(safe,local,held):safe,local,nextHeld);
 return {desired,held:nextHeld};
}
function validState(value:unknown):value is ProgressState{
 if(!value||typeof value!=='object')return false;
 const s=value as ProgressState;
 return !!s.answers&&typeof s.answers==='object'&&!Array.isArray(s.answers)&&(s.position===null||typeof s.position==='string')&&Array.isArray(s.passed)&&s.passed.every(k=>typeof k==='string');
}
export function createSnapshotProgress(supabase:Pick<SupabaseClient,'rpc'>,scope:Scope,onStatus:(status:'saving'|'saved'|'error'|'conflict')=>void,storage?:ProgressJournal,onRebase?:(state:ProgressState)=>void,onCompleted?:()=>void){
 const args={p_session_id:scope.sessionId,p_snapshot_id:scope.snapshotId,p_student_id:scope.studentId,p_access_token:scope.accessToken??null};
 const key='pp-snapshot-pending:'+JSON.stringify([scope.sessionId,scope.snapshotId,scope.studentId,!!scope.accessToken]);
 const teacher=!scope.accessToken;
 let baseline:ProgressState|null=null;
 let revision:number|null=null, pending:ProgressState|null=null, inFlight:ProgressState|null=null, running:Promise<void>|null=null, blocked=false,baselineKnown=true;
 let held=new Set<string>(),heldDraft:ProgressState|null=null,completed=false,protocol:string|null=null;
 function observeCompletion(data:{status?:string}){
  if(data.status!=='completed'||completed)return;
  completed=true;onCompleted?.();
 }
 // A reload can overtake the response to the first write in a burst of keystrokes.
 // Trust that intermediate state only at the very next revision and only in full.
 let recovering:ProgressState|null=null;
 function recoveryBase(base:ProgressState,remote:ProgressState,previous:number,current:number){
  const sent=recovering;
  recovering=null;
  return sent&&current===previous+1&&equal(sent,remote)?remote:base;
 }
 function record(state:ProgressState){
  const sent=recovering??(pending&&inFlight?writable(inFlight):undefined);
  return {revision,state,...(sent?{sent}:{}),...(baselineKnown&&baseline?{base:baseline,held:[...held]}:{})};
 }
 function journal(){
  try{
   const state=pending??inFlight??heldDraft;
   if(state)storage?.setItem(key,JSON.stringify(record(state)));else storage?.removeItem(key);
  }catch{/* The exit warning still protects in-memory pending edits. */}
 }
 async function load():Promise<ProgressState>{
  if(!supabase)throw Error('Supabase unavailable');
  const {data,error}=await supabase.rpc('get_snapshot_progress_with_status',args);
  if(error)throw error;
  const state:unknown=data?.state;
  if(!data||!Number.isSafeInteger(data.revision)||!validState(state))throw Error('Invalid progress response');
  revision=data.revision;
  protocol=typeof data.protocol==='string'?data.protocol:null;
  baseline=state;
  observeCompletion(data);
  return state;
 }
 function adopt(base:ProgressState,local:ProgressState,remote:ProgressState,rev:number,preferLocal=false){
  const next=preferLocal&&!held.size
   ?{desired:mergeProgress(base,local,remote,teacher,true)!,held:new Set<string>()}
   :reconcile(base,local,remote,teacher,held,preferLocal);
  revision=rev;baseline=remote;held=next.held;pending=next.desired;
  heldDraft=held.size?next.desired:null;blocked=false;baselineKnown=true;
  journal();return next.desired;
 }
 async function rebase(preferLocal=false){
  if(!baselineKnown||!baseline||!pending||!onRebase)return false;
  const {data,error}=await supabase.rpc('get_snapshot_progress_with_status',args);
  if(error||!data||!Number.isSafeInteger(data.revision)||!validState(data.state))return false;
  observeCompletion(data);
  if(completed)return false;
  const desired=adopt(recoveryBase(baseline,data.state,revision!,data.revision),pending,data.state,data.revision,preferLocal);
  onRebase(desired);return true;
 }
 function writable(desired:ProgressState){
  const next=overlayGroups(desired,baseline!,held);
  // SQL preserves student navigation on teacher writes.
  return teacher?{...next,position:baseline!.position,passed:baseline!.passed}:next;
 }
 async function drain(){
  if(revision===null||blocked||!baseline)return;
  let rebases=0;
  while(pending&&!completed){
   const desired=pending,next=writable(desired);pending=null;
   if(equal(next,baseline)){
    heldDraft=held.size?overlayGroups(baseline,desired,held):null;journal();continue;
   }
   inFlight=desired;onStatus(held.size?'conflict':'saving');
   try{
    const {data,error}:{data:unknown;error:unknown}=await supabase.rpc('save_snapshot_progress',{...args,p_revision:revision,p_state:next});
    if(error)throw error;
    if(typeof data!=='number'||!Number.isSafeInteger(data))throw Error('Invalid revision');
    revision=data;baseline=next;inFlight=null;recovering=null;
    heldDraft=held.size?(pending??overlayGroups(next,desired,held)):null;journal();
   }catch(e){
    pending=pending??desired;inFlight=null;
    if((e as {code?:string}).code==='PT409'){
     if(rebases++<3&&onRebase){try{if(await rebase())continue;}catch{/* Keep the local draft if reloading fails. */}}
     // A known-base conflict is retryable, not a permanent lesson-wide lock.
     // Legacy callers without reconciliation still require explicit recovery.
     if(!onRebase){blocked=true;onStatus('conflict');}else onStatus('error');
     journal();
    }else{
     // F5 can abort the response after PostgreSQL commits. Keep the exact request
     // alongside the newer draft even when the browser reports a network error.
     if(pending!==desired)recovering??=next;
     journal();onStatus('error');
    }
    return;
   }finally{inFlight=null;}
  }
  onStatus(held.size?'conflict':'saved');
 }
 function flush(){
  if(!running&&pending&&!blocked&&!completed)running=drain().finally(()=>{running=null;});
  return running??Promise.resolve();
 }
 async function refresh(canApply:()=>boolean):Promise<ProgressState|null>{
  if(!supabase||revision===null||completed)return null;
  const before=revision;
  const {data,error}=await supabase.rpc('get_snapshot_progress_with_status',args);
  if(error)throw error;
  const state:unknown=data?.state;
  if(!data||!Number.isSafeInteger(data.revision)||!validState(state))throw Error('Invalid progress response');
  observeCompletion(data);
  if(completed||blocked||pending||running||revision!==before||!canApply())return null;
  if(data.revision<=before)return null;
  revision=data.revision;baseline=state;
  if(heldDraft&&held.size){heldDraft=overlayGroups(state,heldDraft,held);journal();return heldDraft;}
  return state;
 }
 return {load,refresh,protocol:()=>protocol,exportPending(){
  if(revision===null)return [];
  const records:unknown[]=[];
  try{
   const stored=storage?.getDrafts?.(key)??[storage?.getItem(key)].filter((value):value is string=>typeof value==='string');
   for(const value of stored)try{records.push(JSON.parse(value));}catch{/* Keep other recoverable records. */}
  }catch{/* Local storage may be unavailable. */}
  const local=pending??inFlight??heldDraft;
  if(local){const draft=record(local);if(!records.some(r=>JSON.stringify(r)===JSON.stringify(draft)))records.push(draft);}
  return records;
 },resume(){
  let saved:{revision:number;state:ProgressState;base?:ProgressState;held?:string[];sent?:ProgressState}|null=null;
  try{saved=JSON.parse(storage?.getItem(key)||'null');}catch{}
  if(!saved?.state||revision===null||!baseline||completed||protocol)return null;
  const known=onRebase&&Number.isSafeInteger(saved.revision)&&saved.revision>=0&&saved.revision<=revision&&validState(saved.base)&&validState(saved.state)&&Array.isArray(saved.held)&&saved.held.every(k=>typeof k==='string'&&(k.startsWith('block:')||k===positionGroup||k===passedGroup));
  if(known&&saved.base&&saved.held){
   held=new Set(saved.held);
   recovering=validState(saved.sent)?saved.sent:null;
   // At the old revision the request may still commit before our retry (PT409).
   const base=revision===saved.revision?saved.base:recoveryBase(saved.base,baseline,saved.revision,revision);
   const desired=adopt(base,saved.state,baseline,revision);
   if(held.size)onStatus('conflict');
   void flush();return desired;
  }
  if(saved.revision!==revision||!validState(saved.state)){blocked=true;baselineKnown=false;onStatus('conflict');return null;}
  pending=saved.state;void flush();return saved.state;
 },enqueue(state:ProgressState){
  if(completed)return Promise.resolve();
  if(protocol)throw Error('Shared answer protocol required');
  if(revision===null)throw Error('Load progress before saving');
  pending=structuredClone(state);
  // A stale render can enqueue before onRebase is reflected in the caller.
  // Never interpret absent, unrelated server keys as deletions during a
  // conflict. The UI's whole-exercise delete operation has a new reset epoch.
  if(held.size&&baseline){
   for(const [k,v] of Object.entries(baseline.answers)){
    if(held.has(answerGroup(k))||Object.hasOwn(pending.answers,k))continue;
    const reset=k.split(':',1)[0]+':reset-epoch';
    if(Object.hasOwn(pending.answers,reset)&&!equal(pending.answers[reset],baseline.answers[reset]))continue;
    pending.answers[k]=v;
   }
   heldDraft=pending;
  }
  journal();return flush();
 },
 retry:flush,isCompleted:()=>completed,canResolveLocal:()=>!completed&&baselineKnown&&!!onRebase&&(held.size>0||blocked&&!!pending),
 async resolveLocal(){
  if(running)await running;
  if(completed||!baselineKnown||!onRebase||(!blocked&&!held.size))return false;
  pending=pending??heldDraft;
  if(!pending)return false;
  try{if(!await rebase(true))return false;await flush();return !blocked&&!pending&&!held.size;}catch{return false;}
 },
 async recoverRemote(){
  if(running)await running;const state=await load();if(completed)return state;
  pending=null;recovering=null;heldDraft=null;held.clear();blocked=false;baselineKnown=true;journal();onStatus('saved');return state;
 },
 confirmedRevision:()=>blocked||held.size||pending!==null||running!==null?null:revision,
 hasConflict:(blockId?:string)=>blocked||(blockId?held.has('block:'+blockId):held.size>0),
 hasIsolatedConflict:()=>!blocked&&held.size>0,
 hasWritesPending:()=>pending!==null||running!==null,
 hasPending:()=>blocked||held.size>0||pending!==null||running!==null};
}
// Caller must gate rendering on load, debounce edits, expose retry and conflict recovery,
// retain unsent changes on navigation, and never persist public broadcast data.
// No token is written to browser storage. Reset is not yet a separate RPC.
