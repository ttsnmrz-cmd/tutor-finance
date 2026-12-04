import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

const anon=process.env.SNAPSHOT_ANON_JWT;
assert.ok(anon,'Synthetic JWT required');
const auth='http://127.0.0.1:55491',rest='http://127.0.0.1:55492';
const container='pp-feedback-acceptance-db-1';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function sql(input){
 const identity=spawnSync('docker',['inspect','--format','{{index .Config.Labels "com.docker.compose.project"}}',container],{encoding:'utf8'});
 assert.equal(identity.stdout.trim(),'pp-feedback-acceptance','Refusing to use any other database');
 const r=spawnSync('docker',['exec','-i','-u','postgres',container,'psql','-U','supabase_admin','-d','postgres','-XqAt','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
}
async function request(base,path,{token=anon,method='GET',body,prefer}={}){
 const response=await fetch(base+path,{method,headers:{apikey:token,Authorization:'Bearer '+token,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{data=raw}
 return {status:response.status,data};
}
async function ready(base,path){
 for(let i=0;i<90;i++){try{const r=await request(base,path);if(r.status===200)return;}catch{}await sleep(1000)}
 throw Error('Synthetic gateway unavailable: '+base+path);
}
async function teacherAccount(){
 const credentials={email:randomUUID()+'@example.test',password:'Test-only-'+randomUUID()};
 const signup=await request(auth,'/signup',{method:'POST',body:credentials});assert.equal(signup.status,200,JSON.stringify(signup.data));
 const login=await request(auth,'/token?grant_type=password',{method:'POST',body:credentials});assert.equal(login.status,200);
 return {id:login.data.user.id,token:login.data.access_token};
}
test('real local Supabase Auth and PostgREST enforce feedback ownership and completion',async()=>{
 await ready(auth,'/health');await ready(rest,'/');
 const a=await teacherAccount(),b=await teacherAccount();
 const fixture=readFileSync(new URL('./sql/lesson-feedback-fixture.sql',import.meta.url),'utf8');
 // Reuse the relational fixture, but use the actual Supabase roles and GoTrue users.
 const schema=fixture.slice(fixture.indexOf('CREATE TABLE public.lessons'),fixture.indexOf('INSERT INTO auth.users'));
 const rows=fixture.slice(fixture.indexOf('INSERT INTO public.lessons')).replaceAll('10000000-0000-0000-0000-000000000001',a.id).replaceAll('20000000-0000-0000-0000-000000000002',b.id);
 assert.ok(schema.includes('CREATE TABLE public.live_sessions')&&rows.includes(a.id));
 sql(schema+rows);
 sql(readFileSync(new URL('../legacy/supabase/drafts/20261203_lesson_feedback.sql',import.meta.url),'utf8'));
 const rpc=(who,name,body)=>request(rest,'/rpc/'+name,{token:who,method:'POST',body});
 const eligible=who=>rpc(who,'get_lesson_feedback_eligible_ids',{p_lesson_ids:[1,2,3,4,5,6]});
 let r;
 for(let i=0;i<30;i++){r=await eligible(a.token);if(r.status===200)break;await sleep(1000)}
 assert.equal(r.status,200,JSON.stringify(r.data));assert.deepEqual(r.data,[1,5]);
 const title=who=>rpc(who,'get_lesson_feedback_material_title',{p_lesson_id:5});
 assert.deepEqual(await title(a.token),{status:200,data:'Historical title'});
 assert.deepEqual(await title(b.token),{status:200,data:null});
 const get=who=>request(rest,'/lesson_feedback?select=lesson_id,outcome,teacher_feedback',{token:who});
 const write=(who,id,owner,text='')=>request(rest,'/lesson_feedback?on_conflict=lesson_id',{token:who,method:'POST',prefer:'resolution=merge-duplicates,return=representation',body:{lesson_id:id,teacher_id:owner,outcome:'partially_completed',teacher_feedback:text}});
 const denied=x=>assert.ok([401,403].includes(x.status),JSON.stringify(x));
 assert.equal((await write(a.token,5,a.id)).status,201);
 const text='Слова\n[pænθə]';
 assert.ok([200,201].includes((await write(a.token,5,a.id,text)).status),'upsert of existing feedback must succeed');
 assert.deepEqual((await get(a.token)).data,[{lesson_id:5,outcome:'partially_completed',teacher_feedback:text}]);
 assert.deepEqual((await get(b.token)).data,[]);
 for(const id of [2,3,4,6])denied(await write(a.token,id,a.id));
 denied(await write(a.token,1,b.id));denied(await write(b.token,5,b.id));
 denied(await get(anon));denied(await write(anon,5,a.id));denied(await title(anon));denied(await eligible(anon));
 sql("INSERT INTO public.fixture_access VALUES ('"+a.id+"','paused')");
 assert.equal((await get(a.token)).data.length,1);assert.deepEqual((await eligible(a.token)).data,[]);
 denied(await write(a.token,5,a.id,'overwrite'));
 sql("UPDATE public.fixture_access SET mode='blocked' WHERE teacher_id='"+a.id+"'");
 assert.deepEqual((await get(a.token)).data,[]);assert.equal((await title(a.token)).data,null);
 denied(await write(a.token,5,a.id,'overwrite'));
 assert.equal(sql("SELECT plain FROM public.calendar_live_notes WHERE lesson_id=5"),'Original notes');
 assert.equal(sql("SELECT teacher_feedback FROM public.lesson_feedback WHERE lesson_id=5"),text);
});
