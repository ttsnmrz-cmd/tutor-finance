import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';

type Position={left:number;top:number;maxHeight:number;background:string;color:string;borderColor:string};

/** Compact, non-editing help. Hover/focus previews it; click pins it for touch. */
export function AuthorHelp({text}:{text:string}){
 const id=useId(),button=useRef<HTMLButtonElement>(null),[hover,setHover]=useState(false),[focused,setFocused]=useState(false),[pinned,setPinned]=useState(false),[dismissed,setDismissed]=useState(false),[pos,setPos]=useState<Position|null>(null);
 const open=!dismissed&&(hover||focused||pinned);
 const close=()=>{setPinned(false);setHover(false);setDismissed(true);};
 useLayoutEffect(()=>{
  if(!open)return;
  const place=()=>{const el=button.current;if(!el)return;const r=el.getBoundingClientRect(),width=Math.min(300,Math.max(0,window.innerWidth-24)),roomBelow=window.innerHeight-r.bottom-12,roomAbove=r.top-12,above=roomBelow<130&&roomAbove>roomBelow;const c=getComputedStyle(el);setPos({left:Math.max(12,Math.min(r.right-width,window.innerWidth-width-12)),top:above?Math.max(12,r.top-Math.min(130,roomAbove)-6):r.bottom+6,maxHeight:Math.max(48,above?roomAbove:roomBelow),background:c.getPropertyValue('--card').trim()||'#fff',color:c.getPropertyValue('--ink').trim()||'#1f242d',borderColor:c.getPropertyValue('--line').trim()||'#d9dce3'});};
  place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
 },[open,text]);
 useEffect(()=>{
  if(!open)return;
  const outside=(e:PointerEvent)=>{if(!button.current?.contains(e.target as Node))close();};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
 },[open]);
 const ru=document.documentElement.lang.startsWith('ru');
 return <span className="mb-author-help"><button ref={button} type="button" className="mb-author-help-button" aria-label={ru?'Подсказка':'Help'} aria-describedby={id} aria-expanded={open} onPointerEnter={e=>{if(e.pointerType==='mouse'){setDismissed(false);setHover(true);}}} onPointerLeave={()=>setHover(false)} onFocus={()=>{setDismissed(false);setFocused(true);}} onBlur={()=>{setFocused(false);setPinned(false);}} onClick={()=>{if(pinned)close();else{setDismissed(false);setPinned(true);}}}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6" strokeLinecap="round"/><circle cx="12" cy="7.5" r=".7" fill="currentColor" stroke="none"/></svg></button><span id={id} className="mb-author-help-description">{text}</span>{open&&pos&&createPortal(<div role="tooltip" className="mb-author-help-popup" style={{...pos,width:'min(300px, calc(100vw - 24px))'}}>{text}</div>,document.body)}</span>;
}
