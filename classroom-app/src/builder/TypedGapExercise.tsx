import {useLiveAnswer} from './liveAnswers';
import {useState} from 'react';
import type {Block} from '../planning/model';
import {ui} from '../i18n';
import {FormattedText,formatOf} from './textFormatting';

export function TypedGapPreview({block,teacherHints=false}:{block:Block;teacherHints?:boolean}){
 const [answers,setAnswers]=useLiveAnswer<Record<number,string>>(block.id+':answers',{}),[checked,setChecked]=useLiveAnswer(block.id+':checked',false);
 const count=(block.content.match(/_{2,}/g)||[]).length;
 const ready=count>0&&count===block.items.length&&block.items.every(i=>!!i.expected?.trim()&&!i.options?.length);
 const normalize=(s:string)=>s.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
 const correct=(index:number)=>!!answers[index]?.trim()&&normalize(answers[index])===normalize(block.items[index]?.expected||'');
 return <div className="mb-typed-gap-preview"><div className="mb-typed-gap-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)} gaps renderGap={index=>{const result=checked?(!answers[index]?.trim()?'empty':correct(index)?'correct':'incorrect'):undefined;const size=block.items[index]?.gapSize||'short';const Field=size==='multiline'?'textarea':'input';return <span className="mb-teacher-hint-anchor" style={size!=='short'?{display:'inline-block',width:'100%',maxWidth:'100%'}:undefined}><span className="mb-typed-answer" style={size!=='short'?{display:'flex',width:'100%'}:undefined} data-result={result}><Field aria-label={ui('Answer space')+' '+(index+1)} aria-invalid={result==='incorrect'} style={{width:size==='short'?Math.min(32,Math.max(8,(answers[index]||'').length+2))+'ch':'100%',minWidth:0,boxSizing:'border-box',...(size==='multiline'?{minHeight:80,resize:'vertical'}:{})}} autoComplete="off" spellCheck={false} autoCapitalize="off" value={answers[index]||''} onChange={e=>{setAnswers({...answers,[index]:e.target.value});setChecked(false);}} onKeyDown={e=>{if(e.key==='Enter'&&ready&&size!=='multiline')setChecked(true);}}/>{checked&&<span className="mb-typed-answer-mark" aria-label={ui(result==='correct'?'Correct':result==='incorrect'?'Try again':'Not filled')}>{result==='correct'?'✓':result==='incorrect'?'×':'–'}</span>}</span>{teacherHints&&block.items[index]?.expected?.trim()&&<span className="mb-teacher-answer-hint" role="tooltip"><strong>{block.items[index].expected}</strong></span>}</span>;}}/></div>
 <div className="mb-inline-check"><button className="primary" disabled={!ready} onClick={()=>setChecked(true)}>{ui('Check answers')}</button>{checked&&<span role="status">{block.items.filter((_,i)=>correct(i)).length} / {block.items.length} {ui('correct')}</span>}</div>
 </div>;
}
