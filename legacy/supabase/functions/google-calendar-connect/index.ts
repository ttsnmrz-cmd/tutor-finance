// Optional calendar connection; explicit import/link and guarded staging move, no background sync.
import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
import {importCredentialKey,prepareCalendarAuthorization,finishCalendarAuthorization,hashSecret,refreshCalendarAccess,revokeCalendarGrant,GoogleCalendarOAuthError} from "../_shared/google-calendar-oauth.mjs";
import {listTeachingCalendars} from "../_shared/google-calendar-list.mjs";
import {listCalendarWindow} from "../_shared/google-calendar-reader.mjs";
import {normalizeEvent} from "../_shared/google-calendar-core.mjs";
import {manualCancellationReviews,validateManualMove,validateManualCancellation} from "../_shared/google-calendar-sync.mjs";
import {executeCalendarWorker} from "../_shared/google-calendar-worker.ts";
import {runCalendarPilot} from "../_shared/google-calendar-pilot.mjs";
import {activationReview} from "../_shared/google-calendar-activation.mjs";
import {mappingPreview,validateMappingChoice,validateExistingLessonLinks,validateNewLessonImports} from "../_shared/google-calendar-mapping.mjs";
const site=Deno.env.get("GOOGLE_CALENDAR_SITE_ORIGIN")||"";
const cors={"Access-Control-Allow-Origin":site,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const env=(name:string)=>Deno.env.get(name)||"";
const safeError=(error:unknown)=>error instanceof GoogleCalendarOAuthError?error.kind:"calendar_request_failed";
Deno.serve(async req=>{
 if(!site||req.headers.get("Origin")!==site)return reply({code:"origin_not_allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply({code:"method_not_allowed"},405);
 if(env("GOOGLE_CALENDAR_ENABLED")!=="true")return reply({code:"integration_not_enabled"},503);
 const authorization=req.headers.get("Authorization");
 if(!authorization?.startsWith("Bearer "))return reply({code:"authentication_required"},401);
 const url=env("SUPABASE_URL"),anon=env("SUPABASE_ANON_KEY"),service=env("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return reply({code:"configuration_unavailable"},503);
 const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authError}=await caller.auth.getUser();
 if(authError||!user)return reply({code:"authentication_required"},401);
 const {data:access,error:accessError}=await caller.rpc("get_platform_access_state");
 if(accessError||access?.access_status!=="active")return reply({code:"not_authorized"},403);
 let body:Record<string,unknown>;
 try{
  const raw=await req.text();if(raw.length>16000)throw Error();
  body=JSON.parse(raw);if(!body||typeof body!=="object"||Array.isArray(body))throw Error();
 }catch{return reply({code:"invalid_request"},400);}
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const teacherId=user.id;
 const rpc=async(action:string,args:Record<string,unknown>={})=>{
  const {data,error}=await db.rpc("pp_google_calendar_control",{p_teacher:teacherId,p_action:action,p_args:args});
  if(error)throw Error(["40001","55P03","23505"].includes(error.code)?"stale_calendar_generation":"calendar_store_failed");
  return data;
 };
 try{
  const status=await rpc("status");
  const generation=status.generation;
  if(body.action==="status")return reply({...status,activationEnabled:env("GOOGLE_CALENDAR_ACTIVATION_ENABLED")==="true"});
  if(body.action==="refresh_schedule"){
   if(status.mode!=="google"||status.setup!=="active")return reply({state:"inactive",mode:"native"});
   if(env("GOOGLE_CALENDAR_WORKER_ENABLED")!=="true")return reply({state:"disabled",mode:"google",health:status.health,lastSyncAt:status.lastSyncAt,generation});
   if(typeof body.force!=="boolean")return reply({code:"invalid_request"},400);
   const result=await executeCalendarWorker({teacherId,force:body.force,apply:env("GOOGLE_CALENDAR_WORKER_APPLY_ENABLED")==="true"});
   const latest=await rpc("status");
   return reply({...result,mode:latest.mode,health:latest.health,lastSyncAt:latest.lastSyncAt,generation:latest.generation});
  }
  if(body.action==="native")return reply(await rpc("native",{generation}));
  if(body.action==="cancel"){
   const stateHash=await hashSecret(body.state),proofHash=await hashSecret(body.browserProof);
   const result=await rpc("cancel",{generation,stateHash,proofHash});
   return result?reply(result):reply({code:"invalid_or_expired_state"},409);
  }
  const config={clientId:env("GOOGLE_CALENDAR_CLIENT_ID"),clientSecret:env("GOOGLE_CALENDAR_CLIENT_SECRET"),redirectUri:env("GOOGLE_CALENDAR_REDIRECT_URI"),allowLocalhost:env("GOOGLE_CALENDAR_ALLOW_LOCALHOST")==="true"};
  if(body.action==="disconnect"){
   if(body.confirmed!==true)return reply({code:"confirmation_required"},400);
   const detached=await rpc("disconnect",{generation});
   // The local disconnect has committed. Even missing encryption configuration
   // cannot make the platform dependent on Google or restore the old grant.
   let revoked=!detached?.refreshBox;
   if(detached?.refreshBox){
    try{
     const k=await readKey();
     revoked=(await revokeCalendarGrant({key:k,teacherId,googleSubject:detached.googleSubject,refreshBox:detached.refreshBox,signal:AbortSignal.timeout(10000)})).revoked;
    }catch{revoked=false;}
   }
   return reply({mode:"native",setup:"not_started",revoked});
  }
  const key=await readKey();
  const signal=AbortSignal.timeout(20000);
  if(body.action==="begin"){
   if(new URL(config.redirectUri).origin!==site)return reply({code:"configuration_unavailable"},503);
   const result=await prepareCalendarAuthorization({config,key,teacherId,generation:generation+1,browserProof:body.browserProof});
   const p=result.pending;
   await rpc("begin",{generation,stateHash:p.stateHash,proofHash:p.proofHash,verifierBox:p.verifierBox,expiresAt:new Date(p.expiresAt).toISOString()});
   return reply({authorizeUrl:result.authorizeUrl});
  }
  if(body.action==="finalize"){
   const grant=await finishCalendarAuthorization({config,key,teacherId,state:body.state,browserProof:body.browserProof,code:body.code,signal,consumePending:async q=>rpc("consume",{generation,stateHash:q.stateHash,proofHash:q.proofHash})});
   return reply(await rpc("save_grant",{generation:grant.generation,googleSubject:grant.googleSubject,refreshBox:grant.refreshBox}));
  }
  if(body.action==="pilot_sync"){
   if(env("GOOGLE_CALENDAR_WORKER_ENABLED")==="true")return reply({code:"use_shared_worker"},409);
   if(env("GOOGLE_CALENDAR_PILOT_SYNC_ENABLED")!=="true"||status.mode!=="google"||status.setup!=="active"||!["ready","unavailable"].includes(status.health))return reply({code:"pilot_sync_not_eligible"},409);
   if(typeof body.apply!=="boolean"||body.generation!==generation||(body.apply===true&&body.confirmed!==true))return reply({code:"stale_calendar_generation"},409);
   const scoped={...status,teacherId};
   const write=async(name:string,field:string,choice:unknown,expected:number)=>{
    const {data,error}=await db.rpc(name,{p_teacher:teacherId,p_connection:status.connectionId,p_calendar:status.calendarId,p_generation:expected,[field]:choice});
    if(error)throw Error(["40001","55P03","23505"].includes(error.code)?"stale_calendar_generation":"calendar_store_failed");
    return data;
   };
   const result=await runCalendarPilot({enabled:true,apply:body.apply,current:scoped,ticket:scoped,
    readEvents:async()=>{
     const grant=await rpc("grant",{generation});
     const accessToken=await refreshCalendarAccess({config,key,teacherId,googleSubject:grant.googleSubject,refreshBox:grant.refreshBox,signal});
     if(accessToken.refreshBox!==grant.refreshBox)await rpc("rotate",{generation,googleSubject:grant.googleSubject,oldRefreshBox:grant.refreshBox,refreshBox:accessToken.refreshBox});
     const start=new Date(),end=new Date(start.getTime()+60*86400000);
     return listCalendarWindow({accessToken:accessToken.accessToken,calendarId:status.calendarId,timeMin:start.toISOString(),timeMax:end.toISOString(),signal});
    },
    readContext:()=>rpc("mapping_context",{generation}),
    readCurrent:async()=>({...await rpc("status"),teacherId}),
    writeMove:(move:unknown,g:number)=>write("pp_google_calendar_auto_schedule","p_move",move,g),
    writeCancel:(cancel:unknown,g:number)=>write("pp_google_calendar_auto_cancel","p_cancel",cancel,g)
   });
   return reply(result);
  }
  if(!["calendars","select","events","mapping","sync_preview","activation_preview","activate","confirm_move","confirm_cancel","save_binding","confirm_links","confirm_imports"].includes(String(body.action)))return reply({code:"invalid_action"},400);
  if(body.action==="select"&&status.setup!=="consented")return reply({code:"calendar_selection_not_eligible"},409);
  if(["events","mapping","sync_preview","activation_preview","activate","confirm_move","confirm_cancel","save_binding","confirm_links","confirm_imports"].includes(String(body.action))&&(!status.calendarId||!["authorized","review_ready","active"].includes(status.setup)))return reply({code:"calendar_not_selected"},409);
  if(["save_binding","confirm_links","confirm_imports"].includes(String(body.action))&&(body.generation!==generation||status.mode!=="native"||status.setup!=="authorized"))return reply({code:"stale_calendar_generation"},409);
  if(body.action==="confirm_move"&&(env("GOOGLE_CALENDAR_MANUAL_MOVE_ENABLED")!=="true"||status.mode!=="native"||status.setup!=="authorized"||body.confirmed!==true||body.generation!==generation))return reply({code:"move_not_eligible"},409);
  if(body.action==="confirm_cancel"&&(env("GOOGLE_CALENDAR_MANUAL_CANCEL_ENABLED")!=="true"||status.mode!=="native"||status.setup!=="authorized"||body.confirmed!==true||body.cancelStatus!=="cancelled_free"||body.generation!==generation))return reply({code:"cancel_not_eligible"},409);
  if(["activation_preview","activate"].includes(String(body.action))){
   if(env("GOOGLE_CALENDAR_ACTIVATION_ENABLED")!=="true"||status.mode!=="native"||status.setup!=="authorized")return reply({code:"activation_not_eligible"},409);
   if(body.action==="activate"&&(body.confirmed!==true||body.generation!==generation||typeof body.previewId!=="string"))return reply({code:"stale_activation_review"},409);
  }
  const grant=await rpc("grant",{generation});
  const accessToken=await refreshCalendarAccess({config,key,teacherId,googleSubject:grant.googleSubject,refreshBox:grant.refreshBox,signal});
  // Compare-and-swap only if Google rotated the refresh token. Reject an
  // in-flight operation after disconnect or grant replacement.
  if(accessToken.refreshBox!==grant.refreshBox)await rpc("rotate",{generation,googleSubject:grant.googleSubject,oldRefreshBox:grant.refreshBox,refreshBox:accessToken.refreshBox});
  const assertCurrent=async()=>{const current=await rpc("status");if(current.generation!==generation)throw Error("stale_calendar_generation");};
  if(["events","mapping","sync_preview","activation_preview","activate","confirm_move","confirm_cancel","save_binding","confirm_links","confirm_imports"].includes(String(body.action))){
   const start=new Date(),end=new Date(start.getTime()+60*86400000);
   const events=await listCalendarWindow({accessToken:accessToken.accessToken,calendarId:status.calendarId,timeMin:start.toISOString(),timeMax:end.toISOString(),signal});
   await assertCurrent();
   if(body.action==="events")return reply({events:events.map(normalizeEvent).filter(e=>e&&e.status==="confirmed"&&e.startMs>=start.getTime()),windowDays:60});
   const context=await rpc("mapping_context",{generation});
   // The database also rejects stale or suppressed links in the write transaction.
   if(["mapping","activation_preview","activate","save_binding","confirm_links","confirm_imports"].includes(String(body.action))){
    const {data:suppressions,error}=await db.rpc("pp_google_calendar_suppressions",{p_teacher:teacherId,p_connection:status.connectionId,p_calendar:status.calendarId,p_generation:generation});
    if(error||!Array.isArray(suppressions))throw Error("calendar_store_failed");
    context.suppressions=suppressions;
   }
   if(body.action==="activation_preview"||body.action==="activate"){
    const review=await activationReview({...context,teacherId,connectionId:status.connectionId,calendarId:status.calendarId,events,now:Date.now()},generation);
    await assertCurrent();
    if(body.action==="activation_preview")return reply(review);
    if(body.previewId!==review.previewId)return reply({code:"stale_activation_review"},409);
    const {data,error}=await db.rpc("pp_google_calendar_activate",{p_teacher:teacherId,p_connection:status.connectionId,p_calendar:status.calendarId,p_generation:generation,p_preview:review.previewId});
    if(error)throw Error(["40001","55P03","23505"].includes(error.code)?"stale_calendar_generation":"calendar_store_failed");
    return reply(data);
   }
   if(body.action==="sync_preview"||body.action==="confirm_move"||body.action==="confirm_cancel"){
    const input={...context,teacherId,connectionId:status.connectionId,calendarId:status.calendarId,events,now:Date.now()};
    if(body.action==="sync_preview"){
     const proposals=manualCancellationReviews(input);
     await assertCurrent();
     return reply({generation,windowDays:60,dryRun:true,manualMoveEnabled:env("GOOGLE_CALENDAR_MANUAL_MOVE_ENABLED")==="true"&&status.mode==="native"&&status.setup==="authorized",manualCancelEnabled:env("GOOGLE_CALENDAR_MANUAL_CANCEL_ENABLED")==="true"&&status.mode==="native"&&status.setup==="authorized",proposals});
    }
    if(body.action==="confirm_cancel"){
     let cancellation;
     try{cancellation=validateManualCancellation(input,body.choice);}catch{return reply({code:"stale_cancel_review"},409);}
     const {data,error}=await db.rpc("pp_google_calendar_manual_cancel",{p_teacher:teacherId,p_generation:generation,p_cancel:cancellation});
     if(error)throw Error(["40001","55P03","23505"].includes(error.code)?"stale_calendar_generation":"calendar_store_failed");
     return reply(data);
    }
    let move;
    try{move=validateManualMove(input,body.choice);}catch{return reply({code:"stale_move_review"},409);}
    // The RPC rechecks generation and saved baseline under locks.
    const {data,error}=await db.rpc("pp_google_calendar_manual_schedule",{p_teacher:teacherId,p_generation:generation,p_move:move});
    if(error)throw Error(["40001","55P03","23505"].includes(error.code)?"stale_calendar_generation":"calendar_store_failed");
    return reply(data);
   }
   const preview=mappingPreview({...context,teacherId,connectionId:status.connectionId,calendarId:status.calendarId,events,now:start.getTime()});
   if(body.action==="mapping")return reply({...preview,generation,windowDays:60});
   if(body.action==="confirm_links"){
    if(body.confirmed!==true)return reply({code:"confirmation_required"},400);
    let links;
    try{links=validateExistingLessonLinks({context:{...context,teacherId,connectionId:status.connectionId,calendarId:status.calendarId,events,now:Date.now()},choices:body.choices});}
    catch{return reply({code:"stale_link_review"},409);}
    const saved=await rpc("confirm_links",{generation,links});
    return reply({generation:saved.generation,linked:links.length});
   }
   if(body.action==="confirm_imports"){
    if(body.confirmed!==true)return reply({code:"confirmation_required"},400);
    let imports;
    try{imports=validateNewLessonImports({context:{...context,teacherId,connectionId:status.connectionId,calendarId:status.calendarId,events,now:Date.now()},choices:body.choices});}
    catch{return reply({code:"stale_import_review"},409);}
    const saved=await rpc("confirm_imports",{generation,imports});
    return reply({generation:saved.generation,imported:imports.length});
   }
   let choice;
   try{choice=validateMappingChoice({preview,kind:body.kind,googleId:body.googleId,studentId:body.studentId,ignored:body.ignored});}
   catch{return reply({code:"invalid_mapping"},400);}
   // Only metadata is changed; never create or modify a lesson here.
   const saved=await rpc("save_binding",{...choice,generation});
   return reply({generation:saved.generation});
  }
  const calendars=await listTeachingCalendars({accessToken:accessToken.accessToken,signal});
  await assertCurrent();
  if(body.action==="calendars")return reply({calendars});
  if(typeof body.calendarId!=="string"||!calendars.some(c=>c.id===body.calendarId))return reply({code:"calendar_not_available"},400);
  return reply(await rpc("select",{generation,calendarId:body.calendarId}));
 }catch(error){
  if(error instanceof Error&&error.message==="stale_calendar_generation")return reply({code:"stale_calendar_generation"},409);
  return reply({code:safeError(error)},400);
 }
});
async function readKey(){
 const encoded=env("GOOGLE_CALENDAR_ENCRYPTION_KEY");
 if(!/^[A-Za-z0-9_-]{43}$/.test(encoded))throw Error("configuration_unavailable");
 const raw=Uint8Array.from(atob(encoded.replace(/-/g,"+").replace(/_/g,"/")+"="),c=>c.charCodeAt(0));
 return importCredentialKey(raw);
}
