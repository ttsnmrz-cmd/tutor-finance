// Deploy with --no-verify-jwt: only the public snapshot reader is anonymous.
// Owner actions verify the user via Auth, never via a client-supplied ID.
import {check,Invalid,prepare,uuid} from './validation.mjs';
const base=Deno.env.get('SUPABASE_URL')!;
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const service={apikey:key,Authorization:'Bearer '+key};
const bucket=base+'/storage/v1/object/teacher-documents';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const json=(data:unknown,status=200)=>Response.json(data,{headers:cors,status});
const denied=()=>json({error:'Unavailable'},404);
async function rpc(name:string,args:object){
  const res=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{...service,'Content-Type':'application/json'},body:JSON.stringify(args)});
  if(!res.ok)throw new Invalid();
  return await res.json();
}
async function owner(req:Request){
  const Authorization=req.headers.get('authorization');
  if(!Authorization?.startsWith('Bearer '))return null;
  const res=await fetch(base+'/auth/v1/user',{headers:{apikey:key,Authorization}});
  if(!res.ok)return null;
  const {id}=await res.json();
  return uuid.test(id)?id:null;
}
async function read(req:Request){
  const {id,slug}=await req.json();
  if(typeof id!=='string'||!uuid.test(id))return denied();
  const teacher=slug==null?await owner(req):null;
  if(!teacher && !(typeof slug==='string'&&/^[a-f0-9]{32}$/.test(slug)))return denied();
  const locate=()=>rpc('teacher_intro_document',{p_owner:teacher,p_slug:slug??null,p_id:id});
  const doc=await locate();
  if(!doc)return denied();
  const res=await fetch(bucket+'/'+doc.path,{headers:service});
  if(!res.ok)return denied();
  const bytes=await res.arrayBuffer();
  // Recheck after fetching: a withdrawal or replacement could have raced us.
  if((await locate())?.path!==doc.path)return denied();
  return new Response(bytes,{headers:{...cors,'Content-Type':doc.mime,'Content-Disposition':'attachment','Content-Security-Policy':"default-src 'none'; sandbox"}});
}
async function remove(ownerId:string,ids:string[]){
  if(!ids.length)return;
  try{
    const res=await fetch(bucket,{method:'DELETE',headers:{...service,'Content-Type':'application/json'},body:JSON.stringify({prefixes:ids.map(id=>ownerId+'/'+id)})});
    if(!res.ok)throw new Error();
    await res.body?.cancel();
  }catch{console.error('Teacher document cleanup pending');}
}
Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  if(req.method!=='POST')return denied();
  try{
    if(req.headers.get('content-type')?.startsWith('application/json'))return await read(req);
    const uid=await owner(req);
    if(!uid)return denied();
    check(Number(req.headers.get('content-length')||0)<=54*1024*1024);
    const form=await req.formData();
    const action=String(form.get('action'));
    check(['hide','save','update_public','publish_public'].includes(action));
    const {profile,uploads}=action==='hide'?{profile:null,uploads:[]}:await prepare(form);
    const uploaded:string[]=[];
    let committing=false;
    try{
      for(const {id,file} of uploads){
        const res=await fetch(bucket+'/'+uid+'/'+id,{method:'POST',headers:{...service,'Content-Type':file.type,'Cache-Control':'0','x-upsert':'false'},body:file});
        if(!res.ok)throw new Error('upload');
        uploaded.push(id);
        await res.body?.cancel();
      }
      committing=true;
      const result=await rpc('commit_teacher_intro',{owner_id:uid,p_action:action,p_profile:profile,p_new:uploaded});
      await remove(uid,result.retired);
      return json(result.state);
    }catch(error){
      // Never delete a possibly committed file after an ambiguous transport failure.
      if(!committing||error instanceof Invalid)await remove(uid,uploaded);
      throw error;
    }
  }catch(error){return json({error:'Request failed'},error instanceof Invalid?400:500)}
});
