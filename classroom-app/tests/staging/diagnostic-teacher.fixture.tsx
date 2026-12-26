import {createRoot} from 'react-dom/client';
import type {SupabaseClient} from '@supabase/supabase-js';
import {DiagnosticMaterials} from '../../src/diagnostics/DiagnosticMaterials';
import {TeacherProgress} from '../../src/diagnostics/TeacherProgress';
import {LibraryContext} from '../../src/materials/LibraryTree';
import {setLanguage,t} from '../../src/i18n';
import {setProfiProfitSupabase} from '../../src/supabase';
import example from '../fixtures/diagnostics/polish-context.json';
import choiceExample from '../fixtures/diagnostics/english.json';
import gapRoutes from '../fixtures/diagnostics/inline-gap-routes.json';
import {parseDiagnostic} from '../../src/diagnostics/model';

const choiceWithWriting={...choiceExample,test:{...choiceExample.test,exercises:[...choiceExample.test.exercises.map((exercise,index)=>
 index?exercise:{...exercise,units:[...exercise.units,
  {id:'long-text',number:'1d',prompt:'Write a complete statement about a past event.',kind:'text',key:{provenance:'teacher-verified',accepted:['Detailed sample response']}},
  {id:'manual',number:'1e',prompt:'Explain a past experience in your own words.',kind:'manual'},
 ]}
),...gapRoutes]}};

const host=document.querySelector<HTMLElement>('#root')!;
const output=document.querySelector<HTMLOutputElement>('#result')!;
const root=createRoot(host);
const calls:string[]=[];
let navigationFixture=false;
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
    if(name==='diagnostic_catalog'){
      calls.push('catalog');
      return {data:{materials:navigationFixture?[{id:'sample-test',...choiceExample.test}]:[],nodes:[],editable:true},error:null};
    }
    check(name==='diagnostic_teacher','Unexpected RPC');
    const action=args.p_action;
    calls.push(action);
    if(action==='get'){check(args.p_id==='sample-test','The displayed test is opened');return {data:{id:args.p_id,revision:1,package:choiceWithWriting},error:null};}
    if(action==='list')return {data:[],error:null};
    if(action==='save')return {data:{id:args.p_id,revision:1,package:args.p_payload.package},error:null};
    if(action==='assign'){check(args.p_payload.revision===1,'Assignment is pinned to the displayed revision');return {data:{id:'result'},error:null};}
    if(action==='history')return {data:[active,attempt,{...active,id:'other',title:'Second test'}],error:null};
    if(action==='result')return {data:{...attempt,studentId:'private-id',accountId:'private-account',
      topics:[{...topic,source:'https://example.org/?token=private',rule:'Jane Doe',example:'teacher@example.org'},
        {...topic,id:'private-topic',title:'Jane Doe'}]},error:null};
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
  const firstImport=await until(()=>host.querySelector<HTMLButtonElement>('.pp-diagnostic-first-test button'));
  check(firstImport.textContent===t('diagnostic.importTest')&&host.querySelector('.ml-import-icon'),'One labelled first import action');
  firstImport.click();
  (await until(()=>button('AI Instructions'))).click();
  (await until(()=>button('Download AI instructions (.md)'))).click();
  URL.createObjectURL=createObjectURL;
  check(downloaded?.type==='text/markdown;charset=utf-8','The guide is downloaded as Markdown');
  const guideExample=(await downloaded.text()).match(/```json\s+([\s\S]+?)```/)?.[1];
  check(guideExample&&parseDiagnostic(guideExample).package,'The guide uses an importable Diagnostic Exchange example');
  enter(await until(()=>host.querySelector<HTMLTextAreaElement>('.pp-diagnostic-import-dialog textarea')),JSON.stringify(example));
  (await until(()=>host.querySelector<HTMLButtonElement>('.pp-import-validate:not(:disabled)'))).click();
  await until(()=>host.querySelector('.pp-import-validated'));
  document.querySelector<HTMLButtonElement>('.pp-app-dialog[open] [data-choice=ok]')?.click();
  (await until(()=>host.querySelector<HTMLButtonElement>('.pp-diagnostic-import-dialog .mb-dialog-actions button.primary:not(:disabled)'))).click();
  await until(()=>host.querySelector('.pp-diagnostic-teacher-preview'));
  check(host.querySelectorAll('.pp-diagnostic-teacher-preview .pp-tests-inline-gaps input').length===3,'Shared teacher preview renders all three gaps');
  const answers=await until(()=>host.querySelector<HTMLButtonElement>('button.pp-diagnostic-hints'));
  check(answers.getAttribute('aria-pressed')==='true'&&!!host.querySelector('.pp-diagnostic-aspects'),'Answers show the tested aspects');
  const beforePreview=calls.length;
  const trialButton=await until(()=>host.querySelector<HTMLButtonElement>('.pp-diagnostic-as-student'));
  check(trialButton.textContent==='Preview'&&answers.textContent==='Answers'&&answers.querySelector('svg'),'Preview and Answers with bulb');
  trialButton.click();
  const trial=await until(()=>document.querySelector<HTMLDialogElement>('.pp-diagnostic-trial[open]'));
  check(!trial.querySelector('.pp-diagnostic-aspects,[data-correct=true],.pp-diagnostic-attachment,.pp-diagnostic-copy'),'Student preview excludes teacher controls and keys');
  check(!trial.querySelector('.pp-diagnostic-hints')&&trial.querySelector('.pp-tests-footer .pp-student-return')?.textContent?.includes('Exit preview'),'Preview has a separate return to editor');
  const gaps=trial.querySelectorAll<HTMLInputElement>('.pp-tests-inline-gaps input');
  check(gaps.length===3&&Array.from(gaps).every(input=>!input.placeholder),'Student gaps have no key hints');
  enter(gaps[0],'test');
  const submit=trial.querySelector<HTMLButtonElement>('.pp-tests-footer .pp-student-join')!;
  submit.click();
  const confirm=await until(()=>trial.querySelector<HTMLDialogElement>('.pp-tests-confirm[open]'));
  check(confirm.querySelector('.pp-tests-omissions'),'Preview reports unanswered questions');
  confirm.querySelector<HTMLButtonElement>('.pp-student-join')!.click();
  await until(()=>trial.textContent?.includes('Answers were not sent'));
  check(gaps[0].value==='test'&&calls.length===beforePreview,'Trial submission stays local');
  (trial.querySelector<HTMLButtonElement>('.pp-tests-footer .pp-student-return')!).click();
  await until(()=>!trial.isConnected);
  check(answers.getAttribute('aria-pressed')==='true'&&calls.length===beforePreview,'No RPCs or changes to teacher hints');
  trialButton.click();
  const fresh=await until(()=>document.querySelector<HTMLDialogElement>('.pp-diagnostic-trial[open]'));
  check(fresh.querySelector<HTMLInputElement>('.pp-tests-inline-gaps input')?.value==='','Trial answers reset on close');
  fresh.querySelector<HTMLButtonElement>('.pp-tests-footer .pp-student-return')!.click();
  await until(()=>!fresh.isConnected);
  answers.click();
  await until(()=>!host.querySelector('.pp-diagnostic-aspects'));
  check(answers.getAttribute('aria-pressed')==='false','Answers can be hidden');
  answers.click();
  await until(()=>host.querySelector('.pp-diagnostic-aspects'));
  fit();
  (await until(()=>button(t('diagnostic.save')))).click();
  const picker=await until(()=>host.querySelector<HTMLButtonElement>('.pp-diagnostic-assignment button[aria-haspopup="listbox"]:enabled'));
  const assign=host.querySelector<HTMLButtonElement>('.pp-diagnostic-assignment button[type="submit"]')!;
  check(assign.disabled,'Assignment requires a student');
  picker.click();
  (await until(()=>host.querySelector<HTMLButtonElement>('.pp-diagnostic-assignment :popover-open [role="option"][data-type="student"]'))).click();
  await until(()=>!assign.disabled&&picker.textContent?.includes('Synthetic student'));
  assign.click();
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
  const hide=await until(()=>host.querySelector<HTMLButtonElement>('.pp-diagnostic-hide-completed'));
  check(host.querySelectorAll('.pp-diagnostic-history-row').length===3&&hide.getAttribute('aria-pressed')==='false','Completed and unfinished tests are visible initially');
  hide.click();
  await until(()=>host.querySelectorAll('.pp-diagnostic-history-row').length===2);
  check(hide.getAttribute('aria-pressed')==='true','Filter reports its active state');
  check(!host.querySelector('.pp-diagnostic-scale'),'Completed tests are hidden without another RPC');
  hide.click();
  await until(()=>host.querySelectorAll('.pp-diagnostic-history-row').length===3);
  check(!calls.includes('result')&&calls.filter(action=>action==='history').length===1,'The switch filters the already loaded history');
  check(!button(t('diagnostic.viewTest')),'No separate view action');
  check(host.querySelectorAll('.pp-diagnostic-history-row h4 button').length===1,'Unfinished attempts have plain titles');
  (await until(()=>host.querySelector<HTMLButtonElement>('.pp-diagnostic-history-row h4 button'))).click();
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
  check(revision.readOnly&&revision.value.includes(topic.title)&&revision.value.includes('Тема 2'),'Read-only summary with safe labels');
  check(!/private|Jane Doe|teacher@example|poszła|przeczytał|https?:\/\//i.test(revision.value)&&!revision.value.includes(exercise.prompt),'Private data in preview');
  const [kind,amount]=host.querySelectorAll<HTMLSelectElement>('.pp-diagnostic-revision select');
  const choose=(field:HTMLSelectElement,value:string)=>{field.value=value;field.dispatchEvent(new Event('change',{bubbles:true}));};
  check(kind.value==='exercises'&&amount.value==='5'&&amount.options.length===15,'Default exercise count and range');
  choose(kind,'lesson');
  await until(()=>amount.value==='60');
  check(Array.from(amount.options).map(o=>o.value).join(',')==='15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90','Lesson duration range');
  choose(amount,'45');
  await until(()=>revision.value.includes('Длительность в минутах — 45.'));
  choose(kind,'exercises');
  await until(()=>amount.value==='5');
  choose(amount,'7');
  await until(()=>revision.value.includes('Точное количество упражнений — 7.'));
  downloaded=undefined;
  URL.createObjectURL=(blob:Blob)=>{downloaded=blob;return createObjectURL(blob);};
  try{
    (await until(()=>button(t('diagnostic.downloadAiGuide')))).click();
  }finally{URL.createObjectURL=createObjectURL;}
  const revisionBlob=downloaded as Blob|undefined;
  check(revisionBlob?.type==='text/markdown;charset=utf-8','Revision downloads a fresh Markdown guide, not importable diagnostic JSON');
  const request=await revisionBlob.text();
  check(request===revision.value&&request.includes('kind="lesson"')&&request.includes('kind="exercises"'),'Markdown must match preview and support both imports');
  for(const key of ['ru','pl','en'] as const){
    setLanguage(key);
    await until(()=>host.querySelector('h3')?.textContent===t('diagnostic.progress'));
    for (const dark of [true,false]){
      document.documentElement.style.colorScheme=dark?'dark':'light';
      fit();
    }
  }
  check(calls.join(',')==='catalog,save,assign,history,result,result','Unexpected request count or order');
  let historyCalls=0,opened=0;
  let finishLoad!:()=>void;
  const historyClient={rpc:async()=>{
    historyCalls++;
    if(historyCalls===1){
      await new Promise<void>(resolve=>{finishLoad=resolve;});
      return {error:{message:'private error'}};
    }
    return {data:historyCalls===2?[attempt]:[]};
  }} as unknown as SupabaseClient;
  const progress=(id:string)=>root.render(<TeacherProgress client={historyClient} studentId={id} openTests={()=>opened++}/>);
  const listAction=(state:string)=>host.querySelector<HTMLButtonElement>('.pp-list-state[data-state="'+state+'"] button');
  progress('first');
  await until(()=>historyCalls===1&&host.querySelector('[aria-busy=true] .pp-skeleton-row'));
  check(!host.querySelector('.pp-list-state'),'Loading is not an empty history');
  finishLoad();
  const retry=await until(()=>listAction('error'));
  check(host.textContent?.includes(t('diagnostic.progressFailed'))&&!host.textContent.includes('private error'),'Safe load failure');
  retry.click();
  (await until(()=>host.querySelector<HTMLButtonElement>('.pp-diagnostic-hide-completed'))).click();
  (await until(()=>listAction('filtered'))).click();
  await until(()=>host.querySelector('.pp-diagnostic-history-row'));
  check(historyCalls===2&&!opened,'Reset keeps the loaded attempts without requesting history again');
  progress('second');
  (await until(()=>listAction('empty'))).click();
  check(opened===1&&!host.querySelector('.pp-diagnostic-history-row'),'Only empty history offers navigation');
  navigationFixture=true;
  const teacher='navigation-teacher';
  const languageCode=choiceExample.test.language.toLowerCase();
  localStorage.setItem('materials.nav:'+teacher+':path',JSON.stringify({language:languageCode,id:'child'}));
  localStorage.setItem('diagnostics.layout.v1:'+teacher+':'+languageCode,JSON.stringify({
    folders:{parent:'Exam bank',child:'Sample folder'},parents:{child:'parent','sample-test':'child'},order:{},
  }));
  document.documentElement.dataset.theme='dark';
  root.render(<div className="ul-library" style={{color:"var(--ink)"}}><LibraryContext.Provider value={{expanded:[],toggle:()=>{},reveal:()=>{},slot:null}}>
    <DiagnosticMaterials user={teacher} onBackToMaterials={()=>{}}/>
  </LibraryContext.Provider></div>);
  const crumbs=()=>host.querySelector('nav.dc-path');
  await until(()=>crumbs()?.querySelector('[aria-current=page]')?.textContent==='Sample folder');
  check(crumbs()?.textContent?.includes('Exam bank'),'The list includes the folder ancestors without the tree');
  check(crumbs()?.textContent?.includes(t('diagnostic.materials')),'The list includes the diagnostics root');
  function square(selector:string){
    const node=host.querySelector(selector);
    check(node,'Missing icon or control: '+selector);
    const {width,height}=node.getBoundingClientRect();
    check(width>0&&Math.abs(width-height)<1,'Expected a square icon/control: '+selector+' ('+width+'×'+height+')');
  }
  square('.dc-row svg');
  square('.ul-tools .ml-import-icon');
  square('.ul-tools .ml-new-folder-icon');
  (await until(()=>host.querySelector<HTMLButtonElement>('.dc-row'))).click();
  await until(()=>host.querySelector('.pp-diagnostic-detail-header'));
  square('.pp-diagnostic-toolbar-icon svg');
  const surface=host.querySelector<HTMLElement>('.ul-library')!;
  const toggleAnswers=host.querySelector<HTMLButtonElement>('.pp-diagnostic-hints')!;
  const regularChoice=()=>host.querySelectorAll<HTMLLabelElement>('.pp-diagnostic-teacher-preview label.pp-tests-option');
  const swatch=document.createElement('canvas').getContext('2d',{willReadFrequently:true})!;
  function luminance(color:string){
    swatch.clearRect(0,0,1,1);
    swatch.fillStyle=color;
    swatch.fillRect(0,0,1,1);
    const [r,g,b,a]=swatch.getImageData(0,0,1,1).data;
    check(a===255,'Expected an opaque foreground or effective background');
    const linear=(v:number)=>v/255<=.04045?v/255/12.92:((v/255+.055)/1.055)**2.4;
    return .2126*linear(r)+.7152*linear(g)+.0722*linear(b);
  }
  function checkCompactGap(theme:string){
    const compactField=host.querySelector<HTMLInputElement>('.pp-tests-inline-gaps input[aria-label$="1c"]')!;
    const fieldStyle=getComputedStyle(compactField);
    const lineStyle=getComputedStyle(compactField.closest('p')!);
    const size=parseFloat(lineStyle.fontSize);
    const before=compactField.getBoundingClientRect();
    check(fieldStyle.fontSize===lineStyle.fontSize&&fieldStyle.fontFamily===lineStyle.fontFamily&&fieldStyle.fontWeight===lineStyle.fontWeight,'Gap inherits sentence type in '+theme);
    const inlineOptions=Array.from(host.querySelectorAll<HTMLButtonElement>('.pp-tests-inline-choice .mb-inline-answer-option')).filter(option=>['did','do'].includes(option.textContent?.trim()??''));
    const heights=inlineOptions.map(option=>option.getBoundingClientRect().height);
    check(before.width<=size*6&&heights.length===2&&heights.every(height=>Math.abs(before.height-height)<=1),`Gap matches did/do in ${theme} at ${innerWidth}px: ${before.height} vs ${heights.join(', ')}`);
    compactField.focus();
    check(getComputedStyle(compactField).outlineWidth==='2px','Gap has a focus outline in '+theme);
    const onFocus=compactField.getBoundingClientRect();
    check(onFocus.width===before.width&&onFocus.height===before.height,'Focusing preserves gap size');
    compactField.blur();
  }
  for(const theme of ['dark','light']){
    document.documentElement.dataset.theme=theme;
    // The Materials surface retains a light --text-color, while --ink and the card follow the theme.
    surface.style.setProperty('--text-color','#1f242d');
    surface.style.setProperty('--ink',theme==='dark'?'#f3eefb':'#1f242d');
    surface.style.setProperty('--card-bg',theme==='dark'?'#1d1a27':'#ffffff');
    checkCompactGap(theme);
    for(const enabled of [true,false]){
      if((toggleAnswers.getAttribute('aria-pressed')==='true')!==enabled)toggleAnswers.click();
      await until(()=>regularChoice().length===2&&!!regularChoice()[1].dataset.correct===enabled);
      const [wrong,right]=regularChoice();
      const visibleKeys=host.querySelectorAll<HTMLElement>('.pp-diagnostic-teacher-preview .pp-tests-accepted');
      check(visibleKeys.length===(enabled?2:0),'Only Answers on reveals static accepted written keys');
      for(const key of visibleKeys){
        const normalColors=[luminance(getComputedStyle(key).color),luminance(getComputedStyle(host.querySelector('.pp-diagnostic-teacher-preview')!).backgroundColor)];
        check((Math.max(...normalColors)+.05)/(Math.min(...normalColors)+.05)>=4.5,'Teacher-only accepted key must be readable in '+theme);
      }
      check(!wrong.dataset.correct&&right.querySelector('input[type=radio]')?.getAttribute('type')==='radio','Use regular Choice, not inline or binary buttons');
      if(enabled)check(getComputedStyle(right).outlineColor==='rgb(71, 157, 105)','Correct choice retains the green outline');
      for(const row of [wrong,right]){
        const foreground=luminance(getComputedStyle(row.querySelector('span')!).color);
        const tinted=enabled&&row===right;
        const background=luminance(getComputedStyle(tinted?row:host.querySelector('.pp-diagnostic-teacher-preview')!).backgroundColor);
        const ratio=(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05);
        check(ratio>=4.5,`Choice text contrast ${ratio.toFixed(2)} in ${theme} with Answers ${enabled?'on':'off'}`);
      }
    }
  }
  document.documentElement.dataset.theme='dark';
  toggleAnswers.click();
  const previewArea=host.querySelector('.pp-diagnostic-teacher-preview')!;
  const acceptedLine=await until(()=>Array.from(previewArea.querySelectorAll('.pp-tests-accepted')).find(row=>row.textContent?.includes("did not / didn’t / didn't")));
  const shortField=previewArea.querySelector<HTMLInputElement>('.pp-tests-inline-gaps input[aria-label$="1c"]');
  check(shortField&&shortField.value===''&&!shortField.placeholder&&!shortField.title.includes("did not"),'Explicit gap uses an empty compact input without a key placeholder');
  const writingFields=previewArea.querySelectorAll<HTMLTextAreaElement>('textarea.pp-tests-written-answer');
  check(writingFields.length===2&&Array.from(writingFields).every(f=>f.rows===3&&!f.placeholder.includes('Detailed sample response')),'Open text and manual items keep a multiline answer without a key placeholder');
  const beforeTyping=shortField.getBoundingClientRect();
  enter(shortField,'my longer answer can still be entered');
  await until(()=>shortField.value==='my longer answer can still be entered');
  check(shortField.getBoundingClientRect().width===beforeTyping.width,'Longer text does not change the short gap width');
  check(acceptedLine.isConnected&&acceptedLine.textContent?.includes('did not'),'Typing does not hide or change the accepted keys');
  const studentPreview=host.querySelector<HTMLButtonElement>('.pp-diagnostic-as-student')!;
  studentPreview.click();
  const studentTrial=await until(()=>document.querySelector<HTMLDialogElement>('.pp-diagnostic-trial[open]'));
  const studentShort=studentTrial.querySelector<HTMLInputElement>('.pp-tests-inline-gaps input[aria-label$="1c"]');
  check(studentShort&&studentShort.value===''&&!studentShort.placeholder&&!studentTrial.querySelector('.pp-tests-accepted')&&!studentTrial.innerHTML.includes('did not')&&!studentTrial.innerHTML.includes('Detailed sample response'),
    'Student Preview uses the compact empty gap without answer keys in its DOM');
  check(studentTrial.querySelectorAll('textarea.pp-tests-written-answer').length===2,'Long-answer controls stay multiline in Student Preview');
  studentTrial.querySelector<HTMLButtonElement>('.pp-tests-footer .pp-student-return')!.click();
  await until(()=>!studentTrial.isConnected);
  // Keep the Murphy-like sentence group and inline options on their own numbered pages.
  async function openTeacherExercise(number:string){
    const navigation=host.querySelector('.pp-diagnostic-teacher-nav')!;
    const step=Array.from(navigation.querySelectorAll('button')).find(node=>node.getAttribute('aria-label')===t('diagnostic.exercise')+' '+number);
    check(step,'Exercise '+number+' is available');
    step.click();
    return await until(()=>{
      const view=host.querySelector('.pp-diagnostic-teacher-preview .pp-diagnostic-exercise-view');
      return view?.querySelector('legend')?.textContent?.trim()===t('diagnostic.exercise')+' '+number?view:null;
    });
  }
  for(const theme of ['dark','light']){
    document.documentElement.dataset.theme=theme;
    surface.style.setProperty('--ink',theme==='dark'?'#f3eefb':'#1f242d');
    surface.style.setProperty('--card-bg',theme==='dark'?'#1d1a27':'#ffffff');
    const choices=await openTeacherExercise('III');
    const options=Array.from(choices.querySelectorAll<HTMLButtonElement>('.mb-inline-answer-option'));
    check(options.map(option=>option.textContent?.trim()).join('/')==='did/do','Exercise III renders inline options');
    const target=options[0].getBoundingClientRect().height;
    const targetStyle=getComputedStyle(options[0]);
    const targetFont={fontSize:targetStyle.fontSize,fontFamily:targetStyle.fontFamily,fontWeight:targetStyle.fontWeight};
    check(target===(innerWidth<=600?44:32),'Inline choice button height remains unchanged on the fixture');
    for(const number of ['II','IV']){
      const view=await openTeacherExercise(number);
      const fields=Array.from(view.querySelectorAll<HTMLInputElement>('.pp-tests-inline-gaps input'));
      check(fields.length===2&&fields.every(field=>!field.classList.contains('pp-tests-compact-gap')),'Measure the grouped or whole-exercise path, not the standalone path');
      for(const field of fields){
        const normal=field.getBoundingClientRect();
        const text=getComputedStyle(field);
        check(Math.abs(normal.height-target)<=1,`Exercise ${number} ${theme} ${innerWidth}px: input ${normal.height}px vs choice ${target}px`);
        check(text.fontSize===targetFont.fontSize&&text.fontFamily===targetFont.fontFamily&&text.fontWeight===targetFont.fontWeight,'Grouped gap uses the inline-choice font');
        const originalWidth=field.style.width;
        field.focus();
        const focused=field.getBoundingClientRect();
        check(Math.abs(focused.height-target)<=1&&focused.width===normal.width&&field.style.width===originalWidth,'Focused gap keeps the same height and width');
        field.blur();
      }
    }
  }
  const crumbButton=(text:string)=>Array.from(crumbs()?.querySelectorAll('button')??[]).find(node=>node.textContent===text);
  check(crumbButton('Sample folder')&&crumbButton('Exam bank'),'The detail remembers its originating folder even with the tree collapsed');
  check(crumbButton(t('navigation.materials')),'The Materials ancestor is interactive');
  crumbButton('Sample folder')!.click();
  await until(()=>crumbs()?.querySelector('[aria-current=page]')?.textContent==='Sample folder');
  crumbButton('Exam bank')!.click();
  await until(()=>crumbs()?.querySelector('[aria-current=page]')?.textContent==='Exam bank');
  check(calls.slice(-2).join(',')==='catalog,get','Returning through breadcrumbs does not reload the catalog');
  fit();
  output.textContent=`PASS · teacher fixture · ${innerWidth}px · ${calls.length} mocked RPCs · EN/RU/PL · collapsed-tree breadcrumbs, square icons, Choice contrast and private written keys`;
}catch(error){
  output.textContent='FAIL · '+(error instanceof Error?error.stack:String(error));
}
