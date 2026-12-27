import {DOMParser} from 'npm:@xmldom/xmldom@0.9.12';
import {checkStaticSvg,SvgError} from '../_shared/staticSvg.ts';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const SIGNED_URL_TTL_SECONDS=300;
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
function containsPath(value:unknown,path:string):boolean{
 if(Array.isArray(value))return value.some(v=>containsPath(v,path));
 if(value&&typeof value==='object'){const obj=value as Record<string,unknown>;return obj.storagePath===path||Object.values(obj).some(v=>containsPath(v,path));}
 if(typeof value==='string'){
  // Rich text stores image references as HTML attributes, not JSON properties.
  const tags=value.match(/<span\b[^>]*>/gi)||[];
  return tags.some(tag=>{const id=tag.match(/\sdata-mec-image\s*=\s*["']([0-9a-f-]{36})["']/i)?.[1];const stored=tag.match(/\sdata-storage-path\s*=\s*["']([^"']+)["']/i)?.[1];return !!id&&stored===path&&path.split('/')[1].split('.')[0]===id;});
 }
 return false;
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 try{
 const {diagnostic,attemptId,exerciseId,studentId,accessToken,lessonId,assignmentId,path:requestedPath,cover=false,bucket='classroom-images',teacher=false}=await req.json();
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const url=Deno.env.get('SUPABASE_URL')!;
 const client=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 if(diagnostic===true){
  if(cover!==false||teacher!==false||requestedPath!==undefined||typeof accessToken!=='string'||!uuid.test(accessToken)
   ||typeof attemptId!=='string'||!uuid.test(attemptId)||typeof exerciseId!=='string'||!(/^[a-f0-9]{64}$/).test(exerciseId))
   return json({error:'Invalid request'},400);
  const {data:recording,error}=await client.rpc('diagnostic_audio_path',{
   p_access_token:accessToken,p_attempt:attemptId,p_exercise:exerciseId
  });
  if(error||!recording)return json({error:'Audio unavailable'},403);
  const signed=await client.storage.from('classroom-media').createSignedUrl(recording,SIGNED_URL_TTL_SECONDS);
  if(signed.error||!signed.data?.signedUrl)return json({error:'Audio unavailable'},404);
  return json({signedUrl:signed.data.signedUrl,expiresIn:SIGNED_URL_TTL_SECONDS});
 }
 let path=requestedPath;
 if(cover===true){
  // The waiting room never accepts a path or a material ID from the student.
  if(teacher!==false||bucket!=='classroom-images'||requestedPath!==undefined||assignmentId!==undefined
   ||typeof accessToken!=='string'||!uuid.test(accessToken)||!Number.isSafeInteger(lessonId)||lessonId<=0)
   return json({error:'Invalid request'},400);
  const {data,error}=await client.rpc('pp150_cover_image_path',{p_access_token:accessToken,p_calendar_lesson_id:lessonId});
  if(error||!data)return json({error:'Image unavailable'},403);
  path=data;
 }
 const allowedPath=bucket==='classroom-images'?/^([0-9a-f-]{36})\/([0-9a-f-]{36})\.(png|jpg|webp|gif|avif|svg)$/i:bucket==='classroom-media'?/^([0-9a-f-]{36})\/([0-9a-f-]{36})\.(mp3|wav|ogg|webm|m4a|aac|flac|mp4|ogv)$/i:null;
 if(typeof path!=='string'||!allowedPath?.test(path))return json({error:'Invalid request'},400);
 if(teacher===true){
  const authorization=req.headers.get('Authorization');
  if(!authorization?.startsWith('Bearer '))return json({error:'Authentication required'},401);
  const caller=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const {data:{user},error:authError}=await caller.auth.getUser();
  if(authError||!user)return json({error:'Authentication required'},401);
  if(path.split('/')[0]!==user.id)return json({error:'Asset unavailable'},403);
  const {data:access,error:accessError}=await caller.rpc('get_platform_access_state');
  if(accessError||!['active','paused'].includes(access?.access_status))return json({error:'Asset unavailable'},403);
  // Keep the original Storage SELECT policy authoritative as well as ownership.
  const {data:exists,error:storageError}=await caller.storage.from(bucket).exists(path);
  if(storageError||!exists)return json({error:'Asset unavailable'},404);
 }else if(cover!==true){
 const secure=accessToken!==undefined;
 if(secure?(typeof accessToken!=='string'||!uuid.test(accessToken)):(typeof studentId!=='string'||!uuid.test(studentId)))return json({error:'Invalid request'},400);
 const homework=typeof assignmentId==='string'&&uuid.test(assignmentId);
 if(!homework&&(!Number.isSafeInteger(lessonId)||lessonId<=0))return json({error:'Invalid lesson'},400);
 const identity=secure?{p_access_token:accessToken}:{p_student_id:studentId};
 const {data,error}=homework?await client.rpc(secure?'get_secure_student_homework_material':'get_public_student_homework_material',{...identity,p_assignment_id:assignmentId}):await client.rpc(secure?'get_secure_student_lesson_material':'get_public_student_lesson_material',{...identity,p_calendar_lesson_id:lessonId});
 const asset=data?.plan?.lessonCoverAsset;
 const coverPath=!homework&&bucket==='classroom-images'&&typeof asset?.id==='string'&&asset.id.length>0
  &&asset.id===data?.plan?.lessonCover?.image?.id&&asset.storagePath===path;
 if(error||!data?.plan)return json({error:'Image unavailable'},403);
 if(coverPath){
  // A plan may have been modified outside Builder. Even a matching reference
  // must belong to this session's teacher before the service role signs it.
  const owner=await client.from('live_sessions').select('teacher_id')
   .eq('id',data.session_id).eq('calendar_lesson_id',lessonId).maybeSingle();
  if(owner.error||owner.data?.teacher_id!==path.split('/')[0])return json({error:'Image unavailable'},403);
 }else if(!containsPath(data.plan.blocks,path))return json({error:'Image unavailable'},403);
 }
 // Direct Storage writes can bypass the editor. Validate after authorization.
 if(bucket==='classroom-images'&&/\.svg$/i.test(path)){
  const {data:file,error}=await client.storage.from(bucket).download(path);
  if(error||!file||file.size>10*1024*1024)return json({error:'Image unavailable'},404);
  try{
   await checkStaticSvg(file,xml=>new DOMParser({onError(){throw Error('Invalid XML');}})
    .parseFromString(xml,'image/svg+xml').documentElement!);
  }catch(error){return json({error:'Invalid SVG',reason:error instanceof SvgError?error.reason:'parse'},400);}
 }
 const signed=await client.storage.from(bucket).createSignedUrl(path,SIGNED_URL_TTL_SECONDS);
 if(signed.error||!signed.data?.signedUrl)return json({error:'Image unavailable'},404);
 return json({signedUrl:signed.data.signedUrl,expiresIn:SIGNED_URL_TTL_SECONDS});
 }catch{return json({error:'Unable to open image'},500);}
});
