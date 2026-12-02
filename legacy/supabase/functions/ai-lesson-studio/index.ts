import {createStudioHandler,type StudioBackend} from './handler.ts';
import {MOCK_MODEL,MOCK_RESERVE_MICROS} from '../../../../classroom-app/src/ai/lesson.ts';

const url=Deno.env.get('SUPABASE_URL')??'';
const anon=Deno.env.get('SUPABASE_ANON_KEY')??'';
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
const teacher=(Deno.env.get('AI_STUDIO_TEACHER_ID')??'').toLowerCase();
const configured=Number(Deno.env.get('AI_STUDIO_BUDGET_MICROS')??'5000000');
const budget=Number.isSafeInteger(configured)&&configured>=0&&configured<=50_000_000?configured:0;
const origin=Deno.env.get('AI_STUDIO_ORIGIN')??'https://profiprofit.com';
const enabled=Deno.env.get('AI_STUDIO_ENABLED')==='true'&&!!(url&&anon&&service);

async function rest(path:string,body?:object){
 const response=await fetch(url+'/rest/v1/'+path,{method:body?'POST':'GET',headers:{
  apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'
 },body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('Storage unavailable');
 return await response.json();
}
const backend:StudioBackend={
 async user(authorization){
  const response=await fetch(url+'/auth/v1/user',{headers:{authorization,apikey:anon},signal:AbortSignal.timeout(5000)});
  if(response.status===401||response.status===403)return null;
  if(!response.ok)throw Error('Auth unavailable');
  const user=await response.json();
  return user.role==='authenticated'&&typeof user.id==='string'?user.id:null;
 },
 reserve:(teacher,id)=>rest('rpc/reserve_ai_lesson',{p_teacher:teacher,p_request:id,p_model:MOCK_MODEL,p_reserve:MOCK_RESERVE_MICROS,p_budget:budget}),
 settle:(teacher,id,status,result,uncertain)=>rest('rpc/settle_ai_lesson',{p_teacher:teacher,p_request:id,p_status:status,p_charge:uncertain?null:0,p_input:uncertain?null:0,p_output:uncertain?null:0,p_result:result}),
 async get(teacher,id){
  const rows=await rest('ai_lesson_requests?select=status,created_at,result,charged_micros&teacher_id=eq.'+teacher+'&request_id=eq.'+id);
  return rows[0]??null;
 },
 async spent(teacher){
  const month=new Date();month.setUTCDate(1);month.setUTCHours(0,0,0,0);
  const rows=await rest('ai_lesson_requests?select=reserved_micros,charged_micros&teacher_id=eq.'+teacher+'&created_at=gte.'+encodeURIComponent(month.toISOString()));
  return rows.reduce((total:number,row:{reserved_micros:number;charged_micros:number|null})=>total+(row.charged_micros??row.reserved_micros),0);
 }
};
Deno.serve(createStudioHandler({enabled,teacher,origin,budget},backend));
