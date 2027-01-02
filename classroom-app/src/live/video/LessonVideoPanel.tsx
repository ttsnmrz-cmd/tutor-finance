import {rememberBackground,restoreBackground} from './backgroundStore';
import {useEffect,useId,useRef,useState,type ReactNode,type ButtonHTMLAttributes} from 'react';
import {applyVideoBackground,callSnapshot,dailyCallOptions,getDaily,initialCallOptions,mediaTrack,microphoneSettings,type VideoBackground,type VideoClient,type VideoSnapshot} from './dailyVideo';
import {t,useLanguage} from '../../i18n';
import './lesson-video.css';
import snailHeadphones from './snail-headphones.svg';
import snailHeadphonesDark from './snail-headphones-dark.svg';

export function LessonVideoPlaceholder(){
 useLanguage();
 return <div className="pp149-video-placeholder" role="img" aria-label={t('video.title')}><img className="pp149-snail-light" src={snailHeadphones} alt=""/><img className="pp149-snail-dark" src={snailHeadphonesDark} alt=""/></div>;
}

function Level({stream,label}:{stream:MediaStream;label:string}){
 const ref=useRef<HTMLMeterElement>(null);
 useEffect(()=>{
  const ctx=new AudioContext(),meter=ctx.createAnalyser();
  ctx.createMediaStreamSource(stream).connect(meter);
  const bytes=new Uint8Array(meter.fftSize);
  const id=setInterval(()=>{
   meter.getByteTimeDomainData(bytes);
   if(ref.current)ref.current.value=Math.max(...bytes.map(x=>Math.abs(x-128)))/128;
  },100);
  return()=>{clearInterval(id);void ctx.close();};
 },[stream]);
 return <meter ref={ref} aria-label={label}/>;
}
const paths={
 mic:'M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3z M5 11a7 7 0 0 0 14 0 M12 18v4 M9 22h6',
 cam:'M3 6h12v12H3z M15 10l5-3v10l-5-3',
 eye:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
 size:'M14 4h6v6 M20 4l-6 6 M10 20H4v-6 M4 20l6-6',
 leave:'M3 14c4-5 14-5 18 0l-2 4-5-1v-3h-4v3l-5 1z',
 check:'M2 5h14v11H2z M16 9l5-3v9l-5-3 M7 11l2 2 4-5 M6 20h6 M9 16v4',
 settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M10 2h4l.7 3 2 .9 2.7-1.6 2 3.4-2.1 2.3v2l2.1 2.3-2 3.4-2.7-1.6-2 .9-.7 3h-4l-.7-3-2-.9-2.7 1.6-2-3.4 2.1-2.3v-2L2.6 7.7l2-3.4 2.7 1.6 2-.9z',
 join:'M21 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 3.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L7.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
 person:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 22a8 8 0 0 1 16 0',
};
function Icon({kind,off=false}:{kind:keyof typeof paths;off?:boolean}){
 return <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]}/>{off&&<path d="M3 3l18 18"/>}</svg>;
}
function VideoTooltipButton({children,'aria-label':label,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{children:ReactNode;'aria-label':string}){
 return <button {...props} aria-label={label} data-pp-control-tooltip={label}>{children}</button>;
}
function Track({track,video}:{track?:MediaStreamTrack;video?:boolean}){
 const ref=useRef<HTMLMediaElement|null>(null);
 useEffect(()=>{
  const el=ref.current;if(!el)return;
  el.srcObject=track?new MediaStream([track]):null;
  if(track)void el.play().catch(()=>{});
  return()=>{el.srcObject=null;};
 },[track]);
 return video?<video ref={el=>{ref.current=el}} autoPlay muted playsInline hidden={!track}/>:<audio ref={el=>{ref.current=el}} autoPlay/>;
}
// Keep the local image available when an SDK worker takes ownership of its input.
function processorInput(value:VideoBackground):VideoBackground{
 return value.type==='background-image'?{type:value.type,config:{source:value.config.source.slice(0)}}:value;
}

function BackgroundPicker({current,desktop,busy,camera,onApply,onError}:{
 current:VideoBackground;desktop:boolean;busy:boolean;camera?:MediaStreamTrack;
 onApply:(value:VideoBackground)=>Promise<void>;onError:(error:boolean)=>void;
}){
 const [draft,setDraft]=useState(current);
 const [reading,setReading]=useState(false);
 const [image,setImage]=useState('');
 const fileRef=useRef<HTMLInputElement>(null);
 const pending=draft!==current;
 const locked=busy||reading;
 useEffect(()=>{
  if(draft.type!=='background-image')return;
  const url=URL.createObjectURL(new Blob([draft.config.source]));
  setImage(url);
  return()=>URL.revokeObjectURL(url);
 },[draft]);
 function select(value:VideoBackground){
  onError(false);
  setDraft(value.type===current.type&&value.type!=='background-image'?current:value);
 }
 async function pick(file?:File){
  if(!file)return;
  if(!['image/jpeg','image/png'].includes(file.type)||file.size>5*1024*1024){onError(true);return;}
  setReading(true);
  try{
   const source=await file.arrayBuffer();
   const decoded=await createImageBitmap(file);
   decoded.close();
   if(fileRef.current)select({type:'background-image',config:{source}});
  }catch{if(fileRef.current)onError(true);}
  finally{setReading(false);}
 }
 return <>
  <strong>{t('video.background')}</strong>
  {draft.type==='background-image'&&image?
   <img className="pp149-bg-preview" src={image} alt={t('builder.preview')}/>:
   draft.type==='background-blur'?
   <div className="pp149-bg-preview pp149-blur-sample">
    {camera?<Track track={camera} video/>:<LessonVideoPlaceholder/>}
    <span>{t('video.blurExample')}</span>
   </div>:camera&&current.type==='none'?<div className="pp149-bg-preview"><Track track={camera} video/></div>:null}
  <button type="button" aria-pressed={draft.type==='none'} disabled={locked} onClick={()=>select({type:'none'})}>{t('video.backgroundNone')}</button>
  <button type="button" aria-pressed={draft.type==='background-blur'} disabled={!desktop||locked} onClick={()=>select({type:'background-blur',config:{strength:0.6}})}>{t('video.backgroundBlur')}</button>
  <button type="button" aria-pressed={draft.type==='background-image'} disabled={!desktop||locked} onClick={()=>fileRef.current?.click()}>{t('video.backgroundImage')}</button>
  <input ref={fileRef} type="file" accept="image/jpeg,image/png" hidden onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void pick(file);}}/>
  {pending&&<div className="pp149-bg-actions">
   <button type="button" disabled={locked} onClick={()=>select(current)}>{t('common.cancel')}</button>
   <button type="button" disabled={locked} onClick={()=>void onApply(draft)}>{t('common.apply')}</button>
  </div>}
 </>;
}

const empty={mic:false,camera:false,connected:false};
export function LessonVideoPanel({accountId,admit,ownName,peerName,displayOwnName,finished=false,demo=false,role}:{accountId?:string;admit?:()=>Promise<{url:string;token:string}>;ownName:string;peerName:string;displayOwnName?:string;finished?:boolean;demo?:boolean;role:'teacher'|'student'}){
 useLanguage();
 const l={video:t('video.title'),join:t('video.join'),joining:t('video.joining'),leave:t('video.leave'),mic:t('video.mic'),cam:t('video.camera'),hide:t('video.hideSelf'),show:t('video.showSelf'),fold:t('video.collapse'),unfold:t('video.expand'),peer:t('video.peer'),self:t('video.self'),failed:t('video.failed'),device:t('video.deviceUnavailable')},client=useRef<VideoClient|null>(null),generation=useRef(0);
 const [snapshot,snapshotTo]=useState<VideoSnapshot>(empty),[busy,busyTo]=useState(false),[error,errorTo]=useState<'failed'|'device'|null>(null);
 const [selfHidden,hideSelf]=useState(true),[folded,fold]=useState(false);
 const [settingsOpen,setSettingsOpen]=useState(false),[background,setBackground]=useState<VideoBackground>({type:'none'}),[backgroundBusy,setBackgroundBusy]=useState(false),[backgroundError,setBackgroundError]=useState(false);
 const panelRef=useRef<HTMLElement>(null),settingsId=useId();
 const backgroundRef=useRef(background),appliedBackground=useRef<VideoBackground['type']>('none');backgroundRef.current=background;
 const desktop=typeof navigator!=='undefined'&&!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)&&!(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const preferenceKey=accountId?role+':'+accountId:'';
 const [restored,setRestored]=useState(''),[saveFailed,setSaveFailed]=useState(false);
 const loading=restored!==preferenceKey;
 useEffect(()=>{
  let disposed=false;
  if(preferenceKey&&desktop)void restoreBackground(preferenceKey).then(value=>{
   if(!disposed){setBackground(value);setRestored(preferenceKey);}
  });
  else setRestored(preferenceKey);
  return()=>{disposed=true;};
 },[preferenceKey,desktop]);
 useEffect(()=>{
  if(!settingsOpen)return;
  const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!panelRef.current?.contains(e.target))setSettingsOpen(false);};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setSettingsOpen(false);};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
 },[settingsOpen]);
 function closeSettings(){
  const trigger=panelRef.current?.querySelector<HTMLButtonElement>('button[aria-controls="'+settingsId+'"]');
  setSettingsOpen(false);
  trigger?.focus({preventScroll:true});
 }
 async function chooseBackground(next:VideoBackground){
  if(backgroundBusy)return;
  const call=client.current,job=generation.current;
  setBackgroundError(false);setBackgroundBusy(true);
  try{
   if(call&&snapshot.connected&&snapshot.camera){await applyVideoBackground(call,processorInput(next));if(client.current===call)appliedBackground.current=next.type;}
   if(job!==generation.current)return;
   setSaveFailed(false);
   setBackground(next);
   if(preferenceKey){
    try{await rememberBackground(preferenceKey,next);}
    catch{setSaveFailed(true);return;}
   }
   if(job===generation.current)closeSettings();
  }catch{
   if(job===generation.current){
    setBackgroundError(true);
    // Never leave an unexpectedly unprocessed camera transmitting.
    if(call&&client.current===call){try{await call.setLocalVideo(false);snapshotTo(callSnapshot(call,true));}catch{/* existing camera error handling remains available */}}
   }
  }finally{if(job===generation.current)setBackgroundBusy(false);}
 }
 const local=useRef<MediaStream|null>(null);
 const [preview,setPreview]=useState<MediaStream|null>(null);
 const check=t('video.checkDevices'),stop=t('video.stopCheck'),level=t('video.microphoneLevel');
 function release(){
  local.current?.getTracks().forEach(t=>t.stop());local.current=null;
 }
 async function checkDevices(){
  if(preview){disconnect();return;}
  const job=++generation.current;busyTo(true);errorTo(null);
  try{
   const stream=await navigator.mediaDevices.getUserMedia({video:true,audio:microphoneSettings});
   if(job!==generation.current){stream.getTracks().forEach(t=>t.stop());return;}
   local.current=stream;setPreview(stream);
  }catch{if(job===generation.current)errorTo('device');}
  finally{if(job===generation.current)busyTo(false);}
 }
 function close(current:VideoClient){void current.destroy().catch(()=>{});}
 function disconnect(){
  generation.current++;release();setPreview(null);
  const current=client.current;client.current=null;
  if(current)close(current);
  snapshotTo(empty);busyTo(false);errorTo(null);fold(false);setBackgroundBusy(false);setSettingsOpen(false);
 }
 useEffect(()=>{
  if(finished)disconnect();
  window.addEventListener("pagehide",disconnect);
  return()=>{window.removeEventListener("pagehide",disconnect);generation.current++;release();const current=client.current;client.current=null;if(current)close(current);};
 },[finished]);
 async function connect(){
  if(!admit||busy||client.current||finished)return;
  const job=++generation.current;busyTo(true);errorTo(null);
  try{
   release();setPreview(null);
   const {url:room,token}=await admit();
   if(job!==generation.current||!token)return;
   const factory=await getDaily();if(job!==generation.current)return;
   const call=factory.createCallObject(dailyCallOptions);client.current=call;appliedBackground.current='none';
   const current=()=>client.current===call&&job===generation.current;
   let joined=false;
   const sync=()=>{if(current())snapshotTo(callSnapshot(call,joined));};
   for(const event of ['participant-joined','participant-updated','participant-left','track-started','track-stopped'])call.on(event,sync);
   call.on('joined-meeting',()=>{joined=true;sync();});
   call.on('left-meeting',()=>{if(current())disconnect();});
   call.on('camera-error',()=>{if(current())errorTo('device');});
   call.on('error',()=>{if(current())errorTo('failed');});
   call.on('nonfatal-error',event=>{if(current()&&event?.type==='video-processor-error'){setBackgroundError(true);setSettingsOpen(true);sync();}});
   await call.join(initialCallOptions(room,role==='teacher'?'Teacher':'Student',token));
   joined=true;sync();
  }catch{if(job===generation.current){disconnect();errorTo('failed');}}
  finally{if(job===generation.current)busyTo(false);}
 }
 async function toggle(kind:'mic'|'cam'){
  if(demo){snapshotTo(old=>({...old,[kind==='mic'?'mic':'camera']:kind==='mic'?!old.mic:!old.camera}));return;}
  const call=client.current;if(!call||!snapshot.connected)return;
  try{if(kind==='mic')await call.setLocalAudio(!snapshot.mic);else {
   if(!snapshot.camera&&(backgroundRef.current.type!=='none'||appliedBackground.current!=='none')){
    try{await applyVideoBackground(call,processorInput(backgroundRef.current));appliedBackground.current=backgroundRef.current.type;setBackgroundError(false);}catch{setBackgroundError(true);setSettingsOpen(true);return;}
    if(client.current!==call)return;
   }
   if(client.current===call)await call.setLocalVideo(!snapshot.camera);
  }
   if(client.current===call)snapshotTo(callSnapshot(call,true));
  }catch{errorTo('device');}
 }
 if(finished)return null;
 const active=demo||snapshot.connected,collapsed=active&&folded;
 const participantName=peerName||l.peer;
 return <section ref={panelRef} className="pp149-panel" aria-label={l.video} data-video-role={role} data-video-idle={!active||undefined} data-collapsed={collapsed||undefined}>
  <Track track={mediaTrack(snapshot.remote,'audio')}/>
  {!active&&!preview&&<LessonVideoPlaceholder/>}
  {!active&&preview&&<div className="pp149-tile"><Track track={preview.getVideoTracks()[0]} video/><small><Level stream={preview} label={level}/></small></div>}
  {!active?<div className="pp149-check">
   <VideoTooltipButton type="button" className="pp149-join" aria-label={preview?stop:check} aria-pressed={!!preview} disabled={busy} onClick={()=>void checkDevices()}><Icon kind="check" off={!!preview}/></VideoTooltipButton>
   <VideoTooltipButton type="button" className="pp149-join" aria-label={t('video.settings')} aria-expanded={settingsOpen} aria-controls={settingsOpen?settingsId:undefined} disabled={busy} onClick={()=>setSettingsOpen(v=>!v)}><Icon kind="settings"/></VideoTooltipButton>
   {admit&&<VideoTooltipButton type="button" className="pp149-join pp149-join-action" aria-label={busy?l.joining:l.join} disabled={busy} onClick={()=>void connect()}><Icon kind="join"/></VideoTooltipButton>}</div>:
   collapsed?<button type="button" className="pp149-join" aria-expanded="false" onClick={()=>fold(false)}><Icon kind="size"/>{l.unfold}</button>:
   <><div className="pp149-tiles">
    <div className="pp149-tile"><Track track={mediaTrack(snapshot.remote,'video')} video/><span>{participantName.slice(0,1)}</span><small>{participantName}</small></div>
    {!selfHidden&&<div className="pp149-tile pp149-self"><Track track={mediaTrack(snapshot.self,'video')} video/><span>{(displayOwnName||l.self).slice(0,1)}</span><small>{displayOwnName||l.self}</small></div>}
   </div><div className="pp149-tools">
    <VideoTooltipButton type="button" aria-label={l.mic} aria-pressed={snapshot.mic} onClick={()=>void toggle('mic')}><Icon kind="mic" off={!snapshot.mic}/></VideoTooltipButton>
    <VideoTooltipButton type="button" aria-label={l.cam} disabled={backgroundBusy||loading} aria-pressed={snapshot.camera} onClick={()=>void toggle('cam')}><Icon kind="cam" off={!snapshot.camera}/></VideoTooltipButton>
    {role==='student'&&<VideoTooltipButton type="button" className="pp149-self-toggle" aria-label={selfHidden?l.show:l.hide} onClick={()=>hideSelf(v=>!v)}><Icon kind="eye" off={selfHidden}/></VideoTooltipButton>}
    <VideoTooltipButton type="button" aria-label={t('video.settings')} aria-expanded={settingsOpen} aria-controls={settingsOpen?settingsId:undefined} onClick={()=>setSettingsOpen(v=>!v)}><Icon kind="settings"/></VideoTooltipButton>
    {!demo&&<VideoTooltipButton type="button" className="pp149-leave" aria-label={l.leave} onClick={disconnect}><Icon kind="leave"/></VideoTooltipButton>}
   </div></>}
  {settingsOpen&&<div id={settingsId} className="pp149-settings" role="group" aria-label={t('video.settings')}>
   {active&&<div className="pp149-view-actions">
    {role==='teacher'&&<button type="button" className="pp149-eye" onClick={()=>{hideSelf(v=>!v);closeSettings();}}><Icon kind="eye" off={!selfHidden}/>{selfHidden?l.show:l.hide}</button>}
    <button type="button" onClick={()=>{fold(true);setSettingsOpen(false);}}><Icon kind="size"/>{l.fold}</button>
   </div>}
   {!loading&&<BackgroundPicker current={background} desktop={desktop} busy={backgroundBusy}
    camera={snapshot.camera?mediaTrack(snapshot.self,'video'):preview?.getVideoTracks()[0]}
    onError={setBackgroundError} onApply={chooseBackground}/>}
   {!desktop?<small>{t('video.backgroundDesktop')}</small>:!snapshot.camera?<small>{t('video.backgroundOnCamera')}</small>:null}
   {saveFailed&&<small role="status">{t('video.backgroundUnsaved')}</small>}
   {backgroundError&&<small role="alert">{t('video.backgroundFailed')}</small>}
  </div>}
  {error&&<span className="pp149-error" role="status">{l[error]}</span>}
 </section>;
}
