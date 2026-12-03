import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 try{
  const {accessToken}=await req.json();
  if(typeof accessToken!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accessToken))return json({error:'Profile unavailable'},403);
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
  const {data,error}=await db.rpc('get_teacher_profile_for_student',{p_access_token:accessToken});
  if(error)return json({error:'Profile unavailable'},error.code==='42501'?403:503);
  if(!data)return json({profile:null});
  const attachments=await Promise.all((data.attachments||[]).map(async (item:{id:string;category:string;position:number;caption:string;storage_path:string})=>{
   const {data:signed}=await db.storage.from('teacher-profile-images').createSignedUrl(item.storage_path,300);
   return {id:item.id,category:item.category,position:item.position,caption:item.caption,src:signed?.signedUrl||null};
  }));
  return json({profile:{display_name:data.display_name,bio:data.bio,experience:data.experience,education:data.education,certifications:data.certifications,specializations:data.specializations,languages:data.languages,contacts:data.contacts,attachments}});
 }catch{return json({error:'Profile unavailable'},503);}
});
