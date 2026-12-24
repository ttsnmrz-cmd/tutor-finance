import {useEffect,useRef} from 'react';
import type {DragEvent} from 'react';
// Purely local visual feedback: never changes payloads, answers or hit testing.
export function useDragFeedback(){
 const ghost=useRef<HTMLElement|null>(null);
 function clear(){ghost.current?.remove();ghost.current=null;}
 useEffect(()=>()=>{ghost.current?.remove();ghost.current=null;},[]);
 function create(source:HTMLElement,text:string){
  clear();const el=document.createElement('span'),s=getComputedStyle(source),rect=source.getBoundingClientRect();
  el.className='mb-exercise-drag-feedback';el.setAttribute('aria-hidden','true');el.textContent=text;
  // The ghost lives under document.body. Mobile browsers may inflate its text independently of the source tile.
  Object.assign(el.style,{position:'fixed',zIndex:'2147483647',pointerEvents:'none',userSelect:'none',display:'inline-flex',alignItems:'center',justifyContent:'center',boxSizing:'border-box',fontFamily:s.fontFamily,fontSize:s.fontSize,fontWeight:s.fontWeight,fontStyle:s.fontStyle,fontStretch:s.fontStretch,lineHeight:s.lineHeight,letterSpacing:s.letterSpacing,wordSpacing:s.wordSpacing,textTransform:s.textTransform,textSizeAdjust:'none',webkitTextSizeAdjust:'none',background:document.documentElement.dataset.theme==='dark'?'#514160':'#fff',color:document.documentElement.dataset.theme==='dark'?'#f7f0fc':'#292333',border:'2px solid #9277b5',borderRadius:s.borderRadius,padding:s.padding,borderWidth:s.borderWidth,boxShadow:'0 4px 12px #0004',whiteSpace:s.whiteSpace,overflowWrap:s.overflowWrap,wordBreak:s.wordBreak,width:rect.width+'px',height:rect.height+'px',maxWidth:'none'});
  // Ordering drags represent a full row, not a centered word tile.
  // Align the prompt with the original content column without copying teacher hints.
  if(source.matches('.mb-order-row')){
   // Keep the underlying prompts and insertion line visible during a full-row drag.
   el.style.opacity='0.45';
   const content=source.lastElementChild;
   const offset=content instanceof HTMLElement?content.getBoundingClientRect().left-rect.left:parseFloat(s.paddingLeft)||0;
   el.style.justifyContent='flex-start';
   el.style.textAlign='left';
   el.style.paddingLeft=Math.max(0,offset-(parseFloat(s.borderLeftWidth)||0))+'px';
  }
  document.body.append(el);ghost.current=el;return el;
 }
 function position(el:HTMLElement,x:number,y:number){el.style.left=Math.max(0,Math.min(x-el.offsetWidth/2,window.innerWidth-el.offsetWidth-4))+'px';el.style.top=Math.max(0,Math.min(y-el.offsetHeight/2,window.innerHeight-el.offsetHeight-4))+'px';}
 function native(e:DragEvent,text:string){const el=create(e.currentTarget as HTMLElement,text);position(el,e.clientX,e.clientY);e.dataTransfer.setDragImage(el,Math.round(el.offsetWidth/2),Math.round(el.offsetHeight/2));requestAnimationFrame(()=>{if(ghost.current===el)clear();});}
 function move(source:HTMLElement,text:string,x:number,y:number){position(ghost.current||create(source,text),x,y);}
 return {native,move,clear};
}
