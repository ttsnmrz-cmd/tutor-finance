import type {SupabaseClient} from '@supabase/supabase-js';
type SwitchOperation={p_kind:'revision'|'material';p_revision:number|null;p_reset_exercise_ids:string[];p_material_plan_id:string|null;p_material_version_id:string|null};
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
export async function performMaterialSwitch(client:Pick<SupabaseClient,'rpc'>,sessionId:string,snapshotId:string,operation:SwitchOperation){
 const scope={p_session_id:sessionId};
 const deadline=performance.now()+14000;
 let request:string|null=null;
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),14000);
 try{
  const started=await client.rpc('begin_live_material_switch',{...scope,p_snapshot_id:snapshotId}).abortSignal(controller.signal);
  if(started.error)throw started.error;
  if(typeof started.data!=='string')throw Error('Invalid switch request');
  request=started.data;
  const args={...scope,p_request_id:request};
  while(performance.now()<deadline){
   const ready=await client.rpc('live_material_switch_ready',args).abortSignal(controller.signal);
   if(ready.error)throw ready.error;
   if(ready.data===true){
    const committed=await client.rpc('commit_live_material_switch',{...args,...operation}).abortSignal(controller.signal);
    if(!committed.error)return committed.data;
    if(committed.error.code!=='PT412')throw committed.error;
   }
   await delay(350);
  }
  throw {code:'PT412',message:'Student progress was not confirmed'};
 }catch(e){
  if(controller.signal.aborted)throw {code:'PP_SWITCH_TIMEOUT',message:'Could not confirm the switch. Check the current lesson and retry.'};
  throw e;
 }finally{
  clearTimeout(timeout);
  if(request){
   const cancel=new AbortController(),timer=setTimeout(()=>cancel.abort(),2000);
   try{await client.rpc('cancel_live_material_switch',{...scope,p_request_id:request}).abortSignal(cancel.signal);}catch{/* Server lease also expires. */}finally{clearTimeout(timer);}
  }
 }
}
export function switchErrorMessage(error:{code?:string;message?:string},ru:boolean){
 if(error.code==='PT412')return ru?'Не удалось подтвердить сохранение ответов. Урок не изменён. Проверьте соединение и повторите.':'Could not confirm saved answers. The lesson has not changed. Check the connection and retry.';
 if(error.code==='PP_SWITCH_TIMEOUT'||error.code==='PT409')return ru?'Не удалось подтвердить обновление. Проверьте текущий урок и повторите.':'Could not confirm the update. Check the current lesson and retry.';
 return error.message|| (ru?'Не удалось обновить урок.':'Could not update the lesson.');
}
// Shared with the legacy calendar material picker; the server enforces the same guard.
(window as Window & {ppSwitchLiveMaterial?:typeof performMaterialSwitch}).ppSwitchLiveMaterial=performMaterialSwitch;
