import type {SupabaseClient} from '@supabase/supabase-js';
import type {ProgressState} from './snapshotProgress';
import {createAnswerJournal,createSharedAnswerQueue,type AnswerIntent} from './sharedAnswerQueue';
import {createSharedAnswerRpc} from './sharedAnswerRpc';
import {checkAnswerSignature} from './checkSoundPolicy';
import {optimisticAnswerState} from './sharedAnswerOptimistic';

type Scope={sessionId:string;snapshotId:string;studentId:string;accessToken?:string};
type Status='saving'|'saved'|'error'|'conflict';
export function createSharedSnapshotProgress(supabase:Pick<SupabaseClient,'rpc'>,scope:Scope,
 onStatus:(s:Status)=>void,storage:Storage,onRebase:(state:ProgressState)=>void,onCompleted:()=>void,
 onChecks:(blocks:ReadonlySet<string>)=>void,onCheckUnavailable:()=>void){
 const writer=crypto.randomUUID(),rpc=createSharedAnswerRpc(supabase,scope,writer);
 const journal=createAnswerJournal(storage,{...scope,role:scope.accessToken?'student':'teacher'});
 let done=false,closed=false,mediaGeneration=0;
 let mediaTail=Promise.resolve();
 let display:ProgressState|null=null;
 const queue=createSharedAnswerQueue(rpc.api,journal,{writer,onChange:view=>{
  if(closed)return;
  onStatus(view.status==='saved'||view.status==='completed'?'saved':view.status==='loading'||view.status==='saving'?'saving':'error');
  if(view.confirmed){
   display=optimisticAnswerState(view.confirmed.state,view.pending,writer);
   // Grade flags are part of confirmed shared state; optimistic edits remove
   // only the edited block's flags, never mark unconfirmed answers correct.
   onChecks(new Set(Object.entries(display.answers).filter(([k,v])=>v===true&&(k.endsWith(':checked')||k.endsWith(':imageGapChecked'))).map(([k])=>k.slice(0,k.lastIndexOf(':')))));
   onRebase(display);
   if(view.confirmed.completed&&!done){done=true;onCompleted();}
  }
 }});
 function submit(intent:AnswerIntent,deferText=false){
  if(closed||done)return;
  const current=queue.view().confirmed;
  if(!current)return;
  try{queue.enqueue(intent,rpc.credentialForNewEdit(current.revision),deferText);}
  catch{onStatus('error');}
 }
 async function retry(force=true){
  if(closed||done)return;
  // Refresh first; recovery sends never receive a new credential.
  if(force&&!queue.sealText())return;
  if(await queue.refresh())await queue.flushReady();
 }
 function disconnect(){mediaGeneration++;rpc.disconnect();queue.disconnect();}
 return {
  protocol:()=> 'shared-answers-v1',
  async load(){
   await queue.load();
   if(!display)throw Error('Shared answer progress unavailable');
   return display;
  },
  resume:()=>display,
  submit,
  async check(block:string,expectedSignature?:string):Promise<boolean>{
   if(closed||done)return false;
   const result=await queue.check(block);
   if(closed||done)return false;
   if(!result||!queue.isCheckCurrent(result)){onCheckUnavailable();return false;}
   const credential=rpc.credentialForNewEdit(result.revision);
   if(!credential){onCheckUnavailable();return false;}
   try{
    await rpc.publishPresentation(result.revision,credential,block,'check');
    if(closed)return false;
    if(!await queue.refresh()){onCheckUnavailable();return false;}
    if(expectedSignature===undefined||closed||done)return false;
    const view=queue.view(),confirmed=view.confirmed;
    if(!confirmed||confirmed.completed||view.status!=='saved'||view.pending.length)return false;
    const answers=confirmed.state.answers;
    return (answers[block+':checked']===true||answers[block+':imageGapChecked']===true)&&
     checkAnswerSignature(result.answers,block)===expectedSignature&&checkAnswerSignature(answers,block)===expectedSignature;
   }catch{if(!closed){onCheckUnavailable();void queue.refresh();}return false;}
  },
  publishMedia(key:string,value:unknown){
   if(closed||done)return;
   const match=/^([^:]+):media:([^:]+)$/.exec(key);
   const v=queue.view(),base=v.confirmed?.revision;
   if(!match||base===undefined||v.status==='offline'||v.status==='storage-error'||v.status==='loading'||v.confirmed?.completed)return;
   const credential=rpc.credentialForNewEdit(base);
   if(!credential)return;
   const epoch=mediaGeneration,created=Date.now();
   // Preserve command order within this tab. Never put playback in the
   // durable answer journal or refresh a credential for a queued command.
   mediaTail=mediaTail.then(async()=>{
    if(closed||done||epoch!==mediaGeneration||Date.now()-created>5000)return;
    try{await rpc.publishPresentation(base,credential,match[1],'media',match[2],value);if(!closed)await queue.refresh();}
    catch{if(!closed){onStatus('error');void queue.refresh();}}
   });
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
   await retry(false);return null; // onChange applies the authoritative/optimistic state
  },
  retry,disconnect,flushText:queue.flush,
  close(){closed=true;mediaGeneration++;rpc.disconnect();queue.close();},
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
