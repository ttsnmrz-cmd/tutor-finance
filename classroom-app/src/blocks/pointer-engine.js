import {capturePointerAnchor,resolvePointerAnchor,captureStrokeAnchor,resolveStrokeRect,captureTextHighlight,resolveTextHighlightRanges,validTextHighlightAnchor} from './pointer-anchor.js';
/* Extended from My_Evening_60min/pointer.js. Same DOM hooks, P shortcut,
   pointer/ripple behaviour and pointer capture. The source lesson is unchanged. */
const textHighlightName='pp-temporary-text';
export const supportsTextHighlight=()=>typeof globalThis.Highlight==='function'&&!!globalThis.CSS?.highlights;
export function mountPointer(options={}) {
 const controller=new AbortController(); const listen=(target,type,handler,opts={})=>target.addEventListener(type,handler,{...opts,signal:controller.signal});
 const toggle=document.getElementById(options.drawingOnly?'drawingToolsToggle':'pointerToggle'),tools=document.getElementById('pointerTools'),drawButton=document.getElementById('drawToggle'),clear=document.getElementById('clearMarks'),done=document.getElementById('pointerDone'),dot=document.getElementById('teacherPointer'),layer=document.getElementById('annotationLayer');
 let active=false,drawing=false,shape=null,activePointer=null,hideTimer,role='teacher',tool='pen',width=2,activity='hello',shapes=[],lastEmit=0;
 let lastPointerEmit=0,pointerTimer,heartbeat,localPointer=null,pointerVisible=false;
 const bidirectional=!!options.bidirectional,remoteShapes=new Map(),peers=new Map();
 let geometryFrame=0,highlightTimer;
 // CSS Custom Highlight paints the background before the glyphs; no SVG overlay or DOM mutation.
 const highlightStyle=bidirectional&&supportsTextHighlight()?document.createElement('style'):null;
 if(highlightStyle){highlightStyle.textContent='::highlight(pp-temporary-text){background-color:#efb923}html[data-theme="dark"] ::highlight(pp-temporary-text){background-color:#805000}';document.head.append(highlightStyle);}
 const clearTextHighlight=()=>{if(highlightStyle)CSS.highlights.delete(textHighlightName);};
 const geometryObserver=typeof ResizeObserver==='function'?new ResizeObserver(()=>{render(shape);refreshPeers();}):null;
 const movingPointer=!options.drawingOnly&&options.movingPointer!==false;
 const canSend=()=>movingPointer&&(bidirectional||role==='teacher');
 const emit=(type,payload)=>window.dispatchEvent(new CustomEvent('classroom:annotation',{detail:{type,payload:{...payload,activity}}}));
 const undo=document.createElement('button');undo.textContent='Undo';undo.type='button';undo.onclick=()=>{shapes.pop();render();publish();};tools.insertBefore(undo,clear);
 const choice=document.createElement('select');choice.setAttribute('aria-label','Drawing tool');for(const [v,t] of [['pen','Pen'],['highlighter','Highlighter'],['underline','Underline'],['ellipse','Circle / ellipse']]){const o=document.createElement('option');o.value=v;o.textContent=t;choice.append(o);}choice.onchange=()=>{tool=choice.value;if(!active)enable(true);setDrawing(true);};tools.insertBefore(choice,undo);
 if(!options.fixedWidth){const size=document.createElement('select');size.setAttribute('aria-label','Stroke width');for(const [v,t] of [[2,'Thin · 2 px'],[4,'Medium · 4 px'],[6,'Thick · 6 px']]){const o=document.createElement('option');o.value=v;o.textContent=t;size.append(o);}size.onchange=()=>width=Number(size.value);tools.insertBefore(size,undo);}
 function stopStroke(){shape=null;activePointer=null;}
 function setDrawing(value){drawing=value;drawButton.setAttribute('aria-pressed',String(drawing));layer.classList.toggle('drawing',drawing);stopStroke();render();}
 function enable(value){if(!value)hidePointer(canSend());active=value;toggle.setAttribute('aria-pressed',String(active));tools.hidden=!active;dot.hidden=true;if(!active)setDrawing(false);document.getElementById('pointerToolbar').classList.toggle('enabled',active);if(active)render(shape);}
 function pathFor(el){const result=[];const root=document.getElementById('activity');while(el&&el!==root){if(!el.parentElement)return [];result.unshift([...el.parentElement.children].indexOf(el));el=el.parentElement;}return result;}
 function anchorRect(anchor){let el=document.getElementById('activity');for(const i of anchor||[]){el=el?.children[i];}return (el||document.getElementById('activity')).getBoundingClientRect();}
 function shapeRect(s){return s.semantic?resolveStrokeRect(document.getElementById('activity'),s.semantic):anchorRect(s.anchor);}
 function point(e,r){return[(e.clientX-r.left)/Math.max(r.width,1),(e.clientY-r.top)/Math.max(r.height,1)];}
 function valid(s){if(s?.tool==='text-highlight')return bidirectional&&validTextHighlightAnchor(s.semantic)&&Number.isFinite(s.expiresAt)&&s.expiresAt>Date.now()&&s.expiresAt<=Date.now()+60000;return s&&['pen','highlighter','underline','ellipse'].includes(s.tool)&&[2,4,6].includes(s.width)&&Array.isArray(s.anchor)&&s.anchor.length<30&&s.anchor.every(n=>Number.isInteger(n)&&n>=0&&n<2000)&&Array.isArray(s.points)&&s.points.length<=5000&&s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<20));}
 function updateDrawingClip(root){
  const area=(root.querySelector('.mb-student-body')||root).getBoundingClientRect();
  const header=root.closest('[data-sticky-lesson-tools="true"]')?.querySelector('.mb-preview-top');
  const focusHandle=header?.querySelector('.mb-focus-toggle');
  const headerBottom=header?Math.max(header.getBoundingClientRect().bottom,focusHandle?.getBoundingClientRect().bottom||0):0;
  const scrollClip=root.closest('[data-lesson-inner-scroll="true"]')?root.getBoundingClientRect():root.closest('[data-student-live-compact]')?.querySelector('.mb-preview-workspace')?.getBoundingClientRect();
  const l=Math.max(0,area.left,scrollClip?.left??0),t=Math.min(innerHeight,Math.max(0,area.top,headerBottom,scrollClip?.top??0)),r=Math.max(l,Math.min(innerWidth,area.right,scrollClip?.right??innerWidth)),b=Math.max(t,Math.min(innerHeight,area.bottom,scrollClip?.bottom??innerHeight));
  const rect=tools.hidden?null:tools.getBoundingClientRect();
  const hl=rect?Math.max(l,rect.left-2):0,ht=rect?Math.max(t,rect.top-2):0,hr=rect?Math.min(r,rect.right+2):0,hb=rect?Math.min(b,rect.bottom+2):0;
  // The SVG is portaled above the whole app. Cut out the toolbar itself,
  // so its entire hit area remains interactive even over the exercise.
  if(hr>hl&&hb>ht)layer.style.clipPath=`polygon(evenodd, ${l}px ${t}px,${r}px ${t}px,${r}px ${b}px,${l}px ${b}px,${l}px ${t}px,${hl}px ${ht}px,${hr}px ${ht}px,${hr}px ${hb}px,${hl}px ${hb}px,${hl}px ${ht}px,${l}px ${t}px)`;
  else layer.style.clipPath=`inset(${t}px ${Math.max(0,innerWidth-r)}px ${Math.max(0,innerHeight-b)}px ${l}px)`;
 }
 function render(preview){clearTextHighlight();clearTimeout(highlightTimer);highlightTimer=undefined;shapes=shapes.filter(valid);for(const [sender,items] of remoteShapes)remoteShapes.set(sender,items.filter(valid));if(!document.getElementById('activity')){layer.replaceChildren();dot.hidden=true;return;}if(options.clip)updateDrawingClip(document.getElementById('activity'));layer.replaceChildren();let nextExpiry=Infinity;const highlightRanges=[];for(const s of [...shapes,...[...remoteShapes.values()].flat(),...(preview?[preview]:[])]){if(!valid(s))continue;if(s.tool==='text-highlight'){nextExpiry=Math.min(nextExpiry,s.expiresAt);if(highlightStyle)highlightRanges.push(...resolveTextHighlightRanges(document.getElementById('activity'),s.semantic));continue;}if(!s.points.length)continue;const r=shapeRect(s);if(!r?.width||!r.height)continue;const pts=s.points.map(([x,y])=>[r.left+x*r.width,r.top+y*r.height]);let node;if(s.tool==='ellipse'){node=document.createElementNS('http://www.w3.org/2000/svg','ellipse');const [a,b]=[pts[0],pts.at(-1)];node.setAttribute('cx',(a[0]+b[0])/2);node.setAttribute('cy',(a[1]+b[1])/2);node.setAttribute('rx',Math.abs(a[0]-b[0])/2);node.setAttribute('ry',Math.abs(a[1]-b[1])/2);}else{node=document.createElementNS('http://www.w3.org/2000/svg','path');const p=s.tool==='underline'?[pts[0],[pts.at(-1)[0],pts[0][1]]]:pts;node.setAttribute('d',p.map((v,i)=>(i?'L ':'M ')+v.join(' ')).join(' '));}node.setAttribute('fill','none');node.style.stroke=s.tool==='highlighter'?'#f6cf26':(shapes.includes(s)||s===preview?'#e64f88':'#2986ed');node.style.strokeWidth=s.tool==='highlighter'?14:s.width;node.style.opacity=s.tool==='highlighter'?.35:1;node.style.strokeLinecap='round';node.style.strokeLinejoin='round';layer.append(node);}if(highlightStyle&&highlightRanges.length)CSS.highlights.set(textHighlightName,new Highlight(...highlightRanges));if(Number.isFinite(nextExpiry))highlightTimer=setTimeout(()=>render(shape),Math.max(1,nextExpiry-Date.now()+1));}
 function publish(){emit('annotations',{shapes:shapes.filter(valid)});}
 // Each transient mark has its own expiry. Bound the number of active text marks without dropping ordinary drawings.
 function highlightRange(range){const root=document.getElementById('activity');if(role!=='teacher'||!highlightStyle||!root)return false;const semantic=captureTextHighlight(root,range);if(!semantic||!resolveTextHighlightRanges(root,semantic).length)return false;const mark={id:crypto.randomUUID(),tool:'text-highlight',width:2,anchor:[],semantic,points:[],expiresAt:Date.now()+12000};const current=shapes.filter(valid);const same=s=>s.tool==='text-highlight'&&s.semantic.blockId===semantic.blockId&&s.semantic.quote===semantic.quote&&s.semantic.prefix===semantic.prefix&&s.semantic.suffix===semantic.suffix;const remaining=current.filter(s=>!same(s));if(remaining.length>=300||remaining.filter(s=>s.tool==='text-highlight').length>=20)return false;shapes=[...remaining,mark];render(shape);publish();return true;}
 listen(window,'classroom:highlight-text',e=>{if(e.detail?.range)highlightRange(e.detail.range);});
 function clearMarks(){shapes=[];stopStroke();render();publish();}
 function hidePointer(send=false){
  clearTimeout(pointerTimer);clearInterval(heartbeat);pointerTimer=undefined;heartbeat=undefined;localPointer=null;
  if(send&&pointerVisible)emit('pointer',{visible:false});pointerVisible=false;dot.hidden=true;
 }
 function sendPointer(){
  pointerTimer=undefined;if(!localPointer||!active)return;
  lastPointerEmit=performance.now();const {x,y}=localPointer,root=document.getElementById('activity');if(!root)return hidePointer(true);
  const r=root.getBoundingClientRect();
  if(options.clip&&(x<r.left||x>r.right||y<r.top||y>r.bottom))return hidePointer(true);
  // The drawing overlay is a sibling of the activity. Hit-test the actual
  // content even when the overlay is intercepting pen events.
  let anchor=null;
  if(options.clip){const previous=layer.style.pointerEvents;try{layer.style.pointerEvents='none';anchor=capturePointerAnchor(root,x,y);}finally{layer.style.pointerEvents=previous;}}
  if(options.clip&&!anchor){if(pointerVisible)emit('pointer',{visible:false});pointerVisible=false;return;}
  pointerVisible=true;emit('pointer',{point:point({clientX:x,clientY:y},r),anchor,visible:true});
 }
 function schedulePointer(x,y){
  localPointer={x,y};const delay=Math.max(0,40-(performance.now()-lastPointerEmit));
  if(pointerTimer===undefined){if(delay===0)sendPointer();else pointerTimer=setTimeout(sendPointer,delay);}
  if(heartbeat===undefined)heartbeat=setInterval(()=>{if(localPointer&&active&&pointerTimer===undefined)sendPointer();},650);
 }
 function hidePeer(sender){const peer=peers.get(sender);if(!peer)return;cancelAnimationFrame(peer.frame);clearTimeout(peer.timer);if(bidirectional)peer.dot.remove();else peer.dot.hidden=true;peers.delete(sender);}
 function hideRemote(){for(const sender of [...peers.keys()])hidePeer(sender);}
 function animatePeer(sender,now){
  const peer=peers.get(sender);if(!peer)return;peer.frame=0;
  // A packet already resolved its semantic anchor. Interpolate cached pixels,
  // not a DOM traversal / text-range lookup on every animation frame.
  if(!peer.target){peer.dot.hidden=true;peer.drawn=null;return;}
  const elapsed=Math.max(1,Math.min(50,now-peer.time));peer.time=now;
  const alpha=1-Math.exp(-elapsed/45);
  if(!peer.drawn)peer.drawn=[...peer.target];
  else peer.drawn=peer.drawn.map((n,i)=>n+(peer.target[i]-n)*alpha);
  if(Math.hypot(peer.drawn[0]-peer.target[0],peer.drawn[1]-peer.target[1])<.5)peer.drawn=[...peer.target];
  const activity=document.getElementById('activity'),clip=activity?.closest('[data-lesson-inner-scroll="true"]')?activity.getBoundingClientRect():null;
  peer.dot.hidden=!!(clip&&(peer.drawn[0]<clip.left||peer.drawn[0]>clip.right||peer.drawn[1]<clip.top||peer.drawn[1]>clip.bottom));
  peer.dot.style.left=peer.drawn[0]+'px';peer.dot.style.top=peer.drawn[1]+'px';
  if(peer.drawn[0]!==peer.target[0]||peer.drawn[1]!==peer.target[1])peer.frame=requestAnimationFrame(t=>animatePeer(sender,t));
 }
 function peerTarget(peer){
  const root=document.getElementById('activity');if(!root)return null;
  if(peer.anchor)return resolvePointerAnchor(root,peer.anchor);
  if(!peer.point)return null;const r=root.getBoundingClientRect();return [r.left+peer.point[0]*r.width,r.top+peer.point[1]*r.height];
 }
 function refreshPeers(){
  if(geometryFrame||!peers.size)return;
  geometryFrame=requestAnimationFrame(now=>{
   geometryFrame=0;
   for(const [sender,peer] of peers){
    if(peer.frame)cancelAnimationFrame(peer.frame);
    peer.frame=0;peer.target=peerTarget(peer);
    // Geometry changes (scroll, resize) are not remote mouse movement.
    // Move immediately with the local content instead of trailing it.
    peer.drawn=peer.target?[...peer.target]:null;peer.time=now;animatePeer(sender,now);
   }
  });
 }
 function receivePointer(p,sender){
  if(!bidirectional&&(role==='teacher'||active))return;
  const root=document.getElementById('activity');if(!root||!p.visible){hidePeer(sender);return;}
  let anchor=null,target=null;
  if(p.anchor?.v===2){anchor=p.anchor;target=resolvePointerAnchor(root,anchor);}
  else {if(!Array.isArray(p.point)||p.point.length!==2||!p.point.every(n=>Number.isFinite(n)&&n>=0&&n<=1)){hidePeer(sender);return;}const r=root.getBoundingClientRect();target=[r.left+p.point[0]*r.width,r.top+p.point[1]*r.height];}
  let peer=peers.get(sender);
  if(!peer){const marker=bidirectional?dot.cloneNode(false):dot;if(bidirectional){marker.removeAttribute('id');marker.classList.remove('pen');marker.classList.add('mb-remote-pointer-dot');marker.style.backgroundColor='#2986ed';marker.hidden=true;dot.after(marker);}peer={dot:marker,frame:0,timer:undefined,anchor:null,point:null,target:null,drawn:null,time:performance.now()};peers.set(sender,peer);}
  peer.anchor=anchor;peer.point=anchor?null:p.point;peer.target=target;clearTimeout(peer.timer);peer.timer=setTimeout(()=>hidePeer(sender),1600);if(!peer.frame){peer.time=performance.now();peer.frame=requestAnimationFrame(t=>animatePeer(sender,t));}
 }
 function move(e){const root=document.getElementById('activity');if(!root||!active||e.target.closest?.('#pointerToolbar')){if(active)hidePointer(true);return;}const r=root.getBoundingClientRect();if(options.clip&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom||!r.width||!r.height)){hidePointer(true);return;}dot.hidden=false;dot.style.left=e.clientX+'px';dot.style.top=e.clientY+'px';dot.classList.toggle('pen',drawing);if(canSend())schedulePointer(e.clientX,e.clientY);if(e.pointerType==='touch'){clearTimeout(hideTimer);hideTimer=setTimeout(()=>hidePointer(canSend()),1500);}}
 if(movingPointer){
 listen(document,'pointermove',move,{passive:true});
 listen(document,'pointerdown',e=>{move(e);if(!active||drawing||e.target.closest?.('#pointerToolbar'))return;const ripple=document.createElement('div');ripple.className='pointer-ripple';ripple.style.left=e.clientX+'px';ripple.style.top=e.clientY+'px';document.body.append(ripple);setTimeout(()=>ripple.remove(),900);},{passive:true});
 listen(document,'pointerleave',()=>hidePointer(canSend()));
 }
 listen(layer,'pointerdown',e=>{if(!drawing||e.button>0||!document.getElementById('activity'))return;e.preventDefault();const previous=layer.style.pointerEvents;let target,semantic;try{layer.style.pointerEvents='none';target=document.elementFromPoint(e.clientX,e.clientY)?.closest('p,h2,h3,strong,.activity-card');semantic=bidirectional?captureStrokeAnchor(document.getElementById('activity'),e.clientX,e.clientY,tool==='pen'||tool==='ellipse'):null;}finally{layer.style.pointerEvents=previous;}if(bidirectional&&!semantic)return;if(!target||!document.getElementById('activity').contains(target))target=document.getElementById('activity');const rect=semantic?resolveStrokeRect(document.getElementById('activity'),semantic):target.getBoundingClientRect();if(!rect?.width||!rect.height)return;layer.setPointerCapture(e.pointerId);activePointer=e.pointerId;shape={id:crypto.randomUUID(),tool,width,anchor:pathFor(target),semantic,points:[point(e,rect)]};render(shape);});
 listen(layer,'pointermove',e=>{if(!shape||e.pointerId!==activePointer||!document.getElementById('activity'))return;e.preventDefault();const rect=shapeRect(shape);if(!rect?.width||!rect.height)return;if(shape.points.length<5000)shape.points.push(point(e,rect));render(shape);if(Date.now()-lastEmit>120){lastEmit=Date.now();emit('annotations-preview',{shapes:[...shapes,shape]});}});
 function finish(){if(shape){if(shapes.length<300)shapes.push(shape);stopStroke();render();publish();}}
 listen(layer,'pointerup',finish);listen(layer,'pointercancel',finish);listen(layer,'lostpointercapture',finish);
 toggle.onclick=()=>{enable(!active);if(!active&&movingPointer)emit('pointer',{visible:false});};drawButton.onclick=()=>{if(!active)enable(true);setDrawing(!drawing);};clear.onclick=clearMarks;done.onclick=()=>{enable(false);if(movingPointer)emit('pointer',{visible:false});};
 listen(document,'keydown',e=>{const editing=e.target.closest?.('input,textarea,select,[contenteditable="true"]');if(e.key==='Escape'){enable(false);if(movingPointer)emit('pointer',{visible:false});}else if(movingPointer&&e.key.toLowerCase()==='p'&&!editing&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();enable(!active);}});
 listen(window,'scroll',()=>{render(shape);if(canSend())hidePointer(true);refreshPeers();},true);listen(window,'resize',()=>{render(shape);if(canSend())hidePointer(true);refreshPeers();});
 const api={setRole(value){role=value;document.getElementById('pointerToolbar').hidden=false;},setActivity(id,items=[]){hidePointer(canSend());hideRemote();remoteShapes.clear();activity=id;geometryObserver?.disconnect();const root=document.getElementById('activity');if(root)geometryObserver?.observe(root);const header=root?.closest('[data-sticky-lesson-tools="true"]')?.querySelector('.mb-preview-top');if(header)geometryObserver?.observe(header);geometryObserver?.observe(tools);shapes=items.filter(valid);stopStroke();render();},setShapes(items){shapes=Array.isArray(items)?items.filter(valid).slice(0,300):[];render();},setRemoteShapes(sender,items){if(!bidirectional)return;remoteShapes.set(sender,Array.isArray(items)?items.filter(s=>valid(s)&&s.semantic&&(role!=='teacher'||s.tool!=='text-highlight')).slice(0,300):[]);render(shape);},remotePointer(p,sender='remote'){if(movingPointer)receivePointer(p,sender);},isDrawing(){return drawing;},highlightRange};
 api.destroy=()=>{controller.abort();geometryObserver?.disconnect();if(geometryFrame)cancelAnimationFrame(geometryFrame);geometryFrame=0;hidePointer(false);hideRemote();clearTimeout(hideTimer);clearTimeout(highlightTimer);clearTextHighlight();highlightStyle?.remove();dot.hidden=true;layer.classList.remove('drawing');layer.replaceChildren();if(window.ClassroomPointer===api)delete window.ClassroomPointer;};window.ClassroomPointer=api;return api;
}




// Modern Classroom needs only semantic text ranges, never a drawing overlay or cursor.
export function mountTextMarker(){
 const underlineName='pp-temporary-underline';
 const marks=new Map();let activity='',role='teacher',timer,root=null;
 const style=supportsTextHighlight()?document.createElement('style'):null;
 if(style){style.textContent='::highlight(pp-temporary-text){background-color:#efb923}html[data-theme="dark"] ::highlight(pp-temporary-text){background-color:#805000}';style.textContent+='::highlight(pp-temporary-underline){text-decoration:underline solid currentColor 2px}';document.head.append(style);}
 const valid=mark=>typeof mark.id==='string'&&mark.id.length<=200&&validTextHighlightAnchor(mark.semantic)&&Number.isFinite(mark.expiresAt)&&mark.expiresAt>Date.now()&&mark.expiresAt<=Date.now()+60000;
 function clearPaint(){
  CSS.highlights.delete(textHighlightName);
  CSS.highlights.delete(underlineName);
 }
 function render(){
  clearTimeout(timer);
  if(!style)return;
  clearPaint();
  const colors=[],lines=[];
  let expiry=Infinity;
  for(const [id,mark] of marks){
   if(!valid(mark)){marks.delete(id);continue;}
   expiry=Math.min(expiry,mark.expiresAt);
   const target=mark.tool==='text-underline'?lines:colors;
   target.push(...resolveTextHighlightRanges(root,mark.semantic));
  }
  if(colors.length)CSS.highlights.set(textHighlightName,new Highlight(...colors));
  if(lines.length)CSS.highlights.set(underlineName,new Highlight(...lines));
  if(Number.isFinite(expiry))timer=setTimeout(render,Math.max(1,expiry-Date.now()+1));
 }
 const observer=typeof MutationObserver==='function'?new MutationObserver(render):null;
 function setActivity(id){activity=id;marks.clear();observer?.disconnect();root=document.getElementById('activity');if(root)observer?.observe(root,{childList:true,subtree:true,characterData:true});render();}
 function applyRange(range,action){
  if(role!=='teacher'||!style)return false;
  const semantic=captureTextHighlight(root,range);
  if(!semantic||!resolveTextHighlightRanges(root,semantic).length)return false;
  render();
  if(action==='erase'){
   // Remove only the most recent intersecting mark, even for overlapping ranges.
   for(const [id,mark] of [...marks].reverse()){
    const overlaps=resolveTextHighlightRanges(root,mark.semantic).some(part=>
     range.compareBoundaryPoints(Range.END_TO_START,part)<0 &&
     range.compareBoundaryPoints(Range.START_TO_END,part)>0);
    if(overlaps){marks.delete(id);render();return true;}
   }
   return false;
  }
  if(marks.size>=20)return false;
  const mark={id:crypto.randomUUID(),tool:action,width:2,anchor:[],semantic,points:[],expiresAt:Date.now()+12000};
  marks.set(mark.id,mark);
  render();
  if(action==='text-highlight'){
   window.dispatchEvent(new CustomEvent('classroom:annotation',{detail:{type:'annotations',payload:{activity,shapes:[mark],temporaryDelta:true}}}));
  }
  return true;
 }
 return {setRole(value){role=value;},setActivity,
  highlightRange:range=>applyRange(range,'text-highlight'),
  underlineRange:range=>applyRange(range,'text-underline'),
  eraseRange:range=>applyRange(range,'erase'),
  setRemoteShapes(sender,items){if(role!=='student'||!Array.isArray(items))return;render();for(const mark of items){if(mark?.tool==='text-highlight'&&valid(mark)&&marks.size<20)marks.set(mark.id,mark);}render();},destroy(){observer?.disconnect();marks.clear();clearTimeout(timer);if(style){clearPaint();style.remove();}}};
}
