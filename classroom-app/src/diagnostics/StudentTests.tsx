import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {dateLocale,t,useLanguage} from '../i18n';
import {FormattedText} from '../builder/textFormatting';
import {NavigationArrow} from '../builder/ExercisePreview';
import {gapCount,hasInlineTextGaps} from './model';
import './studentTests.css';

type Status='assigned'|'in_progress'|'submitted'|'completed';
type Stats={correct:number;total:number};
type Summary={id:string;title:string;status:Status;attemptNumber:number;assignedAt?:string;completedAt?:string;stats?:Stats};
type Answers=Record<string,string>;
type Unit={id:string;number:string;prompt:string;kind:'choice'|'inline-choice'|'text'|'manual';options?:{id:string;label:string}[]};
type Exercise={id:string;number:string;prompt:string;sentences?:{number:string;prompt:string}[];units:Unit[]};
type OpenAttempt=Summary&{revision:number;exercises?:Exercise[];answers?:Answers;reviewTopics?:string[]};
type Checkpoint=Pick<OpenAttempt,'id'|'status'|'revision'|'stats'|'reviewTopics'>;
type Draft={id:string;revision:number;answers:Answers;pending?:Answers;question:string};
type Props={client:SupabaseClient;token:string;storageKey:string;resumeId?:string;onClose:()=>void};
type Action='list'|'open'|'save'|'submit'|'retry';

function sameAnswers(a:Answers,b:Answers){
 return Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([id,value])=>Object.hasOwn(b,id)&&b[id]===value);
}
function readDraft(key:string,id:string):Draft|null{
 if(!key)return null;
 try{return JSON.parse(sessionStorage.getItem(key+':draft:'+id)??'null');}
 catch{return null;}
}
function remember(key:string,suffix:string,value:string|null){
 if(!key)return false;
 try{
  if(value===null)sessionStorage.removeItem(key+suffix);
  else sessionStorage.setItem(key+suffix,value);
  return true;
 }catch{return false;}
}
function statusName(status:Status){
 const ids={assigned:'homework.assigned',in_progress:'homework.inProgress',submitted:'diagnostic.studentSubmitted',completed:'diagnostic.studentCompleted'} as const;
 return t(ids[status]);
}
const editable=(attempt:OpenAttempt|null)=>attempt?.status==='in_progress';

export function StudentTests({client,token,storageKey,resumeId,onClose}:Props){
 useLanguage();
 const [rows,setRows]=useState<Summary[]|null>(null);
 const [attempt,setAttempt]=useState<OpenAttempt|null>(null);
 const [draft,setDraft]=useState<Draft|null>(null);
 const [busy,setBusy]=useState<Action|null>(null);
 const [error,setError]=useState<Action|null>(null);
 const [savedConfirmed,setSavedConfirmed]=useState(false);
 const [conflict,setConflict]=useState(false);
 const [confirm,setConfirm]=useState<'submit'|'retake'|null>(null);
 const [flaggedAttempt,setFlaggedAttempt]=useState<string|null>(null);
 const live=useRef({attempt,draft});
 const operation=useRef<Action|null>(null);
 const alive=useRef(false);
 const editor=useRef<HTMLHeadingElement>(null);
 const body=useRef<HTMLDivElement>(null);
 const confirmation=useRef<HTMLDialogElement>(null);
 const submitButton=useRef<HTMLButtonElement>(null);
 const retakeButton=useRef<HTMLButtonElement>(null);
 const failedAction=useRef<()=>void>(()=>{});

 function replace(nextAttempt:OpenAttempt|null,nextDraft:Draft|null){
  live.current={attempt:nextAttempt,draft:nextDraft};
  setAttempt(nextAttempt);
  setDraft(nextDraft);
  return !!nextAttempt&&remember(storageKey,':draft:'+nextAttempt.id,nextDraft?JSON.stringify(nextDraft):null);
 }
 async function rpc<T>(action:Action,id?:string,payload?:object):Promise<T>{
  const {data,error}=await client.rpc('diagnostic_student',{
   p_action:action,p_access_token:token,p_id:id??null,p_payload:payload??null
  });
  if(error)throw error;
  return data as T;
 }
 async function perform(action:Action,run:()=>Promise<void>){
  if(operation.current)return false;
  operation.current=action;
  failedAction.current=()=>{void perform(action,run);};
  setBusy(action);
  setError(null);
  try{
   await run();
   return alive.current;
  }catch{
   if(alive.current)setError(action);
   return false;
  }finally{
   operation.current=null;
   if(alive.current)setBusy(null);
  }
 }
 function receive(row:OpenAttempt,local:Draft|null){
  if(!alive.current)return;
  const current=local?.id===row.id?local:null;
  const server=row.answers??{};
  const active=editable(row);
  const matchingRevision=current?.revision===row.revision;
  const acknowledged=!!current?.pending&&sameAnswers(current.pending,server);
  const matchingAnswers=!!current&&sameAnswers(current.answers,server);
  const mismatch=active&&!!current&&!matchingRevision&&!acknowledged&&!matchingAnswers;
  const question=current?.question??row.exercises?.[0]?.id??'';
  const next=active?{id:row.id,revision:mismatch?current!.revision:row.revision,answers:current?.answers??server,question}:null;
  setConflict(mismatch);
  setFlaggedAttempt(null);
  setSavedConfirmed(active&&Object.keys(server).length>0&&(!current||matchingAnswers));
  replace(row,next);
  remember(storageKey,':open',row.id);
  setRows(items=>items?.map(item=>item.id===row.id?{...item,status:row.status,stats:row.stats}:item)??null);
 }
 function list(){
  return perform('list',async()=>{
   const next=await rpc<Summary[]>('list');
   if(alive.current)setRows(next);
  });
 }
 function open(id:string){
  return perform('open',async()=>receive(await rpc<OpenAttempt>('open',id),readDraft(storageKey,id)));
 }
 useEffect(()=>{
  alive.current=true;
  void (resumeId?open(resumeId):list());
  return ()=>{alive.current=false;};
 },[]);
 useEffect(()=>{if(attempt?.id)editor.current?.focus();},[attempt?.id,attempt?.status]);
 useEffect(()=>{
  const dialog=confirmation.current;
  if(!confirm||!dialog)return;
  dialog.showModal();
  return ()=>dialog.close();
 },[confirm]);
 useEffect(()=>{
  if(!attempt)return;
  const viewport=window.visualViewport;
  const dialog=body.current?.closest('#pp-student-tests-dialog') as HTMLDialogElement|null;
  if(!viewport||!dialog)return;
  const mobile=matchMedia('(max-width: 600px)');
  let frame=0;
  function resize(){
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(()=>{
    if(!mobile.matches||!viewport||!dialog)return;
    dialog.style.setProperty('--pp-tests-height',viewport.height+'px');
    dialog.style.setProperty('--pp-tests-top',viewport.offsetTop+'px');
    const scroll=body.current;
    const field=document.activeElement;
    if(viewport.height>=window.innerHeight||!scroll||!(field instanceof HTMLElement)||!scroll.contains(field)||!field.matches('input, textarea, select'))return;
    const area=scroll.getBoundingClientRect();
    const bounds=field.getBoundingClientRect();
    if(bounds.bottom>area.bottom-8)scroll.scrollTop+=bounds.bottom-area.bottom+8;
    else if(bounds.top<area.top+8)scroll.scrollTop-=area.top+8-bounds.top;
   });
  }
  resize();
  viewport.addEventListener('resize',resize);
  viewport.addEventListener('scroll',resize);
  return ()=>{
   cancelAnimationFrame(frame);
   viewport.removeEventListener('resize',resize);
   viewport.removeEventListener('scroll',resize);
   dialog.style.removeProperty('--pp-tests-height');
   dialog.style.removeProperty('--pp-tests-top');
  };
 },[attempt?.id]);

 function cancelConfirmation(){
  const target=confirm==='retake'?retakeButton:submitButton;
  setConfirm(null);
  if(error==='submit'||error==='retry')setError(null);
  requestAnimationFrame(()=>target.current?.focus());
 }

 async function checkpoint(final:boolean){
  return perform(final?'submit':'save',async()=>{
   const {attempt:current,draft:working}=live.current;
   if(!current||!working||!editable(current))return;
   if(!final&&sameAnswers(working.answers,current.answers??{}))return;
   replace(current,{...working,pending:working.answers});
   let result:Checkpoint;
   try{
    result=await rpc<Checkpoint>(final?'submit':'save',current.id,{revision:working.revision,answers:working.answers});
   }catch(cause){
    if((cause as {code?:string}).code!=='PT409')throw cause;
    receive(await rpc<OpenAttempt>('open',current.id),live.current.draft);
    if(alive.current)setConfirm(null);
    return;
   }
   if(!alive.current)return;
   const updated={...current,...result,answers:working.answers};
   const latest=live.current.draft??working;
   replace(updated,editable(updated)?{...latest,revision:result.revision,pending:undefined}:null);
   if(!final)setSavedConfirmed(true);
   setRows(items=>items?.map(item=>item.id===updated.id?{...item,status:updated.status,stats:updated.stats}:item)??null);
   if(final)setConfirm(null);
  });
 }
 const dirty=editable(attempt)&&!!draft&&!sameAnswers(draft.answers,attempt?.answers??{});
 useEffect(()=>{
  if(!dirty||busy||error||conflict||confirm)return;
  const timer=setTimeout(()=>{void checkpoint(false);},3000);
  return ()=>clearTimeout(timer);
 },[dirty,draft?.answers,busy,error,conflict,confirm]);

 async function leave(close:boolean){
  if(operation.current)return;
  if(dirty&&!conflict){
   const saved=await checkpoint(false);
   const current=live.current.draft;
   if(!saved&&current&&!remember(storageKey,':draft:'+current.id,JSON.stringify(current)))return;
  }
  if(!alive.current)return;
  if(close){remember(storageKey,':open',null);onClose();return;}
  await returnToList();
 }
 async function returnToList(){
  remember(storageKey,':open',null);
  live.current={attempt:null,draft:null};
  setAttempt(null);
  setDraft(null);
  setConflict(false);
  setConfirm(null);
  setError(null);
  await list();
 }
 async function saveProgress(){
  if(operation.current||conflict)return;
  const {attempt:current,draft:working}=live.current;
  if(!current||!working||!editable(current))return;
  if(!sameAnswers(working.answers,current.answers??{})){
   if(!await checkpoint(false))return;
  }
  // Do not leave after a conflict or if another answer was entered during saving.
  const latest=live.current;
  if(!alive.current||latest.attempt?.id!==current.id||!latest.draft||
    !sameAnswers(latest.draft.answers,latest.attempt.answers??{}))return;
  await returnToList();
 }
 function navigate(question:string){
  const {attempt:row,draft:current}=live.current;
  if(row&&current){
   replace(row,{...current,question});
   body.current?.scrollTo(0,0);
  }
 }
 function update(unitId:string,answer:string){
  const {attempt:row,draft:current}=live.current;
  if(!row||!current)return;
  const answers={...current.answers,[unitId]:answer};
  if(!answer)delete answers[unitId];
  replace(row,{...current,answers});
 }
 function resolve(useLocal:boolean){
  if(!attempt||!draft)return;
  replace(attempt,{...draft,revision:attempt.revision,answers:useLocal?draft.answers:attempt.answers??{},pending:undefined});
  setConflict(false);
 }
 function retake(id:string){
  return perform('retry',async()=>{
   const result=await rpc<{id:string}>('retry',id);
   if(alive.current){
    receive(await rpc<OpenAttempt>('open',result.id),readDraft(storageKey,result.id));
    setConfirm(null);
   }
  });
 }

 const exercises=attempt?.exercises??[];
 const selected=exercises.find(group=>group.id===draft?.question||group.units.some(unit=>unit.id===draft?.question))??exercises[0];
 const valueFor=(unit:Unit)=>draft&&Object.hasOwn(draft.answers,unit.id)?draft.answers[unit.id]:'';
 function inlineChoice(unit:Unit){
  const answer=valueFor(unit);
  return <span className="mb-inline-group pp-tests-inline-choice" role="group" aria-label={t('inlineChoice.choose')+' '+unit.number} data-missing={flaggedAttempt===attempt?.id&&!answer.trim()}>
   {unit.options?.map((option,index)=><span className="pp-tests-inline-choice-item" key={option.id}>
    {index>0&&<span className="mb-inline-slash" aria-hidden="true"> / </span>}
    <button type="button" className="mb-inline-answer-option" aria-pressed={answer===option.id} onClick={()=>update(unit.id,answer===option.id?'':option.id)}>{option.label}</button>
   </span>)}
  </span>;
 }
 // Keep source numbers in data; remove only the repeated exercise prefix in the student view.
 const displayNumber=(number:string)=>{
  const prefix=selected?.number.replace(/\.+$/,'');
  const label=prefix&&number.startsWith(prefix+'.')&&number.length>prefix.length+1?number.slice(prefix.length+1):number;
  return label.trim().replace(/\.+$/,'')+'.';
 };
 function gapText(prompt:string,units:Unit[],number?:string){
  return <p className="mb-typed-gap-text pp-tests-inline-gaps">{number&&<span className="pp-tests-number">{displayNumber(number)} </span>}
   <FormattedText text={prompt} gaps renderGap={index=>{
    const unit=units[index];
    if(!unit)return '__';
    if(unit.kind==='inline-choice'&&unit.options?.length)return inlineChoice(unit);
    const value=valueFor(unit);
    return <span className="mb-typed-answer"><input aria-label={t('gaps.answerSpace')+' '+unit.number} aria-invalid={flaggedAttempt===attempt?.id&&!value.trim()} title={unit.prompt}
     autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={4000}
     style={{width:Math.min(24,Math.max(8,value.length+2))+'ch'}} value={value}
     onChange={event=>update(unit.id,event.target.value)}/></span>;
   }}/></p>;
 }
 function unitField(unit:Unit){
  const answer=valueFor(unit);
  if(unit.kind==='inline-choice'&&unit.options?.length)return <div key={unit.id}>
   {gapCount(unit.prompt)===1?gapText(unit.prompt,[unit],unit.number):<p><span className="pp-tests-number">{displayNumber(unit.number)}</span> <FormattedText text={unit.prompt}/> {inlineChoice(unit)}</p>}
  </div>;
  return <div key={unit.id} data-missing={flaggedAttempt===attempt?.id&&!answer.trim()}>
   <p><span className="pp-tests-number">{displayNumber(unit.number)}</span> {unit.prompt}</p>
   {unit.options?.length
    ?<>{unit.options.map(option=><label key={option.id} className="pp-tests-option">
     <input type="radio" name={'diagnostic-choice-'+unit.id} checked={answer===option.id} onChange={()=>update(unit.id,option.id)}/>{option.label}
    </label>)}{answer&&<button type="button" className="pp-student-return" onClick={()=>update(unit.id,'')}>{t('common.clear')}</button>}</>
    :<label>{t('diagnostic.studentAnswer')}<textarea value={answer} maxLength={4000} rows={3} onChange={event=>update(unit.id,event.target.value)}/></label>}
  </div>;
 }
 let offset=0;
 const sentenceFields=selected?.sentences?.map(sentence=>{
  const end=offset+gapCount(sentence.prompt);
  const units=selected.units.slice(offset,end);
  offset=end;
  return <div key={sentence.number}>{gapText(sentence.prompt,units,sentence.number)}</div>;
 });
 const canLeave=busy===null&&!confirm;
 const view=!attempt?'list':editable(attempt)?'exercise':'result';
 const activeIndex=selected?exercises.indexOf(selected):-1;
 const total=exercises.reduce((count,group)=>count+group.units.length,0);
 const filled=exercises.reduce((count,group)=>count+group.units.filter(unit=>valueFor(unit).trim()).length,0);
 const omissions=exercises.map(group=>({number:group.number,units:group.units.filter(unit=>!valueFor(unit).trim())})).filter(group=>group.units.length);
 const finished=(row:Summary)=>row.status==='completed'||row.status==='submitted';
 const rowDate=(row:Summary)=>row.completedAt??row.assignedAt??'';
 const orderedRows=rows?.slice().sort((a,b)=>Number(finished(a))-Number(finished(b))||rowDate(b).localeCompare(rowDate(a)));
 const saveStatus=busy==='save'?'diagnostic.studentSaving':!dirty&&!busy&&!error&&!conflict&&savedConfirmed?'diagnostic.studentSaved':null;
 return <section className="pp-student-tests" data-view={view}>
  <header className="pp-tests-heading" inert={!!confirm}>
   <div className="pp-tests-row pp-tests-heading-actions">
    {attempt?.status==='completed'&&<button type="button" className="pp-student-return pp-tests-retake" ref={retakeButton} disabled={!canLeave} onClick={()=>setConfirm('retake')}>{t('diagnostic.studentRetake')} <span aria-hidden="true">↻</span></button>}
    {attempt&&<button type="button" className="pp-student-return" disabled={!canLeave} onClick={()=>void leave(false)}>‹ {t('diagnostic.studentBack')}</button>}
    <button type="button" data-tests-close className="pp-student-return pp-tests-close" aria-label={t('guide.closeLabel')} disabled={!canLeave} onClick={()=>void leave(true)}>×</button>
   </div>
   <h2 id="pp-student-tests-title" ref={editor} tabIndex={-1}>{attempt?.title??t('diagnostic.studentTests')}</h2>
   {attempt&&<div className="pp-tests-row pp-tests-meta">
    <p>{statusName(attempt.status)} · {t('diagnostic.studentAttempt')} {attempt.attemptNumber}</p>
    <span role="status">{view==='exercise'&&saveStatus?t(saveStatus):''}</span>
   </div>}
   {selected&&view==='exercise'&&exercises.length>1&&<nav className="pp-tests-step-nav" aria-label={t('diagnostic.exercises')}>
    <NavigationArrow direction="previous" disabled={activeIndex<=0||conflict} onClick={()=>navigate(exercises[activeIndex-1].id)}/>
    <div className="pp-tests-step-track" role="group" aria-label={(activeIndex+1)+' / '+exercises.length}>
     {exercises.map((group,index)=><button type="button" key={group.id} className={index===activeIndex?'current':group.units.length>0&&group.units.every(unit=>valueFor(unit).trim())?'passed':flaggedAttempt===attempt?.id?'missing':''} aria-current={index===activeIndex?'step':undefined} aria-label={t('diagnostic.exercise')+' '+group.number} title={t('diagnostic.exercise')+' '+group.number} disabled={conflict} onClick={()=>navigate(group.id)}/>)}
    </div>
    <span className="pp-tests-step-count" aria-hidden="true">{activeIndex+1}/{exercises.length}</span>
    <NavigationArrow direction="next" disabled={activeIndex>=exercises.length-1||conflict} onClick={()=>navigate(exercises[activeIndex+1].id)}/>
   </nav>}
  </header>
  <div className="pp-tests-body" ref={body} inert={!!confirm}>
  {busy&&busy!=='save'&&busy!=='submit'&&<p role="status">{t('common.working')}</p>}
  {error&&error!=='submit'&&<div className="pp-tests-row">
   <p role="alert">{t(error==='save'?'diagnostic.studentSaveFailed':'diagnostic.studentFailed')}</p>
   <button type="button" className="pp-student-return" disabled={!!busy} onClick={()=>failedAction.current()}>{t('common.retry')}</button>
   {!attempt&&resumeId&&!rows&&<button type="button" className="pp-student-return" onClick={()=>void leave(false)}>{t('diagnostic.studentBack')}</button>}
  </div>}
  {!attempt&&orderedRows&&<ul className="pp-tests-list">
   {!orderedRows.length&&<li>{t('diagnostic.studentEmpty')}</li>}
   {orderedRows.map(row=><li key={row.id} className="pp-tests-row">
    <div><strong>{row.title}</strong><div className="pp-tests-meta">{statusName(row.status)} · {t('diagnostic.studentAttempt')} {row.attemptNumber}{rowDate(row)&&<> · <time dateTime={rowDate(row)}>{new Date(rowDate(row)).toLocaleDateString(dateLocale())}</time></>}</div></div>
    <button type="button" className={finished(row)?'pp-student-return':'pp-student-join'} disabled={!!busy} onClick={()=>void open(row.id)}>
     {row.status==='assigned'?t('diagnostic.studentStart'):row.status==='in_progress'?t('diagnostic.studentContinue'):
      <>{t(row.status==='completed'?'diagnostic.studentViewResult':'diagnostic.studentViewStatus')} <span aria-hidden="true">→</span></>}
    </button>
   </li>)}
  </ul>}
  {attempt?.status==='submitted'&&<p>{t('diagnostic.studentAwaitingReview')}</p>}
  {attempt?.status==='completed'&&attempt.stats&&<div className="pp-tests-score">
   <strong>{t('diagnostic.correctOutOf').replace('{correct}',attempt.stats.correct.toLocaleString(dateLocale())).replace('{total}',attempt.stats.total.toLocaleString(dateLocale()))}</strong>
   <p>{t('diagnostic.studentCorrect')}</p>
  </div>}
  {attempt?.status==='completed'&&<section className="pp-tests-review">
   <h3>{t('diagnostic.whatToReview')}</h3>
   {attempt.reviewTopics?.length?<ul>{attempt.reviewTopics.map((topic,index)=><li key={index}>{topic}</li>)}</ul>:<p>{t('diagnostic.noReviewTopics')}</p>}
  </section>}
  {conflict&&<div className="pp-tests-row">
   <p role="alert">{t('diagnostic.studentConflict')}</p>
   <button type="button" className="pp-student-return" onClick={()=>resolve(true)}>{t('diagnostic.studentUseLocal')}</button>
   <button type="button" className="pp-student-return" onClick={()=>resolve(false)}>{t('diagnostic.studentUseServer')}</button>
  </div>}
  {selected&&view==='exercise'&&<fieldset key={selected.id} inert={conflict}>
    <legend>{t('diagnostic.exercise')} {selected.number}</legend>
    {hasInlineTextGaps(selected)&&!selected.sentences?gapText(selected.prompt,selected.units):<>
     {selected.prompt&&<p className="pp-tests-instruction">{selected.prompt}</p>}
     {sentenceFields??selected.units.map(unitField)}
    </>}
  </fieldset>}
  </div>
  {selected&&view==='exercise'&&<footer className="pp-tests-row pp-tests-footer" inert={!!confirm||conflict}>
   {!confirm&&<>
    <button type="button" className="pp-student-return pp-tests-save-progress" disabled={!!busy} onClick={()=>void saveProgress()}>{t('diagnostic.studentSaveProgress')}</button>
    <button type="button" className="pp-student-join" ref={submitButton} disabled={!!busy} onClick={()=>{setFlaggedAttempt(attempt?.id??null);setConfirm('submit');}}>{t('diagnostic.studentSubmit')}</button>
   </>}
  </footer>}
  {confirm&&<dialog ref={confirmation} className="pp-tests-confirm" aria-labelledby="pp-tests-confirm-title" aria-describedby="pp-tests-confirm-text"
   onKeyDown={event=>{
    if(event.key!=='Escape')return;
    event.preventDefault();
    event.stopPropagation();
    if(!operation.current)cancelConfirmation();
   }}
   onCancel={event=>{event.preventDefault();event.stopPropagation();if(!operation.current)cancelConfirmation();}}>
   <h3 id="pp-tests-confirm-title">{t(confirm==='retake'?'diagnostic.studentRetake':'diagnostic.studentSubmitTitle')}</h3>
   <p id="pp-tests-confirm-text">{t(confirm==='retake'?'diagnostic.studentRetakeConfirm':'diagnostic.studentConfirm')}</p>
   {confirm==='submit'&&total>filled&&<div className="pp-tests-omissions" role="status">
    <strong>{t('diagnostic.studentUnanswered')}: {total-filled}</strong>
    <ul>{omissions.map(group=><li key={group.number}>{t('diagnostic.exercise')} {group.number}: {group.units.map(unit=>unit.number).join(', ')}</li>)}</ul>
   </div>}
   {(error==='submit'||error==='retry')&&<p role="alert">{t('diagnostic.studentFailed')}</p>}
   <div className="pp-tests-row">
    <button type="button" className="pp-student-return" data-tests-cancel-confirm disabled={!!busy} onClick={cancelConfirmation}>{t(confirm==='retake'?'common.cancel':'diagnostic.studentReturnToTest')}</button>
    <button type="button" className="pp-student-join" disabled={!!busy} onClick={()=>{if(confirm==='retake'&&attempt)void retake(attempt.id);else void checkpoint(true);}}>{t(confirm==='retake'?'diagnostic.studentRetakeStart':'diagnostic.confirmSubmit')}</button>
   </div>
  </dialog>}
 </section>;
}
