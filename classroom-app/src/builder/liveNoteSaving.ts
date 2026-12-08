// Keep only the newest note document; never queue a network request per keystroke.
export type LiveNote={plain:string;html:string};
export type LiveNoteDraft={base:LiveNote;note:LiveNote};
export const LIVE_NOTE_IDLE_MS=5000;
export const sameLiveNote=(a:LiveNote,b:LiveNote)=>a.plain===b.plain&&a.html===b.html;
export const liveNoteDraftKey=(session:string)=>'pp-live-note-pending:'+session;
export function readLiveNoteDraft(key:string):LiveNoteDraft|null{
 try{
  const d=JSON.parse(localStorage.getItem(key)||'null');
  const valid=(n:unknown):n is LiveNote=>!!n&&typeof (n as LiveNote).plain==='string'&&typeof (n as LiveNote).html==='string';
  return valid(d?.base)&&valid(d?.note)?d:null;
 }catch{return null;}
}
type State='saved'|'pending'|'saving'|'error';
export function createLiveNoteSaver(key:string,base:LiveNote,initial:LiveNote,write:(note:LiveNote)=>Promise<void>,report:(state:State,localOK:boolean)=>void,delay=LIVE_NOTE_IDLE_MS){
 let confirmed=base,latest=initial,timer:ReturnType<typeof setTimeout>|undefined,flight:Promise<boolean>|null=null,disposed=false,localOK=true,lastStored:string|null=null;
 const dirty=()=>!!flight||!sameLiveNote(confirmed,latest);
 function store(){
  try{
   if(disposed&&localStorage.getItem(key)!==lastStored)return;
   if(sameLiveNote(confirmed,latest)&&!flight){localStorage.removeItem(key);lastStored=null;}
   else {lastStored=JSON.stringify({base:confirmed,note:latest});localStorage.setItem(key,lastStored);}
   localOK=true;
  }catch{localOK=false;}
 }
 function cancel(){clearTimeout(timer);timer=undefined;}
 function emit(state:State){if(!disposed)report(state,localOK);}
 function schedule(){cancel();if(!disposed&&dirty())timer=setTimeout(()=>{timer=undefined;void flush();},delay);}
 function update(note:LiveNote){
  if(disposed||sameLiveNote(note,latest))return;
  latest=note;store();emit(flight?'saving':dirty()?'pending':'saved');schedule();
 }
 // Serialize writes. An edit arriving in flight replaces the unsent document.
 // A failed request retains its local draft; no automatic retry storm.
 async function flush(drain=false):Promise<boolean>{
  cancel();
  while(flight){
   const ok=await flight;
   if(!ok)return false;
  }
  if(disposed)return !dirty();
  if(sameLiveNote(confirmed,latest)){store();emit('saved');return true;}
  const sending=latest;
  const task=Promise.resolve().then(()=>write(sending)).then(()=>{confirmed=sending;return true;},()=>false);
  flight=task;
  store();emit('saving');
  const ok=await task;
  if(flight===task)flight=null;
  store();emit(!ok?'error':dirty()?'pending':'saved');
  if(!ok){cancel();return false;}
  if(drain&&dirty()&&!disposed)return flush(true);
  if(dirty()&&!timer)schedule();
  return !dirty();
 }
 function dispose(){disposed=true;cancel();}
 store();emit(dirty()?'pending':'saved');
 if(dirty())schedule();
 return {update,flush,dirty,dispose};
}
export type LiveNoteSaver=ReturnType<typeof createLiveNoteSaver>;

// Scoped guards let Finish lesson and the existing leave flow await the same saver.
const guards=new WeakMap<Element,()=>Promise<boolean>>();
export function registerLiveNoteGuard(element:Element,flush:()=>Promise<boolean>){guards.set(element,flush);return()=>{guards.delete(element);};}
export async function flushLiveNotes(root:ParentNode|null=document){
 if(!root)return true;
 const elements=[...(root instanceof Element&&root.matches('[data-live-note-guard]')?[root]:[]),...Array.from(root.querySelectorAll('[data-live-note-guard]'))];
 for(const el of elements){const flush=guards.get(el);if(flush&&!await flush())return false;}
 return true;
}
