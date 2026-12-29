import {createRoot} from 'react-dom/client';
import type {SupabaseClient} from '@supabase/supabase-js';
import {DiagnosticMaterials} from '../../src/diagnostics/DiagnosticMaterials';
import {LibraryContext} from '../../src/materials/LibraryTree';
import {setLanguage} from '../../src/i18n';
import {setProfiProfitSupabase} from '../../src/supabase';
import example from '../fixtures/diagnostics/english.json';
import '../../src/materials/library-tools.css';
import '../../../legacy/css/design-system.css';

const topicNames=['Second conditional (I would go)','Past simple vs Present perfect'];
const topics=Array.from({length:20},(_,index)=>({...example.test.topics[0],id:'topic-'+index,number:String(index+1),title:topicNames[index]??'Grammar topic '+(index+1)+' with a deliberately long description'}));
const inline={id:'inline',number:'1',prompt:'Choose the correct option.',topicIds:topics.filter((_,index)=>index!==1).map(topic=>topic.id),units:[{
 id:'inline-1',number:'1a',prompt:'If I __ sooner, I could finish today.',kind:'inline-choice',
 options:['start','started','had started','would start'].map(label=>({id:label,label})),key:{provenance:'teacher-verified',accepted:['started']}
}]};
const source={...example,test:{...example.test,topics,exercises:[inline,{...inline,id:'second',number:'2',topicIds:topics.slice(1).map(topic=>topic.id)}]}};
const students={select:()=>students,eq:()=>students,order:async()=>({data:[{id:'sample-student',name:'Synthetic student'}],error:null})};
setProfiProfitSupabase({
 from:(table:string)=>{if(table!=='students')throw Error('Unexpected table');return students;},
 rpc:async(name:string,args:{p_action:string;p_id:string;p_payload:unknown})=>{
  if(name==='diagnostic_catalog')return {data:{materials:[{id:'sample-test',...source.test}],nodes:[],editable:true},error:null};
  if(name==='diagnostic_teacher'&&args.p_action==='get')return {data:{id:'sample-test',revision:1,package:source},error:null};
  throw Error('Fixture is read-only: '+name+' '+args.p_action);
 },
} as unknown as SupabaseClient);

const query=new URLSearchParams(location.search);
const lang=query.get('lang');
if(lang==='ru'||lang==='pl')setLanguage(lang);else setLanguage('en');
document.documentElement.dataset.theme=query.get('theme')==='dark'?'dark':'light';
const host=document.querySelector<HTMLElement>('#root')!;
const layout=document.createElement('div'),tree=document.createElement('aside'),content=document.createElement('section');
layout.className='ul-layout';layout.style.setProperty('--tree-width','250px');
tree.className='ul-tree';content.className='ul-content';layout.append(tree,content);host.append(layout);
createRoot(content).render(<LibraryContext.Provider value={{expanded:[],toggle:()=>{},reveal:()=>{},slot:tree}}>
 <DiagnosticMaterials user="sample-teacher"/>
</LibraryContext.Provider>);

if(query.has('verify')){
 const result=document.createElement('output');result.id='result';result.textContent='PENDING';host.after(result);
 const ready=async <T,>(read:()=>T|null):Promise<T>=>{
  for(let tries=0;tries<120;tries++){
   const value=read();if(value)return value;
   await new Promise(resolve=>setTimeout(resolve,25));
  }
  throw Error('Timed out waiting for assignment UI: '+host.textContent?.slice(0,200));
 };
 const find=(selector:string)=>host.querySelector<HTMLButtonElement>(selector);
 const reviewFits=()=>{
  const review=host.querySelector('.dc-review')!;
  const right=review.getBoundingClientRect().right;
  return document.documentElement.scrollWidth<=innerWidth+1&&
   Array.from(review.querySelectorAll('.dc-line>button')).every(control=>control.getBoundingClientRect().right<=right+1);
 };
 void (async()=>{
  const catalogRow=await ready(()=>find('.dc-list .dc-row'));
  const glyph=catalogRow.querySelector('svg path');
  if(catalogRow.querySelector('i')||!glyph||glyph.getBBox().width>=glyph.getBBox().height)
    throw Error('Catalog rows should use a slim document icon and no trailing arrow');
  const count=await ready(()=>host.querySelector('.ul-title small'));
  if(Number(getComputedStyle(count).fontWeight)<600||getComputedStyle(count.parentElement!).alignItems!=='center')
    throw Error('Catalog count should be vertically centered with a stronger weight');
  await ready(()=>find('.ul-tools button.dc-primary'));
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  find('.ul-tools button.dc-primary')!.click();
  await ready(()=>host.querySelector('.dc-list input[type=checkbox]'));
  const first=await ready(()=>find('.dc-list .dc-row'));
  if(first.textContent!=='Second conditional'||
     find('.dc-list .dc-line:nth-child(2) .dc-row')?.textContent!=='Past simple vs Present perfect')
   throw Error('The exercise list must show short, distinct topic headings');
  first.focus();
  const hint=await ready(()=>document.querySelector('.dc-topic-hint:popover-open'));
  if(hint.querySelectorAll('li').length!==19||hint.textContent?.includes('I would go')||
     first.getAttribute('aria-describedby')!==hint.id)throw Error('Detailed topics must be a readable list without examples');
  const popup=hint.getBoundingClientRect(),rowBox=first.getBoundingClientRect();
  if(popup.left<0||popup.right>innerWidth+1||popup.top<0||popup.bottom>innerHeight+1)
   throw Error('Topic list must stay within the viewport');
  if(innerWidth>=1366&&(popup.left<rowBox.left+339||popup.top>=rowBox.bottom))
   throw Error('Desktop topic list should sit beside the title column, not cover the rows below');
  if(innerWidth<=390&&popup.top<rowBox.bottom&&popup.bottom>rowBox.top)
   throw Error('The narrow fallback should not cover its own title');
  window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
  await ready(()=>!document.querySelector('.dc-topic-hint:popover-open')?first:null);
  first.click();
  (await ready(()=>find('.dc-bar .dc-primary:not(:disabled)'))).click();
  const row=await ready(()=>find('.dc-review .dc-row'));
  if(!reviewFits())throw Error('Long title pushes the review controls outside the viewport');
  if(row.textContent!=='1. Second conditional'||(row.title?.length??0)>100)
   throw Error('The review row must not concatenate the full topic list');
  row.click();
  const option=await ready(()=>find('.dc-review .pp-tests-inline-choice .mb-inline-answer-option'));
  if(!reviewFits()||getComputedStyle(option).display!=='inline-block')throw Error('Expanded inline choices overflow or stack independently');
  result.textContent='PASS diagnostic assignment layout';
 })().catch(error=>{result.textContent='FAIL '+error.message;});
}
