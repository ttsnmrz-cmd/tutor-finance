import {isPlan} from '../planning/model.ts';
import type {Plan} from '../planning/model';
import type {PlanRow} from '../planning/api';
import type {StudioRepository,LibraryPlan,MaterialsRepository} from '../materials/repository';
import {loadMaterialRow} from '../materials/repository.ts';

// JSONB may reorder object keys; compare content rather than serialization order.
function canonical(value:unknown):unknown{if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));return value;}
function sameBody(a:Plan,b:Plan){return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));}
export type DraftState={body:Plan;revision:number;status:'saved'|'pending'|'saving'|'error';error:string;savedAt:string;recovered:boolean;conflict:boolean};
type Recovery={schema:1;id:string;baseRevision:number;body:Plan;at:string;importPending?:boolean;folder?:string|null};
// Only revision-zero imports have no server copy yet. Account-scoped recovery
// lets a reload resume one such lesson without creating a row in the library.
export function recoverNewImport(repository:StudioRepository,id:string,user:string,storage:Storage=localStorage):LibraryPlan|null{
 try{
  const raw=storage.getItem(repository.recoveryKey+':builder:'+id);
  if(!raw)return null;
  const r=JSON.parse(raw) as Recovery;
  if(r.schema!==1||r.id!==id||r.baseRevision!==0||!r.importPending||!isPlan(r.body))return null;
  return {id,teacher_id:user,body:r.body,section_id:r.folder??null,revision:0,updated_at:r.at};
 }catch{return null;}
}
/** One writer queue per open draft; no network dependency. */
export class DraftController{
 readonly recoveryKey:string;
 private state:DraftState;
 private savedRow:PlanRow;
 private listeners=new Set<()=>void>();
 private sequence=0;private savedSequence=0;private timer:ReturnType<typeof setTimeout>|undefined;
 private flight:Promise<boolean>|null=null;private recoverySafe=true;
 readonly row:PlanRow&{section_id?:string|null};
 private repository:StudioRepository&Partial<Pick<MaterialsRepository,'createDraft'>>;
 private storage:Storage;
 private importPending=false;
 constructor(row:DraftController['row'],repository:StudioRepository&Partial<Pick<MaterialsRepository,'createDraft'>>,storage:Storage=localStorage,_delay=600,recoverySuffix=''){
  this.row=row;this.repository=repository;this.storage=storage;
  this.recoveryKey=repository.recoveryKey+':builder:'+row.id+recoverySuffix;
  this.savedRow=structuredClone(row);
  this.state={body:structuredClone(row.body),revision:row.revision,status:'saved',error:'',savedAt:row.updated_at,recovered:false,conflict:false};
  if(row.revision===0){
   this.sequence=1;this.importPending=true;this.state.status='pending';
   return;
  }
  try{const raw=this.storage.getItem(this.recoveryKey);if(raw){const r=JSON.parse(raw) as Recovery;if(r.schema!==1||r.id!==row.id||!isPlan(r.body))throw Error('Invalid recovery copy.');
   if(!sameBody(r.body,row.body)){this.importPending=!!r.importPending;this.state.body=r.body;this.state.revision=r.baseRevision;this.sequence=1;this.state.recovered=true;
    if(r.baseRevision!==row.revision){this.state.status='error';this.state.conflict=true;this.state.error='The saved revision has changed. Your recovery copy is kept.';}
    else this.state.status='pending';
   }else{this.storage.removeItem(this.recoveryKey);}
  }}catch{this.state.status='error';this.state.error='Recovery could not be read. The saved draft is unchanged.';}
 }
 snapshot=()=>this.state;
 subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
 private notify(patch:Partial<DraftState>={}){this.state={...this.state,...patch};for(const l of this.listeners)l();}
 private recover(){try{const r:Recovery={schema:1,id:this.row.id,baseRevision:this.state.revision,body:this.state.body,importPending:this.importPending,folder:this.row.section_id,at:new Date().toISOString()};this.storage.setItem(this.recoveryKey,JSON.stringify(r));this.recoverySafe=true;return true;}catch{this.recoverySafe=false;return false;}}
 update(body:Plan){this.sequence++;this.state={...this.state,body:structuredClone(body)};const safe=this.recover();this.notify({status:this.state.conflict?'error':'pending',error:this.state.conflict?this.state.error:safe?'':'Recovery storage is unavailable. Keep this page open.'});
  clearTimeout(this.timer);
 }
 get isNew(){return this.savedRow.revision===0;}
 get savedBody(){return this.isNew?undefined:this.savedRow.body;}
 get awaitingImportSave(){return this.importPending;}
 importLesson(body:Plan){
  if(this.flight||this.state.status==='saving'||this.state.conflict)throw Error(this.state.error||'Could not save material');
  this.importPending=true;
  this.update(body);
 }
 // Escape restores the original title through the normal recovery path.
 // Clear pending state only if there are no other edits or pending writes.
 reconcileTitleCancel=()=>{
  if(this.flight||this.importPending||this.state.status!=='pending'||this.state.error||
     !sameBody(this.state.body,this.savedRow.body))return;
  try{this.storage.removeItem(this.recoveryKey);}catch{return;}
  this.savedSequence=this.sequence;
  this.notify({status:'saved',recovered:false});
 };
 get dirty(){return this.sequence!==this.savedSequence;}
 get hasRecovery(){return this.recoverySafe;}
 checkpoint=()=>{if(this.dirty)this.recover();};
 async flush():Promise<boolean>{
  clearTimeout(this.timer);
  if(this.flight)return this.flight;
  if(this.state.conflict)return false;
  if(!this.dirty)return this.state.status!=='error';
  this.flight=this.drain();try{return await this.flight;}finally{this.flight=null;}
 }
 private async drain(){
  try{
   while(this.dirty){
    if(!this.state.body.title.trim())throw Error('Enter a material title before saving.');
    const sequence=this.sequence,body=structuredClone(this.state.body),revision=this.state.revision;
    this.notify({status:'saving',error:''});
    let saved:PlanRow;
    try{
     if(this.isNew){
      if(!this.repository.createDraft)throw Error('Could not save material');
      const created=await this.repository.createDraft(body.title,this.row.section_id??null,body,this.row.id);
      // createDraft returns an existing row on retry after an interrupted request.
      // Never mark different content from a concurrent save as our own.
      if(created.id!==this.row.id||!sameBody(created.body,body))throw Error('The saved revision has changed. Your recovery copy is kept.');
      saved=created;
     }else saved=await this.repository.savePlan(this.row.id,body,revision);
    }
    catch(error){const current=await loadMaterialRow(this.repository,this.row.id);if(!current||current.revision<=revision||!sameBody(current.body,body))throw error;saved=current;}
    this.importPending=false;this.savedRow=structuredClone(saved);this.savedSequence=sequence;this.notify({revision:saved.revision,savedAt:saved.updated_at});
    // New typing during a save is rebased to the returned revision, never overwritten.
    if(this.dirty)this.recover();
    else{try{this.storage.removeItem(this.recoveryKey);}catch{}this.recoverySafe=true;}
   }
   this.notify({status:'saved',error:'',recovered:false});return true;
  }catch(e){let conflict=false;try{const current=await loadMaterialRow(this.repository,this.row.id);conflict=current?current.revision!==this.state.revision:!this.isNew;}catch{}
   this.recover();this.notify({status:'error',error:conflict?'The saved revision has changed. Your recovery copy is kept.':(e as Error).message,conflict});return false;
  }
 }
 async refreshExternal(){
  if(this.flight||this.isNew)return;
  try{const r=await loadMaterialRow(this.repository,this.row.id);if(!r)throw Error('The saved draft is no longer available.');
   if(this.flight)return;
   this.savedRow=structuredClone(r);
   if(r.revision!==this.state.revision){if(sameBody(r.body,this.state.body)){this.importPending=false;this.savedSequence=this.sequence;try{this.storage.removeItem(this.recoveryKey);}catch{}this.notify({revision:r.revision,savedAt:r.updated_at,status:'saved',error:'',conflict:false,recovered:false});return;}if(this.dirty){this.recover();this.notify({status:'error',error:'The saved revision has changed. Your recovery copy is kept.',conflict:true});}
    else this.notify({body:structuredClone(r.body),revision:r.revision,savedAt:r.updated_at,status:'saved'});}
  }catch(e){this.notify({status:'error',error:(e as Error).message});}
 }
 async reloadSaved(){
  const r=await loadMaterialRow(this.repository,this.row.id);if(!r)throw Error('The saved draft is no longer available.');
  // Keep the user's explicit discarded/replaced recovery as an exportable local archive.
  if(this.dirty){this.storage.setItem(this.recoveryKey+':previous:'+crypto.randomUUID(),JSON.stringify({body:this.state.body,baseRevision:this.state.revision}));}
  clearTimeout(this.timer);this.importPending=false;this.sequence=0;this.savedSequence=0;this.storage.removeItem(this.recoveryKey);this.savedRow=structuredClone(r);
  this.notify({body:structuredClone(r.body),revision:r.revision,savedAt:r.updated_at,status:'saved',error:'',conflict:false,recovered:false});
 }
 async waitForSave(){if(this.flight)await this.flight;}
 // Explicit discard never writes to the server or rolls back a successful save.
 async discardUnsaved(){
  await this.waitForSave();
  clearTimeout(this.timer);
  this.storage.removeItem(this.recoveryKey);
  const saved=this.savedRow;
  this.importPending=false;this.sequence=0;this.savedSequence=0;this.recoverySafe=true;
  this.notify({body:structuredClone(saved.body),revision:saved.revision,savedAt:saved.updated_at,status:'saved',error:'',recovered:false,conflict:false});
 }
 acceptCommitted(saved:PlanRow){
  this.importPending=false;this.savedRow=structuredClone(saved);this.savedSequence=this.sequence;this.recoverySafe=true;
  try{this.storage.removeItem(this.recoveryKey);}catch{}
  this.notify({body:structuredClone(saved.body),revision:saved.revision,savedAt:saved.updated_at,status:'saved',error:'',recovered:false,conflict:false});
 }
 dispose(){clearTimeout(this.timer);this.checkpoint();this.listeners.clear();}
}
