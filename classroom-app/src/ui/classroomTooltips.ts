import './classroom-tooltips.css';

// The legacy header and React lesson tools share one delegated tooltip.
// Native title is suppressed only while a control is active, then restored;
// the original accessible name and localized label remain the source of truth.
const scope='#teacher-header[data-pp-unified-classroom],#teacher-header:has(.pp-material-mode),.mb-builder.mb-student-preview:not([data-homework-mode="true"]):not([data-homework-review="true"]),#student-live-material[data-compact-student-live]:not([data-mode="homework"]),.pp149-panel,.mb-selection-popup';
const control='button,[role="button"],label.mb-teacher-hints-toggle';
export function installClassroomTooltips(){
 let observer:MutationObserver|null=null;
 let active:HTMLElement|null=null, title:string|null=null, temporaryLabel=false, tip:HTMLDivElement|null=null, dismissed=false;
 const find=(target:EventTarget|null)=>{
  const button=target instanceof Element?target.closest<HTMLElement>(control):null;
  return button?.closest(scope)&&!button.closest('.mb-mark-actions')?button:null;
 };
 const hide=()=>{tip?.remove();tip=null;};
 const restore=()=>{
  hide();observer?.disconnect();observer=null;
  if(active){if(title!==null&&!active.hasAttribute('title'))active.setAttribute('title',title);
   if(temporaryLabel&&active.getAttribute('aria-label')===title)active.removeAttribute('aria-label');}
  active=null;title=null;temporaryLabel=false;dismissed=false;
 };
 const show=(button:HTMLElement)=>{
  if(active===button)return;
  restore();
  const nativeTitle=button.getAttribute('title');
  const label=nativeTitle?.trim()||button.dataset.ppControlTooltip||button.getAttribute('aria-label')?.trim();
  if(!label)return;
  active=button;title=nativeTitle;
  if(nativeTitle!==null){
   if(!button.hasAttribute('aria-label')&&!button.textContent?.trim()){button.setAttribute('aria-label',nativeTitle);temporaryLabel=true;}
   button.removeAttribute('title');
  }
  tip=document.createElement('div');tip.className='pp-classroom-control-tooltip';tip.setAttribute('role','tooltip');
  tip.textContent=label;document.body.append(tip);
  observer=new MutationObserver(()=>{if(!active?.isConnected||!active.closest(scope))restore();});
  observer.observe(document.body,{childList:true,subtree:true});
  const rect=button.getBoundingClientRect(),width=tip.offsetWidth,height=tip.offsetHeight;
  const left=rect.left>=width+16?rect.left-width-8:rect.right+width+16<=innerWidth?rect.right+8:Math.max(8,Math.min(innerWidth-width-8,rect.right-width));
  const top=(rect.left>=width+16||rect.right+width+16<=innerWidth)?rect.top+(rect.height-height)/2:rect.bottom+height+16<=innerHeight?rect.bottom+8:rect.top-height-8;
  tip.style.left=Math.max(8,Math.min(innerWidth-width-8,left))+'px';
  tip.style.top=Math.max(8,Math.min(innerHeight-height-8,top))+'px';
 };
 const enter=(e:Event)=>{const button=find(e.target);if(button)show(button);};
 const leave=(e:Event)=>{const event=e as FocusEvent|PointerEvent;if(active&&find(event.target)===active&&find(event.relatedTarget)!==active)restore();};
 const dismiss=()=>{hide();dismissed=true;};
 const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')dismiss();};
 // A toggled button may receive a new title during the same hover. Preserve
 // the new text for subsequent hints without reviving the native tooltip.
 const onMove=(e:PointerEvent)=>{
  if(active&&find(e.target)===active&&active.hasAttribute('title')){
   const next=active.getAttribute('title')||'';
   if(temporaryLabel&&active.getAttribute('aria-label')===title)active.setAttribute('aria-label',next);
   title=next;active.removeAttribute('title');
   if(tip&&!dismissed)tip.textContent=next;
  }
 };
 document.addEventListener('pointerover',enter,true);document.addEventListener('pointerout',leave,true);
 document.addEventListener('focusin',enter,true);document.addEventListener('focusout',leave,true);
 document.addEventListener('pointermove',onMove,true);document.addEventListener('pointerdown',dismiss,true);
 document.addEventListener('keydown',onKey,true);window.addEventListener('scroll',dismiss,true);window.addEventListener('resize',restore);
 return ()=>{restore();document.removeEventListener('pointerover',enter,true);document.removeEventListener('pointerout',leave,true);
  document.removeEventListener('focusin',enter,true);document.removeEventListener('focusout',leave,true);document.removeEventListener('pointermove',onMove,true);
  document.removeEventListener('pointerdown',dismiss,true);document.removeEventListener('keydown',onKey,true);window.removeEventListener('scroll',dismiss,true);window.removeEventListener('resize',restore);};
}
