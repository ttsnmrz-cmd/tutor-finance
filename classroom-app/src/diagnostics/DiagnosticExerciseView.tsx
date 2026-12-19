import {t} from '../i18n';
import {FormattedText} from '../builder/textFormatting';
import {gapCount,hasInlineTextGaps,type Unit as AuthorUnit,type Exercise as AuthorExercise} from './model';
import './studentTests.css';

type Unit=Pick<AuthorUnit,'id'|'number'|'prompt'|'kind'|'options'>;
type Exercise=Pick<AuthorExercise,'id'|'number'|'prompt'> & {sentences?:{number:string;prompt:string}[];units:Unit[]};

// Pure presentation shared by the learner and author preview. No RPC, grading or attempt state.
export function DiagnosticExerciseView({exercise:selected,valueFor,onChange:update,flagMissing=false,inert=false}:{exercise:Exercise;valueFor:(unit:Unit)=>string;onChange:(id:string,answer:string)=>void;flagMissing?:boolean;inert?:boolean}){
 function inlineChoice(unit:Unit){
  const answer=valueFor(unit);
  return <span className="mb-inline-group pp-tests-inline-choice" role="group" aria-label={t('inlineChoice.choose')+' '+unit.number} data-missing={flagMissing&&!answer.trim()}>
   {unit.options?.map((option,index)=><span className="pp-tests-inline-choice-item" key={option.id}>
    {index>0&&<span className="mb-inline-slash" aria-hidden="true"> / </span>}
    <button type="button" className="mb-inline-answer-option" aria-pressed={answer===option.id} onClick={()=>update(unit.id,answer===option.id?'':option.id)}>{option.label}</button>
   </span>)}
  </span>;
 }
 // Keep source numbers in data; remove only the repeated exercise prefix in the student view.
 const displayNumber=(number:string)=>selected.number&&number.startsWith(selected.number+'.')&&number.length>selected.number.length+1?number.slice(selected.number.length+1):number;
 function gapText(prompt:string,units:Unit[],number?:string){
  return <p className="mb-typed-gap-text pp-tests-inline-gaps">{number&&<span className="pp-tests-number">{displayNumber(number)} </span>}
   <FormattedText text={prompt} gaps renderGap={index=>{
    const unit=units[index];
    if(!unit)return '__';
    if(unit.kind==='inline-choice'&&unit.options?.length)return inlineChoice(unit);
    const value=valueFor(unit);
    return <span className="mb-typed-answer"><input aria-label={t('gaps.answerSpace')+' '+unit.number} aria-invalid={flagMissing&&!value.trim()} title={unit.prompt}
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
  return <div key={unit.id} data-missing={flagMissing&&!answer.trim()}>
   <p><span className="pp-tests-number">{displayNumber(unit.number)}</span> {unit.prompt}</p>
   {unit.options?.length
    ?<>{unit.options.map(option=><label key={option.id} className="pp-tests-option">
     <input type="radio" name={'diagnostic-choice-'+unit.id} checked={answer===option.id} onChange={()=>update(unit.id,option.id)}/>{option.label}
    </label>)}{answer&&<button type="button" className="pp-student-return" onClick={()=>update(unit.id,'')}>{t('common.clear')}</button>}</>
    :<label>{t('diagnostic.studentAnswer')}<textarea value={answer} maxLength={4000} rows={3} onChange={event=>update(unit.id,event.target.value)}/></label>}
  </div>;
 }
 let offset=0;
 const sentenceFields=selected.sentences?.map(sentence=>{
  const end=offset+gapCount(sentence.prompt);
  const units=selected.units.slice(offset,end);
  offset=end;
  return <div key={sentence.number}>{gapText(sentence.prompt,units,sentence.number)}</div>;
 });

 return <fieldset key={selected.id} className="pp-diagnostic-exercise-view" inert={inert}>
    <legend>{t('diagnostic.exercise')} {selected.number}</legend>
    {hasInlineTextGaps(selected)&&!selected.sentences?gapText(selected.prompt,selected.units):<>
     {selected.prompt&&<p className="pp-tests-instruction">{selected.prompt}</p>}
     {sentenceFields??selected.units.map(unitField)}
    </>}
  </fieldset>;
}
