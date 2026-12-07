import type {SupabaseClient} from '@supabase/supabase-js';
import type {ProgressState} from './snapshotProgress';
import {createAnswerJournal,createSharedAnswerQueue,type AnswerIntent,type ConfirmedCheck} from './sharedAnswerQueue';
import {createSharedAnswerRpc} from './sharedAnswerRpc';
import {optimisticAnswerState} from './sharedAnswerOptimistic';

type Scope={sessionId:string;snapshotId:string;studentId:string;accessToken?:string};
type Status='saving'|'saved'|'error'|'conflict';
export function createSharedSnapshotProgress(supabase:Pick<SupabaseClient,'rpc'>,scope:Scope,
 onStatus:(s:Status)=>void,storage:Storage,onRebase:(state:ProgressState)=>void,onCompleted:()=>void,
 onChecks:(blocks:ReadonlySet<string>)=>void,onCheckUnavailable:()=>void){
 const writer=crypto.randomUUID(),rpc=createSharedAnswerRpc(supabase,scope,writer);
 const journal=createAnswerJournal(storage,{...scope,role:scope.accessToken?'student':'teacher'});
 const grades=new Map<string,ConfirmedCheck>();let done=false,closed=false;
 let display:ProgressState|null=null;
 const queue=createSharedAnswerQueue(rpc.api,journal,{writer,onChange:view=>{
  if(closed)return;
  onStatus(view.status==='saved'||view.status==='completed'?'saved':view.status==='loading'||view.status==='saving'?'saving':'error');
  for(const [block,grade] of grades)if(!queue.isCheckCurrent(grade))grades.delete(block);
  onChecks(new Set(grades.keys()));
  if(view.confirmed){
   display=optimisticAnswerState(view.confirmed.state,view.pending,writer);
   onRebase(display);
   if(view.confirmed.completed&&!done){done=true;onCompleted();}
  }
 }});
 function submit(intent:AnswerIntent){
  if(closed||done)return;
  const current=queue.view().confirmed;
  if(!current)return;
  grades.clear();onChecks(new Set());
  try{queue.enqueue(intent,rpc.credentialForNewEdit(current.revision));}
  catch{onStatus('error');}
 }
 async function retry(){
  if(closed||done)return;
  // Refresh first; recovery sends never receive a new credential.
  if(await queue.refresh())await queue.flush();
 }
 function disconnect(){rpc.disconnect();queue.disconnect();}
 return {
  protocol:()=> 'shared-answers-v1',
  async load(){
   await queue.load();
   if(!display)throw Error('Shared answer progress unavailable');
   return display;
  },
  resume:()=>display,
  submit,
  async check(block:string){
   if(closed||done)return;
   grades.delete(block);onChecks(new Set(grades.keys()));
   const result=await queue.check(block);
   if(closed)return;
   if(!result||!queue.isCheckCurrent(result)){onCheckUnavailable();return;}
   grades.set(block,result);onChecks(new Set(grades.keys()));
  },
  async enqueue(state:ProgressState){
   // Legacy React effects can only submit navigation in this adapter.
   // Shared answer values must exclusively come from explicit event intents.
   if(closed||done||!scope.accessToken||!display)return;
   const previous=display;
   for(const id of state.passed)if(!previous.passed.includes(id))submit({block:id,kind:'pass'});
   if(state.position&&state.position!==previous.position)submit({block:state.position,kind:'navigate'});
  },
  async refresh(canApply:()=>boolean){
   if(closed||done||!canApply())return null;
   await retry();return null; // onChange applies the authoritative/optimistic state
  },
  retry,disconnect,
  close(){closed=true;rpc.disconnect();queue.close();grades.clear();},
  exportPending:()=>queue.view().pending as unknown[],
  confirmedRevision(){
   const v=queue.view();return !v.pending.length&&(v.status==='saved'||v.status==='completed')?v.confirmed?.revision??null:null;
  },
  isCompleted:()=>done,
  hasConflict:(_block?:string)=>false,hasIsolatedConflict:()=>false,canResolveLocal:()=>false,
  resolveLocal:async()=>false,
  recoverRemote:async()=>{throw Error('Shared transport has no manual conflict recovery');},
  hasWritesPending:()=>queue.view().pending.length>0,
  hasPending:()=>{const v=queue.view();return v.pending.length>0||v.status==='storage-error'||v.status==='saving';}
 };
}
