import {DiagnosticDropdown} from './DiagnosticDropdown';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Player} from '../builder/MediaExercise';
import {uploadMedia} from '../builder/mediaStorage';
import {studentDiagnosticAudioUrl,teacherClassroomAssetUrl} from '../builder/signedAssetRequests';
import {t} from '../i18n';
import {supabase} from '../supabase';
import {diagnosticTeacher} from './teacherApi';
import type {AudioFile,AudioIndex} from './audioIndex';

type Source = Awaited<ReturnType<typeof teacherClassroomAssetUrl>>;

function Recording({resolve}:{resolve:()=>Promise<Source>}) {
  const [source,setSource]=useState<Source>();
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const host=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    let active=true;
    setFailed(false);
    setSource(undefined);
    void resolve().then(value=>{if(active)setSource(value);},()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[resolve,retry]);
  useLayoutEffect(()=>{
    const player=host.current?.querySelector('audio');
    return ()=>{player?.pause();};
  },[source]);
  return <div ref={host} className="pp-diagnostic-audio">
    {failed?<span role="alert">{t('media.accessError')} <button type="button" onClick={()=>setRetry(n=>n+1)}>{t('common.retry')}</button></span>
      :source?<Player kind="audio" source={source} label={t('media.audio')} renew={resolve} noDownload/>
      :<span role="status">{t('media.loading')}</span>}
  </div>;
}

export function StudentRecording({client,token,attemptId,exerciseId}:{
  client:SupabaseClient;token:string;attemptId:string;exerciseId:string;
}) {
  const resolve=useCallback(()=>studentDiagnosticAudioUrl(client,token,attemptId,exerciseId),[client,token,attemptId,exerciseId]);
  return <Recording resolve={resolve}/>;
}

export function TeacherRecording({path}:{path:string}){
  const resolve=useCallback(()=>teacherClassroomAssetUrl('classroom-media',path),[path]);
  return <Recording key={path} resolve={resolve}/>;
}

export function AudioAttachment({exerciseId,audio,onChange,onUploading}:{
  exerciseId:string;audio?:AudioIndex;onChange:(value:AudioIndex)=>void;onUploading:(value:boolean)=>void;
}) {
  const file=audio && Object.hasOwn(audio,exerciseId)?audio[exerciseId]:undefined;
  const [open,setOpen]=useState(false);
  const [available,setAvailable]=useState<AudioFile[]>();
  const [listFailed,setListFailed]=useState(false);
  const [uploadFailed,setUploadFailed]=useState(false);
  const [uploading,setUploading]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    let active=true;
    setListFailed(false);
    setAvailable(undefined);
    void diagnosticTeacher<AudioFile[]>(supabase,'audio_list').then(files=>{
      if(active)setAvailable(files);
    },()=>{if(active)setListFailed(true);});
    return ()=>{active=false;};
  },[open]);
  function close(){
    setOpen(false);
    setUploadFailed(false);
    toggle.current?.focus();
  }
  function change(next?:AudioFile){
    const changed={...audio};
    if(next)changed[exerciseId]=next;
    else delete changed[exerciseId];
    onChange(changed);
    close();
  }
  async function upload(selected:File){
    setUploadFailed(false);
    setUploading(true);
    onUploading(true);
    try {
      if(!selected.type.startsWith('audio/'))throw Error();
      const entry=await uploadMedia(selected);
      if(!entry.storagePath)throw Error();
      change({path:entry.storagePath,name:entry.name});
    } catch {setUploadFailed(true);}
    finally {setUploading(false);onUploading(false);}
  }
  // Also offer new recordings attached elsewhere in the unsaved draft.
  const choices=new Map([...available??[],...Object.values(audio??{})].map(item=>[item.path,item]));
  return <div className="pp-diagnostic-attachment" onKeyDown={e=>{
    if(open && !uploading && e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
  }}>
    {file&&<TeacherRecording path={file.path}/>}
    <div className="pp-diagnostic-actions">
      {file&&<span className="pp-diagnostic-meta" title={file.name}>{file.name}</span>}
      <button ref={toggle} type="button" className={!open&&!file?'pp-diagnostic-add-audio':undefined} aria-expanded={open} onClick={()=>open?close():setOpen(true)}>
        {open?t('common.cancel'):file?t('diagnostic.audio.replace'):t('diagnostic.audio.add')}
      </button>
      {file&&!open&&<button type="button" onClick={()=>change()}>{t('diagnostic.audio.remove')}</button>}
      {open&&<>
        <input hidden ref={input} type="file" accept="audio/*" onChange={event=>{
          const selected=event.currentTarget.files?.[0];
          event.currentTarget.value='';
          if(selected)void upload(selected);
        }}/>
        <button type="button" onClick={()=>input.current?.click()}>{uploading?t('media.uploading'):t('media.uploadFile')}</button>
        <span className="pp-diagnostic-meta">{t('media.audioLimit')}</span>
        {choices.size>0?<DiagnosticDropdown label={t('diagnostic.audio.choose')} value=""
          options={[...choices.values()].map(item=>[item.path,item.name])}
          onChange={path=>{
            const item=choices.get(path);
            if(item)change(item);
          }}/>:!listFailed&&<span role="status">{available?t('diagnostic.audio.empty'):t('common.loading')}</span>}
        {listFailed&&<span role="alert">{t('media.accessError')}</span>}
        {uploadFailed&&<span role="alert">{t('diagnostic.audio.failed')}</span>}
      </>}
    </div>
  </div>;
}
