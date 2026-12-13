import {useCheckSound} from './useCheckSound';
import {ExerciseResetButton} from './ExerciseResetButton';
import {useLiveAnswer,useAnswerIntent,useCheckedUnit} from './liveAnswers';
import type {Block} from '../planning/model';
import {t} from '../i18n';
import {FormattedText,formatOf} from './textFormatting';

export function TypedGapPreview({block,teacherHints=false}:{block:Block;teacherHints?:boolean}){
 const submit=useAnswerIntent(block.id);
 const [answers,setAnswers]=useLiveAnswer<Record<number,string>>(block.id+':answers',{}),[checked,setChecked]=useLiveAnswer(block.id+':checked',false);
 const unitChecked=useCheckedUnit(block.id,'answers',checked);
 const count=(block.content.match(/_{2,}/g)||[]).length;
 const expected=(index:number)=>block.items[index]?.expected??block.items[index]?.prompt??'';
 const ready=count>0&&count===block.items.length&&block.items.every((i,index)=>!!expected(index).trim()&&!i.options?.length);
 // Compare normalized answers only; keep the original spelling in the input and saved attempt.
 const normalize=(s:string)=>s.normalize('NFC').trim().replace(/\.$/,'').trim().replace(/\s+/g,' ').toLocaleLowerCase('en');
 const checkSound=useCheckSound(block.id);
 const correct=(index:number)=>{const actual=normalize(answers[index]||'');return !!actual&&actual===normalize(expected(index));};
 return <div className="mb-typed-gap-preview"><div className="mb-typed-gap-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)} gaps renderGap={index=>{const result=unitChecked(index)?(!answers[index]?.trim()?'empty':correct(index)?'correct':'incorrect'):undefined;const size=block.items[index]?.gapSize||'short';const Field=size==='multiline'?'textarea':'input';return <span className={'mb-teacher-hint-anchor'+(size!=='short'?' mb-typed-field-block':'')} data-gap-size={size}><span className="mb-typed-answer" style={size!=='short'?{display:'flex',width:'100%'}:undefined} data-result={result}><Field aria-label={t('gaps.answerSpace')+' '+(index+1)} aria-invalid={result==='incorrect'} style={{width:size==='short'?Math.min(32,Math.max(8,(answers[index]||'').length+2))+'ch':'100%',minWidth:0,boxSizing:'border-box',...(size==='multiline'?{minHeight:80,resize:'vertical'}:{})}} autoComplete="off" spellCheck={false} autoCapitalize="off" value={answers[index]||''} onChange={e=>{const value=e.target.value;submit({kind:'set',field:'answers',item:String(index),value},()=>setAnswers(old=>({...old,[index]:value})),true);setChecked(false);}} onKeyDown={e=>{if(e.key==='Enter'&&ready&&size!=='multiline'&&!e.nativeEvent.isComposing&&!e.repeat)checkSound.local(()=>setChecked(true),block.items.filter((_,i)=>correct(i)).length,block.items.length);}}/></span>{teacherHints&&block.items[index]?.expected?.trim()&&<span className="mb-teacher-answer-hint" role="tooltip"><strong>{block.items[index].expected}</strong></span>}</span>;}}/></div>
 <div className="mb-inline-check"><ExerciseResetButton available={ready}/><button className="primary" disabled={!ready} onClick={()=>checkSound.local(()=>setChecked(true),block.items.filter((_,i)=>correct(i)).length,block.items.length)}>{t('exercise.check')}</button>{checked&&<span role="status">{block.items.filter((_,i)=>correct(i)).length} / {block.items.length} {t('exercise.correctCount')}</span>}</div>
 </div>;
}
