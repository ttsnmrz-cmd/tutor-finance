import type {ProgressJournal} from './durableProgressJournal';

export type LiveNote={plain:string;html:string};
type NotesStatus='Loading…'|'Saved'|'Saving…'|'Could not load'|'Could not save'|'Recovery needed';
type Draft={base:LiveNote;note:LiveNote};
const same=(a:LiveNote,b:LiveNote)=>a.plain===b.plain&&a.html===b.html;
const isNote=(x:unknown):x is LiveNote=>!!x&&typeof x==='object'&&typeof (x as LiveNote).plain==='string'&&typeof (x as LiveNote).html==='string';
function parseDraft(value:string|null):Draft|null{
 try{const x=JSON.parse(value||'null');return isNote(x?.base)&&isNote(x?.note)?x:null;}catch{return null;}
}

// A queue for teacher notes independent of answer revisions. Persist each unconfirmed edit
// before sending it. Never replay a draft over a different server version after reopening.
// The production notes RPC still needs a server-side compare-and-set contract for multi-tab writes.
export function createLiveNotesSync({
 key,read,write,journal,onStatus,onNote,readOnly=false
}:{
 key:string;read:()=>Promise<LiveNote>;write:(note:LiveNote)=>Promise<void>;
 journal?:ProgressJournal;onStatus:(status:NotesStatus)=>void;onNote:(note:LiveNote)=>void;readOnly?:boolean
}){
 let base:LiveNote|null=null,pending:LiveNote|null=null,running:Promise<boolean>|null=null,loading:Promise<boolean>|null=null,blocked=false,disposed=false;
 function status(value:NotesStatus){if(!disposed)onStatus(value);}
 function publish(note:LiveNote){if(!disposed)onNote(note);}
 function persist(){
  try{
   if(base&&pending)journal?.setItem(key,JSON.stringify({base,note:pending}));
   else journal?.removeItem(key);
  }catch{/* Keep the in-memory copy and guard navigation if browser storage is unavailable. */}
 }
 function records():unknown[]{
  const out:unknown[]=[];
  try{for(const value of journal?.getDrafts?.(key)??[journal?.getItem(key)].filter((v):v is string=>typeof v==='string'))try{out.push(JSON.parse(value));}catch{/* Preserve other records. */}}catch{}
  if(base&&pending){const draft={base,note:pending};if(!out.some(x=>JSON.stringify(x)===JSON.stringify(draft)))out.push(draft);}
  return out;
 }
 async function drain():Promise<boolean>{
  if(disposed||readOnly||blocked||!base)return false;
  while(pending){
   const next=pending;
   status('Saving…');
   try{
    await write(next);
    base=next;
    if(pending===next)pending=null;
    persist();
   }catch{status('Could not save');return false;}
   if(disposed)return false;
  }
  status('Saved');
  return true;
 }
 function flush(){
  if(!running)running=drain().finally(()=>{running=null;});
  return running;
 }
 async function hydrate():Promise<boolean>{
  status('Loading…');
  let remote:LiveNote;
  try{remote=await read();}catch{status('Could not load');return false;}
  if(disposed)return false;
  base=remote;
  publish(remote);
  let raw:string|null=null;
  try{raw=journal?.getItem(key)??null;}catch{}
  // Historical sessions never replay or erase local drafts.
  if(readOnly){blocked=!!raw;status(blocked?'Recovery needed':'Saved');return true;}
  if(raw){
   const draft=parseDraft(raw);
   if(!draft||(!same(draft.base,remote)&&!same(draft.note,remote))){
    blocked=true;status('Recovery needed');return false;
   }
   if(same(draft.note,remote)){persist();status('Saved');return true;}
   pending=draft.note;
   publish(pending);
   persist();
   return flush();
  }
  status('Saved');
  return true;
 }
 return {
  load(){if(!loading)loading=hydrate().finally(()=>{loading=null;});return loading;},
  enqueue(note:LiveNote){
   if(disposed||readOnly||blocked||!base)return false;
   pending=note;publish(note);persist();void flush();return true;
  },
  async retry(){
   if(readOnly||blocked||disposed)return false;
   if(loading)await loading;
   if(!base)return false;
   return flush();
  },
  async finish(){
   if(loading)await loading;
   if(!base||blocked||readOnly||disposed)return false;
   if(running)await running;
   if(pending)await flush();
   return !disposed&&!blocked&&!pending&&base!==null;
  },
  hasPending:()=>!!pending||blocked||!!running,
  exportDrafts:records,
  dispose(){disposed=true;}
 };
}
