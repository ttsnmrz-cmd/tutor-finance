// #384 RPC adapter for the gated transport.
// No credential is durable, and no retry can acquire a new permit for an old op.
import type {SupabaseClient} from '@supabase/supabase-js';
import type {AnswerAck,QueuedAnswer,SharedAnswerApi,SharedProgress} from './sharedAnswerQueue';
type Scope={sessionId:string;snapshotId:string;studentId:string;accessToken?:string};
type WireProgress=SharedProgress&{permit:string|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createSharedAnswerRpc(supabase:Pick<SupabaseClient,'rpc'>,scope:Scope,writer:string,onCommitted?:()=>void){
 if(!uuid.test(writer))throw Error('Invalid shared answer writer');
 const args={p_session_id:scope.sessionId,p_snapshot_id:scope.snapshotId,p_student_id:scope.studentId,p_access_token:scope.accessToken??null};
 let permit:{id:string;revision:number}|null=null,observed=-1,generation=0;
 let previous:SharedProgress|null=null,conditional=true;
 function disconnect(){permit=null;previous=null;generation++;}
 function observe(data:WireProgress,requestGeneration:number){
  if(requestGeneration!==generation||!Number.isSafeInteger(data?.revision)||data.revision<observed)return;
  observed=data.revision;
  permit=!data.completed&&typeof data.permit==='string'&&uuid.test(data.permit)?{id:data.permit,revision:data.revision}:null;
 }
 function wireProgress(data:WireProgress):SharedProgress{
  return {state:data.state,revision:data.revision,completed:data.completed};
 }
 // A failed notification must never change the outcome of an acknowledged write.
 let lastNotified=-1;
 function notify(revision:number,base:number,requestGeneration:number){
  if(!onCommitted||requestGeneration!==generation||!Number.isSafeInteger(revision)||
     revision<=base||revision<=lastNotified||revision<observed)return;
  lastNotified=revision;
  queueMicrotask(()=>{if(requestGeneration===generation)onCommitted();});
 }
 const api:SharedAnswerApi={
  async read(){
   const requestGeneration=generation;
   try{
    // Pin the baseline to this request. A concurrent read or disconnect must
    // never substitute another revision's state into a compact reply.
    const baseline=conditional&&previous&&previous.revision>0?previous:null;
    const params={...args,p_writer:writer};
    let response=await supabase.rpc('pp384_read_transport',baseline?{...params,p_if_revision:baseline.revision}:params);
    if(baseline&&(response.error?.code==='PGRST202'||response.error?.code==='42883')){
     conditional=false;
     response=await supabase.rpc('pp384_read_transport',params);
    }
    const {data,error}=response;
    if(error)throw error;
    if(!data||typeof data!=='object')throw Error('Invalid transport response');
    if(data.unchanged===true&&(!baseline||baseline.revision!==data.revision||'state' in data))
     throw Error('Invalid conditional progress');
    const progress=wireProgress(data.unchanged===true?{...data,state:baseline?.state}:data);
    if(requestGeneration===generation&&progress.revision>=observed&&progress.state)previous=progress;
    observe(data,requestGeneration);return progress;
   }catch(e){disconnect();throw e;}
  },
  async send(operation:QueuedAnswer,liveCredential?:string):Promise<AnswerAck>{
   const requestGeneration=generation;
   try{
    // Do not request a permit here. In particular a recovered operation from
    // another writer always travels without a live permit.
    const {data,error}=await supabase.rpc('pp384_send_transport',{
     ...args,p_writer:operation.writer,p_sequence:operation.sequence,p_predecessor:operation.predecessor,
     p_operation_id:operation.id,p_base:operation.base,p_intent:operation.intent,
     p_permit:operation.writer===writer&&liveCredential?liveCredential:null
    });
    if(error)throw error;
    if(!data||typeof data!=='object'||data.operationId!==operation.id)throw Error('Invalid transport acknowledgement');
    if(data.outcome==='accepted'&&data.duplicate===false&&!data.completed&&data.operationRevision===data.revision)
     notify(data.revision,operation.base,requestGeneration);
    if(operation.writer===writer)observe(data,requestGeneration);
    return {...wireProgress(data),operationId:data.operationId,outcome:data.outcome};
   }catch(e){disconnect();throw e;}
  }
 };
 async function publishPresentation(base:number,credential:string,block:string,kind:'check'|'media',mediaId:string|null=null,value:unknown=null){
  const requestGeneration=generation;
  const {data,error}=await supabase.rpc('pp384_publish_presentation',{...args,p_writer:writer,p_base:base,p_permit:credential,p_block:block,p_kind:kind,p_media_id:mediaId,p_value:value});
  if(error)throw error;
  notify(data?.revision,base,requestGeneration);
 }
 return {api,disconnect,publishPresentation,
  credentialForNewEdit(base:number){
   // The server checks its own expiration, actor and observed revision.
   return permit?.revision===base?permit.id:undefined;
  }
 };
}
