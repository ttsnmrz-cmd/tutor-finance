// Snapshot progress transport. Requires explicit hydration before writes.
import type {SupabaseClient} from '@supabase/supabase-js';
import type {ProgressJournal} from './durableProgressJournal';
export type ProgressState={answers:Record<string,unknown>;position:string|null;passed:string[]};
type Scope={sessionId:string;snapshotId:string;studentId:string;accessToken?:string};
export function createSnapshotProgress(supabase:Pick<SupabaseClient,'rpc'>,scope:Scope,onStatus:(status:'saving'|'saved'|'error'|'conflict')=>void,storage?:ProgressJournal){
 const args={p_session_id:scope.sessionId,p_snapshot_id:scope.snapshotId,p_student_id:scope.studentId,p_access_token:scope.accessToken??null};
 const key='pp-snapshot-pending:'+JSON.stringify([scope.sessionId,scope.snapshotId,scope.studentId,!!scope.accessToken]);
 let baseline:ProgressState|null=null;
 let revision:number|null=null, pending:ProgressState|null=null, inFlight:ProgressState|null=null, running:Promise<void>|null=null, blocked=false;
 function journal(state:ProgressState|null){
  try{if(state)storage?.setItem(key,JSON.stringify({revision,state}));else storage?.removeItem(key);}catch{/* The exit warning still protects in-memory pending edits. */}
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
 async function drain(){
  if(revision===null||blocked)return;
  while(pending){
   const next=pending;pending=null;inFlight=next;onStatus('saving');
   try{
    const {data,error}:{data:unknown;error:unknown}=await supabase.rpc('save_snapshot_progress',{...args,p_revision:revision,p_state:next});
    if(error)throw error;
    if(typeof data!=='number'||!Number.isSafeInteger(data))throw Error('Invalid revision');
    revision=data;baseline=next;journal(pending);
   }catch(e){
    pending=pending??next;
    if((e as {code?:string}).code==='PT409'){blocked=true;onStatus('conflict');}
    else onStatus('error');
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
   for(const value of stored)try{records.push(JSON.parse(value));}catch{/* Keep other recoverable records. */}
  }catch{/* Local storage may be unavailable. */}
  const local=pending??inFlight;
  if(local){const draft={revision,state:local};if(!records.some(record=>JSON.stringify(record)===JSON.stringify(draft)))records.push(draft);}
  return records;
 },resume(){
  let saved:{revision:number;state:ProgressState}|null=null;
  try{saved=JSON.parse(storage?.getItem(key)||'null');}catch{}
  if(!saved?.state||revision===null)return null;
  if(saved.revision!==revision){blocked=true;onStatus('conflict');return null;}
  pending=saved.state;void flush();return saved.state;
 },enqueue(state:ProgressState){if(revision===null)throw Error('Load progress before saving');if(blocked)return flush();pending=structuredClone(state);journal(pending);return flush();},retry:flush,async recoverRemote(){if(running)await running;const state=await load();pending=null;blocked=false;journal(null);onStatus('saved');return state;},confirmedRevision:()=>blocked||pending!==null||running!==null?null:revision,hasConflict:()=>blocked,hasPending:()=>blocked||pending!==null||running!==null};
}
// Caller must gate rendering on load, debounce edits, expose retry and conflict recovery,
// retain unsent changes on navigation, and never persist public broadcast data.
// No token is written to browser storage. Reset is not yet a separate RPC.
