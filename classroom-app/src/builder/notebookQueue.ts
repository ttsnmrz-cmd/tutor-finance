export type NotebookEntry={entry_date:string;content_html:string|null;revision:number};
export type NotebookData={today:string;entries:NotebookEntry[]};
export type NotebookStatus='saved'|'unsaved'|'saving'|'error'|'conflict';

type NotebookApi={read:()=>Promise<NotebookData>;write:(entry:NotebookEntry)=>Promise<number>};
type Pending={html:string|null;version:number};
type Conflict={date:string;remote:NotebookEntry};
export type NotebookDraft={base:NotebookEntry;html:string|null};
type Recovery={read:()=>Promise<NotebookDraft[]>;write:(drafts:NotebookDraft[])=>void};
export const NOTEBOOK_SAVE_DELAY=5000;

export function createNotebookQueue(api:NotebookApi,notify:()=>void,recovery?:Recovery){
 const rows=new Map<string,NotebookEntry>(),pending=new Map<string,Pending>();
 let version=0,status:NotebookStatus='saved',flight:Promise<boolean>|null=null,conflict:Conflict|null=null;
 const update=(next:NotebookStatus)=>{status=next;notify();};
 const blank=(date:string):NotebookEntry=>({entry_date:date,revision:0,content_html:null});
 const checkpoint=()=>{try{recovery?.write([...pending].map(([date,p])=>({base:rows.get(date)||blank(date),html:p.html})));}catch{/* Existing beforeunload guard remains active. */}};
 function snapshot(){
  const entries=new Map(rows);
  for(const [date,change] of pending)entries.set(date,{...(rows.get(date)||blank(date)),content_html:change.html});
  return {status,conflict,entries:[...entries.values()].sort((a,b)=>b.entry_date.localeCompare(a.entry_date))};
 }
 function change(date:string,html:string|null){
  if(!flight&&!pending.has(date)&&(rows.get(date)||blank(date)).content_html===html)return;
  pending.set(date,{html,version:++version});checkpoint();
  if(!flight)update(conflict?'conflict':'unsaved');
  else notify();
 }
 async function drain(){
  if(conflict)return false;
  while(pending.size){
   const [date,change]=pending.entries().next().value!;
   const previous=rows.get(date)||blank(date);
   if(change.html===previous.content_html){pending.delete(date);checkpoint();continue;}
   update('saving');
   let revision:number;
   try{
    revision=await api.write({...previous,content_html:change.html});
   }catch(error){
    if((error as {code?:string})?.code!=='PT409'){update('error');return false;}
    try{
     const data=await api.read();
     const remote=data.entries.find(row=>row.entry_date===date)||blank(date);
     if(remote.content_html!==change.html){conflict={date,remote};update('conflict');return false;}
     revision=remote.revision;
    }catch{update('error');return false;}
   }
   rows.set(date,{entry_date:date,revision,content_html:change.html});
   if(pending.get(date)?.version===change.version)pending.delete(date);
   checkpoint();
  }
  update('saved');return true;
 }
 return {
  snapshot,
  async load(){
   const data=await api.read();rows.clear();for(const row of data.entries)rows.set(row.entry_date,row);
   const drafts=await recovery?.read()??[];
   for(const draft of drafts){
    const date=draft.base.entry_date,remote=rows.get(date)||blank(date);
    if(remote.content_html===draft.html)continue; // already confirmed, including a lost reply
    pending.set(date,{html:draft.html,version:++version});
    rows.set(date,draft.base); // preserve the original CAS revision, not the current server revision
    if(!conflict&&remote.revision!==draft.base.revision)conflict={date,remote};
   }
   checkpoint();update(conflict?'conflict':pending.size?'unsaved':'saved');return data.today;
  },
  change,
  flush(){
   if(!flight)flight=Promise.resolve().then(drain).finally(()=>{flight=null;notify();});
   return flight;
  },
  hasUnsaved:()=>pending.size>0||flight!==null,
  resolve(keepLocal:boolean){
   if(!conflict)return;
   rows.set(conflict.date,conflict.remote);
   if(!keepLocal)pending.delete(conflict.date);
   conflict=null;checkpoint();update(pending.size?'unsaved':'saved');
  },
 };
}
