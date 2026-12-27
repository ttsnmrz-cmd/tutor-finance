import {useEffect,useRef,useState} from 'react';
import {callSnapshot,getDaily,initialCallOptions,mediaTrack,type VideoClient,type VideoSnapshot} from './dailyVideo';
import './lesson-video.css';

type Lang='ru'|'en'|'pl';
const labels={
 ru:{video:'Видеозвонок',join:'Подключиться к звонку',joining:'Подключаем…',leave:'Выйти из звонка',mic:'Микрофон',cam:'Камера',hide:'Скрыть своё видео',show:'Показать своё видео',fold:'Свернуть видео',unfold:'Развернуть видео',peer:'Собеседник',self:'Вы',preview:'Макет',failed:'Не удалось подключиться',device:'Устройство недоступно. Упражнения работают.'},
 en:{video:'Video call',join:'Join call',joining:'Joining…',leave:'Leave call',mic:'Microphone',cam:'Camera',hide:'Hide self view',show:'Show self view',fold:'Collapse video',unfold:'Expand video',peer:'Other participant',self:'You',preview:'Mock',failed:'Could not connect',device:'Device unavailable. Exercises still work.'},
 pl:{video:'Rozmowa wideo',join:'Dołącz do rozmowy',joining:'Łączenie…',leave:'Opuść rozmowę',mic:'Mikrofon',cam:'Kamera',hide:'Ukryj własny obraz',show:'Pokaż własny obraz',fold:'Zwiń wideo',unfold:'Rozwiń wideo',peer:'Rozmówca',self:'Ty',preview:'Makieta',failed:'Nie udało się połączyć',device:'Urządzenie niedostępne. Ćwiczenia nadal działają.'},
};
const paths={
 mic:'M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3z M5 11a7 7 0 0 0 14 0 M12 18v4 M9 22h6',
 cam:'M3 6h12v12H3z M15 10l5-3v10l-5-3',
 eye:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
 size:'M14 4h6v6 M20 4l-6 6 M10 20H4v-6 M4 20l6-6',
 leave:'M3 14c4-5 14-5 18 0l-2 4-5-1v-3h-4v3l-5 1z',
};
function Icon({kind,off=false}:{kind:keyof typeof paths;off?:boolean}){
 return <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]}/>{off&&<path d="M3 3l18 18"/>}</svg>;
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
export function LessonVideoPanel({room,token,ownName,peerName,lang='ru',finished=false,demo=false,role}:{room?:string;token?:string;ownName:string;peerName:string;lang?:Lang;finished?:boolean;demo?:boolean;role:'teacher'|'student'}){
 const l=labels[lang],client=useRef<VideoClient|null>(null),generation=useRef(0);
 const [snapshot,snapshotTo]=useState<VideoSnapshot>(empty),[busy,busyTo]=useState(false),[error,errorTo]=useState<'failed'|'device'|null>(null);
 const [selfHidden,hideSelf]=useState(false),[folded,fold]=useState(false);
 const canConnect=Boolean(room);
 function close(current:VideoClient){void current.destroy().catch(()=>{});}
 function disconnect(){
  generation.current++;
  const current=client.current;client.current=null;
  if(current)close(current);
  snapshotTo(empty);busyTo(false);errorTo(null);fold(false);
 }
 useEffect(()=>{
  if(finished)disconnect();
  return()=>{generation.current++;const current=client.current;client.current=null;if(current)close(current);};
 },[finished]);
 async function connect(){
  if(!room||busy||client.current||finished)return;
  const job=++generation.current;busyTo(true);errorTo(null);
  try{
   const factory=await getDaily();if(job!==generation.current)return;
   const call=factory.createCallObject();client.current=call;
   const current=()=>client.current===call&&job===generation.current;
   let joined=false;
   const sync=()=>{if(current())snapshotTo(callSnapshot(call,joined));};
   for(const event of ['participant-joined','participant-updated','participant-left','track-started','track-stopped'])call.on(event,sync);
   call.on('joined-meeting',()=>{joined=true;sync();});
   call.on('left-meeting',()=>{if(current())disconnect();});
   call.on('camera-error',()=>{if(current())errorTo('device');});
   call.on('error',()=>{if(current())errorTo('failed');});
   await call.join(initialCallOptions(room,ownName,token));
   joined=true;sync();
  }catch{if(job===generation.current){disconnect();errorTo('failed');}}
  finally{if(job===generation.current)busyTo(false);}
 }
 async function toggle(kind:'mic'|'cam'){
  if(demo){snapshotTo(old=>({...old,[kind==='mic'?'mic':'camera']:kind==='mic'?!old.mic:!old.camera}));return;}
  const call=client.current;if(!call||!snapshot.connected)return;
  try{if(kind==='mic')await call.setLocalAudio(!snapshot.mic);else await call.setLocalVideo(!snapshot.camera);
   if(client.current===call)snapshotTo(callSnapshot(call,true));
  }catch{errorTo('device');}
 }
 if(finished||(!demo&&!canConnect))return null;
 const active=demo||snapshot.connected,collapsed=active&&folded;
 const participantName=peerName||l.peer;
 return <section className="pp149-panel" aria-label={l.video} data-collapsed={collapsed||undefined}>
  <Track track={mediaTrack(snapshot.remote,'audio')}/>
  {!active?<button type="button" className="pp149-join" disabled={busy} onClick={()=>void connect()}>{busy?l.joining:l.join}</button>:
   collapsed?<button type="button" className="pp149-join" aria-expanded="false" onClick={()=>fold(false)}><Icon kind="size"/>{l.unfold}</button>:
   <><div className="pp149-tiles">
    {role==='teacher'&&!selfHidden&&<div className="pp149-tile"><Track track={mediaTrack(snapshot.self,'video')} video/><span>{(ownName||l.self).slice(0,1)}</span><small>{ownName||l.self}</small></div>}
    <div className="pp149-tile"><Track track={mediaTrack(snapshot.remote,'video')} video/><span>{participantName.slice(0,1)}</span><small>{participantName}</small></div>
   </div><div className="pp149-tools">
    <button type="button" aria-label={l.mic} title={l.mic} aria-pressed={snapshot.mic} onClick={()=>void toggle('mic')}><Icon kind="mic" off={!snapshot.mic}/></button>
    <button type="button" aria-label={l.cam} title={l.cam} aria-pressed={snapshot.camera} onClick={()=>void toggle('cam')}><Icon kind="cam" off={!snapshot.camera}/></button>
    {role==='teacher'&&<button type="button" aria-label={selfHidden?l.show:l.hide} title={selfHidden?l.show:l.hide} aria-pressed={selfHidden} onClick={()=>hideSelf(v=>!v)}><Icon kind="eye" off={selfHidden}/></button>}
    <button type="button" aria-label={l.fold} title={l.fold} aria-expanded="true" onClick={()=>fold(true)}><Icon kind="size"/></button>
    {!demo&&<button type="button" className="pp149-leave" aria-label={l.leave} title={l.leave} onClick={disconnect}><Icon kind="leave"/></button>}
   </div></>}
  {error&&<span className="pp149-error" role="status">{l[error]}</span>}
 </section>;
}
