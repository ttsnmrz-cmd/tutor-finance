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
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await db.auth.admin.inviteUserByEmail(email,{data:{full_name:name,name,platform_invited:true},redirectTo:site+"/?teacher-invite=1"});
 if(error||!data.user){console.warn("Invitation failed",error?.code||"unknown");return reply({error:"Invitation failed. Account may already exist or email delivery may be unavailable."},409);}
 const {error:auditError}=await db.from("platform_admin_audit").insert({actor_id:user.id,teacher_id:data.user.id,action:"invite",reason:"Email invitation sent"});
 if(auditError)console.warn("Invitation audit recording failed",auditError.code);
 return reply({ok:true,teacher_id:data.user.id,audit_recorded:!auditError});
});
