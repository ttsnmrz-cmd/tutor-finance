import {useDragFeedback} from './dragFeedback';
import {validHintIcon} from '../planning/hintIcon';
import {AuthorHelp} from './AuthorHelp';
import {ExerciseResetButton} from './ExerciseResetButton';
import {useLiveAnswer,useShuffleSeed,useAnswerIntent,useCheckedUnit} from './liveAnswers';
import {useMemo,useRef,useState,useLayoutEffect} from 'react';
import type {Block} from '../planning/model';
import {ui,t} from '../i18n';
import {FormattedText,formatOf,formatPatch,ChoiceLabelText} from './textFormatting';
import {CompactTextInput,ChoiceLabelEditor} from './ChoiceLabelEditor';
import {readSentence,sentenceLine,blankSentence,rebuildSentence,updateSentence,shuffledTiles,tileText,type SentenceItem,type SentenceTile} from './sentenceData';
import {reconcileSentenceBulk} from './sentenceBulkMarkdown';

type Drag={kind:'sentence'|'tile';sentence:string;tile?:string;nonce:string};
export function SentenceEditor({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 const items=(block.items as SentenceItem[]).map(readSentence),nonce=useRef(crypto.randomUUID()),root=useRef<HTMLDivElement>(null),focus=useRef<string|null>(null);
 useLayoutEffect(()=>{if(focus.current){const input=focus.current.startsWith('sentence:')?root.current?.querySelector<HTMLTextAreaElement>('[data-sentence-input="'+focus.current.slice(9)+'"] textarea'):root.current?.querySelector<HTMLInputElement>('[data-tile-input="'+focus.current+'"]');input?.focus();focus.current=null;}},[block]);
 const [bulk,setBulk]=useState(false),[draft,setDraft]=useState('');const ru=document.documentElement.lang==='ru';
 function applyBulk(value:string){const next=reconcileSentenceBulk(items,value,false);save(next.length?next:[blankSentence()]);}
 function save(next:SentenceItem[]){onChange({...block,items:next});}
 function patch(item:SentenceItem,tiles:SentenceTile[]){save(items.map(i=>i.sentenceId===item.sentenceId?updateSentence(item,tiles):i));}
 function insertText(item:SentenceItem,text:string){const normalized=text.replace(/[\r\n\u2028\u2029]+/g,' ');save(items.map(i=>i.sentenceId===item.sentenceId?{...updateSentence(i,rebuildSentence(normalized,i.sentenceTiles)),prompt:normalized}:i));}
 function start(e:React.DragEvent,data:Omit<Drag,'nonce'>){e.dataTransfer.setData('application/x-mec-sentence-editor',JSON.stringify({...data,nonce:nonce.current}));e.dataTransfer.effectAllowed='move';}
 function drop(e:React.DragEvent,item:SentenceItem,before?:string){e.preventDefault();e.stopPropagation();try{const d=JSON.parse(e.dataTransfer.getData('application/x-mec-sentence-editor')) as Drag;if(d.nonce!==nonce.current)return;if(d.kind==='sentence'){const from=items.findIndex(i=>i.sentenceId===d.sentence),to=items.findIndex(i=>i.sentenceId===item.sentenceId);if(from<0||to<0||from===to)return;const next=[...items];next.splice(to,0,next.splice(from,1)[0]);save(next);}else if(d.sentence===item.sentenceId&&d.tile!==before){const tiles=[...item.sentenceTiles],index=tiles.findIndex(t=>t.id===d.tile);if(index<0)return;const [tile]=tiles.splice(index,1),destination=before?tiles.findIndex(t=>t.id===before):tiles.length;if(destination<0)return;tiles.splice(destination,0,tile);patch(item,tiles);}}catch{}}
 function step(index:number,delta:number){const next=[...items],to=index+delta;if(to<0||to>=next.length)return;[next[index],next[to]]=[next[to],next[index]];save(next);}
 return <div ref={root} className="mb-sentence-editor"><div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!bulk} onClick={()=>setBulk(false)}>{ru?"Ручной ввод":"Manual Input"}</button><button type="button" aria-pressed={bulk} onClick={()=>{if(!bulk){setDraft(items.map(sentenceLine).join("\n"));setBulk(true);}}}>{ru?"Массовый ввод":"Bulk Edit"}</button><AuthorHelp text={bulk?(ru?'Одна строка — предложение или ответ | подсказка.':'Build a sentence — one sentence per line. Build an answer — answer | question or hint.'):t('sentence.authorHint')}/></div>{bulk?<label className="mb-field">{ru?"Предложения — по одному на строку":"Sentences · one per line"}<textarea rows={8} value={draft} onChange={e=>{setDraft(e.target.value);applyBulk(e.target.value);}}/></label>:<>
 
 {items.map((item,index)=><section className="mb-sentence-card" data-sentence-id={item.sentenceId} key={item.sentenceId} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,item)}>
 <div className="mb-sentence-card-heading"><button draggable style={{cursor:'grab'}} onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();step(index,e.key==='ArrowUp'?-1:1);}}} onDragStart={e=>start(e,{kind:'sentence',sentence:item.sentenceId})} aria-label={t('sentence.drag')+' '+(index+1)} title={t('sentence.drag')}>⠿</button><strong>{index+1} / {items.length}{validHintIcon(item.hintIcon)&&<span className="mb-sentence-hint-icon" data-hint-icon="true">{item.hintIcon}</span>}</strong><div><button aria-label={t('sentence.delete')+' '+(index+1)} onClick={()=>{if(!item.prompt.trim()||confirm(t('sentence.deleteConfirm')))save(items.filter(i=>i.sentenceId!==item.sentenceId));}}>×</button></div></div>
 <div className="mb-sentence-input" data-sentence-input={item.sentenceId} onKeyDown={e=>{if(e.key==='Enter'&&e.target instanceof HTMLTextAreaElement){e.preventDefault();const el=e.target;const next=blankSentence();focus.current='sentence:'+next.sentenceId;const updated=[...items];updated.splice(index+1,0,next);save(updated);}}} onPaste={e=>{const text=e.clipboardData.getData('text/plain');if(text&&e.target instanceof HTMLTextAreaElement){e.preventDefault();const el=e.target,before=el.value.slice(0,el.selectionStart),after=el.value.slice(el.selectionEnd);insertText(item,before+text+after);}}}>
 <CompactTextInput label={t('sentence.text')+' '+(index+1)} placeholder={t('sentence.enter')} value={item.prompt} onChange={text=>insertText(item,text)}/></div>
 <div className="mb-sentence-input"><CompactTextInput label={t('letters.hint')+' '+(index+1)} placeholder={t('letters.hint')} value={item.sentenceHint||''} onChange={sentenceHint=>save(items.map(i=>i===item?{...i,sentenceHint}:i))}/></div>
 <div className="mb-sentence-author-tiles">{item.sentenceTiles.map((tile,ti)=><div className="mb-sentence-author-tile" key={tile.id} data-tile-id={tile.id} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,item,tile.id)}>
 <button className="mb-tile-handle" draggable onDragStart={e=>start(e,{kind:'tile',sentence:item.sentenceId,tile:tile.id})} aria-label={t('sentence.dragTile')+' '+(index+1)+'.'+(ti+1)}>⠿</button>
 <ChoiceLabelEditor plainOnly label={t('sentence.tileText')+' '+(index+1)+'.'+(ti+1)} value={tileText(tile)} html={formatOf(tile,'text',tileText(tile))} onChange={(value,html)=>{const plain=value.replace(/[\r\n\u2028\u2029]+/g,' ');patch(item,item.sentenceTiles.map(t=>t.id===tile.id?{...t,...formatPatch(t,'text',plain,html||''),parts:plain.split(' ')}:t));}} plainInput={<input data-tile-input={tile.id} aria-label={t('sentence.tileText')+' '+(index+1)+'.'+(ti+1)} value={tileText(tile)} style={{width:Math.min(28,Math.max(3,tileText(tile).length+1))+'ch'}} onChange={e=>patch(item,item.sentenceTiles.map(t=>t.id===tile.id?{...t,parts:tile.parts.length>1?e.target.value.split(/\s+/):[e.target.value]}:t))} onKeyDown={e=>{if(e.key===' '&&tile.parts.length===1){e.preventDefault();const el=e.currentTarget,tiles=[...item.sentenceTiles],right=el.value.slice(el.selectionEnd??0),left=el.value.slice(0,el.selectionStart??0),next={id:crypto.randomUUID(),parts:[right]};tiles.splice(ti,1,{...tile,parts:[left]},next);focus.current=next.id;patch(item,tiles);}}}/>}/>
 <button aria-label={t('sentence.deleteTile')+' '+(index+1)+'.'+(ti+1)} onClick={()=>{if(!tileText(tile).trim()||confirm(t('sentence.deleteTileConfirm')))patch(item,item.sentenceTiles.filter(t=>t.id!==tile.id));}}>×</button>
 {ti<item.sentenceTiles.length-1&&<button className="mb-tile-join" title={t('sentence.joinTile')} aria-label={t('sentence.joinTile')+' '+(index+1)+'.'+(ti+1)} onClick={()=>{const tiles=[...item.sentenceTiles];tiles.splice(ti,2,{...tile,parts:[...tile.parts,...tiles[ti+1].parts]});patch(item,tiles);}}>⊕</button>}
 {tile.parts.length>1&&<button className="mb-tile-split" title={t('sentence.splitTile')} aria-label={t('sentence.splitTile')+' '+(index+1)+'.'+(ti+1)} onClick={()=>{const tiles=[...item.sentenceTiles];tiles.splice(ti,1,...tile.parts.map(part=>({id:crypto.randomUUID(),parts:[part]})));patch(item,tiles);}}>↔</button>}
 </div>)}
 <button className="mb-sentence-add-tile" aria-label={t('sentence.addTile')+' '+(index+1)} onClick={()=>{const tile={id:crypto.randomUUID(),parts:['']};focus.current=tile.id;patch(item,[...item.sentenceTiles,tile]);}}>+</button>
 </div></section>)}
 <button className="mb-add-column" onClick={()=>save([...items,blankSentence()])}>+ {t('sentence.add')}</button>
 
 </>}</div>;
}
export function SentencePreview({block,variant='sentence',teacherHints=false}:{block:Block;variant?:'sentence'|'letters';teacherHints?:boolean}){
 const submit=useAnswerIntent(block.id);
 const feedback=useDragFeedback();
 const seed=useShuffleSeed(block.id);
 const items=useMemo(()=>variant==='letters'?block.items as SentenceItem[]:(block.items as SentenceItem[]).map(readSentence),[block.items,variant]);
 const nonce=useRef(crypto.randomUUID()),shuffled=useMemo(()=>Object.fromEntries(items.map(i=>[i.sentenceId,shuffledTiles(i.sentenceTiles,seed+':'+i.sentenceId)])),[items,seed]),[answers,setAnswers]=useLiveAnswer<Record<string,(string|null)[]>>(block.id+':answers',{}),[selected,setSelected]=useState<{sentence:string;tile:string}|null>(null),[checked,setChecked]=useLiveAnswer(block.id+':checked',false);
 const unitChecked=useCheckedUnit(block.id,'answers',checked);
 function slots(item:SentenceItem){return answers[item.sentenceId]||item.sentenceTiles.map(()=>null);}
 function place(item:SentenceItem,id:string,index?:number){if(!item.sentenceTiles.some(t=>t.id===id)||index!==undefined&&(index<0||index>=item.sentenceTiles.length))return;submit({kind:'tile',field:'answers',item:item.sentenceId,tile:id,slot:index??null,size:item.sentenceTiles.length},()=>setAnswers(old=>{const next=[...(old[item.sentenceId]||item.sentenceTiles.map(()=>null))],from=next.indexOf(id);if(index===undefined){if(from>=0)next[from]=null;}else{const other=next[index];if(from>=0)next[from]=other;next[index]=id;}return {...old,[item.sentenceId]:next};}));setSelected(null);setChecked(false);}
 function touchHandlers(item:SentenceItem,id:string){
  return feedback.touchHandlers(tileText(item.sentenceTiles.find(t=>t.id===id)||{id:'',parts:[]}),(source,x,y)=>{
   const task=source.closest('[data-sentence-task]'),target=document.elementFromPoint(x,y);
   if(!task||!target||!task.contains(target))return;
   const slot=target.closest<HTMLElement>('[data-sentence-slot]');
   if(slot)place(item,id,Number(slot.dataset.sentenceSlot));else if(target.closest('.mb-sentence-bank'))place(item,id);
  });
 }
 function start(e:React.DragEvent,item:SentenceItem,id:string){e.dataTransfer.setData('application/x-mec-sentence-tile',JSON.stringify({nonce:nonce.current,sentence:item.sentenceId,tile:id}));e.dataTransfer.effectAllowed='move';feedback.native(e,tileText(item.sentenceTiles.find(t=>t.id===id)||{id:'',parts:[]}));}
 function drop(e:React.DragEvent,item:SentenceItem,index?:number){e.preventDefault();e.stopPropagation();try{const d=JSON.parse(e.dataTransfer.getData('application/x-mec-sentence-tile'));if(d.nonce===nonce.current&&d.sentence===item.sentenceId)place(item,d.tile,index);}catch{}}
 const text=(item:SentenceItem,id:string|null)=>tileText(item.sentenceTiles.find(t=>t.id===id)||{id:'',parts:[]});
 const display=(item:SentenceItem,id:string)=>{const tile=item.sentenceTiles.find(t=>t.id===id),value=text(item,id);return variant==='letters'?value:<ChoiceLabelText text={value} html={tile?formatOf(tile,'text',value):undefined}/>;};
 const correct=(item:SentenceItem)=>slots(item).every((id,index)=>id!==null&&text(item,id)===tileText(item.sentenceTiles[index]));
 const ready=(variant!=='letters'||items.every(i=>!(/\s/.test((i.expected||'').trim()))))&&items.length>0&&items.every(i=>i.sentenceTiles.length>0&&i.sentenceTiles.every(t=>tileText(t).trim().length>0));
 return <div className={'mb-sentence-preview'+(variant==='letters'?' mb-letters-preview':'')}>
 {(block.content||formatOf(block,'content',block.content))&&<div className="mb-columns-existing"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}
 {items.map((item,si)=><section className="mb-sentence-task" key={item.sentenceId} data-sentence-task={item.sentenceId} data-result={unitChecked(item.sentenceId)?(slots(item).some(id=>!id)?'empty':correct(item)?'correct':'incorrect'):undefined}>
 <div className="mb-sentence-task-heading"><strong aria-label={`${si+1} / ${items.length}`}>{si+1}.{validHintIcon(item.hintIcon)&&<span className="mb-sentence-hint-icon" data-hint-icon="true">{item.hintIcon}</span>}</strong></div>
 <div className="mb-sentence-task-body">
 {variant==='sentence'&&item.sentenceHint?.trim()&&<div className="mb-letter-hint">{item.sentenceHint}</div>}
 {variant==='letters'&&item.prompt?.trim()&&<div className="mb-letter-hint"><ChoiceLabelText text={item.prompt} html={formatOf(item,'prompt',item.prompt)}/></div>}
 <div className="mb-sentence-bank mb-drag-bank" aria-label={t('columns.wordBank')+' '+(si+1)} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,item)}>
 {(shuffled[item.sentenceId]||[]).filter(id=>!slots(item).includes(id)).map(id=><button className="mb-sentence-token" key={id} data-sentence-token={id} draggable {...touchHandlers(item,id)} onDragStart={e=>start(e,item,id)} onDragEnd={feedback.clear} aria-pressed={selected?.tile===id&&selected.sentence===item.sentenceId} onClick={e=>{if(!feedback.consumeClick(e.currentTarget))setSelected(selected?.tile===id?null:{sentence:item.sentenceId,tile:id});}}>{display(item,id)}</button>)}
 {item.sentenceTiles.length>0&&slots(item).every(Boolean)&&<span className="mb-drag-bank-empty">{t('sentence.allPlaced')}</span>}
 </div>
 <div className="mb-sentence-slots" data-answer-filled={slots(item).some(Boolean)?'true':'false'}>{slots(item).map((id,index)=><span key={index} className="mb-teacher-hint-anchor"><button className="mb-sentence-slot" data-sentence-slot={index} data-answer-placed={id?'true':undefined} data-result={unitChecked(item.sentenceId)&&id?(text(item,id)===tileText(item.sentenceTiles[index])?'correct':'incorrect'):undefined} aria-label={ui(variant==='letters'?'Word':'Sentence')+' '+(si+1)+', '+t('sentence.position')+' '+(index+1)} draggable={!!id} {...(id?touchHandlers(item,id):{})} onDragStart={e=>{if(id)start(e,item,id);}} onDragEnd={feedback.clear} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,item,index)} onClick={e=>{if(feedback.consumeClick(e.currentTarget))return;if(selected){if(selected.sentence===item.sentenceId)place(item,selected.tile,index);}else if(id)place(item,id);}}>{id?display(item,id):'\u00a0'}</button>{teacherHints&&<span className="mb-teacher-answer-hint" role="tooltip"><strong>{tileText(item.sentenceTiles[index])}</strong></span>}</span>)}</div>
 <span className="mb-sentence-task-status" role="status" data-state={unitChecked(item.sentenceId)?(slots(item).some(id=>!id)?'empty':correct(item)?'correct':'incorrect'):undefined} aria-label={unitChecked(item.sentenceId)?(slots(item).some(id=>!id)?t('exercise.notFilled'):correct(item)?t('exercise.correct'):t('exercise.tryAgain')):undefined} title={unitChecked(item.sentenceId)?(slots(item).some(id=>!id)?t('exercise.notFilled'):correct(item)?t('exercise.correct'):t('exercise.tryAgain')):undefined}>{unitChecked(item.sentenceId)?(slots(item).some(id=>!id)?'—':correct(item)?'✓':'×'):''}</span>
 </div>
 </section>)}
 <div className="mb-inline-check"><ExerciseResetButton available={ready}/><button className="primary" disabled={!ready} onClick={()=>setChecked(true)}>{t('exercise.check')}</button>{checked&&<span role="status">{items.filter(correct).length} / {items.length} {t('exercise.correctCount')}</span>}</div>
 </div>;
}
