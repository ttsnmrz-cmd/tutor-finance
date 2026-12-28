import {useEffect,useRef} from 'react';
import type {DragEvent,PointerEvent} from 'react';
// Pointer feedback is a fixed-size bitmap of the source's laid-out text.
// Mobile WebKit/Chromium cannot independently resize or rewrap canvas glyphs.
function freezePointerText(source:HTMLElement,ghost:HTMLElement,rect:DOMRect){
 const canvas=document.createElement('canvas'),ratio=Math.min(3,window.devicePixelRatio||1);
 canvas.width=Math.max(1,Math.ceil(rect.width*ratio));canvas.height=Math.max(1,Math.ceil(rect.height*ratio));
 const context=canvas.getContext('2d');if(!context||!rect.width||!rect.height)return;
 const ctx=context;
 canvas.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
 ctx.scale(canvas.width/rect.width,canvas.height/rect.height);ctx.textBaseline='middle';
 const content=source.matches('.mb-order-row')?source.lastElementChild||source:source;
 const walker=document.createTreeWalker(content,NodeFilter.SHOW_TEXT),range=document.createRange();
 let painted=false;
 for(let node=walker.nextNode();node;node=walker.nextNode()){
  const parent=node.parentElement;if(!parent||parent.closest('.mb-teacher-answer-hint,[aria-hidden="true"]'))continue;
  const style=getComputedStyle(parent);if(style.visibility==='hidden'||style.display==='none')continue;
  ctx.font=[style.fontStyle,style.fontWeight,style.fontSize,style.fontFamily].join(' ');
  ctx.fillStyle=style.color;
  let run='',start=0,top=0,bottom=0,left=0,right=0;
  function paint(){
   if(run.trim()&&right>left){ctx.fillText(run,left-rect.left,(top+bottom)/2-rect.top,right-left);painted=true;}
   run='';
  }
  for(const char of Array.from(node.textContent||'')){
   range.setStart(node,start);start+=char.length;range.setEnd(node,start);
   const box=range.getBoundingClientRect();if(!box.width||!box.height)continue;
   if(run&&Math.abs(box.top-top)>2)paint();
   if(!run){top=box.top;bottom=box.bottom;left=box.left;right=box.right;}
   else{left=Math.min(left,box.left);right=Math.max(right,box.right);bottom=Math.max(bottom,box.bottom);}
   run+=char;
  }
  paint();
 }
 if(!painted)return;
 // No remaining live text node, even if a browser tries text autosizing.
 ghost.replaceChildren(canvas);
 Object.assign(ghost.style,{display:'block',padding:'0',border:'0',overflow:'hidden',boxShadow:'inset 0 0 0 1px #9277b5'});
}
// Purely local visual feedback: never changes payloads, answers or hit testing.
export function useDragFeedback(extraClass=""){
 const ghost=useRef<HTMLElement|null>(null);
 const gesture=useRef<{source:HTMLButtonElement;pointer:number;x:number;y:number;moving:boolean;previous:boolean}|null>(null),skip=useRef<HTMLButtonElement|null>(null);
 function clear(){ghost.current?.remove();ghost.current=null;}
 useEffect(()=>()=>{ghost.current?.remove();ghost.current=null;if(gesture.current)gesture.current.source.draggable=gesture.current.previous;gesture.current=null;},[]);
 function create(source:HTMLElement,text:string,host:HTMLElement=document.body){
  clear();const el=document.createElement('span'),s=getComputedStyle(source),rect=source.getBoundingClientRect();
  el.className=['mb-exercise-drag-feedback',extraClass].filter(Boolean).join(' ');el.setAttribute('aria-hidden','true');el.textContent=text;
  // The ghost lives under document.body. Mobile browsers may inflate its text independently of the source tile.
  Object.assign(el.style,{position:'fixed',zIndex:'2147483647',pointerEvents:'none',userSelect:'none',display:'inline-flex',alignItems:'center',justifyContent:'center',boxSizing:'border-box',fontFamily:s.fontFamily,fontSize:s.fontSize,fontWeight:s.fontWeight,fontStyle:s.fontStyle,fontStretch:s.fontStretch,lineHeight:s.lineHeight,letterSpacing:s.letterSpacing,wordSpacing:s.wordSpacing,textTransform:s.textTransform,textSizeAdjust:'none',webkitTextSizeAdjust:'none',background:document.documentElement.dataset.theme==='dark'?'#514160':'#EEE6F8',color:document.documentElement.dataset.theme==='dark'?'#f7f0fc':'#292333',border:'1px solid #9277b5',borderRadius:s.borderRadius,padding:s.padding,boxShadow:'none',whiteSpace:s.whiteSpace,overflowWrap:s.overflowWrap,wordBreak:s.wordBreak,width:rect.width+'px',height:rect.height+'px',maxWidth:'none'});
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
  freezePointerText(source,el,rect);
  host.append(el);ghost.current=el;return el;
 }
 function position(el:HTMLElement,x:number,y:number){el.style.left=Math.max(0,Math.min(x-el.offsetWidth/2,window.innerWidth-el.offsetWidth-4))+'px';el.style.top=Math.max(0,Math.min(y-el.offsetHeight/2,window.innerHeight-el.offsetHeight-4))+'px';}
 function native(e:DragEvent,text:string){const el=create(e.currentTarget as HTMLElement,text);position(el,e.clientX,e.clientY);e.dataTransfer.setDragImage(el,Math.round(el.offsetWidth/2),Math.round(el.offsetHeight/2));requestAnimationFrame(()=>{if(ghost.current===el)clear();});}
 function move(source:HTMLElement,text:string,x:number,y:number,host?:HTMLElement){
  // A modal lives above document.body, so its pointer feedback must live inside it.
  position(ghost.current||create(source,text,host),x,y);
 }
 function touchHandlers(text:string,onDrop:(source:HTMLButtonElement,x:number,y:number)=>void){
  function finish(e:PointerEvent<HTMLButtonElement>){
   const active=gesture.current;
   if(!active||active.pointer!==e.pointerId||active.source!==e.currentTarget)return;
   gesture.current=null;active.source.draggable=active.previous;clear();
   return active;
  }
  return {
   style:{touchAction:'none' as const},
   onPointerDown(e:PointerEvent<HTMLButtonElement>){
    skip.current=null;
    if(e.pointerType==='mouse'||!e.isPrimary||gesture.current)return;
    const source=e.currentTarget,previous=source.draggable;
    source.draggable=false;
    try{source.setPointerCapture(e.pointerId);}catch{source.draggable=previous;return;}
    gesture.current={source,pointer:e.pointerId,x:e.clientX,y:e.clientY,moving:false,previous};
   },
   onPointerMove(e:PointerEvent<HTMLButtonElement>){
    const active=gesture.current;if(!active||active.pointer!==e.pointerId||active.source!==e.currentTarget)return;
    if(!active.moving&&Math.hypot(e.clientX-active.x,e.clientY-active.y)<8)return;
    active.moving=true;move(active.source,text,e.clientX,e.clientY);
   },
   onPointerUp(e:PointerEvent<HTMLButtonElement>){
    const active=finish(e);if(!active?.moving)return;
    skip.current=active.source;onDrop(active.source,e.clientX,e.clientY);
   },
   onPointerCancel(e:PointerEvent<HTMLButtonElement>){finish(e);},
   onLostPointerCapture(e:PointerEvent<HTMLButtonElement>){finish(e);}
  };
 }
 function consumeClick(source:HTMLButtonElement){if(skip.current!==source)return false;skip.current=null;return true;}
 return {native,move,clear,touchHandlers,consumeClick};
}
