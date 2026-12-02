import {createRoot} from 'react-dom/client';
import type {SupabaseClient} from '@supabase/supabase-js';
import {LessonStudioDialog,studioStatus} from '../../src/ai/studio';
import {importedPlan} from '../../src/exchange/model';
import {setProfiProfitSupabase} from '../../src/supabase';
import {setLanguage} from '../../src/i18n';
import {createStudioHandler} from '../../../legacy/supabase/functions/ai-lesson-studio/handler';
import type {Plan} from '../../src/planning/model';

const teacher='00000000-0000-4000-8000-000000000001';
const rows=new Map();
const handler=createStudioHandler({teacher,origin:location.origin,budget:5_000_000,enabled:true},{
 user:async()=>teacher,
 reserve:async (_teacher,id)=>{if(rows.has(id))return 'existing';rows.set(id,{status:'running'});return 'reserved';},
 get:async (_teacher,id)=>rows.get(id)??null,
 settle:async (_teacher,id,status,result)=>{rows.set(id,{status,result,charged_micros:0});return true;},
 spent:async()=>0
});
setProfiProfitSupabase({functions:{invoke:async (_name:string,{body}:{body:object})=>{
 const response=await handler(new Request(location.href,{method:'POST',headers:{Authorization:'Bearer fixture'},body:JSON.stringify(body)}));
 return response.ok?{data:await response.json(),error:null}:{data:null,error:{context:response}};
}}} as unknown as SupabaseClient);
setLanguage('en');
const root=createRoot(document.getElementById('root')!);
let draft:Plan|undefined;
let wroteFolder:string|null=null;
const button=(text:string)=>[...document.querySelectorAll('button')].find(button=>button.textContent?.trim()===text);
async function wait<T>(find:()=>T,message:string){
 for(let attempt=0;attempt<80;attempt++){
  const result=find();
  if(result)return result;
  await new Promise(resolve=>setTimeout(resolve,25));
 }
 throw Error(message);
}
try{
 const status=await studioStatus();
 root.render(<LessonStudioDialog status={status} keyPrefix="ai-fixture" folder="fixture-folder" onClose={()=>root.render(null)} onSave={async(exchange,_id,folder)=>{
  draft=importedPlan(exchange.plan);
  wroteFolder=folder;
 }}/>);
 const field=await wait(()=>document.querySelector<HTMLInputElement>('input[required]'),'No topic field');
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,'A journey by train');
 field.dispatchEvent(new Event('input',{bubbles:true}));
 (await wait(()=>button('Generate lesson'),'No Generate Lesson control')).click();
 const create=await wait(()=>button('Create draft'),'No preview or Create Draft control');
 if(draft)throw Error('Generation must not write a draft');
 create.click();
 await wait(()=>document.querySelector('[role=status]')?.textContent?.includes('Draft created'),'No save confirmation');
 if((draft as Plan|undefined)?.title!=='A journey by train'||wroteFolder!=='fixture-folder'||rows.size!==1)throw Error('Incorrect draft or generation count');
 document.getElementById('result')!.textContent='PASS full mock lesson, visible preview, explicit draft save';
}catch(error){
 document.getElementById('result')!.textContent='FAIL '+(error as Error).message;
}
