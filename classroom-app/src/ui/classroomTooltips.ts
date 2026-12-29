import './classroom-tooltips.css';

// The legacy header and React lesson tools share one delegated tooltip.
// Native title is suppressed only while a control is active, then restored;
// the original accessible name and localized label remain the source of truth.
const materialActions=['.ml-import-icon','.ml-new-material-icon','.ml-new-folder-icon','.ul-search-toggle','.ml-search-filter-toggle']
 .map(selector=>'.ml-preview.ul-library .ul-tools .ul-actions button'+selector).join(',');
const scope='.pp-board-tools,#teacher-header[data-pp-unified-classroom],#teacher-header:has(.pp-material-mode),.mb-builder.mb-student-preview:not([data-homework-mode="true"]):not([data-homework-review="true"]),#student-live-material[data-compact-student-live]:not([data-mode="homework"]),.pp149-panel,.mb-selection-popup,'+materialActions;
const control='button,[role="button"],label.mb-teacher-hints-toggle,.mb-preview-timer,.mb-student-presence';
const allowed=[materialActions,'.pp-board-tools .ul-actions button',
 '.mb-teacher-prompts-button','.mb-teacher-hints-toggle','[data-lesson-follow]','.mb-bring-here','.mb-fillers-toggle',
 '.mb-preview-controls .mb-preview-timer','.pp-lesson-time-button','.mb-snapshot-change',
 '[data-teacher-progress] > button','.mb-notes-format [data-transcription-tool]',
 '.mb-preview-vocabulary-button','.mb-preview-notebook-button','.pp149-panel [data-pp-control-tooltip]'
].join(',');
type TooltipRect={left:number;right:number;top:number;bottom:number;height:number};
export function classroomTooltipPosition(rect:TooltipRect,width:number,height:number,viewportWidth:number,viewportHeight:number,video:boolean){
 const gap=8,edge=8;
 const centerX=(rect.left+rect.right-width)/2,centerY=rect.top+(rect.height-height)/2;
 const side=video&&rect.left>=width+gap+edge?'left':rect.top>=height+gap+edge?'above':'below';
 const left=side==='left'?rect.left-width-gap:centerX;
 const top=side==='left'?centerY:side==='above'?rect.top-height-gap:rect.bottom+gap;
 return {side,left:Math.max(edge,Math.min(viewportWidth-width-edge,left)),top:Math.max(edge,Math.min(viewportHeight-height-edge,top))};
}
export function installClassroomTooltips(){
 let observer:MutationObserver|null=null;
 let active:HTMLElement|null=null, title:string|null=null, temporaryLabel=false, tip:HTMLDivElement|null=null, dismissed=false;
 const find=(target:EventTarget|null)=>{
  const button=target instanceof Element?target.closest<HTMLElement>(control):null;
  return button?.closest(scope)?button:null;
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
  // Unlisted controls keep their accessible name without a browser or custom bubble.
  if(!button.matches(allowed))return;
  tip=document.createElement('div');tip.className='pp-classroom-control-tooltip';tip.setAttribute('role','tooltip');
  tip.textContent=label;
  const board=document.fullscreenElement&&button.closest('.pp-board-panel:fullscreen');
  (board||document.body).append(tip);
  observer=new MutationObserver(()=>{if(!active?.isConnected||!active.closest(scope))restore();});
  observer.observe(document.body,{childList:true,subtree:true});
  const rect=button.getBoundingClientRect(),video=!!button.closest('.pp149-panel');
  // Reserve the entire video control column: wrap inside the space to
  // its left rather than switching sides or covering an adjacent icon.
  if(video&&rect.left>=56)tip.style.maxWidth=Math.min(220,rect.left-16)+'px';
  const position=classroomTooltipPosition(rect,tip.offsetWidth,tip.offsetHeight,innerWidth,innerHeight,video);
  tip.dataset.side=position.side;
  tip.style.left=position.left+'px';tip.style.top=position.top+'px';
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
