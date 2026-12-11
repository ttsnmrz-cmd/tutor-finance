// Event-driven worker. No client invocation, no scheduled poll.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { homeworkMessage, currentEvent } from "./message.mjs";
const url=Deno.env.get("SUPABASE_URL")||"";
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const secret=Deno.env.get("HOMEWORK_NOTIFY_SECRET")||"";
const bot=Deno.env.get("TELEGRAM_BOT_TOKEN")||"";
const enabled=Deno.env.get("ENABLE_TELEGRAM_HOMEWORK_NOTIFICATIONS")==="true";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(body:unknown,status=200)=>Response.json(body,{status});
async function equalSecret(a:string,b:string){
 const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)).then(v=>new Uint8Array(v))));
 let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 if(!url||!service||secret.length<32)return reply({error:"Not configured"},503);
 if(!await equalSecret(req.headers.get("x-homework-secret")||"",secret))return reply({error:"Unauthorized"},401);
 const body=await req.json().catch(()=>null);
 const id=body?.event_id;
 if(typeof id!=="string"||!uuid.test(id))return reply({error:"Invalid event"},400);
 // Dry run never claims or sends. Separate test bot and isolated data required to enable delivery.
 if(!enabled)return reply({status:"disabled"});
 if(!bot)return reply({error:"Not configured"},503);
 const db=createClient(url,service,{auth:{persistSession:false}});
 const {data:event,error}=await db.from("telegram_homework_events").select("id,assignment_id,teacher_id,student_id,event_type,event_at,created_at,delivery_status").eq("id",id).maybeSingle();
 if(error)return reply({error:"Lookup failed"},503);
 if(!event||event.delivery_status!=="pending")return reply({status:"already_processed"});
 const [h,s,c]=await Promise.all([
  db.from("homework_assignments").select("id,title,status,assigned_at,submitted_at,reviewed_at,unassigned_at").eq("id",event.assignment_id).eq("student_id",event.student_id).eq("teacher_id",event.teacher_id).maybeSingle(),
  db.from("students").select("name,archived,telegram_chat_id,telegram_notify_homework").eq("id",event.student_id).eq("teacher_id",event.teacher_id).maybeSingle(),
  db.from("platform_teacher_controls").select("access_status,pause_until").eq("teacher_id",event.teacher_id).maybeSingle()
 ]);
 if(h.error||s.error||c.error)return reply({error:"Lookup failed"},503);
 let chat:string|number|null=null;
 const active=!c.data||c.data.access_status==="active"||(c.data.access_status==="paused"&&c.data.pause_until&&Date.parse(c.data.pause_until)<=Date.now());
 const valid=active&&s.data&&!s.data.archived&&currentEvent(event,h.data)&&Date.now()-Date.parse(event.created_at)<86400000;
 if(valid&&event.event_type==="submitted"){
  const p=await db.from("profiles").select("telegram_chat_id").eq("id",event.teacher_id).maybeSingle();
  if(p.error)return reply({error:"Lookup failed"},503);
  chat=p.data?.telegram_chat_id??null;
 }else if(valid&&s.data.telegram_notify_homework===true)chat=s.data.telegram_chat_id??null;
 if(!chat){
  const skipped=await db.from("telegram_homework_events").update({delivery_status:"skipped",reason:"not_current_or_eligible"}).eq("id",id).eq("delivery_status","pending");
  return skipped.error?reply({error:"Status update failed"},503):reply({status:"skipped"});
 }
 const claim=await db.from("telegram_homework_events").update({delivery_status:"claimed",claimed_at:new Date().toISOString()}).eq("id",id).eq("delivery_status","pending").select("id").maybeSingle();
 if(claim.error)return reply({error:"Claim failed"},503);
 if(!claim.data)return reply({status:"already_processed"});
 let accepted=false;
 try{
  const result=await fetch("https://api.telegram.org/bot"+bot+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chat,text:homeworkMessage(event.event_type,h.data.title,s.data.name),disable_web_page_preview:true}),signal:AbortSignal.timeout(8000)});
  const payload=await result.json().catch(()=>null);accepted=result.ok&&payload?.ok===true;
 }catch{/* Ambiguous delivery: do not retry automatically. */}
 const status=accepted?"sent":"unknown";
 const finish=await db.from("telegram_homework_events").update({delivery_status:status,delivered_at:accepted?new Date().toISOString():null,reason:accepted?null:"telegram_delivery_unconfirmed"}).eq("id",id).eq("delivery_status","claimed").select("delivery_status").maybeSingle();
 if(finish.error||finish.data?.delivery_status!==status){console.error("Homework delivery status unconfirmed; claim retained");return reply({error:"Status write failed"},503);}
 return reply({status});
});
