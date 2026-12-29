import {useRef,useState} from 'react';
import {t} from '../i18n';
import {supabase} from '../supabase';
import {diagnosticTeacher,type SavedDiagnostic} from './teacherApi';
import {DiagnosticExerciseView} from './DiagnosticExerciseView';
import type {Exercise} from './model';
import {Assignment} from './Assignment';
import {ExerciseTopicButton} from './ExerciseTopicButton';
import {assembleDiagnostic} from './assemble';
import type {Row} from './catalogTree';

export function Review({user,rows,change,record,finish}:{user:string;rows:Row[];change:(rows:Row[])=>void;
 record:(saved:SavedDiagnostic)=>void;finish:(success:boolean)=>void}){
 const [title,setTitle]=useState('');
 const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState<SavedDiagnostic>();
 const id=useRef(crypto.randomUUID());
 const [preview,show]=useState<{id:string;exercise?:Exercise;failed?:boolean}>();
 const sources=useRef(new Map<string,Promise<SavedDiagnostic>>());
 function load(key:string){
  const cache=sources.current;
  const existing=cache.get(key);
  if(existing)return existing;
  const request=diagnosticTeacher<SavedDiagnostic>(supabase,'get',{p_id:key}).catch(error=>{cache.delete(key);throw error;});
  cache.set(key,request);
  return request;
 }
 async function view(row:Row){
  if(preview?.id===row.id){show(undefined);return;}
  show({id:row.id});
  const source=await load(row.material).catch(()=>undefined);
  const exercise=source?.package.test.exercises.find(e=>e.id===row.exercise);
  show(old=>old?.id===row.id?{id:row.id,exercise,failed:!exercise}:old);
 }
 async function prepare(){
  if(saved)return saved;
  const selected=[];
  for(const row of rows)selected.push({material:await load(row.material),exercise:row.exercise!});
  let payload;
  try{
   payload=assembleDiagnostic(title,selected,id.current);
  }catch{throw new RangeError();}
  const result=await diagnosticTeacher<SavedDiagnostic>(supabase,'save',{p_id:id.current,p_payload:{revision:0,...payload}});
  setSaved(result);record(result);
  return result;
 }
 function swap(i:number,j:number){
  const next=rows.slice();
  [next[i],next[j]]=[next[j],next[i]];
  change(next);
 }
 return <div className="dc-main">
  <fieldset className="dc-review-selection" disabled={busy||!!saved}>
   <label>{t('diagnostic.title')}<input autoFocus maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label>
   {rows.map((r,i)=><div key={r.id}><div className="dc-line">
    <ExerciseTopicButton className="dc-row" details={r.details} aria-expanded={preview?.id===r.id} onClick={()=>view(r)}><span>{i+1}. {r.title}</span></ExerciseTopicButton>
    <button aria-label={t('diagnostic.catalog.up')} disabled={!i} onClick={()=>swap(i,i-1)}>↑</button>
    <button aria-label={t('structure.moveDown')} disabled={i===rows.length-1} onClick={()=>swap(i,i+1)}>↓</button>
    <button aria-label={t('diagnostic.remove')} onClick={()=>change(rows.filter(row=>row!==r))}>×</button>
   </div>
   {preview?.id===r.id&&<div className="pp-diagnostic-teacher-preview dc-review-preview"><div className="pp-student-tests">
    <small className="dc-review-source">{r.source}</small>
    {preview.exercise?<div className="pp-tests-body" inert><DiagnosticExerciseView exercise={preview.exercise} inert valueFor={()=>''} onChange={()=>{}}/></div>
     :<p className="pp-tests-body">{t(preview.failed?'diagnostic.studentFailed':'common.loading')}</p>}
   </div></div>}
   </div>)}
  </fieldset>
  {saved&&<p>{t('diagnostic.saved')}</p>}
  <Assignment user={user} prepare={prepare} disabled={!title.trim()||!rows.length} onBusy={setBusy} onAssigned={()=>finish(true)}/>
  <div className="dc-tools"><button disabled={busy} onClick={()=>finish(false)}>{t('common.cancel')}</button></div>
 </div>;
}
