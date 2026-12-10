import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
import {importCredentialKey,refreshCalendarAccess,GoogleCalendarOAuthError} from "./google-calendar-oauth.mjs";
import {listCalendarWindow} from "./google-calendar-reader.mjs";
import {runCalendarPilot} from "./google-calendar-pilot.mjs";
const env=(k:string)=>Deno.env.get(k)||"";
export async function executeCalendarWorker({teacherId=null,force=false,apply=false}:{teacherId?:string|null,force?:boolean,apply?:boolean}={}){
 const url=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY"),encoded=env("GOOGLE_CALENDAR_ENCRYPTION_KEY");
 if(!url||!key||!/^[A-Za-z0-9_-]{43}$/.test(encoded))throw Error('configuration_unavailable');
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const rpc=async(name:string,args:Record<string,unknown>={})=>{
  const {data,error}=await db.rpc(name,args);
  if(error)throw Error(["40001","55P03","23505"].includes(error.code)?"stale_calendar_generation":"calendar_store_failed");
  return data;
 };
 let ticket;
 try{ticket=await rpc("pp_google_calendar_worker_claim",{p_teacher:teacherId,p_force:force});}catch{throw Error('claim_failed');}
 if(!ticket)return {state:"not_due",claimed:0,applied:0,dryRun:!apply};
 let result="unavailable",generation=ticket.generation,reviews=0,applied=0;
 try{
  const credentialKey=await importCredentialKey(Uint8Array.from(atob(encoded.replace(/-/g,"+").replace(/_/g,"/")+"="),c=>c.charCodeAt(0)));
  const config={clientId:env("GOOGLE_CALENDAR_CLIENT_ID"),clientSecret:env("GOOGLE_CALENDAR_CLIENT_SECRET"),redirectUri:env("GOOGLE_CALENDAR_REDIRECT_URI"),allowLocalhost:env("GOOGLE_CALENDAR_ALLOW_LOCALHOST")==="true"};
  const control=(action:string,args:Record<string,unknown>={})=>rpc("pp_google_calendar_control",{p_teacher:ticket.teacherId,p_action:action,p_args:args});
  const write=(name:string,field:string,choice:unknown,g:number)=>rpc(name,{p_teacher:ticket.teacherId,p_connection:ticket.connectionId,p_calendar:ticket.calendarId,p_generation:g,[field]:choice});
  const signal=AbortSignal.timeout(20000);
  const step=await runCalendarPilot({enabled:true,apply,current:ticket,ticket,
   readEvents:async()=>{
    const grant=await control("grant",{generation});
    const access=await refreshCalendarAccess({config,key:credentialKey,teacherId:ticket.teacherId,googleSubject:grant.googleSubject,refreshBox:grant.refreshBox,signal});
    if(access.refreshBox!==grant.refreshBox)await control("rotate",{generation,googleSubject:grant.googleSubject,oldRefreshBox:grant.refreshBox,refreshBox:access.refreshBox});
    const start=new Date(),end=new Date(start.getTime()+60*86400000);
    return listCalendarWindow({accessToken:access.accessToken,calendarId:ticket.calendarId,timeMin:start.toISOString(),timeMax:end.toISOString(),signal});
   },
   readContext:()=>control("mapping_context",{generation}),
   readCurrent:async()=>({...await control("status"),teacherId:ticket.teacherId}),
   writeMove:(move:unknown,g:number)=>write("pp_google_calendar_auto_schedule","p_move",move,g),
   writeCancel:(cancel:unknown,g:number)=>write("pp_google_calendar_auto_cancel","p_cancel",cancel,g)
  });
  result=step.state==="blocked"?"stale":step.state==="applied"?"applied":"idle";
  applied=step.applied;reviews=step.reviews.length;
  if(applied)generation=step.generation;
 }catch(e){
  result=e instanceof GoogleCalendarOAuthError&&e.kind==="reconnect_required"?"reconnect_required":e instanceof Error&&e.message==="stale_calendar_generation"?"stale":"unavailable";
 }
 try{
  const finished=await rpc("pp_google_calendar_worker_finish",{p_teacher:ticket.teacherId,p_connection:ticket.connectionId,p_lease:ticket.leaseId,p_generation:generation,p_result:result,p_reviews:reviews});
  return {state:finished?result:"stale",claimed:1,applied,reviews,dryRun:!apply};
 }catch{throw Error("finish_failed");}
}
