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
const stats={correct:1,incorrect:1,unanswered:1,manual:0,total:3};
const exercise=example.test.exercises[0];
const topic={...example.test.topics[0],...stats};
const attempt={
  id:'result',title:example.test.title,status:'completed',attemptNumber:1,assignedAt:'2026-12-10',completedAt:'2026-12-11',
  stats,topics:[topic],catalogId:example.test.catalogId,difficultyId:'B1',language:'pl',
  exercises:[{ref:1,prompt:exercise.prompt}],
  units:exercise.units.map((unit,index)=>({id:unit.id,number:unit.number,prompt:unit.prompt,exerciseRef:1,
    topicIds:[topic.id],status:['correct','incorrect','unanswered'][index],answer:['poszła','przeczytał',null][index],accepted:unit.key.accepted,explanation:'private fixture note'})),
};
const active={...attempt,id:'active',status:'in_progress',attemptNumber:2,completedAt:null,stats:null,topics:[]};
const students={select:()=>students,eq:()=>students,order:async()=>({data:[{id:'student',name:'Synthetic student'}],error:null})};
const client={
  from:(table:string)=>{check(table==='students','Unexpected table read');return students;},
  rpc:async(name:string,args:{p_action:string;p_id:string;p_payload:{revision:number;package:unknown}})=>{
    check(name==='diagnostic_teacher','Unexpected RPC');
    const action=args.p_action;
    calls.push(action);
    if(action==='list')return {data:[],error:null};
    if(action==='save'){
      check((args.p_payload.package as typeof example).test.topics[0].rule.endsWith(' (reviewed)'),'Rule changes are saved in the original catalog');
      return {data:{id:args.p_id,revision:1,package:args.p_payload.package},error:null};
    }
    if(action==='assign'){check(args.p_payload.revision===1,'Assignment is pinned to the displayed revision');return {data:{id:'result'},error:null};}
    if(action==='history')return {data:[active,attempt,{...active,id:'other',title:'Second test'}],error:null};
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
  const catalog=await until(()=>host.querySelector<HTMLDetailsElement>('.pp-diagnostic-topic-catalog'));
  const exercisesSection=host.querySelector('.pp-diagnostic-exercise-list')!;
  check(!catalog.open&&Boolean(exercisesSection.compareDocumentPosition(catalog)&Node.DOCUMENT_POSITION_FOLLOWING),'Exercises precede the collapsed topic catalog');
  catalog.querySelector('summary')!.click();
  const topicEditor=catalog.querySelector<HTMLDetailsElement>('.pp-diagnostic-section')!;
  topicEditor.querySelector('summary')!.click();
  const rule=topicEditor.querySelector<HTMLTextAreaElement>('.pp-diagnostic-topic-basics textarea')!;
  check(rule.value===example.test.topics[0].rule,'Existing rule remains available for editing');
  enter(rule,rule.value+' (reviewed)');
  const details=topicEditor.querySelector<HTMLDetailsElement>('.pp-diagnostic-disclosure')!;
  check(!details.open,'Example and source do not crowd the basic rule editor');
  details.querySelector('summary')!.click();
  check(details.querySelectorAll('textarea').length===2,'Required example and source fields remain editable');
  catalog.querySelector('summary')!.click();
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
  const completed=await until(()=>host.querySelector('.pp-diagnostic-history-row'));
  check(completed.textContent?.includes('1 out of 3'),'Completed attempt appears before the active one and its score includes unanswered gaps');
  const reviewList=completed.querySelector('.pp-diagnostic-review-list')!;
  check(getComputedStyle(reviewList).listStyleType==='disc','The rules use visible list markers');
  check(Number(getComputedStyle(completed.querySelector('h4')!).fontWeight)>=600,'The test name leads each row');
  const disclosure=completed.querySelector<HTMLDetailsElement>('.pp-diagnostic-review-disclosure')!;
  check(disclosure&&!disclosure.open,'Review topics are collapsed by default');
  disclosure.querySelector('summary')!.click();
  check(disclosure.open&&reviewList.textContent?.includes(topic.title),'Review topics open without fetching another result');
  disclosure.querySelector('summary')!.click();
  check(completed.querySelectorAll('.pp-diagnostic-scale-track > span').length===3,'Score scale distinguishes correct, incorrect and omitted units');
  check(!calls.includes('result'),'History must use summaries alone');
  const hide=await until(()=>host.querySelector<HTMLInputElement>('.pp-diagnostic-hide-completed input[role="switch"]'));
  check(host.querySelectorAll('.pp-diagnostic-history-row').length===3&&!hide.checked,'Completed and unfinished tests are visible initially');
  hide.click();
  await until(()=>host.querySelectorAll('.pp-diagnostic-history-row').length===2);
  check(!host.querySelector('.pp-diagnostic-scale'),'Completed tests are hidden without another RPC');
  hide.click();
  await until(()=>host.querySelectorAll('.pp-diagnostic-history-row').length===3);
  check(!calls.includes('result')&&calls.filter(action=>action==='history').length===1,'The switch filters the already loaded history');
  (await until(()=>button(t('diagnostic.viewTest')))).click();
  const response=await until(()=>host.querySelector('.pp-diagnostic-dialog[open] .pp-diagnostic-response'));
  check(host.querySelector('.pp-diagnostic-dialog form>section:first-child .pp-diagnostic-topic-row'),'Topic statistics precede the exercise responses');
  check(response.querySelectorAll('.pp-diagnostic-answer').length===3&&response.textContent?.includes('do biblioteki'),'All three outcomes are shown inside their exercise text');
  check(response.textContent?.includes('1a, 1b, 1c')&&response.querySelector('[data-grade="unanswered"]'),'Original response numbers and unanswered status remain available');
  const omission=response.querySelector('[data-grade="unanswered"]')!;
  check(omission.querySelector('.pp-diagnostic-sr')?.textContent===t('diagnostic.studentUnanswered')&&omission.textContent===t('diagnostic.studentUnanswered'),'A blank answer has only its accessible label');
  check(!response.querySelector('[data-grade="correct"]')?.textContent?.includes('✓')&&!response.querySelector('[data-grade="incorrect"]')?.textContent?.includes('✗'),'Answer labels do not duplicate status marks');
  check(response.getAttribute('data-incorrect')==='true'&&response.querySelector('.pp-diagnostic-correction')?.textContent?.includes('przeczytała'),'Wrong sentence is marked and correction appears inline');
  (await until(()=>Array.from(host.querySelectorAll<HTMLButtonElement>('.pp-diagnostic-dialog button')).find(node=>node.textContent===t('diagnostic.onlyErrors')))).click();
  await until(()=>response.querySelectorAll('.pp-diagnostic-answer').length===1);
  check(response.textContent?.includes('1b')&&response.textContent.includes('do biblioteki')&&response.textContent.includes('przeczytała'),'Errors retain their number, context and accepted answer');
  check(!response.textContent?.includes('poszła')&&!response.textContent?.includes(t('diagnostic.studentUnanswered')),'Correct answers and omissions are excluded from the error view');
  host.querySelector<HTMLButtonElement>('.pp-diagnostic-dialog-heading button')!.click();
  await until(()=>!host.querySelector('.pp-diagnostic-dialog'));
  (await until(()=>button(t('diagnostic.prepareRevision')))).click();
  const preview=await until(()=>host.querySelector<HTMLDetailsElement>('.pp-diagnostic-revision-preview'));
  check(!preview.open,'The technical preview is collapsed initially');
  preview.open=true;
  const revision=await until(()=>host.querySelector('textarea'));
  check(revision.value.startsWith('{\n  "schema"'),'The JSON is formatted for editing');
  check(!revision.value.includes('private fixture note'),'Private notes appear in revision export');
  const exported=JSON.parse(revision.value);
  check(exported.exercises.length===1&&exported.exercises[0].prompt===exercise.prompt,'The exercise prompt must appear once');
  check(exported.errors.length===2&&exported.errors.every(entry=>entry.exerciseRef===exported.exercises[0].ref),'Both gaps must refer to the same context');
  check(!revision.readOnly,'Preview must allow redaction');
  downloaded=undefined;
  URL.createObjectURL=(blob:Blob)=>{downloaded=blob;return createObjectURL(blob);};
  try{
    (await until(()=>button(t('diagnostic.downloadAiGuide')))).click();
  }finally{URL.createObjectURL=createObjectURL;}
  const revisionBlob=downloaded as Blob|undefined;
  check(revisionBlob?.type==='text/markdown;charset=utf-8','Revision downloads a fresh Markdown guide, not importable diagnostic JSON');
  const request=await revisionBlob.text();
  check(request.includes('Exchange v1 JSON Schema')&&request.includes('Valid reference lesson')&&request.includes('MANDATORY ProfiProfit exercise formatting')&&request.includes('⟦choice:a1⟧')&&request.includes('"format": "profiprofit-exchange"')&&request.includes(revision.value),'AI request contains schema, lesson example and edited evidence');
  for(const key of ['ru','pl','en'] as const){
    setLanguage(key);
    await until(()=>host.querySelector('h3')?.textContent===t('diagnostic.progress'));
    for (const dark of [true,false]){
      document.documentElement.style.colorScheme=dark?'dark':'light';
      fit();
    }
  }
  check(calls.join(',')==='list,save,assign,history,result,result','Unexpected request count or order');
  output.textContent=`PASS · teacher fixture · ${innerWidth}px · ${calls.length} mocked RPCs · EN/RU/PL`;
}catch(error){
  output.textContent='FAIL · '+(error instanceof Error?error.stack:String(error));
}
