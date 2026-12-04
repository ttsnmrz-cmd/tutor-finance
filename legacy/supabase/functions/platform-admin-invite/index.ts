// Administrator-only invitation. Uses the caller's verified Supabase session
// and the database administrator allowlist; never accepts an actor ID/role
// from the request body. The service key is kept in Edge Function secrets.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const site=new URL(Deno.env.get("PLATFORM_ADMIN_SITE_URL")||"https://profiprofit.com").origin;
const cors={"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const origin=req.headers.get("Origin");if(origin&&origin!==site)return reply({error:"Origin not allowed"},403);
 const authorization=req.headers.get("Authorization");
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!key)return reply({error:"Server configuration unavailable"},503);
 if(!authorization?.startsWith("Bearer "))return reply({error:"Authentication required"},401);
 const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authError}=await caller.auth.getUser();
 if(authError||!user)return reply({error:"Authentication required"},401);
 const {data:admin,error:roleError}=await caller.rpc("platform_admin_is_admin");
 if(roleError||admin!==true)return reply({error:"Not authorized"},403);
 let body:Record<string,unknown>;try{body=await req.json();if(!body||typeof body!=="object"||Array.isArray(body))throw Error();}catch{return reply({error:"Invalid request"},400);}
 const name=typeof body.name==="string"?body.name.trim():"",email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
 if(!name||name.length>160||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return reply({error:"Valid name and email required"},400);
 const reissueId=body.reissueTeacherId;
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const reservationArgs={p_actor_id:user.id,p_email:email};
 let request;
 if(reissueId!==undefined){
  if(typeof reissueId!=="string"||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(reissueId))return reply({error:"Invalid recipient"},400);
  const verifiedExpiry=Number(Deno.env.get("PLATFORM_ADMIN_VERIFIED_INVITE_EXPIRY_SECONDS"));
  if(!Number.isSafeInteger(verifiedExpiry)||verifiedExpiry<1||verifiedExpiry>604800)return reply({code:"reissue_disabled",error:"Invitation expiry has not been verified"},503);
  request=db.rpc("platform_reserve_teacher_reissue",{...reservationArgs,p_teacher_id:reissueId,p_minimum_age_seconds:Math.max(86400,verifiedExpiry)});
 }else request=db.rpc("platform_reserve_teacher_invite",reservationArgs);
 const {data:reservation,error:reserveError}=await request;
 if(reserveError||!reservation)return reply({code:"reservation_failed",error:"Could not record the invitation request. No email was sent."},503);
 if(reservation.status==="account_exists")return reply({code:"account_exists",error:"An account already exists for this email."},409);
 if(reservation.status==="reserved_or_sent")return reply({code:"reserved_or_sent",error:"An invitation is already pending or was sent. No second email was sent."},409);
 if(reservation.status==="reissue_unavailable")return reply({code:"reissue_unavailable",error:"No eligible expired invitation for this recipient."},409);
 if(reservation.status!=="reserved"||!reservation.attempt_id)return reply({code:"reservation_failed",error:"Could not confirm an invitation reservation."},503);
 const uncertain=()=>reply({code:"delivery_unconfirmed",error:"Delivery or audit could not be confirmed. Check the invitation history before any manual retry."},503);
 const {data,error}=await db.auth.admin.inviteUserByEmail(email,{data:{full_name:name,name,platform_invited:true},redirectTo:site+"/?teacher-invite=1"});
 if(error||!data?.user){
  // The provider may have accepted the message before its response was lost.
  // Keep the reservation even if GoTrue reports an SMTP error.
  await db.rpc("platform_finish_teacher_invite",{p_attempt_id:reservation.attempt_id,p_teacher_id:null,p_delivery_failed:true});
  return uncertain();
 }
 const {data:status,error:finishError}=await db.rpc("platform_finish_teacher_invite",{p_attempt_id:reservation.attempt_id,p_teacher_id:data.user.id,p_delivery_failed:false});
 if(finishError||status!=="sent")return uncertain();
 return reply({ok:true,teacher_id:data.user.id});
});
