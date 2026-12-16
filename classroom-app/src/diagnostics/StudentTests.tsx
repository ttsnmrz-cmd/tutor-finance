import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {dateLocale,t,useLanguage} from '../i18n';
import {FormattedText} from '../builder/textFormatting';
import {gapCount,hasInlineTextGaps} from './model';
import './studentTests.css';

type Status='assigned'|'in_progress'|'submitted'|'completed';
type Stats={correct:number;total:number};
type Summary={id:string;title:string;status:Status;attemptNumber:number;assignedAt?:string;stats?:Stats};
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
 const ids={assigned:'homework.assigned',in_progress:'homework.inProgress',submitted:'homework.submitted',completed:'diagnostic.studentCompleted'} as const;
 return t(ids[status]);
}
const editable=(attempt:OpenAttempt|null)=>attempt?.status==='in_progress';

export function StudentTests({client,token,storageKey,resumeId,onClose}:Props){
 useLanguage();
 const [rows,setRows]=useState<Summary[]|null>(null);
 const [attempt,setAttempt]=useState<OpenAttempt|null>(null);
 const [draft,setDraft]=useState<Draft|null>(null);
 const [busy,setBusy]=useState<Action|null>(null);
 const [error,setError]=useState(false);
 const [conflict,setConflict]=useState(false);
 const [confirm,setConfirm]=useState(false);
 const live=useRef({attempt,draft});
 const operation=useRef<Action|null>(null);
 const alive=useRef(false);
 const editor=useRef<HTMLHeadingElement>(null);
 const confirmation=useRef<HTMLButtonElement>(null);
 const submitButton=useRef<HTMLButtonElement>(null);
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
  setError(false);
  try{
   await run();
   return alive.current;
  }catch{
   if(alive.current)setError(true);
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
 useEffect(()=>{if(attempt?.id)editor.current?.focus();},[attempt?.id]);
 useEffect(()=>{if(confirm)confirmation.current?.focus();},[confirm]);

 function cancelConfirmation(){
  setConfirm(false);
  setError(false);
  requestAnimationFrame(()=>submitButton.current?.focus());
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
    if(alive.current)setConfirm(false);
    return;
   }
   if(!alive.current)return;
   const updated={...current,...result,answers:working.answers};
   const latest=live.current.draft??working;
   replace(updated,editable(updated)?{...latest,revision:result.revision,pending:undefined}:null);
   setRows(items=>items?.map(item=>item.id===updated.id?{...item,status:updated.status,stats:updated.stats}:item)??null);
   if(final)setConfirm(false);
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
  remember(storageKey,':open',null);
  if(close){onClose();return;}
  live.current={attempt:null,draft:null};
  setAttempt(null);
  setDraft(null);
  setConflict(false);
  setConfirm(false);
  setError(false);
  await list();
 }
 function navigate(question:string){
  const {attempt:row,draft:current}=live.current;
  if(row&&current)replace(row,{...current,question});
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
   if(alive.current)receive(await rpc<OpenAttempt>('open',result.id),readDraft(storageKey,result.id));
  });
 }

 const exercises=attempt?.exercises??[];
 const selected=exercises.find(group=>group.id===draft?.question||group.units.some(unit=>unit.id===draft?.question))??exercises[0];
 const valueFor=(unit:Unit)=>draft&&Object.hasOwn(draft.answers,unit.id)?draft.answers[unit.id]:'';
 function gapText(prompt:string,units:Unit[],number?:string){
  return <p className="mb-typed-gap-text pp-tests-inline-gaps">{number&&<strong>{number} </strong>}
   <FormattedText text={prompt} gaps renderGap={index=>{
    const unit=units[index];
    if(!unit)return '__';
    const value=valueFor(unit);
    return <span className="mb-typed-answer"><input aria-label={t('gaps.answerSpace')+' '+unit.number} title={unit.prompt}
     autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={4000}
     style={{width:Math.min(24,Math.max(8,value.length+2))+'ch'}} value={value}
     onChange={event=>update(unit.id,event.target.value)}/></span>;
   }}/></p>;
 }
 function unitField(unit:Unit){
  const answer=valueFor(unit);
  return <div key={unit.id}>
   <p><strong>{unit.number}</strong> {unit.prompt}</p>
   {unit.kind==='inline-choice'&&unit.options?.length
    ?<label>{t('diagnostic.studentAnswer')}<select value={answer} onChange={event=>update(unit.id,event.target.value)}>
     <option value="">{t('inlineChoice.choose')}</option>
     {unit.options.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}
    </select></label>
    :unit.options?.length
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
 return <section className="pp-student-tests" aria-busy={!!busy}>
  <header className="pp-tests-row">
   <h2 id="pp-student-tests-title" ref={editor} tabIndex={-1}>{attempt?.title??t('diagnostic.studentTests')}</h2>
   <div className="pp-tests-row">
    {attempt&&<button type="button" className="pp-student-return" disabled={!canLeave} onClick={()=>void leave(false)}>{t('diagnostic.studentBack')}</button>}
    <button type="button" data-tests-close className="pp-student-return" disabled={!canLeave} onClick={()=>void leave(true)}>{t('guide.closeLabel')}</button>
   </div>
  </header>
  {busy&&<p role="status">{t(busy==='save'?'diagnostic.studentSaved':'common.working')}</p>}
  {error&&<div className="pp-tests-row">
   <p role="alert">{t('diagnostic.studentFailed')}</p>
   <button type="button" className="pp-student-return" disabled={!!busy} onClick={()=>failedAction.current()}>{t('common.retry')}</button>
   {!attempt&&resumeId&&!rows&&<button type="button" className="pp-student-return" onClick={()=>void leave(false)}>{t('diagnostic.studentBack')}</button>}
  </div>}
  {!attempt&&rows&&<ul className="pp-tests-list">
   {!rows.length&&<li>{t('diagnostic.studentEmpty')}</li>}
   {rows.map(row=><li key={row.id} className="pp-tests-row">
    <div><strong>{row.title}</strong><div>{statusName(row.status)} · {t('diagnostic.studentAttempt')} {row.attemptNumber}{row.assignedAt&&<> · <time dateTime={row.assignedAt}>{new Date(row.assignedAt).toLocaleDateString(dateLocale())}</time></>}</div></div>
    <button type="button" className="pp-student-return" disabled={!!busy} onClick={()=>void open(row.id)}>
     {row.status==='assigned'?t('diagnostic.studentStart'):row.status==='in_progress'?t('diagnostic.studentContinue'):statusName(row.status)}
    </button>
   </li>)}
  </ul>}
  {attempt&&<p>{statusName(attempt.status)} · {t('diagnostic.studentAttempt')} {attempt.attemptNumber}</p>}
  {attempt?.status==='completed'&&attempt.stats&&<p>{t('diagnostic.studentCorrect')} {t('diagnostic.correctOutOf')
   .replace('{correct}',attempt.stats.correct.toLocaleString(dateLocale())).replace('{total}',attempt.stats.total.toLocaleString(dateLocale()))}</p>}
  {attempt?.status==='completed'&&!!attempt.reviewTopics?.length&&<section>
   <h3>{t('diagnostic.whatToReview')}</h3>
   <ul>{attempt.reviewTopics.map((topic,index)=><li key={index}>{topic}</li>)}</ul>
  </section>}
  {attempt?.status==='completed'&&<div><button type="button" className="pp-student-join" disabled={!!busy} onClick={()=>void retake(attempt.id)}>{t('diagnostic.studentRetake')}</button></div>}
  {conflict&&<div className="pp-tests-row">
   <p role="alert">{t('diagnostic.studentConflict')}</p>
   <button type="button" className="pp-student-return" onClick={()=>resolve(true)}>{t('diagnostic.studentUseLocal')}</button>
   <button type="button" className="pp-student-return" onClick={()=>resolve(false)}>{t('diagnostic.studentUseServer')}</button>
  </div>}
  {selected&&editable(attempt)&&<div inert={confirm||conflict||busy==='submit'}>
   {exercises.length>1&&<nav className="pp-tests-row pp-tests-question-nav" aria-label={t('diagnostic.exercises')}>
    {exercises.map(group=><button type="button" key={group.id} className="pp-student-return"
     aria-current={group.id===selected.id?'step':undefined} onClick={()=>navigate(group.id)}>{t('diagnostic.exercise')} {group.number}</button>)}
   </nav>}
   <fieldset key={selected.id}>
    <legend>{t('diagnostic.exercise')} {selected.number}</legend>
    {hasInlineTextGaps(selected)&&!selected.sentences?gapText(selected.prompt,selected.units):<>
     {selected.prompt&&<p>{selected.prompt}</p>}
     {sentenceFields??selected.units.map(unitField)}
    </>}
   </fieldset>
   {!confirm&&<button type="button" className="pp-student-join" ref={submitButton} disabled={!!busy} onClick={()=>setConfirm(true)}>{t('diagnostic.studentSubmit')}</button>}
  </div>}
  {confirm&&<section aria-label={t('diagnostic.studentSubmit')}>
   <p>{t('diagnostic.studentConfirm')}</p>
   <div className="pp-tests-row">
    <button type="button" className="pp-student-return" data-tests-cancel-confirm ref={confirmation} disabled={!!busy} onClick={cancelConfirmation}>{t('common.cancel')}</button>
    <button type="button" className="pp-student-join" disabled={!!busy} onClick={()=>void checkpoint(true)}>{t('diagnostic.confirmSubmit')}</button>
   </div>
  </section>}
 </section>;
}
