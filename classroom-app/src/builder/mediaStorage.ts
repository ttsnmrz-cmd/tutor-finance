import {beforeMaterialUpload} from '../ui/materialTips';
import {isAuthRetryableFetchError} from '@supabase/supabase-js';
import {MEDIA_MIME_TYPES as allowed,MAX_AUDIO_BYTES,MAX_VIDEO_BYTES} from '../planning/assetLimits';
import {supabase} from '../supabase';
import {studentClassroomAssetUrl,teacherClassroomAssetUrl} from './signedAssetRequests';
export type MediaEntry={id:string;name:string;mime:string;kind:'audio'|'video';caption:string;storagePath?:string;exchangeRequestId?:string};
export type MediaLink={id:string;url:string;kind:'audio'|'video';caption:string;exchangeRequestId?:string};
export type YoutubeEntry={id:string;videoId:string;caption:string;exchangeRequestId?:string};
const BUCKET='classroom-media';
export function youtubeId(value:string):string|null{try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port)return null;let id='';if(u.hostname==='youtu.be')id=u.pathname.slice(1).split('/')[0];else if(['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(u.hostname)){if(u.pathname==='/watch')id=u.searchParams.get('v')||'';else if(/^\/(embed|shorts|live)\//.test(u.pathname))id=u.pathname.split('/')[2];}return /^[A-Za-z0-9_-]{11}$/.test(id)?id:null;}catch{return null;}}
export function mediaLink(value:string):{url:string;kind:'audio'|'video'}|null{try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)return null;const path=u.pathname.toLowerCase();const audio=/\.(mp3|wav|ogg|m4a|aac|flac|webm)$/.test(path),video=/\.(mp4|webm|ogv|ogg|mov|m4v)$/.test(path);if(!audio&&!video)return null;return {url:u.href,kind:video?'video':'audio'};}catch{return null;}}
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
/** Imported audio uses an existing media URL, never a Storage upload or a temporary signed URL. */
export function importAudioLink(value:string):string|undefined{
 const drive=driveVideo(value);
 if(drive)return drive.view;
 const direct=mediaLink(value);
 if(!direct)return;
 const {pathname:path,searchParams}=new URL(direct.url);
 // Signing parameters can carry access credentials and expire after import.
 for(const key of searchParams.keys()){
  if(/^(?:x-amz-signature|x-goog-signature|signature|sig)$/i.test(key))return;
 }
 if(/\/storage\/v1\/(object|render\/image)\/sign\//i.test(path))return;
 if(direct.kind==='audio'||/\.(ogg|webm)$/i.test(path))return direct.url;
}
const extension:Record<string,string>={'audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/webm':'webm','audio/mp4':'m4a','audio/aac':'aac','audio/flac':'flac','video/mp4':'mp4','video/webm':'webm','video/ogg':'ogv'};
export async function validateMedia(file:File){if(!allowed.has(file.type))throw Error('Choose a supported audio or video file.');const video=file.type.startsWith('video/');if(!file.size||file.size>(video?MAX_VIDEO_BYTES:MAX_AUDIO_BYTES))throw Error('Audio limit: 25 MiB. Video limit: 50 MiB.');const el=document.createElement(video?'video':'audio');if(!el.canPlayType(file.type))throw Error('This browser cannot play this media format.');const url=URL.createObjectURL(file);try{await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('This media file could not be opened.')),10000);el.onloadedmetadata=()=>{clearTimeout(timeout);resolve();};el.onerror=()=>{clearTimeout(timeout);reject(Error('This media file could not be opened.'));};el.preload='metadata';el.src=url;});}finally{el.removeAttribute('src');el.load();URL.revokeObjectURL(url);}}
type ImportUploadOptions={id:string;onTarget:(path:string)=>void};
export async function uploadMedia(file:File,attempt?:ImportUploadOptions):Promise<MediaEntry>{
 await validateMedia(file);
 await beforeMaterialUpload();
 let auth=await supabase.auth.getUser();
 if(isAuthRetryableFetchError(auth.error)){
  await new Promise(resolve=>setTimeout(resolve,300));
  auth=await supabase.auth.getUser();
 }
 if(isAuthRetryableFetchError(auth.error))throw Error('Session verification is temporarily unavailable. Try uploading again.');
 const user=auth.data.user;
 if(auth.error||!user)throw Error('Sign in before uploading media.');
 const id=attempt?.id??crypto.randomUUID(),path=`${user.id}/${id}.${extension[file.type]||'bin'}`;attempt?.onTarget(path);const storage=supabase.storage.from(BUCKET);const {error}=await storage.upload(path,file,{contentType:file.type,upsert:false});if(error&&(!attempt||!(await storage.exists(path)).data))throw Error(`Media upload failed: ${error.message}`);return{id,name:file.name,mime:file.type,kind:file.type.startsWith('video/')?'video':'audio',caption:'',storagePath:path};}
export async function mediaUrl(entry:MediaEntry,scope:string):Promise<{src:string;expiresAt?:number;revoke?:()=>void}>{
 if(entry.storagePath&&scope.startsWith('public-image:')){
  return studentClassroomAssetUrl(BUCKET,entry.storagePath,scope,'Unable to open media. Check your access.');
 }
 if(entry.storagePath)return teacherClassroomAssetUrl(BUCKET,entry.storagePath);
 const blob=await loadMedia(scope,entry.id),src=URL.createObjectURL(blob);
 return {src,revoke:()=>URL.revokeObjectURL(src)};
}
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const r=indexedDB.open('mec:local-preview-media:v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('media',{keyPath:['scope','id']});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('Local media storage is unavailable.'));});}
export async function loadMedia(scope:string,id:string):Promise<Blob>{const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('media','readonly'),r=tx.objectStore('media').get([scope,id]);let data:{blob?:Blob}|undefined;r.onsuccess=()=>data=r.result;tx.oncomplete=()=>data?.blob instanceof Blob&&allowed.has(data.blob.type)?resolve(data.blob):reject(Error('This media is not available in this browser.'));tx.onerror=tx.onabort=()=>reject(Error('Local media storage is unavailable.'));});}finally{db.close();}}
