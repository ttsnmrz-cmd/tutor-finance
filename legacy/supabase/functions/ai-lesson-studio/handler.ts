import {makeMockLesson,readLessonInput,validateGeneratedLesson,MOCK_MODEL,MOCK_RESERVE_MICROS,type LessonInput} from '../../../../classroom-app/src/ai/lesson.ts';

type Row={status:string;created_at?:string;result?:unknown;charged_micros?:number|null};
export type StudioBackend={
 user:(authorization:string)=>Promise<string|null>;
 reserve:(teacher:string,id:string)=>Promise<string>;
 settle:(teacher:string,id:string,status:'succeeded'|'failed',result:unknown,uncertain?:boolean)=>Promise<boolean>;
 get:(teacher:string,id:string)=>Promise<Row|null>;
 spent:(teacher:string)=>Promise<number>;
 generate?:(input:LessonInput,signal:AbortSignal)=>Promise<string>;
};
type Settings={enabled:boolean;teacher:string;origin:string;budget:number;timeoutMs?:number};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

async function readBody(request:Request){
 const reader=request.body?.getReader();
 if(!reader)throw Error('invalid_input');
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let bytes=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   bytes+=value.length;
   if(bytes>8192){await reader.cancel();throw Error('invalid_input');}
   text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
 }finally{reader.releaseLock();}
}

export function createStudioHandler(config:Settings,backend:StudioBackend){
 return async (request:Request):Promise<Response>=>{
  const origin=request.headers.get('Origin');
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',
   'Access-Control-Allow-Origin':config.origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
   'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'};
  const reply=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers});
  if(origin&&origin!==config.origin)return reply(403,{code:'forbidden'});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return reply(405,{code:'method'});
  if(!config.enabled||!uuid.test(config.teacher))return reply(403,{code:'unavailable'});
  const authorization=request.headers.get('Authorization')||'';
  if(!/^Bearer [^\s]+$/i.test(authorization))return reply(401,{code:'unauthorized'});
  try{
   const teacher=await backend.user(authorization);
   if(!teacher)return reply(401,{code:'unauthorized'});
   if(teacher!==config.teacher)return reply(403,{code:'forbidden'});
   let data;
   try{data=await readBody(request);}catch{return reply(400,{code:'invalid_input'});}
   if(data?.action==='status')return reply(200,{enabled:true,model:MOCK_MODEL,reserveMicros:MOCK_RESERVE_MICROS,budgetMicros:config.budget,spentMicros:await backend.spent(teacher)});
   if(!['generate','result'].includes(data?.action)||typeof data.id!=='string'||!uuid.test(data.id))return reply(400,{code:'invalid_input'});
   async function result(){
    const row=await backend.get(teacher!,data.id);
    if(!row)return reply(404,{code:'not_found'});
    if(row.status==='running'){
     if(row.created_at&&Date.now()-Date.parse(row.created_at)>5*60_000)return reply(422,{code:'generation_failed'});
     return reply(202,{status:'running'});
    }
    if(row.status==='failed')return reply(422,{code:'generation_failed'});
    return reply(200,{status:'succeeded',exchange:row.result,costMicros:row.charged_micros,spentMicros:await backend.spent(teacher!)});
   }
   if(data.action==='result')return await result();
   let input;
   try{input=readLessonInput(data.input);}catch{return reply(400,{code:'invalid_input'});}
   const reservation=await backend.reserve(teacher,data.id);
   if(reservation==='existing')return await result();
   if(reservation==='budget')return reply(429,{code:'budget'});
   if(reservation==='rate_limit')return reply(429,{code:'rate_limit'});
   if(reservation==='busy')return reply(409,{code:'busy'});
   if(reservation!=='reserved')throw Error('Unexpected reservation');
   let exchange;
   const controller=new AbortController();
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{
    const generated=backend.generate?await Promise.race([
     backend.generate(input,controller.signal),
     new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('provider_timeout'));},config.timeoutMs??8000);})
    ]):makeMockLesson(input);
    exchange=validateGeneratedLesson(generated);
   }catch{
    await backend.settle(teacher,data.id,'failed',null,controller.signal.aborted);
    return reply(422,{code:'generation_failed'});
   }finally{clearTimeout(timer);}
   if(!await backend.settle(teacher,data.id,'succeeded',exchange))throw Error('Settlement unavailable');
   return await result();
  }catch{return reply(503,{code:'retry_result'});}
 };
}
