import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {importedPlan} from '../../src/exchange/model.ts';

const auth='http://127.0.0.1:55491';
const rest='http://127.0.0.1:55492';
const anon=process.env.SNAPSHOT_ANON_JWT;
const service=process.env.SNAPSHOT_SERVICE_JWT;
const db='pp-snapshot-acceptance-db-1';
function sql(input){
 const identity=spawnSync('docker',['inspect','--format','{{index .Config.Labels "com.docker.compose.project"}}',db],{encoding:'utf8'});
 assert.equal(identity.stdout.trim(),'pp-snapshot-acceptance');
 const result=spawnSync('docker',['exec','-i','-u','postgres',db,'psql','-d','postgres','-U','supabase_admin','-XqAt','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
}
async function authAccount(){
 const credentials={email:crypto.randomUUID()+'@example.test',password:'Test-only-'+crypto.randomUUID()};
 const post=(path)=>fetch(auth+path,{method:'POST',headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify(credentials)});
 assert.equal((await post('/signup')).status,200);
 const login=await post('/token?grant_type=password');
 assert.equal(login.status,200);
 return login.json();
}
test('real local Supabase Auth and PostgREST protect the mock studio, ledger and draft',async()=>{
 assert.ok(anon&&service,'Load the isolated test environment first');
 sql(await readFile(new URL('../../../legacy/supabase/drafts/20261202_ai_lesson_studio_mock.sql',import.meta.url),'utf8'));
 const teacher=await authAccount();
 const other=await authAccount();
 const origin='http://127.0.0.1:8775';
 let handler;
 const originalFetch=globalThis.fetch;
 const variables={SUPABASE_URL:rest,SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service,
  AI_STUDIO_ENABLED:'true',AI_STUDIO_TEACHER_ID:teacher.user.id,AI_STUDIO_ORIGIN:origin,AI_STUDIO_BUDGET_MICROS:'20000'};
 globalThis.Deno={env:{get:name=>variables[name]},serve:callback=>{handler=callback;}};
 globalThis.fetch=(url,options)=>{
  if(typeof url==='string'&&url.startsWith(rest+'/auth/v1/'))return originalFetch(auth+url.slice((rest+'/auth/v1').length),options);
  if(typeof url==='string'&&url.startsWith(rest+'/rest/v1/'))return originalFetch(rest+url.slice((rest+'/rest/v1').length),options);
  return originalFetch(url,options);
 };
 try{
  await import('../../../legacy/supabase/functions/ai-lesson-studio/index.ts');
  assert.ok(handler);
  const id=crypto.randomUUID();
  const input={topic:'School clubs',cefr:'A2',age:'Teens',minutes:45,objectives:'',requirements:'',homework:true,reserve:false};
  const call=(account,action,body={})=>handler(new Request(origin+'/ai',{method:'POST',headers:{
   Origin:origin,Authorization:'Bearer '+account.access_token
  },body:JSON.stringify({action,...body})}));
  assert.equal((await call(other,'generate',{id,input})).status,403);
  let result;
  for(let i=0;i<20;i++){
   result=await call(teacher,'generate',{id,input});
   if(result.status===200)break;
   assert.equal(result.status,503);
   await new Promise(resolve=>setTimeout(resolve,200));
  }
  assert.equal(result.status,200,await result.clone().text());
  const generated=await result.json();
  assert.equal(generated.costMicros,0);
  assert.equal((await call(teacher,'result',{id})).status,200);
  assert.equal((await call(other,'result',{id})).status,403);
  const headers=account=>({Authorization:'Bearer '+account.access_token,apikey:anon,'Content-Type':'application/json',Prefer:'return=representation'});
  const api=(account,path,method='GET',body)=>originalFetch(rest+'/'+path,{headers:headers(account),method,body:body?JSON.stringify(body):undefined});
  assert.equal((await api(teacher,'ai_lesson_requests')).status,403);
  assert.equal((await api(teacher,'rpc/reserve_ai_lesson','POST',{p_teacher:teacher.user.id,p_request:crypto.randomUUID(),p_model:'mock',p_reserve:1,p_budget:1})).status,403);
  const reserve=()=>originalFetch(rest+'/rpc/reserve_ai_lesson',{method:'POST',
   headers:{Authorization:'Bearer '+service,apikey:service,'Content-Type':'application/json'},
   body:JSON.stringify({p_teacher:teacher.user.id,p_request:crypto.randomUUID(),p_model:'mock',p_reserve:20000,p_budget:20000})
  }).then(response=>response.json());
  assert.deepEqual((await Promise.all([reserve(),reserve()])).sort(),['busy','reserved']);
  // Uses the same isolated plan table and owner policy as the Snapshot staging test.
  const plan=importedPlan(generated.exchange.plan);
  const saved=await api(teacher,'teaching_lesson_plans','POST',{id,teacher_id:teacher.user.id,section_id:null,revision:1,body:plan});
  assert.equal(saved.status,201,await saved.clone().text());
  assert.equal((await saved.json())[0].body.readiness,'draft');
  assert.deepEqual(await (await api(other,'teaching_lesson_plans?id=eq.'+id)).json(),[]);
 }finally{
  globalThis.fetch=originalFetch;
  delete globalThis.Deno;
 }
});
