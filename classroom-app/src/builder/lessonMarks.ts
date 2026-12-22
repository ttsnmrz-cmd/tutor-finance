import type {SupabaseClient} from '@supabase/supabase-js';
import type {mountTextMarker} from '../blocks/pointer-engine.js';

type Mark={id:string;tool:'text-highlight'|'text-underline';blockId:string;start:number;end:number};
type Change=Mark|{id:string;tool:'erase'};
type Row=Change&{revision:number};
type Scope={session:string;snapshot:string;participant:string;student:boolean;readOnly:boolean;token:string|null};
export type MarkStatus='idle'|'saving'|'load-error'|'save-error';

// The adapter owns only lesson marks. Answer revisions, permits and journals are independent.
export function connectLessonMarks(db:Pick<SupabaseClient,'rpc'>,scope:Scope,marker:ReturnType<typeof mountTextMarker>,
 storage:Storage|null,status:(value:MarkStatus)=>void){
 const {session,snapshot,participant,student,readOnly,token}=scope;
 const args={p_session_id:session,p_snapshot_id:snapshot,p_student_id:participant};
 const key='pp:lesson-marks:'+session+':'+snapshot;
 const writable=!student&&!readOnly;
 const saved=new Map<string,Mark>();
 let pending:Change[]=[];
 let revision=0,closed=false,reading=false,again=false,loaded=false;
 let saving:Promise<boolean>|null=null;
 if(writable){
  try{
   const draft=JSON.parse(storage?.getItem(key)||'[]');
   if(Array.isArray(draft))pending=draft.filter(item=>item&&typeof item.id==='string'&&['text-highlight','text-underline','erase'].includes(item.tool));
  }catch{/* Storage is optional. */}
 }
 function persist(){
  try{
   if(pending.length)storage?.setItem(key,JSON.stringify(pending));
   else storage?.removeItem(key);
  }catch{/* Keep the in-memory queue and exit guard. */}
 }
 function paint(){marker.apply([...saved.values(),...pending],true);}
 function accept(change:Change){
  if(change.tool==='erase')saved.delete(change.id);
  else saved.set(change.id,change);
 }
 async function drain(){
  while(pending.length&&!closed){
   const change=pending[0];
   const range=change.tool==='erase'?{}:{p_block_id:change.blockId,p_start:change.start,p_end:change.end};
   try{
    const {data,error}=await db.rpc('pp133_write_mark',{...args,p_id:change.id,p_tool:change.tool,...range});
    if(closed)return false;
    if(error||!Number.isSafeInteger(data)||data<1)throw Error('Mark not confirmed');
    pending.shift();
    persist();
    if(data===revision+1){accept(change);revision=data;}
    else if(data>revision)await refresh();
    if(closed)return false;
    paint();
   }catch{
    if(!closed)status('save-error');
    return false;
   }
  }
  if(!closed)status('idle');
  return !pending.length;
 }
 function flush():Promise<boolean>{
  if(saving)return saving;
  if(!pending.length)return Promise.resolve(true);
  if(!loaded||closed)return Promise.resolve(false);
  status('saving');
  saving=drain().finally(()=>{saving=null;});
  return saving;
 }
 async function refresh(hint?:number){
  if(closed||hint!==undefined&&hint<=revision)return;
  if(reading){again=true;return;}
  reading=true;
  try{
   if(student&&!token)throw Error('Missing learner token');
   const {data,error}=await db.rpc('pp133_read_marks',{...args,p_access_token:token,p_after:revision});
   if(closed)return;
   if(error||!Array.isArray(data))throw Error('Marks unavailable');
   for(const row of data as Row[]){
    if(row.revision<=revision)continue;
    accept(row);
    revision=row.revision;
   }
   loaded=true;
   paint();
   if(!saving){
    if(pending.length)void flush();
    else status('idle');
   }
  }catch{
   if(!closed)status(pending.length?'save-error':'load-error');
  }finally{
   reading=false;
   if(again){again=false;void refresh();}
  }
 }
 marker.onChange=(change:Change)=>{
  if(!writable||closed)return false;
  pending.push(change);
  if(!loaded)status('saving');
  persist();
  if(loaded)void flush();
  else if(!reading)void refresh();
  return true;
 };
 marker.flush=flush;
 const wake=()=>{if(!document.hidden)void refresh();};
 const warn=(event:BeforeUnloadEvent)=>{if(pending.length){event.preventDefault();event.returnValue='';}};
 if(pending.length)status('saving');
 if(!readOnly){
  window.addEventListener('online',wake);
  document.addEventListener('visibilitychange',wake);
  if(writable)window.addEventListener('beforeunload',warn);
 }
 void refresh();
 return {refresh,close(){
  closed=true;
  window.removeEventListener('online',wake);
  document.removeEventListener('visibilitychange',wake);
  window.removeEventListener('beforeunload',warn);
 }};
}
