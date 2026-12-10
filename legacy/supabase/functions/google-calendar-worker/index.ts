// Server-only single-claim worker. No browser CORS, no scheduler installed here.
import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
import {executeCalendarWorker} from "../_shared/google-calendar-worker.ts";
const env=(k:string)=>Deno.env.get(k)||"";
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function authorizeDispatch(req:Request){
 const token=req.headers.get("X-Calendar-Worker-Token")||"";
 if(!/^[0-9]{10}\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token))return false;
 const url=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)return false;
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await db.rpc("pp_google_calendar_worker_authorize",{p_token:token});
 return !error&&data===true;
}
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({code:"method_not_allowed"},405);
 try{if(!await authorizeDispatch(req))return reply({code:"not_authorized"},403);}catch{return reply({code:"not_authorized"},403);}
 if(env("GOOGLE_CALENDAR_ENABLED")!=="true"||env("GOOGLE_CALENDAR_WORKER_ENABLED")!=="true")return reply({state:"disabled"},503);
 // Explicit flag keeps the first scheduled trial read-only by default.
 const apply=env("GOOGLE_CALENDAR_WORKER_APPLY_ENABLED")==="true";
 try{return reply(await executeCalendarWorker({apply}));}catch{return reply({code:"worker_failed"},503);}
});
