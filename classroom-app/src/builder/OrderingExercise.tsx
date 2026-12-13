import {useCheckSound} from './useCheckSound';
import {useDragFeedback} from './dragFeedback';
import {ExerciseResetButton} from './ExerciseResetButton';
import {useLiveAnswer,seededShuffle,useShuffleSeed,LiveAnswerContext,useAnswerIntent} from './liveAnswers';
import {useState,useRef,useContext} from 'react';
import {createOrderingStart,moveOrderingItem} from './orderingState';
import type {Block} from '../planning/model';
import {FormattedText,formatOf} from './textFormatting';
import {t} from '../i18n';
export function OrderingPreview({block,teacherHints=false}:{block:Block;teacherHints?:boolean}){
 const feedback=useDragFeedback();
 const submit=useAnswerIntent(block.id);
 const readOnly=!!useContext(LiveAnswerContext)?.readOnly;
 const seed=useShuffleSeed(block.id),free=block.freeOrdering===true;
 const initialOrder=()=>block.items.map((_,i)=>i);
 const [order,setOrder]=useLiveAnswer(block.id+':order',()=>{if(free)return initialOrder();return createOrderingStart(initialOrder(),attempt=>seededShuffle(initialOrder(),attempt?seed+':ordering:'+attempt:seed));}),[checked,setChecked]=useLiveAnswer(block.id+':checked',false),[dropAt,setDropAt]=useState<{index:number;after:boolean}|null>(null),[draggedItem,setDraggedItem]=useState<number|null>(null);
 function move(index:number,delta:number){if(readOnly)return;const to=index+delta;if(to<0||to>=order.length)return;const a=[...order];[a[index],a[to]]=[a[to],a[index]];submit({kind:'move',field:'order',item:order[index],before:a[to+1]??null,initial:order},()=>setOrder(a));setChecked(false);}
 function reorder(from:number,target:number,after=false){if(readOnly)return;const next=moveOrderingItem(order,from,target,after);if(!next)return;submit({kind:'move',field:'order',item:order[from],before:next[next.indexOf(order[from])+1]??null,initial:order},()=>setOrder(next));setChecked(false);}
 const drag=useRef<{pointerId:number;item:number;x:number;y:number;moved:boolean}|null>(null),root=useRef<HTMLDivElement>(null);
 function touchTarget(x:number,y:number){const row=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-order-item]');if(!row||!root.current?.contains(row))return null;const index=order.indexOf(Number(row.dataset.orderItem));if(index<0)return null;const rect=row.getBoundingClientRect();return {index,after:y>rect.top+rect.height/2};}
 const checkSound=useCheckSound(block.id);
 const correct=!free&&order.every((v,i)=>block.items[v]?.prompt===block.items[i]?.prompt);
 return <div ref={root} className="mb-order-preview" role="group" aria-label={t('ordering.dragHint')}>{(block.content||formatOf(block,'content',block.content))&&<div className="mb-columns-existing"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}{order.map((v,i)=><div className={"mb-order-row"+(draggedItem===v?" mb-order-dragging":"")+(dropAt?.index===i?(dropAt.after?" mb-drop-after":" mb-drop-before"):"")} key={v} data-order-item={v} data-result={!free&&checked?(v===i?'correct':'incorrect'):undefined} style={{touchAction:readOnly?"auto":"none"}} role="group" tabIndex={readOnly?-1:0} aria-disabled={readOnly} aria-label={document.documentElement.lang==='ru'?'Переместить элемент '+(i+1):'Move item '+(i+1)} title={document.documentElement.lang==='ru'?'Перетащите или используйте стрелки вверх и вниз':'Drag or use the up and down arrow keys'} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();move(i,e.key==='ArrowUp'?-1:1);}}} onPointerDown={e=>{
 if(readOnly||!e.isPrimary||e.button!==0||(e.target instanceof Element&&e.target.closest('button,a,input,textarea,select,[contenteditable=true]')))return;
 e.preventDefault();
 e.currentTarget.focus({preventScroll:true});
 drag.current={pointerId:e.pointerId,item:v,x:e.clientX,y:e.clientY,moved:false};
 try{e.currentTarget.setPointerCapture(e.pointerId);setDraggedItem(v);}catch{drag.current=null;setDraggedItem(null);}
 }} onPointerMove={e=>{
 const active=drag.current;if(!active||active.pointerId!==e.pointerId)return;
 if(Math.hypot(e.clientX-active.x,e.clientY-active.y)>=4)active.moved=true;
 if(active.moved){feedback.move(e.currentTarget.closest<HTMLElement>('.mb-order-row')||e.currentTarget,block.items[active.item]?.prompt||'',e.clientX,e.clientY);setDropAt(touchTarget(e.clientX,e.clientY));}
 }} onPointerUp={e=>{
 const active=drag.current;if(!active||active.pointerId!==e.pointerId)return;
 drag.current=null;setDraggedItem(null);feedback.clear();
 const target=touchTarget(e.clientX,e.clientY),from=order.indexOf(active.item);
 if(active.moved&&target&&from>=0)reorder(from,target.index,target.after);
 setDropAt(null);
 }} onPointerCancel={()=>{drag.current=null;setDraggedItem(null);setDropAt(null);feedback.clear();}} onLostPointerCapture={()=>{drag.current=null;setDraggedItem(null);setDropAt(null);feedback.clear();}} draggable={false}><span>{i+1}.</span>{teacherHints&&!free&&<span className="mb-order-correct-index" title="Правильный порядковый номер">{v+1}</span>}<div><FormattedText text={block.items[v].prompt} html={formatOf(block.items[v],'prompt',block.items[v].prompt)}/></div></div>)}<div className="mb-inline-check">{free?<button type="button" className="mb-exercise-reset-button" onClick={()=>{submit({kind:'reset'},()=>setOrder(initialOrder()));setChecked(false);}}>{t('common.reset')}</button>:<><ExerciseResetButton available={!!order.length&&block.items.every(i=>i.prompt.trim())}/><button type="button" disabled={!order.length||block.items.some(i=>!i.prompt.trim())} onClick={()=>checkSound.local(()=>setChecked(true),correct&&order.length===block.items.length?1:0,block.items.length?1:0)}>{t('exercise.check')}</button>{checked&&<span role="status" data-result={correct?'correct':'incorrect'}>{correct?'✓ '+t('exercise.correct'):'× '+t('exercise.tryAgain')}</span>}</>}</div></div>;
}
