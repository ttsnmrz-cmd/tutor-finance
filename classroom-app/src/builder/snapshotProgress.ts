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
// Reconcile only independent changes against the last confirmed state.
// Reset touches the entire exercise, so overlapping reset/edit operations require a choice.
export function mergeProgress(base:ProgressState,local:ProgressState,remote:ProgressState,teacher:boolean,preferLocal=false):ProgressState|null{
 const keys=new Set([...Object.keys(base.answers),...Object.keys(local.answers),...Object.keys(remote.answers)]);
 const changed=(state:ProgressState)=>[...keys].filter(k=>!equal(base.answers[k],state.answers[k]));
 const mine=changed(local),theirs=changed(remote);
 const resetBlock=(key:string)=>key.endsWith(':reset-epoch')?key.slice(0,-':reset-epoch'.length):null;
 if(!preferLocal&&mine.some(k=>theirs.some(t=>{
  if(k===t)return !equal(local.answers[k],remote.answers[k]);
  const a=resetBlock(k),b=resetBlock(t);
  if((a&&t.startsWith(a+':'))||(b&&k.startsWith(b+':')))return true;
  // A single exercise may couple several keys (answers, check state, ordering etc.).
  // Only free text fields in that same exercise are known to be independent.
  const sameBlock=k.split(':',1)[0]===t.split(':',1)[0];
  return sameBlock&&!(k.includes(':free-field:')&&t.includes(':free-field:'));
 })))return null;
 const answers={...remote.answers};
 for(const k of mine){const block=resetBlock(k);if(block&&preferLocal)for(const other of Object.keys(answers))if(other.startsWith(block+':')&&!Object.hasOwn(local.answers,other))delete answers[other];if(Object.hasOwn(local.answers,k))answers[k]=local.answers[k];else delete answers[k];}
 // Teacher saves cannot change student position or passed steps on the server.
 if(teacher)return {answers,position:remote.position,passed:remote.passed};
 if(!preferLocal&&!equal(local.position,base.position)&&!equal(remote.position,base.position)&&!equal(local.position,remote.position))return null;
 if(!preferLocal&&!equal(local.passed,base.passed)&&!equal(remote.passed,base.passed)&&!equal(local.passed,remote.passed))return null;
 return {answers,position:equal(local.position,base.position)?remote.position:local.position,passed:equal(local.passed,base.passed)?remote.passed:local.passed};
}
export function createSnapshotProgress(supabase:Pick<SupabaseClient,'rpc'>,scope:Scope,onStatus:(status:'saving'|'saved'|'error'|'conflict')=>void,storage?:ProgressJournal,onRebase?:(state:ProgressState)=>void){
 const args={p_session_id:scope.sessionId,p_snapshot_id:scope.snapshotId,p_student_id:scope.studentId,p_access_token:scope.accessToken??null};
 const key='pp-snapshot-pending:'+JSON.stringify([scope.sessionId,scope.snapshotId,scope.studentId,!!scope.accessToken]);
 let baseline:ProgressState|null=null;
 let revision:number|null=null, pending:ProgressState|null=null, inFlight:ProgressState|null=null, running:Promise<void>|null=null, blocked=false,baselineKnown=true;
 function journal(state:ProgressState|null){
  try{if(state)storage?.setItem(key,JSON.stringify({revision,state,base:baselineKnown?baseline:null}));else storage?.removeItem(key);}catch{/* The exit warning still protects in-memory pending edits. */}
 }
 async function load(){
  if(!supabase)throw Error('Supabase unavailable');
  const {data,error}=await supabase.rpc('get_snapshot_progress',args);
  if(error)throw error;
  if(!data||!Number.isSafeInteger(data.revision)||!data.state)throw Error('Invalid progress response');
  revision=data.revision;
  baseline=data.state as ProgressState;
  return baseline;
 }
 async function rebase(preferLocal=false){
  if(!baselineKnown||!baseline||!pending||!onRebase)return false;
  const {data,error}=await supabase.rpc('get_snapshot_progress',args);
  if(error||!data||!Number.isSafeInteger(data.revision)||!data.state)return false;
  const merged=mergeProgress(baseline,pending,data.state as ProgressState,!scope.accessToken,preferLocal);
  if(!merged)return false;
  revision=data.revision;baseline=data.state as ProgressState;pending=merged;blocked=false;
  journal(pending);onRebase(merged);return true;
 }
 async function drain(){
  if(revision===null||blocked)return;
  let rebases=0;
  while(pending){
   const next=pending;pending=null;inFlight=next;onStatus('saving');
   try{
    const {data,error}:{data:unknown;error:unknown}=await supabase.rpc('save_snapshot_progress',{...args,p_revision:revision,p_state:next});
    if(error)throw error;
    if(typeof data!=='number'||!Number.isSafeInteger(data))throw Error('Invalid revision');
    revision=data;baseline=next;journal(pending);
   }catch(e){
    pending=pending??next;
    if((e as {code?:string}).code==='PT409'){
     if(rebases++<3&&onRebase){try{if(await rebase())continue;}catch{/* Keep the local draft if reloading fails. */}}
     blocked=true;journal(pending);onStatus('conflict');
    }else onStatus('error');
    return;
   }finally{inFlight=null;}
  }
  onStatus('saved');
 }
 function flush(){
  if(!running)running=drain().finally(()=>{running=null;});
  return running;
 }
 async function refresh(canApply:()=>boolean):Promise<ProgressState|null>{
  if(!supabase||revision===null||blocked||pending||running)return null;
  const before=revision;
  const {data,error}=await supabase.rpc('get_snapshot_progress',args);
  if(error)throw error;
  if(blocked||pending||running||revision!==before||!canApply())return null;
  if(!data||!Number.isSafeInteger(data.revision)||!data.state)throw Error('Invalid progress response');
  if(data.revision<=before)return null;
  revision=data.revision;
  baseline=data.state as ProgressState;
  return baseline;
 }
 return {load,refresh,exportPending(){
  if(revision===null)return [];
  const records:unknown[]=[];
  try{
   const stored=storage?.getDrafts?.(key)??[storage?.getItem(key)].filter((value):value is string=>typeof value==='string');
   for(const value of stored)try{const record=JSON.parse(value);records.push({revision:record.revision,state:record.state});}catch{/* Keep other recoverable records. */}
  }catch{/* Local storage may be unavailable. */}
  const local=pending??inFlight;
  if(local){const draft={revision,state:local};if(!records.some(record=>JSON.stringify(record)===JSON.stringify(draft)))records.push(draft);}
  return records;
 },resume(){
  let saved:{revision:number;state:ProgressState;base?:ProgressState|null}|null=null;
  try{saved=JSON.parse(storage?.getItem(key)||'null');}catch{}
  if(!saved?.state||revision===null)return null;
  if(saved.revision!==revision){
   // A previous browser may have been offline while another participant saved.
   // Reconcile only when the original confirmed baseline is available. Old drafts
   // and ambiguous multi-tab drafts stay intact for explicit recovery.
   if(!Number.isSafeInteger(saved.revision)||saved.revision<0||!saved.base||!baseline||!onRebase){blocked=true;baselineKnown=false;onStatus('conflict');return null;}
   const merged=mergeProgress(saved.base,saved.state,baseline,!scope.accessToken);
   if(!merged){blocked=true;baselineKnown=false;onStatus('conflict');return null;}
   pending=merged;journal(pending);void flush();return merged;
  }
  pending=saved.state;void flush();return saved.state;
 },enqueue(state:ProgressState){if(revision===null)throw Error('Load progress before saving');pending=structuredClone(state);journal(pending);return flush();},retry:flush,canResolveLocal:()=>blocked&&baselineKnown&&!!pending&&!!onRebase,async resolveLocal(){if(running)await running;if(!blocked||!baselineKnown||!pending)return false;try{if(!await rebase(true))return false;await flush();return !blocked&&!pending;}catch{return false;}},async recoverRemote(){if(running)await running;const state=await load();pending=null;blocked=false;baselineKnown=true;journal(null);onStatus('saved');return state;},confirmedRevision:()=>blocked||pending!==null||running!==null?null:revision,hasConflict:()=>blocked,hasPending:()=>blocked||pending!==null||running!==null};
}
// Caller must gate rendering on load, debounce edits, expose retry and conflict recovery,
// retain unsent changes on navigation, and never persist public broadcast data.
// No token is written to browser storage. Reset is not yet a separate RPC.
