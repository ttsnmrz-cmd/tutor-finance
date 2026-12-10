import { createHandler } from "./handler.mjs";
// External webhook: gateway verify_jwt=false ONLY for this function.
// HMAC is checked before any DB access. The service key stays inside Edge.
Deno.serve(createHandler({
  secret: Deno.env.get("PP_BACKUP_HEALTH_SECRET"),
  write: async (body: {p_database:string;p_weekly:string|null}) => {
    const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if(!url||!key)throw Error("configuration");
    const result=await fetch(url+"/rest/v1/rpc/record_verified_backup_health",{
      method:"POST",headers:{apikey:key,authorization:"Bearer "+key,"content-type":"application/json"},
      body:JSON.stringify(body),signal:AbortSignal.timeout(10000),redirect:"error",
    });
    if(!result.ok)throw Error("write");
    return await result.json();
  },
}));
