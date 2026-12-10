// Server-only single-claim worker. No browser CORS, no scheduler installed here.
import {executeCalendarWorker} from "../_shared/google-calendar-worker.ts";
const env=(k:string)=>Deno.env.get(k)||"";
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function equalSecret(a:string,b:string){
 if(!a||!b||a.length>256||b.length<32)return false;
 const hash=async(s:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
 const x=await hash(a),y=await hash(b);let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({code:"method_not_allowed"},405);
 if(!await equalSecret(req.headers.get("X-Calendar-Worker-Secret")||"",env("GOOGLE_CALENDAR_WORKER_SECRET")))return reply({code:"not_authorized"},403);
 if(env("GOOGLE_CALENDAR_ENABLED")!=="true"||env("GOOGLE_CALENDAR_WORKER_ENABLED")!=="true")return reply({state:"disabled"},503);
 // Explicit flag keeps the first scheduled trial read-only by default.
 const apply=env("GOOGLE_CALENDAR_WORKER_APPLY_ENABLED")==="true";
 try{return reply(await executeCalendarWorker({apply}));}catch{return reply({code:"worker_failed"},503);}
});
