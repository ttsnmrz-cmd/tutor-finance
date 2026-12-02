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
 document.getElementById('result')!.textContent='PASS';
}catch(error){
 document.getElementById('result')!.textContent='FAIL '+(error as Error).message;
}
