import {Fragment,useId,type ReactNode} from 'react';
import {t,useLanguage} from '../i18n';
import {FormattedText} from '../builder/textFormatting';
import {gapCount,hasInlineTextGaps,type Unit as AuthorUnit,type Exercise as AuthorExercise} from './model';
import {diagnosticDisplayPrompt,diagnosticPromptHtml,hasDiagnosticChoiceHint} from './promptFormatting';
import {isBinaryChoice} from './binaryChoice';
import './studentTests.css';

type Unit=Pick<AuthorUnit,'id'|'number'|'prompt'|'kind'|'options'> & {choiceCount?:number};
type Exercise=Pick<AuthorExercise,'id'|'number'|'prompt'> & {sentences?:{number:string;prompt:string;topicIds?:string[]}[];units:Unit[]};

type TeacherOverlay={topicsFor:(units:Unit[],sentenceTopicIds?:string[])=>string[];acceptedFor:(unit:Unit)=>string[];unclassified:string;correctAnswer:string;aspectLabel:string};

// Pure presentation shared by the learner and author preview. No RPC, grading or attempt state.
export function DiagnosticExerciseView({exercise:selected,valueFor,onChange:update,flagMissing=false,inert=false,teacher,audio}:{audio?:ReactNode;exercise:Exercise;valueFor:(unit:Unit)=>string;onChange:(id:string,answer:string)=>void;flagMissing?:boolean;inert?:boolean;teacher?:TeacherOverlay}){
 const language=useLanguage();
 const groupId=useId();
 const enterAnswer={en:'Enter your answer',ru:'Введите ответ',pl:'Wpisz odpowiedź'}[language];
 const accepted=(unit:Unit)=>teacher?.acceptedFor(unit)??[];
 const correct=(unit:Unit,optionId:string)=>accepted(unit).includes(optionId);
 function writtenKeys(units:Unit[]){
  if(!teacher)return null;
  const keys=units.filter(unit=>unit.kind==='text').map(unit=>({unit,answers:accepted(unit)})).filter(({answers})=>answers.length);
  return keys.length?<div className="pp-tests-accepted">
   {keys.map(({unit,answers})=><p key={unit.id}><strong>{teacher.correctAnswer}{keys.length>1?' '+displayNumber(unit.number).replace(/\.$/u,''):''}:</strong> {answers.join(' / ')}</p>)}
  </div>:null;
 }
 const count=(unit:Unit)=>Math.max(1,unit.choiceCount??1);
 const selectedOptions=(unit:Unit)=>valueFor(unit).split(',').filter(Boolean);
 const multi=(unit:Unit)=>count(unit)>1;
 const countMark=(unit:Unit,authored=false)=>multi(unit)&&!authored?<span className="pp-diagnostic-choice-count"> ({count(unit)})</span>:null;
 function toggle(unit:Unit,id:string){
  const selected=selectedOptions(unit);
  if(!multi(unit)){update(unit.id,selected.includes(id)?'':id);return;}
  if(selected.includes(id))update(unit.id,selected.filter(value=>value!==id).join(','));
  else if(selected.length<count(unit))update(unit.id,[...selected,id].join(','));
 }
 const maxed=(unit:Unit,id:string)=>multi(unit)&&!selectedOptions(unit).includes(id)&&selectedOptions(unit).length>=count(unit);
 function annotated(content:ReactNode,units:Unit[],key:string,sentenceTopicIds?:string[],standalone=false){
  if(!teacher)return standalone?<Fragment key={key}>{content}</Fragment>:<div key={key}>{content}</div>;
  const topics=teacher.topicsFor(units,sentenceTopicIds);
  return <div key={key} className="pp-diagnostic-annotated-row">
   <div className="pp-diagnostic-question">{content}</div>
   <div className="pp-diagnostic-aspects" aria-label={teacher.aspectLabel}>{topics.length?topics.map((topic,index)=><strong key={index}>{topic}</strong>):<span className="pp-diagnostic-unclassified">{teacher.unclassified}</span>}</div>
  </div>;
 }
 function optionButton(unit:Unit,option:{id:string;label:string}){
  return <button key={option.id} type="button" className="mb-inline-answer-option" aria-pressed={selectedOptions(unit).includes(option.id)} disabled={maxed(unit,option.id)} data-correct={teacher&&correct(unit,option.id)?true:undefined} title={teacher&&correct(unit,option.id)?teacher.correctAnswer:undefined} onClick={()=>toggle(unit,option.id)}>{option.label}</button>;
 }
 function inlineChoice(unit:Unit,authored=false){
  const answer=valueFor(unit);
  return <span className="mb-inline-group pp-tests-inline-choice" role="group" aria-label={t('inlineChoice.choose')+' '+unit.number} data-missing={flagMissing&&!answer.trim()}>
   {unit.options?.map((option,index)=><span className="pp-tests-inline-choice-item" key={option.id}>
    {index>0&&<span className="mb-inline-slash" aria-hidden="true"> / </span>}
    {optionButton(unit,option)}
   </span>)}{countMark(unit,authored)}
  </span>;
 }
 // Display punctuation is presentation-only; preserve source identifiers and existing punctuation.
 const displayNumber=(number:string)=>{
  const raw=number.trim();
  const local=selected.number&&raw.startsWith(selected.number+'.')&&raw.length>selected.number.length+1?raw.slice(selected.number.length+1):raw;
  return /^\d+(?:\.\d+)*$/.test(local)?local+'.':local;
 };
 function gapText(prompt:string,units:Unit[],number?:string,compact=false){
  const fragments=prompt.split(/_{2,}/g);
  return <><p className="mb-typed-gap-text pp-tests-inline-gaps">{number&&<span className="pp-tests-number">{displayNumber(number)} </span>}
   <FormattedText text={prompt} html={diagnosticPromptHtml(prompt,false)} gaps renderGap={index=>{
    const unit=units[index];
    if(!unit)return '__';
    if(unit.kind==='inline-choice'&&unit.options?.length)return inlineChoice(unit,
     hasDiagnosticChoiceHint(fragments[index+1]??'',count(unit),true)||
     fragments.length===2&&hasDiagnosticChoiceHint(prompt,count(unit)));
    const value=valueFor(unit);
    return <span className="mb-typed-answer"><input className={compact?'pp-tests-compact-gap':undefined} aria-label={t('gaps.answerSpace')+' '+unit.number} aria-invalid={flagMissing&&!value.trim()} title={unit.prompt}
     autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={4000}
     style={compact?undefined:{width:Math.min(24,Math.max(8,value.length+2))+'ch'}} value={value}
     onChange={event=>update(unit.id,event.target.value)}/></span>;
   }}/></p>{writtenKeys(units)}</>;
 }
 function unitField(unit:Unit){
  const answer=valueFor(unit);
  if(unit.kind==='text'&&gapCount(unit.prompt)===1&&!/[\r\n]/.test(unit.prompt))
   return annotated(gapText(unit.prompt,[unit],unit.number,true),[unit],unit.id,undefined,true);
  if(unit.kind==='inline-choice'&&unit.options?.length)return annotated(gapCount(unit.prompt)===1?gapText(unit.prompt,[unit],unit.number):<p><span className="pp-tests-number">{displayNumber(unit.number)}</span> <FormattedText text={unit.prompt}/> {inlineChoice(unit,hasDiagnosticChoiceHint(unit.prompt,count(unit)))}</p>,[unit],unit.id);
  const binary=isBinaryChoice(unit);
  return annotated(<div className={binary?'pp-tests-binary':undefined} data-missing={flagMissing&&!answer.trim()}>
   <p className={unit.kind==='choice'?'pp-tests-choice-prompt':undefined}><span className="pp-tests-number">{displayNumber(unit.number)}</span> {unit.kind==='choice'?<strong>{unit.prompt}</strong>:unit.prompt}{unit.options?.length?countMark(unit,hasDiagnosticChoiceHint(unit.prompt,count(unit))):null}</p>
   {binary
    ?<div className="pp-tests-inline-choice pp-tests-pair" role="group" aria-label={unit.prompt}>
      {unit.options?.map(option=>optionButton(unit,option))}
    </div>
    :unit.options?.length
    ?<div className="pp-tests-options" role="group" aria-label={unit.prompt}>{unit.options.map(option=><label key={option.id} className="pp-tests-option" data-correct={teacher&&correct(unit,option.id)?true:undefined} title={teacher&&correct(unit,option.id)?teacher.correctAnswer:undefined}>
     <input type={multi(unit)?'checkbox':'radio'} name={groupId+unit.id} checked={selectedOptions(unit).includes(option.id)} disabled={maxed(unit,option.id)} onClick={()=>{if(!multi(unit)&&selectedOptions(unit).includes(option.id))update(unit.id,'');}} onChange={()=>multi(unit)?toggle(unit,option.id):update(unit.id,option.id)}/><span>{option.label}</span>
    </label>)}</div>
    :<><textarea className="pp-tests-written-answer" aria-label={t('diagnostic.studentAnswer')+' '+unit.number} value={answer} maxLength={4000} rows={3} placeholder={enterAnswer} onChange={event=>update(unit.id,event.target.value)}/>
      {writtenKeys([unit])}</>}
  </div>,[unit],unit.id,undefined,true);
 }
 const instruction=diagnosticDisplayPrompt(selected.prompt,selected.number);
 let offset=0;
 const sentenceFields=selected.sentences?.map(sentence=>{
  const end=offset+gapCount(sentence.prompt);
  const units=selected.units.slice(offset,end);
  offset=end;
  return annotated(gapText(sentence.prompt,units,sentence.number),units,sentence.number,sentence.topicIds);
 });

 return <fieldset key={selected.id} className="pp-diagnostic-exercise-view" inert={inert}>
    <legend>{t('diagnostic.exercise')} {selected.number}</legend>
    {hasInlineTextGaps(selected)&&!selected.sentences?<>{audio}{teacher?annotated(gapText(selected.prompt,selected.units),selected.units,selected.id):gapText(selected.prompt,selected.units)}</>:<>
     {instruction&&<p className="pp-tests-instruction"><FormattedText text={instruction} html={diagnosticPromptHtml(instruction)}/></p>}
     {audio}
     {sentenceFields??selected.units.map(unitField)}
    </>}
  </fieldset>;
}
