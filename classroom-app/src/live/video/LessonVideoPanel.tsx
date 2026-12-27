import {useEffect,useId,useRef,useState,type CSSProperties,type ReactNode,type ButtonHTMLAttributes} from 'react';
import {createPortal} from 'react-dom';
import {applyVideoBackground,callSnapshot,dailyCallOptions,getDaily,initialCallOptions,mediaTrack,microphoneSettings,type VideoBackground,type VideoClient,type VideoSnapshot} from './dailyVideo';
import {t,useLanguage} from '../../i18n';
import './lesson-video.css';
import snailHeadphones from './snail-headphones.svg';

export function LessonVideoPlaceholder(){
 useLanguage();
 return <div className="pp149-video-placeholder" role="img" aria-label={t('video.title')}><img src={snailHeadphones} alt=""/></div>;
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
 const [style,setStyle]=useState<CSSProperties|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const hide=()=>{clearTimeout(timer.current);setStyle(null);};
 const scheduleHide=()=>{clearTimeout(timer.current);timer.current=setTimeout(()=>setStyle(null),120);};
 const show=(button:HTMLButtonElement)=>{
  clearTimeout(timer.current);
  const rect=button.getBoundingClientRect();
  const width=Math.min(220,innerWidth-16);
  setStyle(rect.left>=width+16
   ?{right:innerWidth-rect.left+8,top:Math.max(36,Math.min(innerHeight-36,rect.top+rect.height/2)),transform:'translateY(-50%)'}
   :{left:Math.max(8,Math.min(innerWidth-width-8,rect.right-width)),...(rect.bottom+76<innerHeight?{top:rect.bottom+8}:{bottom:innerHeight-rect.top+8})});
 };
 useEffect(()=>{
  if(!style)return;
  const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')hide();};
  window.addEventListener('keydown',onKey);window.addEventListener('resize',hide);window.addEventListener('scroll',hide,true);
  return()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('resize',hide);window.removeEventListener('scroll',hide,true);};
 },[style]);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 return <><button {...props} aria-label={label} onMouseEnter={e=>show(e.currentTarget)} onMouseLeave={scheduleHide} onFocus={e=>show(e.currentTarget)} onBlur={hide} onClick={e=>{hide();props.onClick?.(e);}}>{children}</button>
 {style&&createPortal(<div role="tooltip" className="mb-mark-tooltip pp149-video-tooltip" style={style} onMouseEnter={()=>clearTimeout(timer.current)} onMouseLeave={hide}>{label}</div>,document.body)}</>;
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
const empty={mic:false,camera:false,connected:false};
// Keep the choice across the waiting → active panel remount, only in this page.
const backgrounds:Record<'teacher'|'student',VideoBackground>={teacher:{type:'none'},student:{type:'none'}};

export function LessonVideoPanel({admit,ownName,peerName,displayOwnName,finished=false,demo=false,role}:{admit?:()=>Promise<{url:string;token:string}>;ownName:string;peerName:string;displayOwnName?:string;finished?:boolean;demo?:boolean;role:'teacher'|'student'}){
 useLanguage();
 const l={video:t('video.title'),join:t('video.join'),joining:t('video.joining'),leave:t('video.leave'),mic:t('video.mic'),cam:t('video.camera'),hide:t('video.hideSelf'),show:t('video.showSelf'),fold:t('video.collapse'),unfold:t('video.expand'),peer:t('video.peer'),self:t('video.self'),failed:t('video.failed'),device:t('video.deviceUnavailable')},client=useRef<VideoClient|null>(null),generation=useRef(0);
 const [snapshot,snapshotTo]=useState<VideoSnapshot>(empty),[busy,busyTo]=useState(false),[error,errorTo]=useState<'failed'|'device'|null>(null);
 const [selfHidden,hideSelf]=useState(true),[folded,fold]=useState(false);
 const [settingsOpen,setSettingsOpen]=useState(false),[background,setBackground]=useState<VideoBackground>(()=>backgrounds[role]),[backgroundBusy,setBackgroundBusy]=useState(false),[backgroundError,setBackgroundError]=useState(false);
 const panelRef=useRef<HTMLElement>(null),fileRef=useRef<HTMLInputElement>(null),settingsId=useId();
 const backgroundRef=useRef(background),appliedBackground=useRef<VideoBackground['type']>('none');backgroundRef.current=background;
 const desktop=typeof navigator!=='undefined'&&!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)&&!(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 useEffect(()=>{
  if(!settingsOpen)return;
  const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!panelRef.current?.contains(e.target))setSettingsOpen(false);};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setSettingsOpen(false);};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
 },[settingsOpen]);
 async function chooseBackground(next:VideoBackground){
  if(backgroundBusy)return;
  const call=client.current,job=generation.current;
  setBackgroundError(false);setBackgroundBusy(true);
  try{
   if(call&&snapshot.connected&&snapshot.camera){await applyVideoBackground(call,next);if(client.current===call)appliedBackground.current=next.type;}
   if(job!==generation.current)return;
   backgrounds[role]=next;backgroundRef.current=next;setBackground(next);
  }catch{
   if(job===generation.current){
    setBackgroundError(true);
    // Never leave an unexpectedly unprocessed camera transmitting.
    if(call&&client.current===call){try{await call.setLocalVideo(false);snapshotTo(callSnapshot(call,true));}catch{/* existing camera error handling remains available */}}
   }
  }finally{if(job===generation.current)setBackgroundBusy(false);}
 }
 async function pickImage(file?:File){
  if(!file)return;
  if(!['image/jpeg','image/png'].includes(file.type)||file.size>5*1024*1024){setBackgroundError(true);return;}
  const job=generation.current;try{const source=await file.arrayBuffer();if(job===generation.current)await chooseBackground({type:'background-image',config:{source}});}catch{if(job===generation.current)setBackgroundError(true);}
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
    try{await applyVideoBackground(call,backgroundRef.current);appliedBackground.current=backgroundRef.current.type;setBackgroundError(false);}catch{setBackgroundError(true);setSettingsOpen(true);return;}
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
    <VideoTooltipButton type="button" aria-label={l.cam} disabled={backgroundBusy} aria-pressed={snapshot.camera} onClick={()=>void toggle('cam')}><Icon kind="cam" off={!snapshot.camera}/></VideoTooltipButton>
    <VideoTooltipButton type="button" aria-label={t('video.settings')} aria-expanded={settingsOpen} aria-controls={settingsOpen?settingsId:undefined} onClick={()=>setSettingsOpen(v=>!v)}><Icon kind="settings"/></VideoTooltipButton>
    <VideoTooltipButton type="button" className="pp149-eye" aria-label={selfHidden?l.show:l.hide} aria-pressed={selfHidden} onClick={()=>hideSelf(v=>!v)}><Icon kind="eye" off={selfHidden}/></VideoTooltipButton>
    <VideoTooltipButton type="button" aria-label={l.fold} aria-expanded="true" onClick={()=>{fold(true);setSettingsOpen(false);}}><Icon kind="size"/></VideoTooltipButton>
    {!demo&&<VideoTooltipButton type="button" className="pp149-leave" aria-label={l.leave} onClick={disconnect}><Icon kind="leave"/></VideoTooltipButton>}
   </div></>}
  {settingsOpen&&<div id={settingsId} className="pp149-settings" role="group" aria-label={t('video.settings')}>
   <strong>{t('video.background')}</strong>
   <button type="button" aria-pressed={background.type==='none'} disabled={backgroundBusy} onClick={()=>void chooseBackground({type:'none'})}>{t('video.backgroundNone')}</button>
   <button type="button" aria-pressed={background.type==='background-blur'} disabled={!desktop||backgroundBusy} onClick={()=>void chooseBackground({type:'background-blur',config:{strength:0.6}})}>{t('video.backgroundBlur')}</button>
   <button type="button" aria-pressed={background.type==='background-image'} disabled={!desktop||backgroundBusy} onClick={()=>fileRef.current?.click()}>{t('video.backgroundImage')}</button>
   <input ref={fileRef} type="file" accept="image/jpeg,image/png" hidden onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void pickImage(file);}}/>
   {!desktop?<small>{t('video.backgroundDesktop')}</small>:!snapshot.camera?<small>{t('video.backgroundOnCamera')}</small>:null}
   {backgroundError&&<small role="alert">{t('video.backgroundFailed')}</small>}
  </div>}
  {error&&<span className="pp149-error" role="status">{l[error]}</span>}
 </section>;
}
