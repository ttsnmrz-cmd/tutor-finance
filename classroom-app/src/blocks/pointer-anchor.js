// Semantic anchors are scoped to a shared exercise, not the responsive page.
// Never guess a position on a different element when a semantic anchor is missing.
const excluded='.mb-preview-teacher-note,.mb-teacher-hint,.mb-teacher-hint-tooltip,.mb-teacher-answer-hint,.mb-image-label-teacher-zone,[aria-hidden="true"],[hidden],script,style';
const nonButtonControls='[data-match-side][data-match-id],input,textarea,select,img,video,canvas';
const controls=nonButtonControls+',button';
const bounded=n=>Number.isFinite(n)&&n>=-0.1&&n<=1.1;
const visible=el=>!!el?.getClientRects().length&&!el.closest(excluded);
const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
const list=(root,sel)=>[...root.querySelectorAll(sel)].filter(visible);
function controlKey(el){
 if(el.hasAttribute('data-match-id'))return ['matching',el.getAttribute('data-match-side'),el.getAttribute('data-match-id')].join(':');
 if(/^(IMG|VIDEO|CANVAS)$/.test(el.tagName))return el.tagName+':'+norm(el.getAttribute('alt')||el.getAttribute('aria-label'));
 return el.tagName+':'+norm(el.getAttribute('aria-label')||el.getAttribute('name')||el.getAttribute('placeholder')||el.textContent).slice(0,250);
}
function collectText(root,skip){
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(n){return n.nodeValue&&visible(n.parentElement)&&!n.parentElement.closest(skip)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;}});
 const result=[];let node;while(node=walker.nextNode())result.push(node);return result;
}
export function textNodes(root){return collectText(root,controls);}

// Inline options are shared lesson text (same shuffle seed for both roles).
// Never count entered answers, teacher hints, or unrelated control labels.
const markSkip=nonButtonControls+',button:not(.mb-inline-answer-option),[contenteditable="true"],[role="textbox"]';
export function lessonMarkNodes(block){return collectText(block,markSkip);}
export const maxLessonMarkLength=600;
export function captureLessonMark(root,range){
 if(!root||!range||range.collapsed)return null;
 const common=range.commonAncestorContainer;
 const block=(common.nodeType===3?common.parentElement:common)?.closest?.('[data-preview-element]');
 if(!block||!root.contains(block)||block.closest('[data-preview-reserve="true"]'))return null;
 // A browser may place an endpoint on <li> or <span> beside an answer.
 // Intersect shared text nodes instead of interpreting child indices as characters.
 let offset=0,start=null,end=0,hasText=false;
 for(const node of lessonMarkNodes(block)){
  if(range.intersectsNode(node)){
   const from=node===range.startContainer?range.startOffset:0;
   const to=node===range.endContainer?range.endOffset:node.length;
   if(to>from){
    start??=offset+from;
    end=offset+to;
    if(end-start>maxLessonMarkLength)return null;
    hasText||=!!node.data.slice(from,to).trim();
   }
  }
  offset+=node.length;
 }
 return hasText?{blockId:block.getAttribute('data-preview-element'),start,end}:null;
}
function relative(x,y,r){return [(x-r.left)/Math.max(r.width,1),(y-r.top)/Math.max(r.height,1)];}
function charRect(node,offset){
 if(!node||node.nodeType!==3||!node.length)return null;
 const n=Math.max(0,Math.min(node.length-1,offset));const range=document.createRange();range.setStart(node,n);range.setEnd(node,n+1);
 const r=range.getBoundingClientRect();return r.width&&r.height?r:null;
}
function charAt(x,y){
 if(document.caretPositionFromPoint){const caret=document.caretPositionFromPoint(x,y);if(caret)return [caret.offsetNode,caret.offset];}
 if(document.caretRangeFromPoint){const range=document.caretRangeFromPoint(x,y);if(range)return [range.startContainer,range.startOffset];}
 return [];
}
export function capturePointerAnchor(root,x,y){
 const target=document.elementFromPoint(x,y);if(!root||!target||!root.contains(target))return null;
 const block=target.closest('[data-preview-element]');if(!block||!root.contains(block))return null;
 const blockId=block.getAttribute('data-preview-element');
 // Image overlays differ between teacher and student. Use the shared image
 // rectangle even when a teacher-only answer label covers the image.
 const stage=target.closest('.mb-image-label-stage'),image=stage?.querySelector('img');
 if(image&&visible(image)){
  const r=image.getBoundingClientRect();
  if(r.width&&r.height&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom){
   const key=controlKey(image),matches=list(block,controls).filter(el=>controlKey(el)===key),index=matches.indexOf(image);
   if(index>=0)return {v:2,blockId,kind:'control',key,index,count:matches.length,uv:relative(x,y,r)};
  }
 }
 if(target.closest(excluded))return null;
 const control=target.closest(controls);
 if(control&&block.contains(control)){
  const key=controlKey(control),matches=list(block,controls).filter(el=>controlKey(el)===key),index=matches.indexOf(control);
  if(index>=0)return {v:2,blockId,kind:'control',key,index,count:matches.length,uv:relative(x,y,control.getBoundingClientRect())};
 }
 const [node,offset]=charAt(x,y);
 if(node?.nodeType===3&&block.contains(node)&&!node.parentElement.closest(excluded)){
  const nodes=textNodes(block),index=nodes.indexOf(node);
  if(index>=0){
   // A caret is an insertion boundary, not the glyph under the pointer.
   // Choose the closest character rectangle on either side of that boundary.
   const candidates=[offset-1,offset].filter(i=>i>=0&&i<node.length).map(i=>({i,r:charRect(node,i)})).filter(c=>c.r);
   const distance=r=>Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom));
   candidates.sort((a,b)=>distance(a.r)-distance(b.r)||Math.abs(x-(a.r.left+a.r.right)/2)-Math.abs(x-(b.r.left+b.r.right)/2));
   const glyph=candidates[0];
   const text=nodes.map(n=>n.nodeValue).join(''),absolute=nodes.slice(0,index).reduce((sum,n)=>sum+n.length,0)+(glyph?.i??Math.min(node.length-1,offset));
   const from=Math.max(0,absolute-24),quote=text.slice(from,absolute+25),within=absolute-from;
   const r=glyph?.r;
   if(r&&quote.trim()&&x>=r.left-10&&x<=r.right+10&&y>=r.top-8&&y<=r.bottom+8){
    const occurrence=text.indexOf(quote);
    if(occurrence===from&&text.indexOf(quote,from+1)===-1)return {v:2,blockId,kind:'text',quote,within,uv:relative(x,y,r).map(n=>Math.max(0,Math.min(1,n)))};
   }
  }
 }
 // Structural elements with identical text and occurrence are safe across wrapping.
 const el=target.closest('p,li,h1,h2,h3,h4,td,th,label,blockquote');
 if(el&&block.contains(el)){
  const key=norm(el.textContent).slice(0,500);if(key){
   const matches=list(block,el.tagName.toLowerCase()).filter(n=>norm(n.textContent).slice(0,500)===key);
   if(matches.length===1)return {v:2,blockId,kind:'element',tag:el.tagName.toLowerCase(),key,index:0,count:1,uv:relative(x,y,el.getBoundingClientRect())};
  }
 }
 return null;
}
export function resolvePointerAnchor(root,a){
 if(!root||a?.v!==2||typeof a.blockId!=='string'||!Array.isArray(a.uv)||a.uv.length!==2||!a.uv.every(bounded))return null;
 const block=[...root.querySelectorAll('[data-preview-element]')].find(el=>el.getAttribute('data-preview-element')===a.blockId);if(!block)return null;
 let r;
 if(a.kind==='control'||a.kind==='element'){
  const selector=a.kind==='control'?controls:a.tag;
  if(a.kind==='element'&&!['p','li','h1','h2','h3','h4','td','th','label','blockquote'].includes(selector))return null;
  if(typeof a.key!=='string'||!Number.isInteger(a.index)||a.index<0)return null;
  const matches=list(block,selector).filter(el=>a.kind==='control'?controlKey(el)===a.key:norm(el.textContent).slice(0,500)===a.key);
  if(matches.length!==a.count||!matches[a.index])return null;r=matches[a.index].getBoundingClientRect();
 }else if(a.kind==='text'){
  if(typeof a.quote!=='string'||!a.quote.trim()||a.quote.length>49||!Number.isInteger(a.within)||a.within<0||a.within>=a.quote.length)return null;
  const nodes=textNodes(block),text=nodes.map(n=>n.nodeValue).join(''),start=text.indexOf(a.quote);
  if(start<0||text.indexOf(a.quote,start+1)!==-1)return null;
  let index=start+a.within;for(const n of nodes){if(index<n.length){r=charRect(n,index);break;}index-=n.length;}
 }
 if(!r?.width||!r.height)return null;
 const x=r.left+a.uv[0]*r.width,y=r.top+a.uv[1]*r.height,outer=root.getBoundingClientRect();
 if(x<Math.max(0,outer.left)||x>Math.min(innerWidth,outer.right)||y<Math.max(0,outer.top)||y>Math.min(innerHeight,outer.bottom))return null;
 return [x,y];
}

// A stroke keeps a stable shared element rectangle, rather than a teacher/student DOM child path.
export function captureStrokeAnchor(root,x,y,surface=false){
 const target=document.elementFromPoint(x,y);
 if(!root||!target||!root.contains(target)||target.closest('.mb-preview-footer'))return null;
 const body=target.closest('.mb-student-body');
 const block=target.closest('[data-preview-element]');
 const stage=target.closest('.mb-image-label-stage'),image=stage?.querySelector('img');
 if(block&&root.contains(block)&&image&&visible(image)){
  const r=image.getBoundingClientRect();
  if(r.width&&r.height&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom){
   const key=controlKey(image),matches=list(block,controls).filter(el=>controlKey(el)===key),index=matches.indexOf(image);
   if(index>=0)return {blockId:block.getAttribute('data-preview-element'),kind:'control',key,index,count:matches.length};
  }
 }
 if(target.closest(excluded))return null;
 // Freehand strokes use a stable drawing surface, rather than a tiny
 // text/control rectangle. Blank space belongs to the same visible step.
 if(body&&root.contains(body)&&(surface||!block)){
  const blockIds=[...body.querySelectorAll('[data-preview-element]')].map(el=>el.getAttribute('data-preview-element'));
  if(blockIds.length)return {blockId:blockIds[0],blockIds,kind:'body'};
 }
 if(!block||!root.contains(block))return null;
 const blockId=block.getAttribute('data-preview-element');
 if(surface)return {blockId,kind:'block'};
 const control=target.closest(controls);
 if(control&&block.contains(control)){
  const key=controlKey(control),matches=list(block,controls).filter(el=>controlKey(el)===key),index=matches.indexOf(control);
  if(index>=0)return {blockId,kind:'control',key,index,count:matches.length};
 }
 const el=target.closest('p,li,h1,h2,h3,h4,td,th,label,blockquote');
 if(el&&block.contains(el)){
  const tag=el.tagName.toLowerCase(),key=norm(el.textContent).slice(0,500);
  if(key&&list(block,tag).filter(n=>norm(n.textContent).slice(0,500)===key).length===1)return {blockId,kind:'element',tag,key,index:0,count:1};
 }
 return {blockId,kind:'block'};
}
export function resolveStrokeRect(root,a){
 if(!root||typeof a?.blockId!=='string')return null;
 const block=[...root.querySelectorAll('[data-preview-element]')].find(el=>el.getAttribute('data-preview-element')===a.blockId);if(!block)return null;
 if(a.kind==='body'){
  const body=block.closest('.mb-student-body');
  if(!body||!root.contains(body)||!Array.isArray(a.blockIds))return null;
  const ids=[...body.querySelectorAll('[data-preview-element]')].map(el=>el.getAttribute('data-preview-element'));
  if(ids.length!==a.blockIds.length||!ids.every((id,i)=>id===a.blockIds[i]))return null;
  return body.getBoundingClientRect();
 }
 if(a.kind==='block')return block.getBoundingClientRect();
 const selector=a.kind==='control'?controls:a.kind==='element'&&['p','li','h1','h2','h3','h4','td','th','label','blockquote'].includes(a.tag)?a.tag:null;
 if(!selector||typeof a.key!=='string'||!Number.isInteger(a.index)||a.index<0)return null;
 const matches=list(block,selector).filter(el=>a.kind==='control'?controlKey(el)===a.key:norm(el.textContent).slice(0,500)===a.key);
 if(matches.length!==a.count||!matches[a.index])return null;
 const rect=matches[a.index].getBoundingClientRect();return rect.width&&rect.height?rect:null;
}


// A temporary text mark is anchored to the shared text itself, not to the
// sender's pixel geometry. Reject private/interactive content and ambiguity.
function sharedTextBlock(root,node){
 const el=node?.nodeType===3?node.parentElement:node;
 const block=el?.closest?.('[data-preview-element]');
 return block&&root?.contains(block)&&!el.closest(excluded)&&!el.closest(controls)?block:null;
}
export function validTextHighlightAnchor(a){
 return !!a&&a.kind==='text-range'&&typeof a.blockId==='string'&&a.blockId.length<=200&&typeof a.quote==='string'&&!!a.quote.trim()&&a.quote.length<=600&&typeof a.prefix==='string'&&a.prefix.length<=32&&typeof a.suffix==='string'&&a.suffix.length<=32;
}
function findTextHighlight(text,a){
 const context=a.prefix+a.quote+a.suffix,at=text.indexOf(context);
 return at>=0&&text.indexOf(context,at+1)===-1?at+a.prefix.length:-1;
}
export function captureTextHighlight(root,range){
 if(!root||!range||range.collapsed)return null;
 const startNode=range.startContainer,endNode=range.endContainer;
 const block=sharedTextBlock(root,startNode);
 if(!block||block!==sharedTextBlock(root,endNode)||startNode.nodeType!==3||endNode.nodeType!==3)return null;
 // Do not turn a selection across an answer control or a teacher-only note
 // into a misleading mark on the surrounding words.
 if([...block.querySelectorAll(controls+','+excluded)].some(el=>el.getClientRects().length&&range.intersectsNode(el)))return null;
 const nodes=textNodes(block),startIndex=nodes.indexOf(startNode),endIndex=nodes.indexOf(endNode);
 if(startIndex<0||endIndex<startIndex)return null;
 const start=nodes.slice(0,startIndex).reduce((n,node)=>n+node.length,0)+range.startOffset;
 const end=nodes.slice(0,endIndex).reduce((n,node)=>n+node.length,0)+range.endOffset;
 const text=nodes.map(n=>n.nodeValue).join('');
 const a={kind:'text-range',blockId:block.getAttribute('data-preview-element'),quote:text.slice(start,end),prefix:text.slice(Math.max(0,start-32),start),suffix:text.slice(end,end+32)};
 return validTextHighlightAnchor(a)&&findTextHighlight(text,a)===start?a:null;
}
export function resolveTextHighlightRanges(root,a){
 if(!root||!validTextHighlightAnchor(a))return [];
 const block=[...root.querySelectorAll('[data-preview-element]')].find(el=>el.getAttribute('data-preview-element')===a.blockId);
 if(!block)return [];
 const nodes=textNodes(block),text=nodes.map(n=>n.nodeValue).join('');
 const start=findTextHighlight(text,a);if(start<0)return [];
 return rangesAtOffsets(nodes,start,start+a.quote.length);
}
export function rangesAtOffsets(nodes,start,end){
 const ranges=[];let offset=0;
 for(const node of nodes){
  const next=offset+node.length,from=Math.max(start,offset),to=Math.min(end,next);
  if(to>from){
   const range=document.createRange();range.setStart(node,from-offset);range.setEnd(node,to-offset);
   ranges.push(range);
  }
  offset=next;if(offset>=end)break;
 }
 return offset>=end?ranges:[];
}
export function resolveTextHighlightRects(root,a){return resolveTextHighlightRanges(root,a).flatMap(range=>[...range.getClientRects()].filter(r=>r.width>0&&r.height>0));}
