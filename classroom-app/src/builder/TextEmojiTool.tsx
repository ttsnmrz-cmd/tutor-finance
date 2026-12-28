import {useId,useLayoutEffect,useRef,useState,type RefObject} from 'react';
import {t} from '../i18n';
import './textEmojiTool.css';

const symbols=['😊','😂','😍','🤔','😮','😢','👍','👏','🎉','❤️','✅','❌','⚠️','❓','💡','⭐','📌','🎯','📚','✏️','💬','🎧','⏱️','📝'];

export function TextEmojiTool({editor,rangeRef}:{editor:RefObject<HTMLDivElement|null>;rangeRef?:RefObject<Range|null>}){
 const [open,setOpen]=useState(false);
 const id=useId(), trigger=useRef<HTMLButtonElement>(null), panel=useRef<HTMLDivElement>(null);
 const saved=useRef<Range|null>(null);

 function capture(){
  const el=editor.current, selection=window.getSelection();
  if(!el)return;
  const live=selection?.rangeCount?selection.getRangeAt(0):null;
  const range=live&&el.contains(live.commonAncestorContainer)?live:rangeRef?.current;
  if(range&&el.contains(range.commonAncestorContainer)){saved.current=range.cloneRange();return;}
  const end=document.createRange();
  end.selectNodeContents(el);
  end.collapse(false);
  saved.current=end;
 }

 useLayoutEffect(()=>{
  if(!open||!trigger.current||!panel.current)return;
  const button=trigger.current, popover=panel.current;
  popover.showPopover?.();
  function position(){
   const rect=button.getBoundingClientRect();
   const w=popover.offsetWidth,h=popover.offsetHeight;
   const above=rect.top-h-6,below=rect.bottom+6;
   popover.style.left=Math.max(8,Math.min(rect.left,innerWidth-w-8))+'px';
   popover.style.top=Math.max(8,Math.min(below+h<=innerHeight-8?below:above,innerHeight-h-8))+'px';
  }
  function outside(e:PointerEvent){
   if(e.target instanceof Node&&!button.contains(e.target)&&!popover.contains(e.target))setOpen(false);
  }
  function escape(e:KeyboardEvent){
   if(e.key!=='Escape')return;
   e.preventDefault();
   e.stopPropagation();
   setOpen(false);
   button.focus({preventScroll:true});
  }
  position();
  popover.querySelector('button')?.focus({preventScroll:true});
  window.addEventListener('resize',position);
  window.addEventListener('scroll',position,true);
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('keydown',escape,true);
  return()=>{
   if(popover.matches(':popover-open'))popover.hidePopover();
   window.removeEventListener('resize',position);
   window.removeEventListener('scroll',position,true);
   document.removeEventListener('pointerdown',outside,true);
   document.removeEventListener('keydown',escape,true);
  };
 },[open]);

 function insert(symbol:string){
  const el=editor.current, target=saved.current;
  setOpen(false);
  if(!el||!target||!el.contains(target.commonAncestorContainer))return;
  el.focus({preventScroll:true});
  const selection=window.getSelection();
  if(!selection)return;
  selection.removeAllRanges();
  selection.addRange(target);
  // Same native edit path as typing and plain-text paste: undo and onInput both apply.
  document.execCommand('insertText',false,symbol);
  if(rangeRef&&selection.rangeCount&&el.contains(selection.getRangeAt(0).commonAncestorContainer)){
   rangeRef.current=selection.getRangeAt(0).cloneRange();
  }
 }

 return <>
  <button ref={trigger} type="button" aria-label={t('format.emoji')} title={t('format.emoji')}
   aria-expanded={open} aria-controls={open?id:undefined} onMouseDown={e=>e.preventDefault()}
   onClick={()=>{if(!open)capture();setOpen(!open);}}><span className="mb-text-emoji-glyph" aria-hidden="true">😊</span></button>
  {open&&<div id={id} ref={panel} popover="manual" className="mb-text-emoji-popover" role="group" aria-label={t('format.emoji')}>
   {symbols.map(symbol=><button key={symbol} type="button" onClick={()=>insert(symbol)}>{symbol}</button>)}
  </div>}
 </>;
}
