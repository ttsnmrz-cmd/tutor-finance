import {RequiredMediaNotice} from '../exchange/RequiredMediaNotice';
import {MAX_BLOCK_MEDIA_FILES,MEDIA_MIME_TYPES} from '../planning/assetLimits';
import {createPortal} from 'react-dom';
import {LiveAnswerContext,LiveAnswerBlock} from './liveAnswers';
import {useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {Block} from '../planning/model';
import {ui,t} from '../i18n';

import {FormattedText,formatOf} from './textFormatting';
import {uploadMedia,mediaUrl,youtubeId,mediaLink,type MediaEntry,type MediaLink,type YoutubeEntry} from './mediaStorage';
type MediaBlock=Block&{mediaFiles?:MediaEntry[];mediaLinks?:YoutubeEntry[];externalMedia?:MediaLink[];legacyMediaCaption?:string;mediaContentIsText?:boolean};
type Playback={paused:boolean;position:number;rate:number;at:number};
type MediaSource={src:string;expiresAt?:number};
const samePlayback=(a:Playback|undefined,b:Playback|undefined)=>!!a&&!!b&&a.paused===b.paused&&a.position===b.position&&a.rate===b.rate&&a.at===b.at;
function Player({kind,source,label,syncId,renew}:{kind:'audio'|'video';source:MediaSource;label:string;syncId?:string;renew?:()=>Promise<MediaSource>}){
 const context=useContext(LiveAnswerContext),block=useContext(LiveAnswerBlock);
 const key=block+':media:'+syncId;
 const enabled=!!(context?.enabled&&syncId);
 const remote=enabled?context?.values[key] as Playback|undefined:undefined;
 const player=useRef<HTMLMediaElement|null>(null),applied=useRef<Playback|undefined>(undefined),seenRemote=useRef<Playback|undefined>(undefined),suppress=useRef(0),[blocked,setBlocked]=useState(false);
 const [replacement,setReplacement]=useState<MediaSource>(),[refreshFailed,setRefreshFailed]=useState(false);
 const {src,expiresAt}=replacement??source;
 const resume=useRef<{position:number;rate:number;playing:boolean;loading:boolean}|null>(null),lastAttempt=useRef(-Infinity),alive=useRef(true);
 const lastPlayback=useRef({position:0,playing:false});
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 function refresh(force=false,play=false){
  const el=player.current;
  if(!el||!renew||resume.current)return false;
  if(!force&&(!expiresAt||Date.now()<expiresAt-5000))return false;
  if(Date.now()-lastAttempt.current<10000){if(force)setRefreshFailed(true);return false;}
  lastAttempt.current=Date.now();
  const checkpoint={position:el.error?lastPlayback.current.position:el.currentTime,rate:el.playbackRate,playing:play||(el.error?lastPlayback.current.playing:!el.paused),loading:false};
  resume.current=checkpoint;
  setRefreshFailed(false);
  void renew().then(next=>{
   if(!alive.current)return;
   checkpoint.loading=true;
   setReplacement(next);
   if(next.src===src)el.load();
  }).catch(()=>{if(alive.current){resume.current=null;setRefreshFailed(true);}});
  return true;
 }
 function publish(){const el=player.current;if(!enabled||context?.readOnly||!el||resume.current)return;
  const previous=applied.current;
  if(Date.now()<suppress.current){
   if(!previous)return;
   const projected=Math.min(Number.isFinite(el.duration)?el.duration:Infinity,previous.position+(previous.paused?0:Math.max(0,Date.now()-previous.at)/1000*previous.rate));
   const expectedPaused=previous.paused||(Number.isFinite(el.duration)&&projected>=el.duration);
   // Suppress playback events caused by apply(), not a quick user pause/seek.
   if(el.paused===expectedPaused&&el.playbackRate===previous.rate&&Math.abs(el.currentTime-projected)<.8)return;
  }
  const next={paused:el.paused,position:el.currentTime,rate:el.playbackRate,at:Date.now()};applied.current=next;context?.send(key,next);
 }
 function apply(state:Playback){const el=player.current;if(!el||el.readyState===0||resume.current)return;
   if(refresh(false,!state.paused))return;
   if(!Number.isFinite(state.position)||!Number.isFinite(state.rate)||state.rate<=0||!Number.isFinite(state.at))return;
   applied.current=state;suppress.current=Date.now()+700;
   const position=Math.max(0,state.position+(state.paused?0:Math.max(0,Date.now()-state.at)/1000*state.rate));
   if(Math.abs(el.currentTime-position)>.45)el.currentTime=Math.min(position,Number.isFinite(el.duration)?el.duration:position);
   if(el.playbackRate!==state.rate)el.playbackRate=state.rate;
   if(state.paused||(Number.isFinite(el.duration)&&position>=el.duration)){el.pause();setBlocked(false);}else if(el.paused){void el.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true));}
 }
 useEffect(()=>{if(!remote||samePlayback(remote,seenRemote.current)||resume.current)return;seenRemote.current=remote;apply(remote);},[remote,src]);
 useEffect(()=>{if(!enabled||!remote||remote.paused||blocked)return;const id=setInterval(()=>{const el=player.current;if(el&&!el.paused&&Math.abs(el.currentTime-(remote.position+Math.max(0,Date.now()-remote.at)/1000*remote.rate))>1.2)apply(remote);},3000);return()=>clearInterval(id);},[enabled,remote,blocked]);
 function metadata(){
  const el=player.current,previous=resume.current;
  if(previous&&!previous.loading)return;
  if(el&&previous?.loading){
   suppress.current=Date.now()+700;
   resume.current=null;
   el.currentTime=Math.max(0,Math.min(previous.position,Number.isFinite(el.duration)?el.duration:previous.position));
   el.playbackRate=previous.rate;
   if(previous.playing)void el.play().catch(()=>{});
  }
  if(remote&&(!previous||!samePlayback(remote,applied.current))){seenRemote.current=remote;apply(remote);}
 }
 function rememberPlayback(){
  const el=player.current;
  if(el&&!resume.current&&!el.error)lastPlayback.current={position:el.currentTime,playing:!el.paused};
 }
 const props={controls:true,preload:'metadata',src,'aria-label':label,onTimeUpdate:rememberPlayback,onPlay:()=>{rememberPlayback();if(!refresh(false,true))publish();},onPause:()=>{rememberPlayback();publish();},onSeeking:()=>{rememberPlayback();refresh();},onSeeked:publish,onRateChange:publish,onEnded:publish,onStalled:()=>{refresh();},onError:()=>{
  if(resume.current?.loading){resume.current=null;setRefreshFailed(true);}
  else refresh(true);
 },onLoadedMetadata:metadata};
 return <>{kind==='video'?<video {...props} playsInline ref={el=>{player.current=el;}}/>:<audio {...props} ref={el=>{player.current=el;}}/>}
 {refreshFailed&&<p role="alert">{t('media.accessError')} <button type="button" onClick={()=>{lastAttempt.current=-Infinity;refresh(true);}}>{t('common.retry')}</button></p>}
 {blocked&&<button type="button" onClick={()=>{if(remote)apply(remote);}}>{t('media.sync')}</button>}</>;
}
function StoredMedia({scope,entry}:{scope:string;entry:MediaEntry}){
 const [source,setSource]=useState<MediaSource>(),[error,setError]=useState('');
 useEffect(()=>{let stopped=false,revoke:(()=>void)|undefined;setSource(undefined);setError('');void mediaUrl(entry,scope).then(result=>{if(stopped){result.revoke?.();return;}revoke=result.revoke;setSource(result);}).catch(e=>{if(!stopped)setError(ui((e as Error).message));});return()=>{stopped=true;revoke?.();};},[scope,entry.id,entry.storagePath]);
 return error?<p role="alert">{error}</p>:source?<Player syncId={entry.id} kind={entry.kind} source={source} renew={entry.storagePath?()=>mediaUrl(entry,scope):undefined} label={entry.caption||ui(entry.kind==='video'?'Video':'Audio')}/>:<span role="status">{t('media.loading')}</span>;
}
// Only canonical file links on the exact Google Drive host may become iframes.
export function driveVideo(value:string):{preview:string;view:string}|null{
 try{
  const u=new URL(value);
  if(u.origin!=='https://drive.google.com'||u.username||u.password)return null;
  const match=u.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)(?:\/(?:view|preview|edit))?\/?$/);
  const id=match?.[1]??(u.pathname==='/open'?u.searchParams.get('id'):null);
  if(!id||!/^[A-Za-z0-9_-]+$/.test(id))return null;
  const key=u.searchParams.get('resourcekey');
  if(key!==null&&!/^[A-Za-z0-9_-]+$/.test(key))return null;
  const base='https://drive.google.com/file/d/'+id;
  const suffix=key?'?resourcekey='+encodeURIComponent(key):'';
  return {preview:base+'/preview'+suffix,view:base+'/view'+suffix};
 }catch{return null;}
}
function DriveVideo({entry,links}:{entry:MediaLink;links:NonNullable<ReturnType<typeof driveVideo>>}){
 const [loaded,setLoaded]=useState(false);
 return <div className={entry.kind==='audio'?'mb-youtube mb-drive-audio':'mb-youtube'}>{loaded?<iframe src={links.preview} title={entry.caption||'Google Drive'} allow="fullscreen; encrypted-media" sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="no-referrer" allowFullScreen/>:<button type="button" className="mb-youtube-poster" onClick={()=>setLoaded(true)} aria-label={t('media.playDrive')}><span aria-hidden="true">▶</span></button>}</div>;
}
function ExternalMedia({entry}:{entry:MediaLink}){
 const links=driveVideo(entry.url);
 return links?<DriveVideo key={links.preview} entry={entry} links={links}/>:<Player kind={entry.kind} source={{src:entry.url}} label={entry.caption||ui(entry.kind==='video'?'Video':'Audio')}/>;
}
function Youtube({entry}:{entry:YoutubeEntry}){const [loaded,setLoaded]=useState(false),thumb='https://i.ytimg.com/vi/'+entry.videoId+'/hqdefault.jpg';return <div className="mb-youtube">{loaded?<iframe src={'https://www.youtube-nocookie.com/embed/'+entry.videoId+'?autoplay=1'} title={entry.caption||'YouTube video'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" sandbox="allow-scripts allow-same-origin allow-presentation" allowFullScreen/>:<button type="button" className="mb-youtube-poster" onClick={()=>setLoaded(true)} aria-label={t('media.playYoutube')}><img src={thumb} alt=""/><span aria-hidden="true">▶</span></button>}</div>;}
export function legacyYoutubeId(block:Block){return (block as MediaBlock).mediaContentIsText?null:youtubeId(block.content);}
function youtubeLinks(block:Block){const own=(block as MediaBlock).mediaLinks||[],legacy=legacyYoutubeId(block);return legacy?[{id:'legacy',videoId:legacy,caption:(block as MediaBlock).legacyMediaCaption||''},...own]:own;}
export function MediaEditor({block,onChange,scope}:{block:Block;onChange:(b:Block)=>void;scope:string}){
 const emit=(next:MediaBlock)=>onChange(next),b=block as MediaBlock;
 const [mediaKind,setMediaKind]=useState<'audio'|'video'|null>(null);
 const [url,setUrl]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[upload,setUpload]=useState(false),[uploadStatus,setUploadStatus]=useState<{name:string;index:number;total:number}|null>(null),dialog=useRef<HTMLDialogElement>(null),fileInput=useRef<HTMLInputElement>(null),latest=useRef(b),alive=useRef(true),flight=useRef(false);latest.current=b;useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);useLayoutEffect(()=>{if(upload)dialog.current?.showModal();},[upload]);
 async function files(selected:File[]){if(flight.current||!selected.length)return;setError('');if(!mediaKind||selected.some(file=>!MEDIA_MIME_TYPES.has(file.type)||!file.type.startsWith(mediaKind+'/'))){setError(t('media.typeMismatch'));return;}if((latest.current.mediaFiles?.length||0)+selected.length>MAX_BLOCK_MEDIA_FILES){setError(t('media.fileLimit'));return;}flight.current=true;setBusy(true);try{const entries=[];for(const [index,file] of selected.entries()){if(alive.current)setUploadStatus({name:file.name,index:index+1,total:selected.length});entries.push(await uploadMedia(file));}if(!alive.current)return;emit({...latest.current,mediaFiles:[...(latest.current.mediaFiles||[]),...entries]});setUpload(false);}catch(e){if(alive.current)setError(ui((e as Error).message));}finally{flight.current=false;if(alive.current){setBusy(false);setUploadStatus(null);}}}
 function addLink(){if(!mediaKind)return;const value=url.trim(),yt=youtubeId(value);if(yt){if(mediaKind!=='video'){setError(t('media.typeMismatch'));return;}emit({...b,mediaLinks:[...(b.mediaLinks||[]),{id:crypto.randomUUID(),videoId:yt,caption:''}]});setUrl('');setError('');return;}const drive=driveVideo(value),direct=drive?{url:drive.view,kind:mediaKind}:mediaLink(value);if(direct){if(!drive&&/\.(webm|ogg)$/i.test(new URL(direct.url).pathname))direct.kind=mediaKind;if(direct.kind!==mediaKind){setError(t('media.typeMismatch'));return;}emit({...b,externalMedia:[...(b.externalMedia||[]),{id:crypto.randomUUID(),...direct,caption:''}]});setUrl('');setError('');return;}setError(t('media.linkHint'));}
 return <div className="mb-media-editor"><div className="mb-media-add"><div className="mb-media-add-heading"><strong>{t('exerciseType.addMedia')}</strong><span>{t('media.uploadHint')}</span></div><RequiredMediaNotice block={block} target="media"/>{!mediaKind&&<p className="mb-media-kind-hint">{t('media.selectType')}</p>}<div className="mb-media-add-row"><div className="mb-media-kind" role="group" aria-label={t('media.selectType')}>{(['audio','video'] as const).map(kind=><button type="button" key={kind} aria-pressed={mediaKind===kind} onClick={()=>{setMediaKind(kind);setError('');}}>{t(kind==='audio'?'media.audio':'media.video')}</button>)}</div><button type="button" className="mb-media-upload-button" disabled={!mediaKind||busy} onClick={()=>{setError('');setUpload(true);}}>↑ {t('media.uploadFile')}</button><span className="mb-media-or">{t('guide.disconnect.or')}</span><input aria-label={t('media.link')} placeholder="YouTube / Google Drive / MP3 / MP4" value={url} onChange={e=>setUrl(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addLink();}}}/><button type="button" className="mb-media-link-button" disabled={!mediaKind||busy||!url.trim()} onClick={addLink}>{t('common.add')}</button></div></div>
 {error&&!upload&&<p role="alert">{error}</p>}
 {(b.externalMedia||[]).some(entry=>entry.kind==='video'&&driveVideo(entry.url))&&<p className="mb-media-upload-tip">{t('media.driveHint')}</p>}
 {(b.mediaFiles||[]).map(entry=><section className="mb-media-card" key={entry.id}><StoredMedia scope={scope} entry={entry}/><input aria-label={t('media.caption')} placeholder={t('media.optionalCaption')} value={entry.caption} onChange={e=>emit({...b,mediaFiles:b.mediaFiles!.map(m=>m.id===entry.id?{...m,caption:e.target.value}:m)})}/><button onClick={()=>{if(confirm(t('media.removeConfirm')))emit({...b,mediaFiles:b.mediaFiles!.filter(m=>m.id!==entry.id)});}}>{t('media.remove')}</button></section>)}
 {(b.externalMedia||[]).map(entry=><section className="mb-media-card" key={entry.id}>{driveVideo(entry.url)&&<label className="mb-drive-kind"><span>{t('media.selectType')}</span><select value={entry.kind} onChange={e=>{const kind=e.target.value==='audio'?'audio':'video';emit({...b,externalMedia:b.externalMedia!.map(m=>m.id===entry.id?{...m,kind}:m)});}}><option value="audio">{t('media.audio')}</option><option value="video">{t('media.video')}</option></select></label>}<ExternalMedia entry={entry}/><input aria-label={t('media.caption')} placeholder={t('media.optionalCaption')} value={entry.caption} onChange={e=>emit({...b,externalMedia:b.externalMedia!.map(m=>m.id===entry.id?{...m,caption:e.target.value}:m)})}/><button onClick={()=>{if(confirm(t('media.removeConfirm')))emit({...b,externalMedia:b.externalMedia!.filter(m=>m.id!==entry.id)});}}>{t('media.remove')}</button></section>)}
 {youtubeLinks(block).map(entry=><section className="mb-media-card" key={entry.id}><Youtube entry={entry}/><input aria-label={t('media.youtubeCaption')} placeholder={t('media.optionalCaption')} value={entry.caption} onChange={e=>{if(entry.id==='legacy')emit({...b,legacyMediaCaption:e.target.value});else emit({...b,mediaLinks:(b.mediaLinks||[]).map(m=>m.id===entry.id?{...m,caption:e.target.value}:m)});}}/><button onClick={()=>{if(confirm(t('media.removeConfirm')))emit(entry.id==='legacy'?{...b,content:''}:{...b,mediaLinks:b.mediaLinks!.filter(m=>m.id!==entry.id)});}}>{t('media.remove')}</button></section>)}
 {upload&&createPortal(<dialog ref={dialog} className="mb-dialog mb-image-upload mb-image-picker mb-media-picker" aria-labelledby="mb-media-upload-title" onMouseDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)setUpload(false);}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();e.stopPropagation();if(!busy)void files(Array.from(e.dataTransfer.files));}}>
 <div className="mb-image-upload-heading"><h2 id="mb-media-upload-title">{t('exerciseType.addMedia')} · {t(mediaKind==='audio'?'media.audio':'media.video')}</h2><button type="button" disabled={busy} aria-label={t('guide.closeLabel')} onClick={()=>setUpload(false)}>×</button></div>
 <input ref={fileInput} type="file" multiple hidden accept={Array.from(MEDIA_MIME_TYPES).filter(mime=>mime.startsWith(mediaKind+'/')).join(',')} aria-label={t('media.chooseFiles')} disabled={busy} onChange={e=>{const list=Array.from(e.target.files||[]);e.target.value='';void files(list);}}/>
 <button type="button" className="mb-image-dropzone" disabled={busy} onClick={()=>fileInput.current?.click()}>
 <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></svg>
 <strong>{ui(busy?'Uploading media…':'Choose audio or video files')}</strong><small>{ui(busy?'Keep this window open until the upload finishes.':'Or drag files here')}</small></button>
 {busy&&<div className="mb-media-upload-progress" role="status"><progress aria-label={t('media.uploading')}/>{uploadStatus&&<span>{uploadStatus.index} / {uploadStatus.total} · {uploadStatus.name}</span>}</div>}
 <div className="mb-media-upload-requirements">
 <p><strong>{t('media.audio')}</strong><span>MP3, WAV, OGG, WebM, M4A, AAC, FLAC · {t('media.audioLimit')}</span></p>
 <p><strong>{t('media.video')}</strong><span>MP4, WebM, OGV · {t('media.videoLimit')}</span></p>
 <p className="mb-media-upload-tip">{t('media.recommendation')}</p>
 <p className="mb-media-upload-tip">{t('media.fileLimit')}</p>
 </div>
 {error&&<p role="alert">{error}</p>}
 </dialog>,document.body)}
 </div>;
}
export function MediaPreview({block,scope}:{block:Block;scope:string}){const b=block as MediaBlock;return <div className="mb-media-preview">{!legacyYoutubeId(block)&&(block.content.trim()||formatOf(block,'content',block.content))&&<div className="mb-student-text mb-media-instructions"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}{(b.mediaFiles||[]).map(entry=><section className="mb-media-card" key={entry.id}><StoredMedia scope={scope} entry={entry}/>{entry.caption&&<p>{entry.caption}</p>}</section>)}{(b.externalMedia||[]).map(entry=><section className="mb-media-card" key={entry.id}><ExternalMedia entry={entry}/>{entry.caption&&<p>{entry.caption}</p>}</section>)}{youtubeLinks(block).map(entry=><section className="mb-media-card" key={entry.id}><Youtube entry={entry}/>{entry.caption&&<p>{entry.caption}</p>}</section>)}</div>;}
