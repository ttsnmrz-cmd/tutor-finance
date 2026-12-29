import {useEffect,useId,useLayoutEffect,useRef,useState,type ButtonHTMLAttributes} from 'react';
import {createPortal} from 'react-dom';

export function ExerciseTopicButton({details,children,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{details?:string[]}){
 const trigger=useRef<HTMLButtonElement>(null),tip=useRef<HTMLDivElement>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),id=useId();
 const [open,setOpen]=useState(false);
 const hasDetails=!!details?.length;
 function cancelClose(){clearTimeout(timer.current);}
 function show(){cancelClose();if(hasDetails)setOpen(true);}
 function close(){cancelClose();setOpen(false);}
 function delayClose(){cancelClose();timer.current=setTimeout(()=>setOpen(false),140);}
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 useLayoutEffect(()=>{
  if(!open||!trigger.current||!tip.current)return;
  const anchor=trigger.current,popup=tip.current;
  popup.showPopover();
  function position(){
   const rect=anchor.getBoundingClientRect();
   if(rect.bottom<0||rect.top>innerHeight){setOpen(false);return;}
   // Keep the title column visible. Fit beside the rendered label, not
   // beside the full-width clickable row.
   popup.style.inlineSize='';
   const label=anchor.querySelector(':scope > span');
   const labelRight=label?.getBoundingClientRect().right??rect.left;
   const side=Math.max(rect.left+340,labelRight+16);
   const free=innerWidth-side-8;
   if(free>=Math.min(240,popup.offsetWidth)){
    popup.style.inlineSize=Math.min(popup.offsetWidth,free)+'px';
    popup.style.maxHeight=Math.min(300,Math.max(40,innerHeight-16))+'px';
    popup.style.left=side+'px';
    popup.style.top=Math.max(8,Math.min(rect.top,innerHeight-popup.offsetHeight-8))+'px';
    return;
   }
   const below=innerHeight-rect.bottom-12,above=rect.top-12;
   const flipped=below<160&&above>below;
   popup.style.maxHeight=Math.min(300,Math.max(40,flipped?above:below))+'px';
   popup.style.left=Math.max(8,Math.min(rect.left,innerWidth-popup.offsetWidth-8))+'px';
   popup.style.top=(flipped?Math.max(8,rect.top-popup.offsetHeight-4):rect.bottom+4)+'px';
  }
  function escape(event:KeyboardEvent){if(event.key==='Escape')setOpen(false);}
  position();
  window.addEventListener('resize',position);
  window.addEventListener('scroll',position,true);
  window.addEventListener('keydown',escape);
  return ()=>{
   window.removeEventListener('resize',position);
   window.removeEventListener('scroll',position,true);
   window.removeEventListener('keydown',escape);
   if(popup.matches(':popover-open'))popup.hidePopover();
  };
 },[open]);
 return <>
  <button {...props} type="button" ref={trigger} aria-describedby={open&&hasDetails?id:undefined}
   onPointerEnter={event=>{if(event.pointerType!=='touch')show();}} onPointerLeave={delayClose}
   onFocus={event=>{if(event.currentTarget.matches(':focus-visible'))show();}} onBlur={close}
   onClick={event=>{close();props.onClick?.(event);}}>{children}</button>
  {open&&hasDetails&&createPortal(<div ref={tip} id={id} role="tooltip" className="dc-topic-hint" popover="manual"
   onPointerEnter={cancelClose} onPointerLeave={delayClose}>
   <ul>{details.map(topic=><li key={topic}>{topic}</li>)}</ul>
  </div>,document.body)}
 </>;
}
