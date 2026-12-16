import {createRoot} from 'react-dom/client';
import type {SupabaseClient} from '@supabase/supabase-js';
import {DiagnosticMaterials} from '../../src/diagnostics/DiagnosticMaterials';
import {TeacherProgress} from '../../src/diagnostics/TeacherProgress';
import {setLanguage,t} from '../../src/i18n';
import {setProfiProfitSupabase} from '../../src/supabase';
import example from '../fixtures/diagnostics/polish-context.json';
import {parseDiagnostic} from '../../src/diagnostics/model';

const host=document.querySelector<HTMLElement>('#root')!;
const output=document.querySelector<HTMLOutputElement>('#result')!;
const root=createRoot(host);
const calls:string[]=[];
const stats={correct:1,incorrect:0,unanswered:9,manual:0,total:10};
const exercise=example.test.exercises[0];
const topic={...example.test.topics[0],correct:1,incorrect:0,unanswered:2,manual:0,total:3};
const attempt={
  id:'result',title:example.test.title,status:'completed',attemptNumber:1,assignedAt:'2026-12-10',completedAt:'2026-12-11',
  stats,topics:[topic],catalogId:example.test.catalogId,difficultyId:'B1',language:'pl',
  exercises:[{ref:1,prompt:exercise.prompt}],
  units:exercise.units.slice(1).map(unit=>({id:unit.id,number:unit.number,prompt:unit.prompt,exerciseRef:1,
    topicIds:[topic.id],status:'unanswered',answer:null,accepted:unit.key.accepted,explanation:'private fixture note'})),
};
const students={select:()=>students,eq:()=>students,order:async()=>({data:[{id:'student',name:'Synthetic student'}],error:null})};
const client={
  from:(table:string)=>{check(table==='students','Unexpected table read');return students;},
  rpc:async(name:string,args:{p_action:string;p_id:string;p_payload:{revision:number;package:unknown}})=>{
    check(name==='diagnostic_teacher','Unexpected RPC');
    const action=args.p_action;
    calls.push(action);
    if(action==='list')return {data:[],error:null};
    if(action==='save')return {data:{id:args.p_id,revision:1,package:args.p_payload.package},error:null};
    if(action==='assign'){check(args.p_payload.revision===1,'Assignment is pinned to the displayed revision');return {data:{id:'result'},error:null};}
    if(action==='history')return {data:[attempt],error:null};
    if(action==='result')return {data:attempt,error:null};
    throw Error('Unexpected action '+action);
  },
} as unknown as SupabaseClient;

function check(value:unknown,message:string):asserts value{if(!value)throw Error(message);}
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until<T>(query:()=>T|undefined|null|false):Promise<T>{
  for(let i=0;i<120;i++){const value=query();if(value)return value;await wait(25);}
  throw Error('Timed out waiting for the teacher UI');
}
const button=(text:string)=>Array.from(host.querySelectorAll('button')).find(node=>!node.disabled&&node.textContent?.includes(text));
function enter(node:HTMLTextAreaElement|HTMLInputElement,value:string){
  Object.getOwnPropertyDescriptor(node.constructor.prototype,'value')?.set?.call(node,value);
  node.dispatchEvent(new Event('input',{bubbles:true}));
}
function fit(){
  check(host.scrollWidth<=host.clientWidth+1,'Diagnostic surface overflows the viewport');
}

try{
  setProfiProfitSupabase(client);
  setLanguage('en');
  root.render(<DiagnosticMaterials user="teacher"/>);
  let downloaded:Blob|undefined;
  const createObjectURL=URL.createObjectURL;
  URL.createObjectURL=(blob:Blob)=>{downloaded=blob;return createObjectURL(blob);};
  (await until(()=>button(t('diagnostic.downloadAiGuide')))).click();
  URL.createObjectURL=createObjectURL;
  check(downloaded?.type==='text/markdown;charset=utf-8','The guide is downloaded as Markdown');
  const guideExample=(await downloaded.text()).match(/```json\s+([\s\S]+?)```/)?.[1];
  check(guideExample&&parseDiagnostic(guideExample).package,'The guide uses an importable Diagnostic Exchange example');
  (await until(()=>button(t('diagnostic.import')))).click();
  enter(await until(()=>host.querySelector('textarea')),JSON.stringify(example));
  (await until(()=>host.querySelector<HTMLButtonElement>('button[type=submit]'))).click();
  await until(()=>host.querySelector<HTMLInputElement>('input')?.value===example.test.title);
  const exerciseSummary=(await until(()=>Array.from(host.querySelectorAll('summary')).find(node=>node.textContent?.includes(exercise.prompt))));
  exerciseSummary.click();
  (await until(()=>Array.from(exerciseSummary.parentElement!.querySelectorAll('summary')).find(node=>node.textContent?.includes('1a')))).click();
  const inherit=(await until(()=>Array.from(host.querySelectorAll('label')).find(node=>node.textContent?.includes(t('diagnostic.inheritTopics')))));
  inherit.querySelector<HTMLInputElement>('input')!.click();
  await until(()=>inherit.parentElement?.querySelector('fieldset.pp-diagnostic-checks'));
  fit();
  (await until(()=>button(t('diagnostic.save')))).click();
  const select=await until(()=>Array.from(host.querySelectorAll('select')).find(node=>node.options[1]?.value==='student'));
  select.value='student';
  select.dispatchEvent(new Event('change',{bubbles:true}));
  (await until(()=>button(t('diagnostic.assign')))).click();
  await until(()=>host.textContent?.includes(t('diagnostic.assignedSuccess')));
  root.render(<TeacherProgress client={client} studentId="student"/>);
  (await until(()=>button(example.test.title))).click();
  const overall=await until(()=>host.querySelector('article > .pp-diagnostic-score'));
  check(overall.textContent?.includes('1 out of 10')&&!overall.textContent.includes('%'),'Overall score must include unanswered gaps in its denominator');
  check(overall.textContent?.includes('Unanswered9'),'Omissions must be shown separately');
  check(overall.nextElementSibling?.querySelector('h4')?.textContent===t('diagnostic.whatToReview'),'The result leads into topics for review');
  check(Array.from(host.querySelectorAll('summary')).some(node=>node.textContent===t('diagnostic.unitResults')&&!(node.parentElement as HTMLDetailsElement).open),'Answer breakdown starts collapsed');
  (await until(()=>Array.from(host.querySelectorAll('summary')).find(node=>node.textContent===t('diagnostic.revision')))).click();
  (await until(()=>button(t('diagnostic.revisionPreview')))).click();
  const revision=await until(()=>host.querySelector('textarea'));
  check(!revision.value.includes('private fixture note'),'Private notes appear in revision export');
  const exported=JSON.parse(revision.value);
  check(exported.exercises.length===1&&exported.exercises[0].prompt===exercise.prompt,'The exercise prompt must appear once');
  check(exported.errors.length===2&&exported.errors.every(entry=>entry.exerciseRef===exported.exercises[0].ref),'Both gaps must refer to the same context');
  check(!revision.readOnly,'Preview must allow redaction');
  for(const key of ['ru','pl','en'] as const){
    setLanguage(key);
    await until(()=>host.querySelector('h3')?.textContent===t('diagnostic.progress'));
    for (const dark of [true,false]){
      document.documentElement.style.colorScheme=dark?'dark':'light';
      fit();
    }
  }
  check(calls.join(',')==='list,save,assign,history,result','Unexpected request count or order');
  output.textContent=`PASS · teacher fixture · ${innerWidth}px · ${calls.length} mocked RPCs · EN/RU/PL`;
}catch(error){
  output.textContent='FAIL · '+(error instanceof Error?error.stack:String(error));
}
