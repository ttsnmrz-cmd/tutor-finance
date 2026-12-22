import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {useState} from 'react';
import {ImportDialog,ExportDialog} from '../../src/exchange/ExchangeDialogs';
import {importedPlan,appendExercises,parseExchange,type Exchange} from '../../src/exchange/model';
import type {PackagedBlock} from '../../src/exchange/packageMedia';
import {ExerciseEditor} from '../../src/builder/ExerciseEditor';
import {ExercisePresentation,ExerciseInstructions} from '../../src/builder/ExercisePreview';
import {setProfiProfitSupabase} from '../../src/supabase';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Plan,Block} from '../../src/planning/model';
import expanded from '../../../docs/profiprofit-exchange-v1.formatting-qa.fixture.json';

type LessonExchange=Extract<Exchange,{kind:'lesson'}>;
type Payload=Omit<LessonExchange,'format'|'version'>|{kind:'exercises';blocks:Block[]};
const delay=()=>new Promise(resolve=>setTimeout(resolve,25));
function check(value:unknown,message:string){if(!value)throw Error(message);}
const envelope=(value:Payload)=>({format:'profiprofit-exchange',version:1,...value});
async function wait<T>(read:()=>T,message:string){
 for(let i=0;i<200;i++){const value=read();if(value)return value;const error=document.querySelector('dialog[open] [role="alert"]');if(error?.textContent)throw Error(message+': '+error.textContent);await delay();}
 throw Error(message);
}
// Compare portable representations allowing only IDs documented as regenerated.
function canonical(plan:Plan){
 const ids=new Map<string,string>();
 const add=(id:unknown,key:string)=>{if(typeof id==='string'&&id)ids.set(id,key);};
 plan.stages.forEach((s,i)=>add(s.id,'STAGE_'+i));
 plan.objectives.forEach((o,i)=>add(o.id,'OBJECTIVE_'+i));
 plan.blocks.forEach((block,i)=>{
  const b=block as PackagedBlock&{columns?:{id:string}[];labelZones?:{id:string}[]};
  const prefix='B'+i+'_';
  add(b.id,prefix+'BLOCK');
  b.columns?.forEach((c,j)=>add(c.id,prefix+'COL_'+j));
  b.labelZones?.forEach((z,j)=>add(z.id,prefix+'ZONE_'+j));
  b.mediaRequests?.forEach((r,j)=>add(r.id,prefix+'MEDIA_'+j));
  b.items.forEach((item,j)=>{
   const it=item as typeof item&{inlineChoiceId?:string;columnWordId?:string;letterWordId?:string;sentenceId?:string;sentenceTiles?:{id:string}[]};
   for(const k of ['inlineChoiceId','columnWordId','letterWordId','sentenceId'] as const)add(it[k],prefix+'ITEM_'+j+'_'+k);
   it.sentenceTiles?.forEach((t,n)=>add(t.id,prefix+'TILE_'+j+'_'+n));
  });
 });
 const replace=(s:string)=>{if(ids.has(s))return ids.get(s)!;return s.replace(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/gi,id=>ids.get(id)||id);};
 function visit(value:unknown):unknown{
  if(typeof value==='string')return replace(value);
  if(Array.isArray(value))return value.map(visit);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>[replace(k),visit(v)]).sort(([a],[b])=>String(a).localeCompare(String(b))));
  return value;
 }
 return visit(plan) as Plan;
}

export async function expandedRoundTrip(){
 const host=document.createElement('div');host.id='expanded-roundtrip';document.body.append(host);
 const root=createRoot(host),files=new Map<string,Blob>(),urls:string[]=[];
 const teacher='00000000-0000-4000-8000-000000000001';
 const button=(label:string)=>[...host.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()===label);
 const progress=(label:string)=>{document.getElementById('result')!.textContent='RUNNING expanded '+label;};
 setProfiProfitSupabase({
  auth:{getUser:async()=>({data:{user:{id:teacher}},error:null})},
  functions:{invoke:async(_name:string,{body}:{body:{path:string}})=>{
   const file=files.get(body.path);if(!file)return {data:null,error:{message:'Unknown mock file'}};
   const url=URL.createObjectURL(file);urls.push(url);return {data:{signedUrl:url},error:null};
  }},
  storage:{from:()=>({
   upload:async(path:string,file:Blob)=>{files.set(path,file);return {error:null};},
   exists:async(path:string)=>({data:files.has(path),error:null}),
   remove:async(paths:string[])=>{paths.forEach(p=>files.delete(p));return {error:null};}
  })}
 } as unknown as SupabaseClient);
 async function load(value:unknown,destination?:Plan){
  let loaded:Plan|undefined;
  const kind=destination?'exercises':'lesson';
  root.render(<ImportDialog key={crypto.randomUUID()} kind={kind} plan={destination} initialStage={destination?.stages[0].id} onClose={()=>root.render(null)} onImport={async exchange=>{
   loaded=exchange.kind==='lesson'?importedPlan(exchange.plan):appendExercises(destination!,destination!.stages[0].id,exchange.blocks);
  }}/>);
  const input=await wait(()=>host.querySelector('textarea'),'Import input missing');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(input,JSON.stringify(value));
  input.dispatchEvent(new Event('input',{bubbles:true}));await delay();
  button('Validate')!.click();await delay();
  if(button("I'll choose later")){button("I'll choose later")!.click();await delay();}
  check(!button('Import')?.disabled,'Import disabled after media deferral');
  button('Import')!.click();
  await wait(()=>button('Close'),'Import did not complete');
  check(loaded,'Import callback missing');button('Close')!.click();await delay();return loaded!;
 }
 async function exportLesson(plan:Plan,include:boolean,selected?:string){
  let payload:Payload|undefined;
  root.render(<ExportDialog key={crypto.randomUUID()} plan={plan} selected={selected||''} scope="qa-roundtrip" onClose={()=>root.render(null)} onExport={value=>{payload=value;}}/>);
  await wait(()=>button('Export full lesson'),'Export dialog missing');
  if(!include){const checkbox=host.querySelector<HTMLInputElement>('.pp-export-option input');checkbox!.click();await delay();}
  button(selected?'Export selected':'Export full lesson')!.click();
  await wait(()=>payload,'Export callback missing');
  const wire=parseExchange(JSON.stringify(envelope(payload!)));
  root.render(null);await delay();return wire;
 }
 const byTitle=(plan:Plan,id:string)=>plan.blocks.find(b=>b.title===expanded.plan.blocks.find(b=>b.id===id)!.title)!;
 try{
  progress('import');
  let plan=await load(expanded);
  check(plan.blocks.length===47,'Expanded import lost blocks');
  check(files.size===2,'Eight image slots share the same PNG and GIF. Upload each file once.');
  check(!JSON.stringify(plan).includes('"exchangeFiles"'),'Package bytes entered saved lesson');
  const inline=byTitle(plan,'inline-media');
  check((inline as PackagedBlock).mediaRequests?.length===0,'Inline attachments not consumed');
  check((byTitle(plan,'packaged-label') as PackagedBlock).labelImage?.storagePath,'Label image not saved');
  progress('edit');
  const edited=byTitle(plan,'semantic-md');let updated=edited;
  function Editor(){const [block,setBlock]=useState(edited);return <ExerciseEditor block={block} onChange={next=>{updated=next;setBlock(next);}} onSave={()=>{}} saveStatus="saved" assetScope="qa-roundtrip"/>;}
  flushSync(()=>root.render(<Editor/>));
  const field=await wait(()=>Array.from(host.querySelectorAll<HTMLElement>('.mb-rich-input')).find(el=>el.querySelector('blockquote')),'Imported rich content not found in editor');
  const quote=field.querySelector('blockquote strong')!;
  check(quote.textContent==='Remember','Imported quote style missing');
  flushSync(()=>{quote.textContent='Review';field.dispatchEvent(new Event('input',{bubbles:true}));});
  check(updated.content.includes('Review')&&JSON.stringify(updated).includes('<strong>Review</strong>'),'Edit did not preserve formatting');
  plan={...plan,blocks:plan.blocks.map(b=>b.id===updated.id?updated:b)};
  // Render each mode with the actual exercise editor and common presentation.
  progress('render 47');
  for(const block of plan.blocks){
   flushSync(()=>root.render(<ExerciseEditor key={block.id} block={block} onChange={()=>{}} onSave={()=>{}} saveStatus="saved" assetScope="qa-roundtrip"/>));
   check(host.querySelector('.mb-rich-field,.mb-format-toolbar,input,textarea,button'),'Editor failed: '+block.title);
   // External link metadata is tested through export, not remote playback.
   if((block as PackagedBlock).externalMedia?.length)continue;
   flushSync(()=>root.render(<div key={block.id} data-qa-render={block.id}><ExerciseInstructions block={block}/><ExercisePresentation block={block} teacherHints={false} assetScope="qa-roundtrip"/></div>));
   check(host.querySelector('[data-qa-render]')?.childNodes.length,'Presentation empty: '+block.title);
  }
  progress('export');
  const first=await exportLesson(plan,true) as LessonExchange;
  check(first.kind==='lesson'&&first.plan.blocks.length===47,'Full export lost blocks');
  check(first.plan.blocks.reduce((n,b)=>n+Object.keys((b as PackagedBlock).exchangeFiles||{}).length,0)===8,'Full export lost packaged files');
  check(!JSON.stringify(first).includes(teacher+'/'),'Storage path leaked into package');
  const metadata=await exportLesson(plan,false) as LessonExchange;
  check(!JSON.stringify(metadata).includes('"exchangeFiles"'),'Metadata-only export contained media bytes');
  check(metadata.plan.blocks.reduce((n,b)=>n+((b as PackagedBlock).mediaRequests?.length||0),0)===first.plan.blocks.reduce((n,b)=>n+((b as PackagedBlock).mediaRequests?.length||0),0),'Metadata export lost media requests');
  progress('reimport');
  const again=await load(first);
  const second=await exportLesson(again,true) as LessonExchange;
  // Canonicalize generated identifiers, but compare all other values and bytes.
  const a=canonical(first.plan),b=canonical(second.plan);
  for(let i=0;i<a.blocks.length;i++)check(JSON.stringify(a.blocks[i])===JSON.stringify(b.blocks[i]),'Round-trip mismatch: '+a.blocks[i].title);
  check(JSON.stringify({...a,blocks:[]})===JSON.stringify({...b,blocks:[]}),'Round-trip lesson metadata mismatch');
  const selected=await exportLesson(again,false,byTitle(again,'multi-choice').id);
  check(selected.kind==='exercises'&&selected.blocks.length===1,'Selected export wrong kind or count');
  const appended=await load(selected,again);
  check(appended.blocks.length===48,'Selected import did not append exactly one block');
  check(JSON.stringify(appended.blocks.slice(0,47))===JSON.stringify(again.blocks),'Selected import mutated existing exercises');
  check(appended.blocks.at(-1)!.id!==selected.blocks[0].id,'Selected import reused exercise ID');
 }finally{root.unmount();host.remove();urls.forEach(url=>URL.revokeObjectURL(url));}
}
