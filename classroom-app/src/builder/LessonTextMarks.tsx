import {useEffect,useRef,useState} from 'react';
import {mountTextMarker} from '../blocks/pointer-engine.js';
import {guardedClassroomChannel} from '../live/guardedChannel';
import {supabase} from '../supabase';
import {t} from '../i18n';
import {connectLessonMarks,type MarkStatus} from './lessonMarks';

type Props={
 marker:{current:ReturnType<typeof mountTextMarker>|null};
 session?:string;snapshot:string|null;participant:string;token:string|null;
 student:boolean;readOnly:boolean;activity:string;filler:boolean;
};

export function LessonTextMarks({marker,session,snapshot,participant,token,student,readOnly,activity,filler}:Props){
 const [status,setStatus]=useState<MarkStatus>('idle');
 const retry=useRef<()=>void>(()=>{});
 useEffect(()=>{
  const api=mountTextMarker();
  marker.current=api;
  api.setRole(student||readOnly?'student':'teacher');
  setStatus('idle');
  let storage:Storage|null=null;
  try{storage=window.sessionStorage;}catch{/* Storage blocked. */}
  const sync=session&&snapshot?connectLessonMarks(supabase,{session,snapshot,participant,token,student,readOnly},api,storage,setStatus):null;
  retry.current=()=>void sync?.refresh();
  const channel=session&&!readOnly&&(student||!snapshot)?guardedClassroomChannel(session,'pointer-sync',student):null;
  if(sync){
   channel?.on('broadcast',{event:'pointer-sync'},({payload})=>{
    if(payload?.role==='teacher'&&payload.type==='annotations'&&payload.snapshot===snapshot&&Number.isSafeInteger(payload.markRevision))
     void sync.refresh(payload.markRevision);
   }).subscribe(state=>{if(state==='SUBSCRIBED')void sync.refresh();});
  }else if(channel){
   // Legacy live materials have no snapshot history. Keep their in-session sharing.
   const send=(payload:Record<string,unknown>)=>void channel.send({type:'broadcast',event:'pointer-sync',payload});
   api.onChange=change=>{send({type:'annotations',changes:[change]});return true;};
   channel.on('broadcast',{event:'pointer-sync'},({payload})=>{
    if(student&&payload?.role==='teacher'&&payload.type==='annotations'&&Array.isArray(payload.changes))
     api.apply(payload.changes,payload.replace===true);
    if(!student&&payload?.role==='student'&&payload.type==='request-annotations')
     send({type:'annotations',changes:api.values(),replace:true});
   }).subscribe(state=>{if(student&&state==='SUBSCRIBED')send({type:'request-annotations'});});
  }
  return ()=>{sync?.close();channel?.close();api.destroy();marker.current=null;};
 },[marker,session,snapshot,participant,student,readOnly,token]);
 useEffect(()=>{marker.current?.setActivity(activity);},[marker,activity,filler,session,snapshot,participant,student,readOnly,token]);
 if(status==='idle')return null;
 if(status==='saving')return <span role="status" data-snapshot-unsaved="true" style={{position:'fixed',width:1,height:1,overflow:'hidden',clipPath:'inset(50%)'}}>{t('live.marksSaving')}</span>;
 return <div className="mb-mark-sync-notice" role="status" data-snapshot-unsaved={status==='load-error'?undefined:'true'}>
   {status==='load-error'?t('live.marksLoadError'):t('live.marksSaveError')}
   <button type="button" onClick={()=>retry.current()}>{t('common.retry')}</button>
 </div>;
}
