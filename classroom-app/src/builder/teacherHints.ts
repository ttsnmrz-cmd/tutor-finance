// One teacher-only floating hint controller per preview, including live lessons.
// Never derive answers from the pointer channel or send hints to the student.
export function mountTeacherHints(root:HTMLElement){
 let source:HTMLElement|null=null,popup:HTMLElement|null=null;
 const close=()=>{popup?.remove();source?.removeAttribute('data-hint-portaled');source=null;popup=null;};
 const anchor=(target:EventTarget|null)=>target instanceof Element?target.closest<HTMLElement>('.mb-teacher-hint-anchor'):null;
 const locate=()=>{
  if(!source||!popup)return;
  if(!source.isConnected||!root.contains(source)||!source.getClientRects().length){close();return;}
  const r=source.getBoundingClientRect();
  if(r.bottom<=0||r.top>=innerHeight||r.right<=0||r.left>=innerWidth){close();return;}
  const w=popup.offsetWidth,h=popup.offsetHeight;
  popup.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+(r.width-w)/2))+'px';
  const y=r.top-h-8>=8?r.top-h-8:r.bottom+8;
  popup.style.top=Math.max(8,Math.min(innerHeight-h-8,y))+'px';
 };
 const show=(a:HTMLElement|null)=>{
  if(!a||!root.contains(a)){close();return;}
  const hint=a.querySelector<HTMLElement>(':scope > .mb-teacher-answer-hint');
  if(!hint){close();return;}
  if(a===source&&popup?.textContent===hint.textContent){locate();return;}
  close();source=a;popup=hint.cloneNode(true) as HTMLElement;popup.className='mb-floating-teacher-hint';popup.setAttribute('aria-hidden','true');
  a.setAttribute('data-hint-portaled','true');document.body.append(popup);locate();
 };
 const hover=(e:PointerEvent)=>{
  // The drawing SVG can be the top hit target. Look underneath it only
  // while hovering; never forward clicks, change drawing, or reveal student hints.
  if(e.pointerType==='touch'||e.buttons){close();return;}
  const target=e.target;
  if(target instanceof Element&&target.closest('#annotationLayer')){
   const underneath=document.elementsFromPoint(e.clientX,e.clientY).find(el=>!el.closest('#annotationLayer,#teacherPointer,.mb-floating-teacher-hint'));
   show(anchor(underneath||null));return;
  }
  show(anchor(target));
 };
 const out=(e:PointerEvent)=>{if(!e.relatedTarget)close();else if(source&&anchor(e.relatedTarget)!==source)close();};
 const focus=(e:FocusEvent)=>show(anchor(e.target));
 const blur=(e:FocusEvent)=>{if(source&&anchor(e.relatedTarget)!==source)close();};
 const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};
 document.addEventListener('pointerover',hover,true);document.addEventListener('pointermove',hover,true);document.addEventListener('pointerout',out,true);
 document.addEventListener('focusin',focus,true);document.addEventListener('focusout',blur,true);document.addEventListener('keydown',escape,true);
 window.addEventListener('scroll',locate,true);window.addEventListener('resize',locate);window.addEventListener('blur',close);
 return()=>{close();document.removeEventListener('pointerover',hover,true);document.removeEventListener('pointermove',hover,true);document.removeEventListener('pointerout',out,true);document.removeEventListener('focusin',focus,true);document.removeEventListener('focusout',blur,true);document.removeEventListener('keydown',escape,true);window.removeEventListener('scroll',locate,true);window.removeEventListener('resize',locate);window.removeEventListener('blur',close);};
}
