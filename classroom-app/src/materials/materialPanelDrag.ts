// Whole-panel reordering. Mouse uses a movement threshold; touch uses a
// long press so an ordinary vertical swipe remains native page scrolling.
type Callbacks={root:()=>HTMLElement|null;start:(id:string)=>void;move:(x:number,y:number)=>void;finish:(x:number,y:number)=>void;cancel:()=>void};
type Gesture={row:HTMLElement;id:string;pointerId:number;kind:'pointer'|'touch';x:number;y:number;active:boolean};
const THRESHOLD=8,HOLD_MS=350;
type PanelOptions={selector:string;exclude:string;id:(row:HTMLElement)=>string;draggingAttribute:string};
const materialOptions:PanelOptions={
 selector:'[data-material-row][data-material-reorderable="true"]',
 exclude:'.ml-menu-wrap,.ul-popup,.ul-expander,input,select,textarea,a,[contenteditable=true]',
 id:row=>row.dataset.materialRow!,
 draggingAttribute:'data-material-dragging'
};
export function bindMaterialPanelDrag(cb:Callbacks){return bindPanelDrag(cb,materialOptions);}
export function bindPanelDrag(cb:Callbacks,options:PanelOptions){
 let gesture:Gesture|null=null,hold:number|undefined,ignoreClickUntil=0;
 const rowAt=(target:EventTarget|null)=>{
  if(!(target instanceof Element)||target.closest(options.exclude))return null;
  const row=target.closest<HTMLElement>(options.selector);
  return row&&cb.root()?.contains(row)&&!row.closest('[inert]')?row:null;
 };
 const clearHold=()=>{if(hold!==undefined){window.clearTimeout(hold);hold=undefined;}};
 function clear(notify=true){
  clearHold();const old=gesture;gesture=null;
  if(old?.active){old.row.removeAttribute(options.draggingAttribute);if(notify)cb.cancel();}
 }
 function activate(){
  const g=gesture;
  if(!g||g.active)return;
  if(!g.row.isConnected||!cb.root()?.contains(g.row)||!g.row.matches(options.selector)||!!g.row.closest('[inert]')){clear();return;}
  g.active=true;g.row.setAttribute(options.draggingAttribute,'true');cb.start(g.id);
 }
 function begin(row:HTMLElement,id:number,kind:Gesture['kind'],x:number,y:number){
  clear();gesture={row,id:options.id(row),pointerId:id,kind,x,y,active:false};
  if(kind==='touch')hold=window.setTimeout(activate,HOLD_MS);
 }
 function finish(x:number,y:number){
  const g=gesture;clearHold();gesture=null;
  if(!g?.active)return;
  g.row.removeAttribute(options.draggingAttribute);ignoreClickUntil=performance.now()+500;cb.finish(x,y);
 }
 const distance=(x:number,y:number,g:Gesture)=>Math.hypot(x-g.x,y-g.y);
 function pointerDown(e:PointerEvent){if(e.pointerType==='touch'||!e.isPrimary||e.button!==0)return;const row=rowAt(e.target);if(row)begin(row,e.pointerId,'pointer',e.clientX,e.clientY);}
 function pointerMove(e:PointerEvent){
  const g=gesture;if(!g||g.kind!=='pointer'||g.pointerId!==e.pointerId)return;
  if(!g.active&&distance(e.clientX,e.clientY,g)>=THRESHOLD)activate();
  if(gesture?.active){e.preventDefault();cb.move(e.clientX,e.clientY);}
 }
 function pointerUp(e:PointerEvent){const g=gesture;if(g?.kind==='pointer'&&g.pointerId===e.pointerId){if(g.active)e.preventDefault();finish(e.clientX,e.clientY);}}
 function pointerCancel(e:PointerEvent){if(gesture?.kind==='pointer'&&gesture.pointerId===e.pointerId)clear();}
 function touchStart(e:TouchEvent){if(e.touches.length!==1){clear();return;}const row=rowAt(e.target),t=e.changedTouches[0];if(row&&t)begin(row,t.identifier,'touch',t.clientX,t.clientY);}
 function touchMove(e:TouchEvent){
  const g=gesture;if(!g||g.kind!=='touch')return;
  if(e.touches.length!==1){clear();return;}
  const t=Array.from(e.touches).find(x=>x.identifier===g.pointerId);if(!t)return;
  if(!g.active){if(distance(t.clientX,t.clientY,g)>=THRESHOLD)clear();return;}
  if(e.cancelable)e.preventDefault();else{clear();return;}
  cb.move(t.clientX,t.clientY);
 }
 function touchEnd(e:TouchEvent){const g=gesture;if(!g||g.kind!=='touch')return;const t=Array.from(e.changedTouches).find(x=>x.identifier===g.pointerId);if(!t)return;if(g.active&&e.cancelable)e.preventDefault();finish(t.clientX,t.clientY);}
 function touchCancel(){if(gesture?.kind==='touch')clear();}
 function click(e:MouseEvent){if(e.detail!==0&&performance.now()<ignoreClickUntil&&e.target instanceof Node&&cb.root()?.contains(e.target)){ignoreClickUntil=0;e.preventDefault();e.stopImmediatePropagation();}}
 function contextMenu(e:MouseEvent){if(gesture?.kind==='touch'&&gesture.active&&e.target instanceof Node&&gesture.row.contains(e.target))e.preventDefault();}
 function dragStart(e:DragEvent){if(rowAt(e.target))e.preventDefault();}
 function keyDown(e:KeyboardEvent){if(e.key==='Escape')clear();}
 const blur=()=>clear();
 document.addEventListener('pointerdown',pointerDown,true);
 document.addEventListener('pointermove',pointerMove,true);
 document.addEventListener('pointerup',pointerUp,true);
 document.addEventListener('pointercancel',pointerCancel,true);
 document.addEventListener('touchstart',touchStart,{capture:true,passive:true});
 document.addEventListener('touchmove',touchMove,{capture:true,passive:false});
 document.addEventListener('touchend',touchEnd,{capture:true,passive:false});
 document.addEventListener('touchcancel',touchCancel,true);
 document.addEventListener('click',click,true);
 document.addEventListener('contextmenu',contextMenu,true);
 document.addEventListener('dragstart',dragStart,true);
 document.addEventListener('keydown',keyDown,true);
 window.addEventListener('blur',blur);
 return ()=>{
  clear(false);
  document.removeEventListener('pointerdown',pointerDown,true);document.removeEventListener('pointermove',pointerMove,true);
  document.removeEventListener('pointerup',pointerUp,true);document.removeEventListener('pointercancel',pointerCancel,true);
  document.removeEventListener('touchstart',touchStart,true);document.removeEventListener('touchmove',touchMove,true);
  document.removeEventListener('touchend',touchEnd,true);document.removeEventListener('touchcancel',touchCancel,true);
  document.removeEventListener('click',click,true);document.removeEventListener('contextmenu',contextMenu,true);
  document.removeEventListener('dragstart',dragStart,true);document.removeEventListener('keydown',keyDown,true);window.removeEventListener('blur',blur);
 };
}
