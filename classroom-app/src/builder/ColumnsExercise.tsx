import {useCheckSound} from './useCheckSound';
import {useDragFeedback} from './dragFeedback';
import {AuthorHelp} from './AuthorHelp';
import {useHomeworkGrade} from './homeworkGrading';
import {ExerciseResetButton} from './ExerciseResetButton';
import {isFreeColumns,setFreeColumnMode} from './choiceData';
import {useLiveAnswer,seededShuffle,useShuffleSeed,useAnswerIntent,useCheckedUnit} from './liveAnswers';
import {useMemo,useRef,useState} from 'react';
import {spreadColumnGroups} from './columnShuffle';
import type {Block,Item} from '../planning/model';
import {t} from '../i18n';
import {ChoiceLabelEditor} from './ChoiceLabelEditor';
import {ColumnMonster,monsterKind} from './gameIllustrations';
import {FormattedText,formatOf,formatPatch,ChoiceLabelText} from './textFormatting';
import {bulkLabel,reconcileBulkLabels} from './structuredBulkMarkdown';

type Column={id:string;title:string};
type Word=Item&{columnWordId:string};
type ColumnBlock=Block&{columns?:Column[]};
export const blankColumns=():Column[]=>[{id:crypto.randomUUID(),title:''},{id:crypto.randomUUID(),title:''}];
export const blankColumnWord=(column:string):Word=>({columnWordId:crypto.randomUUID(),prompt:'',expected:column});
// Match unchanged words first, including reordered duplicates, before reusing a
// row ID for an edited line. Mode changes themselves never modify the items.
export function reconcileFreeWords(words:Word[],value:string):Word[]{
 const lines=value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 const rows=reconcileBulkLabels(lines,words.map(w=>bulkLabel(w,'prompt',w.prompt)),false),used=new Set(rows.map(row=>row.oldIndex).filter(i=>i>=0));
 return rows.map((row,index)=>{let i=row.oldIndex;if(i<0&&index<words.length&&!used.has(index)){i=index;used.add(i);}const old=words[i]??blankColumnWord('');return {...old,prompt:row.plain,...(row.html!==undefined?formatPatch(old,'prompt',row.plain,row.html):{})};});
}
export function ColumnsEditor({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 const columns=(block as ColumnBlock).columns||[],words=block.items as Word[],free=isFreeColumns(block);
 const [bulk,setBulk]=useState<Record<string,string>|null>(null);
 const ru=document.documentElement.lang==='ru';
 const help=ru?'Допустима любая колонка. Ответы не оцениваются.':'Any column is accepted. Answers are not graded.';
 const unassigned=words.filter(w=>!columns.some(c=>c.id===w.expected));
 function update(cols:Column[],items:Word[]){onChange({...block,columns:cols,items} as Block);}
 const flipLabel=document.documentElement.lang==='pl'?'Zamień kolumny miejscami':ru?'Поменять колонки местами':'Flip columns';
 function flipColumns(index:number){if(index<0||index>=columns.length-1)return;const next=[...columns];[next[index],next[index+1]]=[next[index+1],next[index]];update(next,words);}
 const pairLabel=(index:number)=>columns.length===2?flipLabel:`${flipLabel}: ${index+1} ↔ ${index+2}`;
 return <div className="mb-columns-editor">
 <div className="mb-free-mode-toolbar"><div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!bulk} onClick={()=>setBulk(null)}>{ru?'Ручной ввод':'Manual Input'}</button><button type="button" aria-pressed={!!bulk} onClick={()=>{if(!bulk)setBulk(Object.fromEntries((free?['']:columns.map(c=>c.id)).map(id=>[id,words.filter(w=>free||w.expected===id).map(w=>w.prompt).join('\n')])));}}>{ru?'Массовый ввод':'Bulk Edit'}</button></div><div className="mb-free-mode-controls"><label className="mb-join-previous mb-free-mode-setting mb-free-sort-setting"><input type="checkbox" checked={free} onChange={e=>{setBulk(null);onChange(setFreeColumnMode(block,e.target.checked));}}/><span>{ru?'Любая группировка':'Accept any grouping'}</span></label><AuthorHelp text={free?help:(ru?'Без галочки укажите правильную колонку для каждого слова. С галочкой допустима любая колонка, ответы не оцениваются.':'When unchecked, assign each word to its correct column. When checked, any column is accepted and answers are not graded.')}/></div></div>
 <div className="mb-columns-grid mb-columns-author-grid" style={{gridTemplateColumns:`repeat(${Math.max(1,columns.length)},minmax(180px,1fr))`}}>
 {columns.slice(0,-1).map((_,index)=><button key={`swap-${index}`} type="button" className="mb-columns-flip" title={pairLabel(index)} aria-label={pairLabel(index)} onClick={()=>flipColumns(index)} style={{gridColumn:index+1,gridRow:1,width:32,minWidth:0,padding:0,height:32,minHeight:0,fontSize:20}}>⇄</button>)}
 {columns.map((column,index)=><section className="mb-column-editor" key={column.id} aria-label={t('columns.column')+' '+(index+1)} style={{gridColumn:index+1,gridRow:2}}>
 <div className="mb-column-name" style={{gridTemplateColumns:"minmax(0,1fr) 24px",gap:4}}><div style={{minWidth:0}}> <ChoiceLabelEditor plainOnly label={t('columns.name')+' '+(index+1)} placeholder={t('columns.column')+' '+(index+1)} value={column.title} html={formatOf(column,'title',column.title)} onChange={(value,html)=>update(columns.map(c=>c.id===column.id?{...c,...formatPatch(c,'title',value,html||''),title:value}:c),words)}/></div><button style={{width:24,minWidth:0,padding:0,gridColumn:2,gridRow:1}} disabled={columns.length<=2} aria-label={t('columns.deleteColumn')+' '+(index+1)} onClick={()=>{if(confirm(t('columns.deleteConfirm')))update(columns.filter(c=>c.id!==column.id),free?words:words.filter(w=>w.expected!==column.id));}}>×</button></div>
 {!bulk&&!free&&words.filter(w=>w.expected===column.id).map((word,wi)=><div className="mb-column-word-row" key={word.columnWordId}><ChoiceLabelEditor plainOnly label={t('vocabulary.word')+' '+(index+1)+'.'+(wi+1)} placeholder={t('columns.enterWord')} value={word.prompt} html={formatOf(word,'prompt',word.prompt)} onChange={(value,html)=>update(columns,words.map(w=>w.columnWordId===word.columnWordId?{...w,...formatPatch(w,'prompt',value,html||''),prompt:value}:w))}/><button aria-label={t('vocabulary.deleteWord')+' '+(index+1)+'.'+(wi+1)} onClick={()=>{if(!word.prompt.trim()||confirm(t('columns.deleteWordConfirm')))update(columns,words.filter(w=>w.columnWordId!==word.columnWordId));}}>×</button></div>)}
 {!bulk&&!free&&<button type="button" className="mb-add-column-word" onClick={()=>update(columns,[...words,blankColumnWord(column.id)])}>+ {t('vocabulary.addWord')}</button>}
 {bulk&&!free&&<textarea rows={8} value={bulk[column.id]||''} onChange={e=>{const value=e.target.value;setBulk({...bulk,[column.id]:value});const available=words.filter(w=>w.expected===column.id);const rows=reconcileBulkLabels(value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),available.map(w=>bulkLabel(w,'prompt',w.prompt)),false);const next=rows.map(row=>{const old=available[row.oldIndex]??blankColumnWord(column.id);return {...old,prompt:row.plain,...(row.html!==undefined?formatPatch(old,'prompt',row.plain,row.html):{})};});update(columns,[...words.filter(w=>w.expected!==column.id),...next]);}}/>}
 </section>)}</div>
 <button className="mb-add-column" onClick={()=>update([...columns,{id:crypto.randomUUID(),title:''}],words)}>+ {t('columns.addColumn')}</button>
 {free?<div className="mb-free-column-items">{bulk?<label className="mb-field">{t('columns.itemsPerLine')}<textarea rows={8} value={bulk['']||''} onChange={e=>{const value=e.target.value;setBulk({'':value});update(columns,reconcileFreeWords(words,value));}}/></label>:<><div className="mb-help">{ru?'Элементы':'Items'}</div>{words.map((word,wi)=><div className="mb-column-word-row" key={word.columnWordId}><ChoiceLabelEditor plainOnly label={t('vocabulary.word')+' '+(wi+1)} placeholder={t('columns.enterWord')} value={word.prompt} html={formatOf(word,'prompt',word.prompt)} onChange={(value,html)=>update(columns,words.map(w=>w.columnWordId===word.columnWordId?{...w,...formatPatch(w,'prompt',value,html||''),prompt:value}:w))}/><button type="button" aria-label={t('vocabulary.deleteWord')+' '+(wi+1)} onClick={()=>{if(!word.prompt.trim()||confirm(t('columns.deleteWordConfirm')))update(columns,words.filter(w=>w.columnWordId!==word.columnWordId));}}>×</button></div>)}<button type="button" className="mb-add-column-word" onClick={()=>update(columns,[...words,blankColumnWord('')])}>+ {t('vocabulary.addWord')}</button></>}</div>:<>{unassigned.length>0&&<div className="mb-unassigned-column-items"><p className="mb-help">{ru?'Выберите правильную колонку для каждого элемента.':'Choose the correct column for each unassigned item.'}</p>{unassigned.map((word,i)=><div className="mb-column-word-row mb-unassigned-column-row" key={word.columnWordId}><ChoiceLabelEditor plainOnly label={t('vocabulary.word')+' '+(i+1)} value={word.prompt} html={formatOf(word,'prompt',word.prompt)} onChange={(value,html)=>update(columns,words.map(w=>w.columnWordId===word.columnWordId?{...w,...formatPatch(w,'prompt',value,html||''),prompt:value}:w))}/><select aria-label={(ru?'Правильная колонка':'Correct column')+' '+(i+1)} value="" onChange={e=>{const id=e.target.value;if(!columns.some(c=>c.id===id))return;if(bulk)setBulk({...bulk,[id]:[bulk[id],word.prompt].filter(Boolean).join('\n')});update(columns,words.map(w=>w.columnWordId===word.columnWordId?{...w,expected:id}:w));}}><option value="" disabled>{ru?'Выбрать колонку':'Choose column'}</option>{columns.map((c,index)=><option key={c.id} value={c.id}>{c.title||t('columns.column')+' '+(index+1)}</option>)}</select><button type="button" aria-label={t('vocabulary.deleteWord')+' '+(i+1)} onClick={()=>{if(!word.prompt.trim()||confirm(t('columns.deleteWordConfirm')))update(columns,words.filter(w=>w.columnWordId!==word.columnWordId));}}>×</button></div>)}</div>}</>}

 </div>;
}
export function ColumnsPreview({block,teacherHints=false}:{block:Block;teacherHints?:boolean}){
 const feedback=useDragFeedback();
 const submit=useAnswerIntent(block.id);
 const columns=(block as ColumnBlock).columns||[],words=(block.items as Word[]).filter(w=>w.prompt.trim()),free=isFreeColumns(block);
 const seed=useShuffleSeed(block.id);
 const localKeys=words.every(w=>columns.some(c=>c.id===w.expected));
 // Keep protected homework/review ordering independent of the hidden answer key.
 const ordinary=free||!localKeys||seed.startsWith('homework:');
 const order=useMemo(()=>{
  const shuffled=seededShuffle((block.items as Word[]).filter(w=>w.prompt.trim()),seed);
  return (ordinary?shuffled:spreadColumnGroups(shuffled,w=>w.expected??'')).map(w=>w.columnWordId);
 },[block.items,seed,ordinary]);
 const [answers,setAnswers]=useLiveAnswer<Record<string,string>>(block.id+':answers',{}),[selected,setSelected]=useLiveAnswer<string|null>(block.id+':selected',null),[checked,setChecked]=useLiveAnswer(block.id+':checked',false),nonce=useRef(crypto.randomUUID());
 const unitChecked=useCheckedUnit(block.id,'answers',checked);
 const grade=useHomeworkGrade(block.id,answers,!free&&!localKeys);
 const ready=columns.length>=2&&columns.every(c=>!!c.title.trim())&&words.length>0&&(localKeys||grade.enabled);
 const resultFor=(word:Word)=>grade.enabled?grade.results?.[word.columnWordId]:answers[word.columnWordId]===undefined?'empty':answers[word.columnWordId]===word.expected?'correct':'incorrect';
 const showChecked=checked&&(localKeys||!!grade.results);
 const checkSound=useCheckSound(block.id);
 async function checkAnswers(){if(!ready)return;if(grade.enabled)await checkSound.server(()=>setChecked(true),grade.checkGrade,words.map(w=>w.columnWordId));else checkSound.local(()=>setChecked(true),words.filter(w=>resultFor(w)==='correct').length,words.length);}
 function place(id:string,column?:string){if(!words.some(w=>w.columnWordId===id)||column&&!columns.some(c=>c.id===column))return;submit(column?{kind:'set',field:'answers',item:id,value:column}:{kind:'remove',field:'answers',item:id},()=>setAnswers(old=>{const next={...old};if(column)next[id]=column;else delete next[id];return next;}));setChecked(false);setSelected(null);}
 function start(e:React.DragEvent,id:string){e.dataTransfer.setData('application/x-mec-column-word',JSON.stringify({nonce:nonce.current,id}));e.dataTransfer.effectAllowed='move';feedback.native(e,words.find(w=>w.columnWordId===id)?.prompt||'');}
 function drop(e:React.DragEvent,column?:string){e.preventDefault();e.stopPropagation();try{const data=JSON.parse(e.dataTransfer.getData('application/x-mec-column-word'));if(data.nonce===nonce.current)place(data.id,column);}catch{}}
 const touch=useRef<{id:string;x:number;y:number;moving:boolean}|null>(null);
 function touchMove(e:React.PointerEvent<HTMLButtonElement>){const t=touch.current;if(!t)return;if(Math.hypot(e.clientX-t.x,e.clientY-t.y)>8)t.moving=true;if(t.moving){feedback.move(e.currentTarget,words.find(w=>w.columnWordId===t.id)?.prompt||'',e.clientX,e.clientY);const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-column-drop]');setOverTarget(target?.getAttribute('data-column-drop')??null);}}
 const [overTarget,setOverTarget]=useState<string|null>(null);
 function touchEnd(e:React.PointerEvent<HTMLButtonElement>){const t=touch.current;touch.current=null;setOverTarget(null);feedback.clear();if(!t?.moving)return;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-column-drop]');if(target){const col=target.getAttribute('data-column-drop');place(t.id,col==='bank'?undefined:col||undefined);} }
 function chip(word:Word){const id=word.columnWordId,placed=answers[id],result=!free&&unitChecked(id)&&(localKeys||!!grade.results)?resultFor(word):undefined;
 return <button key={id} className="mb-column-token mb-teacher-hint-anchor" data-word-id={id} data-result={result} aria-pressed={selected===id} draggable style={{touchAction:"none"}} onPointerDown={e=>{if(e.pointerType==="mouse")return;touch.current={id,x:e.clientX,y:e.clientY,moving:false};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={touchMove} onPointerUp={touchEnd} onPointerCancel={()=>{touch.current=null;setOverTarget(null);feedback.clear();}} onLostPointerCapture={()=>{touch.current=null;setOverTarget(null);feedback.clear();}} onDragStart={e=>start(e,id)} onDragEnd={feedback.clear} onClick={()=>setSelected(selected===id?null:id)}><ChoiceLabelText text={word.prompt} html={formatOf(word,'prompt',word.prompt)}/>{!free&&teacherHints&&<span className="mb-teacher-answer-hint" role="tooltip"><strong>{columns.find(column=>column.id===word.expected)?.title||'?'}</strong></span>}{!free&&placed&&result&&<span aria-hidden="true">{result==='correct'?' ✓':' ×'}</span>}</button>;}
 return <div className="mb-columns-preview" role="group" aria-label={t('columns.dragHint')} style={{gap:12,marginTop:0,paddingTop:0}}>
 {(block.content.trim()||/data-mec-image/.test(formatOf(block,'content',block.content)||''))&&<div className="mb-columns-existing" style={{margin:0,padding:0,minHeight:0}}><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}
 <div className="mb-column-bank mb-drag-bank" data-column-drop="bank" style={overTarget==="bank"?{outline:"2px solid #D99B26"}:undefined} aria-label={t('columns.wordBank')} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e)}>{order.map(id=>words.find(w=>w.columnWordId===id)!).filter(w=>w&&answers[w.columnWordId]===undefined).map(chip)}{!words.some(w=>answers[w.columnWordId]===undefined)&&<span className="mb-drag-bank-empty">{t('columns.allPlaced')}</span>}{selected&&answers[selected]!==undefined&&<button onClick={()=>place(selected)}>{t('columns.returnToBank')}</button>}</div>
 <div className="mb-columns-grid">{columns.map((column,index)=><section className="mb-column-target" data-column-drop={column.id} style={overTarget===column.id?{outline:"2px solid #D99B26"}:undefined} key={column.id} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,column.id)}>
 <button className="mb-column-target-heading" aria-label={t('columns.placeInColumn')+' '+(index+1)+': '+column.title} onClick={()=>{if(selected)place(selected,column.id);}}>{monsterKind(column.title)&&!formatOf(column,'title',column.title)?<ColumnMonster kind={monsterKind(column.title)!} title={column.title}/>:<ChoiceLabelText text={column.title||t('columns.column')+' '+(index+1)} html={formatOf(column,'title',column.title)}/>}</button>
 <div className="mb-column-placed">{order.map(id=>words.find(w=>w.columnWordId===id)!).filter(w=>w&&answers[w.columnWordId]===column.id).map(chip)}</div>
 </section>)}</div>
 <div className="mb-inline-check">{free?<button type="button" className="mb-exercise-reset-button" onClick={()=>{submit({kind:'reset'},()=>setAnswers({}));setSelected(null);setChecked(false);}}>{t('common.reset')}</button>:<><ExerciseResetButton available={ready}/><button className="primary" disabled={!ready||grade.busy} onClick={()=>void checkAnswers()}>{t('exercise.check')}</button>{showChecked&&<span role="status">{words.filter(w=>resultFor(w)==='correct').length} / {words.length} {t('exercise.correctCount')}</span>}</>}</div>
 {grade.error&&<p role="alert" className="mb-help">{grade.error}</p>}
 </div>;
}
