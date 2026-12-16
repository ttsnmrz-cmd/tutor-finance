import {createRoot} from 'react-dom/client';
import '../../../legacy/css/classroom-redesign.css';
import type {SupabaseClient} from '@supabase/supabase-js';
import {StudentTests} from '../../src/diagnostics/StudentTests';
import {setLanguage,t} from '../../src/i18n';
import example from '../fixtures/diagnostics/polish-context.json';

const output=document.getElementById('result')!;
const host=document.getElementById('root')!;
const root=createRoot(host);
const dialog=document.createElement('dialog');
dialog.id='pp-student-tests-dialog';
dialog.className='app-card';
host.before(dialog);
dialog.append(host);
dialog.showModal();
const scope='fixture:studentA';
const token='synthetic-student-A';
const exercises=example.test.exercises.map(({id,number,prompt,units})=>({
 id,number,prompt,units:units.map(({id,number,prompt,kind})=>({id,number,prompt,kind})),
}));
type Row={id:string;title:string;status:'assigned'|'in_progress'|'completed';revision:number;attemptNumber:number;answers:Record<string,string>};
const server:Row[]=JSON.parse(sessionStorage.getItem('mock:tests')??'null')??[
 {id:'test1',title:'Polski',status:'assigned',revision:0,attemptNumber:1,answers:{}}
];
const calls:string[]=JSON.parse(sessionStorage.getItem('mock:calls')??'[]');
const stats={correct:1,total:3};
const reviewTopics=['Czas przeszły'];
const saveMock=()=>sessionStorage.setItem('mock:tests',JSON.stringify(server));
let bytes=0;
let finishSave:(()=>void)|undefined;
const client={async rpc(name:string,args:{p_action:string;p_access_token:string;p_id:string;p_payload:{revision:number;answers:Record<string,string>}}){
 check(name==='diagnostic_student','Only diagnostic RPC is used');
 const action=args.p_action;
 calls.push(action);
 sessionStorage.setItem('mock:calls',JSON.stringify(calls));
 function reply(data:unknown){
  bytes+=new TextEncoder().encode(JSON.stringify(data)).length;
  return {data,error:null};
 }
 if(args.p_access_token!==token)return reply([]);
 if(action==='list')return reply(server.map(({answers:_,...row})=>row));
 const row=server.find(item=>item.id===args.p_id)!;
 if(action==='open'){
  if(row.status==='assigned'){row.status='in_progress';saveMock();}
  const {answers,...shared}=row;
  const visibleExercises=row.id==='inline-choice'?[{id:'choice-ex',number:'1',prompt:'Choose the correct option.',units:[{id:'choice-1',number:'1.1',kind:'inline-choice',prompt:"I'm tired. __ to bed now.",options:[{id:'go',label:'I go'},{id:'going',label:"I'm going"}]}]},{id:'choice-ex-2',number:'2',prompt:'Complete the sentence.',units:[{id:'choice-2',number:'2.1.',kind:'text',prompt:'We meet __.'}]}]:exercises;
  return reply(row.status==='completed'?{...shared,stats,reviewTopics}:{...shared,answers,exercises:visibleExercises});
 }
 if(action==='retry'){
  check(row.status==='completed','A retake requires a completed attempt');
  const retry={...row,id:'test2',status:'assigned',revision:0,answers:{},attemptNumber:2} as Row;
  if(server.length===1)server.push(retry);
  saveMock();
  return reply({id:retry.id});
 }
 if(args.p_payload.revision!==row.revision)return {data:null,error:{code:'PT409'}};
 if(action==='save')await new Promise<void>(resolve=>{finishSave=resolve;});
 row.revision++;
 row.answers=args.p_payload.answers;
 if(action==='submit')row.status='completed';
 saveMock();
 return reply({id:row.id,status:row.status,revision:row.revision,...(action==='submit'?{stats,reviewTopics}:{})});
 }} as unknown as SupabaseClient;

function check(test:unknown,message:string):asserts test{
 if(!test)throw Error(message);
}
async function until<T>(query:()=>T|undefined|null|false):Promise<T>{
 for(let attempt=0;attempt<160;attempt++){
  const result=query();
  if(result)return result;
  await new Promise(resolve=>setTimeout(resolve,25));
 }
 throw Error('Timed out waiting for the student UI');
}
const button=(text:string)=>Array.from(host.querySelectorAll('button')).find(node=>!node.disabled&&(node.textContent===text||node.textContent===text+' ↻'));
function render(account=token,key=scope,resumeId?:string){
 root.render(<StudentTests key={key} client={client} token={account} storageKey={key} resumeId={resumeId} onClose={()=>{}}/>);
}
function gaps(){return Array.from(host.querySelectorAll<HTMLInputElement>('.pp-tests-inline-gaps input'));}
function typeAnswer(textbox:HTMLInputElement,value:string){
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set?.call(textbox,value);
 textbox.dispatchEvent(new Event('input',{bubbles:true}));
}

function checkQuickActions(){
 const cabinet=document.createElement('section');
 cabinet.id='student-public-view';
 cabinet.innerHTML='<div class="pp-student-quick-actions"><button class="pp-student-join pp-student-enter-lesson">Join lesson</button><button class="pp-student-join pp-student-tests-action">Tests</button><button class="pp-student-join pp-student-homework">Homework</button></div>';
 document.body.append(cabinet);
 const [join,tests,homework]=cabinet.querySelectorAll('button');
 for(const theme of ['light','dark']){
  document.documentElement.dataset.theme=theme;
  check(getComputedStyle(join).backgroundColor!==getComputedStyle(tests).backgroundColor,'Join lesson is the primary quick action');
  check(getComputedStyle(tests).backgroundColor===getComputedStyle(homework).backgroundColor,'Tests use the secondary action surface');
  if(innerWidth<=600){
   join.disabled=true;
   check(join.getBoundingClientRect().width===join.parentElement!.getBoundingClientRect().width,'Join lesson retains the full first row while unavailable');
   check(tests.getBoundingClientRect().top>=join.getBoundingClientRect().bottom,'Tests are below Join lesson on mobile');
   join.disabled=false;
  }
 }
 delete document.documentElement.dataset.theme;
 cabinet.remove();
}

try{
 setLanguage('en');
 checkQuickActions();
 if(!sessionStorage.getItem('fixture:reloaded')){
  render();
  (await until(()=>button(t('diagnostic.studentStart')))).click();
  await until(()=>gaps().length===3);
  check(gaps().every(field=>field.parentElement?.parentElement===gaps()[0].parentElement?.parentElement),'All inputs belong to one paragraph');
  check(gaps()[0].closest('p')?.textContent===exercises[0].prompt.replaceAll('__',''),'The original text surrounds the inputs');
  typeAnswer(gaps()[0],'poszła');
  check(!host.querySelector('.pp-tests-step-nav'),'A single exercise does not need previous and next navigation');
  check(!host.textContent?.includes(reviewTopics[0]),'Before completion the review topic must be hidden');
  typeAnswer(gaps()[1],'przeczytał');
  await until(()=>JSON.parse(sessionStorage.getItem(scope+':draft:test1')??'null')?.answers?.g2==='przeczytał');
  check(!calls.includes('save'),'Reload must occur before the autosave delay');
  sessionStorage.setItem('fixture:reloaded','1');
  location.reload();
 }else{
  const resumeId=sessionStorage.getItem(scope+':open')??undefined;
  check(resumeId==='test1','The local secure scope remembers the active attempt');
  render(token,scope,resumeId);
  await until(()=>gaps().map(input=>input.value).join('|')==='poszła|przeczytał|');
  check(!host.textContent?.includes(t('diagnostic.studentSaved')),'Restored local draft is not yet confirmed');
  if(innerWidth<=600&&visualViewport){
   const field=gaps()[2];
   field.focus();
   Object.defineProperty(visualViewport,'height',{configurable:true,value:245});
   visualViewport.dispatchEvent(new Event('resize'));
   await until(()=>dialog.getBoundingClientRect().height<=246);
   const footer=host.querySelector('footer')!.getBoundingClientRect();
   check(field.getBoundingClientRect().bottom<=footer.top,'Bottom panel must not cover the focused gap when the visible area shrinks');
   check(footer.bottom<=245&&dialog.scrollWidth<=dialog.clientWidth,'Bottom panel fits in the visible area without horizontal overflow');
   Reflect.deleteProperty(visualViewport,'height');
   visualViewport.dispatchEvent(new Event('resize'));
  }
  // Explicit save uses the existing checkpoint RPC and returns to the list only after acknowledgement.
  (await until(()=>button(t('diagnostic.studentSaveProgress')))).click();
  const acknowledge=await until(()=>finishSave);
  check(host.textContent?.includes(t('diagnostic.studentSaving'))&&!host.textContent?.includes(t('diagnostic.studentSaved')),'Pending RPC cannot confirm a save');
  check(gaps().length===3,'Failed or pending progress must not close the editor');
  acknowledge();
  (await until(()=>button(t('diagnostic.studentContinue')))).click();
  await until(()=>gaps().map(input=>input.value).join('|')==='poszła|przeczytał|');
  check(!calls.includes('submit'),'Save progress does not submit the test');
  await until(()=>host.textContent?.includes(t('diagnostic.studentSaved')));
  (await until(()=>button(t('diagnostic.studentSubmit')))).click();
  await until(()=>host.textContent?.includes(t('diagnostic.studentConfirm')));
  check(!button(t('diagnostic.studentSubmit')),'Original submit control must not be duplicated');
  check(host.querySelectorAll('.pp-tests-confirm[open]').length===1,'Only one confirmation may open');
  check(host.querySelector('.pp-tests-omissions')?.textContent?.includes(exercises[0].units[2].number)&&gaps().some(field=>field.getAttribute('aria-invalid')==='true'),'Unanswered gaps are listed and highlighted before final submission');
  const cancel=await until(()=>button(t('diagnostic.studentReturnToTest')));
  const escape=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});
  check(!cancel.dispatchEvent(escape),'Escape is handled by the confirmation before the outer dialog');
  await until(()=>document.activeElement===button(t('diagnostic.studentSubmit')));
  button(t('diagnostic.studentSubmit'))!.click();
  const submit=await until(()=>button(t('diagnostic.confirmSubmit')));
  submit.click();
  await until(()=>host.textContent?.includes('1 out of 3')&&host.textContent.includes(reviewTopics[0]));
  check(!host.textContent?.includes(t('diagnostic.studentIncorrect')),'Detailed score must stay in the teacher report');
  submit.click();
  check(!!host.querySelector('.pp-tests-review')&&!!host.querySelector('.pp-tests-heading .pp-tests-retake'),'Review is highlighted and retake stays in the heading');
  const retryCount=calls.filter(action=>action==='retry').length;
  (await until(()=>button(t('diagnostic.studentRetake')))).click();
  (await until(()=>button(t('common.cancel')))).click();
  check(calls.filter(action=>action==='retry').length===retryCount,'Cancelling a retake does not change results');
  (await until(()=>button(t('diagnostic.studentRetake')))).click();
  (await until(()=>button(t('diagnostic.studentRetakeStart')))).click();
  await until(()=>gaps().length===3);
  check(gaps().every(input=>input.value===''),'New attempt starts without earlier answers');
  check(server[0].answers.g1==='poszła'&&server[0].answers.g2==='przeczytał'&&!server[0].answers.g3,'Submit preserves separate Unicode responses and the omitted gap');
  check(calls.filter(action=>action==='submit').length===1,'The UI only issued one submit');
  check(!sessionStorage.getItem(scope+':draft:test1'),'Completed attempt has no local draft');
  setLanguage('ru');
  await until(()=>button('Сдать тест'));
  document.documentElement.dataset.theme='dark';
  setLanguage('pl');
  await until(()=>button('Oddaj test'));
  const count=calls.length;
  await new Promise(resolve=>setTimeout(resolve,1250));
  check(calls.length===count,'No RPC is issued while the test sits idle');
  render('synthetic-student-B','fixture:studentB');
  await until(()=>host.textContent?.includes(t('diagnostic.studentEmpty')));
  check(!host.textContent?.includes('Polski'),'Second cabinet cannot see the previous attempt');
  const choiceRow:Row={id:'inline-choice',title:'Inline Choice',status:'assigned',revision:0,attemptNumber:1,answers:{}};
  server.push(choiceRow);
  render(token,scope+':inline',choiceRow.id);
  const option=await until(()=>host.querySelector<HTMLButtonElement>('.pp-tests-inline-choice .mb-inline-answer-option:last-child'));
  const options=Array.from(host.querySelectorAll<HTMLButtonElement>('.pp-tests-inline-choice button'));
  check(options.length===2&&!host.querySelector('select'),'Both inline alternatives are visible without a dropdown');
  check(host.querySelector('.pp-tests-number')?.tagName==='SPAN','Sentence numbers use regular text, not strong emphasis');
  check(host.querySelector('.pp-tests-number')?.textContent?.trim()==='1.','Repeated exercise prefix is omitted and display punctuation is added');
  check(option.closest('p')?.textContent?.includes("I'm tired. I go / I'm going to bed now."),'Choices occupy the gap inside the original sentence');
  finishSave=undefined;
  options[1].click();
  await until(()=>options[1].getAttribute('aria-pressed')==='true');
  check(!options[1].hasAttribute('data-result'),'Selection does not reveal the correct answer');
  (await until(()=>finishSave))();
  await until(()=>choiceRow.answers['choice-1']==='going');
  const steps=Array.from(host.querySelectorAll<HTMLButtonElement>('.pp-tests-step-track>button'));
  check(steps.length===2&&steps[0].getAttribute('aria-current')==='step','One clickable segment per exercise');
  steps[1].click();
  await until(()=>host.querySelector('.pp-tests-step-track>button.passed')&&host.querySelector('.pp-tests-step-track>button:nth-child(2)[aria-current=step]'));
  check(host.querySelector('.pp-tests-number')?.textContent?.trim()==='1.','Existing punctuation is not duplicated');
  (await until(()=>host.querySelector<HTMLButtonElement>('.pp-tests-step-nav .mb-student-previous'))).click();
  await until(()=>host.querySelector('.pp-tests-step-track>button:first-child[aria-current=step]'));
  output.textContent='PASS diagnostic student refresh, submission, retake, RU/EN/PL, dark, 390px, account change; '+calls.length+' mocked RPCs, '+bytes+' response bytes after reload';
 }
}catch(error){
 output.textContent='FAIL '+(error instanceof Error?error.message:String(error));
}
