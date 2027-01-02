import {createRoot} from 'react-dom/client';
import '../../../legacy/css/style.p0-20261214.css';
import '../../../legacy/css/classroom-redesign.css';
import '../../../legacy/css/design-system.css';
import '../../src/materials/materials-library.css';
import '../../src/builder/builder.css';
import {ImportDialog} from '../../src/exchange/ExchangeDialogs';
import {setLanguage,type Language} from '../../src/i18n';
import {setProfiProfitSupabase} from '../../src/supabase';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Exchange} from '../../src/exchange/model';
import sample from '../../../docs/profiprofit-exchange-v1.fixture.json';

const query=new URLSearchParams(location.search);
const lang:Language=query.get('lang')==='ru'?'ru':query.get('lang')==='pl'?'pl':'en';
setLanguage(lang);
document.documentElement.dataset.theme=query.get('theme')==='dark'?'dark':'light';
(window as Window&{__demoUploads?:string[];__demoImported?:Exchange}).__demoUploads=[];
setProfiProfitSupabase({
 auth:{getUser:async()=>({data:{user:{id:'teacher-demo'}},error:null})},
 storage:{from:(bucket:string)=>({
  upload:async(path:string)=>{(window as Window&{__demoUploads?:string[]}).__demoUploads!.push(bucket+'/'+path);return {error:null};},
  exists:async()=>({data:false,error:null}),remove:async()=>({error:null})
 })}
} as unknown as SupabaseClient);

const gallery=structuredClone(sample.plan.blocks.find(block=>block.id==='gallery')!);
const label=structuredClone(sample.plan.blocks.find(block=>block.id==='label')!);
const audio=structuredClone(sample.plan.blocks.find(block=>block.id==='media')!);
const multiple=query.get('multiple')==='1';
const plan={...sample.plan,title:'Demo · Import attachments',blocks:multiple?[gallery,label,audio]:[gallery,audio],lessonCover:multiple?{...sample.plan.lessonCover,image:{id:'cover-demo',name:'Cover illustration',alt:'Synthetic cover'}}:sample.plan.lessonCover};
const payload=JSON.stringify({...sample,plan},null,2);
const root=createRoot(document.getElementById('root')!);
root.render(<ImportDialog kind="lesson" title="Import · Demo" onClose={()=>root.render(<p style={{padding:20}}>Demo closed. Reload to try again.</p>)} onImport={async exchange=>{(window as Window&{__demoImported?:Exchange}).__demoImported=exchange;}}/>);
function inputValue(el:HTMLInputElement|HTMLTextAreaElement,value:string){
 const descriptor=Object.getOwnPropertyDescriptor(el instanceof HTMLInputElement?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,'value')!;
 descriptor.set!.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));
}
function waitForJson(){
 const field=document.querySelector<HTMLTextAreaElement>('.pp-exchange-dialog textarea');
 if(!field){requestAnimationFrame(waitForJson);return;}
 inputValue(field,payload);
 requestAnimationFrame(()=>{document.querySelector<HTMLButtonElement>('.pp-import-validate')?.click();requestAnimationFrame(waitForMedia);});
}
function waitForMedia(){
 const field=document.querySelector<HTMLInputElement>('.pp-exchange-audio-link input');
 if(!field){requestAnimationFrame(waitForMedia);return;}
 inputValue(field,'https://example.test/demo-recording.mp3');
 requestAnimationFrame(()=>{document.querySelector('.pp-exchange-request input[type=file]')?.scrollIntoView({block:'center'});});
}
requestAnimationFrame(waitForJson);
