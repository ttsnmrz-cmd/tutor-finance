import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {t} from '../i18n';
import type {Block} from '../planning/model';
import {cardTone,editBoardLines,patterns,tones,type BoardTone} from './boardStyle';

export function ColorDot({tone,index,choose}:{tone:BoardTone;index:number;choose:(value:BoardTone)=>void}){
 const trigger=useRef<HTMLButtonElement>(null),palette=useRef<HTMLDivElement>(null);
 const [pos,open]=useState<{left:number;top:number}|null>(null);
 useEffect(()=>{
  if(!pos)return;
  const close=()=>open(null);
  const scroll=()=>{const r=trigger.current?.getBoundingClientRect();if(!r||Math.abs(r.left-pos.left)>1||Math.min(Math.abs(r.bottom+3-pos.top),Math.abs(r.top-53-pos.top))>1)close();};
  const outside=(e:Event)=>{if(!palette.current?.contains(e.target as Node)&&!trigger.current?.contains(e.target as Node))close();};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();close();trigger.current?.focus();}};
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside,true);
  document.addEventListener('keydown',key,true);
  window.addEventListener('resize',close);
  window.addEventListener('scroll',scroll,true);
  palette.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true});
  return ()=>{
   document.removeEventListener('pointerdown',outside,true);
   document.removeEventListener('focusin',outside,true);
   document.removeEventListener('keydown',key,true);
   window.removeEventListener('resize',close);
   window.removeEventListener('scroll',scroll,true);
  };
 },[pos]);
 const label=t('board.color')+' '+(index+1)+' · '+t(`board.${tone}`);
 return <>
 <button ref={trigger} type="button" className="pp-tone" data-color={tone} aria-label={label} title={label} aria-expanded={!!pos}
 onClick={e=>{const r=e.currentTarget.getBoundingClientRect();open(pos?null:{left:Math.max(6,Math.min(innerWidth-178,r.left)),top:r.bottom+54<innerHeight?r.bottom+3:r.top-53});}}/>
 {pos&&createPortal(<div ref={palette} className="pp-tone-menu" role="group" aria-label={label} style={pos}>
 {tones.map(value=><button type="button" key={value} className="pp-tone" data-color={value} aria-pressed={tone===value}
 title={t(`board.${value}`)} aria-label={t(`board.${value}`)} onClick={()=>{choose(value);open(null);trigger.current?.focus({preventScroll:true});}}/>)}
 </div>,document.fullscreenElement||document.body)}
 </>;
}

export function BoardAppearance({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 const gutter=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
 const lines=block.items.length?block.items:[{prompt:''}];
 const label=block.boardCheck?t('board.solution'):t('board.lines');
 return <>
 <div className="pp-board-source">{label}
 <div className="pp-board-lines">
 <div className="pp-board-gutter" ref={gutter} onScroll={e=>{if(input.current&&Math.abs(input.current.scrollTop-e.currentTarget.scrollTop)>1)input.current.scrollTop=e.currentTarget.scrollTop;}}>
 {lines.map(({prompt,boardTone},i)=><ColorDot key={i} index={i} tone={cardTone(prompt,i,boardTone)}
 choose={value=>onChange({...block,items:lines.map((row,j)=>i===j?{...row,boardTone:value}:row)})}/>)}
 </div>
 <textarea ref={input} aria-label={label} rows={6} wrap="off" value={lines.map(i=>i.prompt).join('\n')}
 onScroll={e=>{if(gutter.current)gutter.current.scrollTop=e.currentTarget.scrollTop;}}
 onChange={e=>onChange({...block,items:editBoardLines(lines,e.target.value)})}/>
 </div></div>
 <div className="pp-board-patterns" role="group" aria-label={t('board.pattern')}>
 {t('board.pattern')}
 {patterns.map(pattern=><button key={pattern} type="button" data-pattern={pattern} aria-pressed={!block.boardBackground&&(block.boardPattern||'dots')===pattern}
 title={t(`board.${pattern}`)} aria-label={t(`board.${pattern}`)} onClick={()=>onChange({...block,boardPattern:pattern,boardBackground:false})}/>)}
 </div>
 </>;
}
