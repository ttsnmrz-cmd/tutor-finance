import {setProfiProfitSupabase} from '../../src/supabase';
import {packageBlock} from '../../src/exchange/packageMedia';
import type {SupabaseClient} from '@supabase/supabase-js';
import {setLanguage} from '../../src/i18n';
import {createRoot} from 'react-dom/client';
import {ImportDialog} from '../../src/exchange/ExchangeDialogs';
import {importedPlan,appendExercises,type Exchange} from '../../src/exchange/model';
import type {Plan} from '../../src/planning/model';
import example from '../../../docs/profiprofit-exchange-v1.fixture.json';

setLanguage('en');
const root=createRoot(document.getElementById('root')!);
let saved:Plan;
let imports=0;
const delay=()=>new Promise(resolve=>setTimeout(resolve,30));
function assert(value:unknown,message:string){if(!value)throw Error(message);}
const button=(text:string)=>[...document.querySelectorAll('button')].find(item=>item.textContent?.trim()===text);
async function fill(value:unknown){
 const input=document.querySelector('textarea')!;
 const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!;
 set.call(input,JSON.stringify(value));
 input.dispatchEvent(new Event('input',{bubbles:true}));
 await delay();
 button('Validate')!.click();
 await delay();
}
try{
 root.render(<ImportDialog kind="lesson" onClose={()=>root.render(null)} onImport={async exchange=>{
  if(exchange.kind!=='lesson')throw Error('wrong mode');
  saved=importedPlan(exchange.plan);
  imports++;
 }}/>);
 await delay();
 await fill(example);
 assert(button('Skip all'),'Missing media controls');
 button('Skip all')!.click();
 await delay();
 button('Import')!.click();
 button('Import')?.click();
 await delay();
 assert(imports===1,'Import should save once');
 assert(saved!.blocks.length===19,'Expected 19 stored formats');
 assert(document.querySelector('[role=status]')?.textContent?.includes('skipped: 4'),'Summary should show skipped media');
 button('Close')!.click();
 await delay();
 root.render(<ImportDialog kind="exercises" plan={saved!} initialStage={saved!.stages.at(-1)!.id} onClose={()=>root.render(null)} onImport={async (exchange:Exchange,stage)=>{
  if(exchange.kind!=='exercises')throw Error('wrong mode');
  saved=appendExercises(saved,stage,exchange.blocks);
 }}/>);
 await delay();
 await fill({format:example.format,version:example.version,kind:'exercises',blocks:example.plan.blocks.slice(0,2)});
 button('Import')!.click();
 await delay();
 assert(saved!.blocks.length===21,'Expected appended exercises');
 assert(saved!.blocks.at(-1)!.scope==='homework','Expected homework scope');
 button('Close')!.click();
 await delay();
 const image='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
 const uploaded:string[]=[];
 setProfiProfitSupabase({
  auth:{getUser:async()=>({data:{user:{id:'teacher-test'}},error:null})},
  storage:{from:(bucket:string)=>({
   createSignedUrl:async()=>({data:{signedUrl:image},error:null}),
   upload:async(path:string)=>{uploaded.push(bucket+'/'+path);return {error:null};}
  })}
 } as unknown as SupabaseClient);
 const gallery={...example.plan.blocks.find(block=>block.id==='gallery')!,mediaRequests:[],galleryImages:[{id:'sample',name:'sample.gif',caption:'Morning',storagePath:'other-teacher/sample.gif'}]};
 const packed=await packageBlock(gallery as Parameters<typeof packageBlock>[0],'scope');
 assert(packed.mediaRequests?.length===1&&!JSON.stringify(packed).includes('other-teacher'),'Package must use file bytes instead of account paths');
 root.render(<ImportDialog kind="exercises" plan={saved!} initialStage={saved!.stages[0].id} onClose={()=>root.render(null)} onImport={async exchange=>{
  if(exchange.kind!=='exercises')throw Error('wrong mode');
  const media=exchange.blocks[0] as typeof packed;
  assert(media.galleryImages?.[0].caption==='Morning','Expected the exported caption');
  assert(!media.mediaRequests?.length,'Expected request to resolve after upload');
  assert(!media.exchangeFiles,'Package bytes must not enter the lesson');
 }}/>);
 await delay();
 await fill({format:example.format,version:example.version,kind:'exercises',blocks:[packed]});
 button('Import')!.click();
 for(let i=0;i<60&&!button('Close');i++)await delay();
 assert(uploaded.length===1&&uploaded[0].startsWith('classroom-images/teacher-test/'),'Expected upload in the current teacher scope');
 assert(button('Close'),'Expected completed packaged import');
 document.getElementById('result')!.textContent='PASS';
}catch(error){
 document.getElementById('result')!.textContent='FAIL '+(error as Error).message;
}
