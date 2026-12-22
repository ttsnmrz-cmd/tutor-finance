import {compactTypedGaps} from './typedGapLayout';
import {ExerciseResetButton} from './ExerciseResetButton';
import {useLiveAnswer,useAnswerIntent,useCheckedUnit} from './liveAnswers';
import {useHomeworkGrade} from './homeworkGrading';
import type {Block} from '../planning/model';
import {t} from '../i18n';
import {FormattedText,formatOf} from './textFormatting';

export function TypedGapPreview({block,teacherHints=false}:{block:Block;teacherHints?:boolean}){
 const submit=useAnswerIntent(block.id);
 const [answers,setAnswers]=useLiveAnswer<Record<number,string>>(block.id+':answers',{}),[checked,setChecked]=useLiveAnswer(block.id+':checked',false);
 const unitChecked=useCheckedUnit(block.id,'answers',checked);
 const compact=compactTypedGaps(block.content,block.items);
 const count=compact.length;
 const expected=(index:number)=>block.items[index]?.expected??block.items[index]?.prompt??'';
 const grade=useHomeworkGrade(block.id,answers,true);
 const ready=count>0&&count===block.items.length&&block.items.every((i,index)=>!i.options?.length&&(grade.enabled||!!expected(index).trim()));
 // Compare normalized answers only; keep the original spelling in the input and saved attempt.
 const normalize=(s:string)=>s.normalize('NFC').replace(/’/g,"'").trim().replace(/\.$/,'').trim().replace(/\s+/g,' ').toLocaleLowerCase('en');
 function resultFor(index:number){
  if(grade.enabled)return grade.results?.[index];
  if(!answers[index]?.trim())return 'empty';
  const actual=normalize(answers[index]);
  return actual&&actual===normalize(expected(index))?'correct':'incorrect';
 }
 async function checkAnswers(){
  if(!ready||grade.busy)return;
  if(!grade.enabled||await grade.check())setChecked(true);
 }
 return <div className="mb-typed-gap-preview"><div className="mb-typed-gap-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)} gaps compactGaps={compact.some(Boolean)?compact:undefined} renderGap={index=>{
  const result=unitChecked(index)?resultFor(index):undefined;
  const size=block.items[index]?.gapSize||'short';
  const Field=size==='multiline'?'textarea':'input';
  return <span className={'mb-teacher-hint-anchor'+(size!=='short'?' mb-typed-field-block':'')} data-gap-size={size} data-word-part={compact[index]||undefined}>
   <span className="mb-typed-answer" style={size!=='short'?{display:'flex',width:'100%'}:undefined} data-result={result}>
    {compact[index]&&<span className="mb-typed-measure" aria-hidden="true">{answers[index]}</span>}
    <Field size={compact[index]?1:undefined} aria-label={t('gaps.answerSpace')+' '+(index+1)} aria-invalid={result==='incorrect'}
     style={{width:size==='short'&&!compact[index]?Math.min(32,Math.max(8,(answers[index]||'').length+2))+'ch':'100%',minWidth:0,boxSizing:'border-box',...(size==='multiline'?{minHeight:80,resize:'vertical'}:{})}}
     autoComplete="off" spellCheck={false} autoCapitalize="off" value={answers[index]||''}
     onChange={e=>{
      const value=e.target.value;
      submit({kind:'set',field:'answers',item:String(index),value},()=>setAnswers(old=>({...old,[index]:value})),true);
      setChecked(false);
     }}
     onKeyDown={e=>{if(e.key==='Enter'&&size!=='multiline')void checkAnswers();}}/>
   </span>
   {teacherHints&&!grade.enabled&&block.items[index]?.expected?.trim()&&<span className="mb-teacher-answer-hint" role="tooltip"><strong>{block.items[index].expected}</strong></span>}
  </span>;
 }}/></div>
 <div className="mb-inline-check"><ExerciseResetButton available={ready}/>
  <button type="button" className="primary" disabled={!ready||grade.busy} onClick={()=>void checkAnswers()}>{t('exercise.check')}</button>
  {checked&&(!grade.enabled||grade.results)&&<span role="status">{block.items.filter((_,i)=>resultFor(i)==='correct').length} / {block.items.length} {t('exercise.correctCount')}</span>}
 </div>
 {grade.error&&<p role="alert" className="mb-help">{grade.error}</p>}
 </div>;
}
