// Use actual selected text endpoints, not browser element boundaries which
// can include empty preceding paragraphs when a selection starts on a new line.
export function toggleTextSpoiler(root:HTMLElement,selected:Range,selection:Selection):boolean{
 if(selected.collapsed||!root.contains(selected.commonAncestorContainer))return false;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 const parts:{node:Text;start:number;end:number;existing:HTMLElement|null}[]=[];
 for(let n=walker.nextNode();n;n=walker.nextNode()){
  const node=n as Text;
  if(!node.length||!selected.intersectsNode(node)||node.parentElement?.closest('[contenteditable="false"],[data-answer-field],[data-mec-image],[data-gap]'))continue;
  const start=node===selected.startContainer?selected.startOffset:0,end=node===selected.endContainer?selected.endOffset:node.length;
  if(end>start)parts.push({node,start,end,existing:node.parentElement?.closest<HTMLElement>('[data-spoiler="true"]')??null});
 }
 if(!parts.some(p=>p.node.data.slice(p.start,p.end).trim()))return false;
 // Selecting inside a single existing spoiler toggles the entire spoiler off.
 const existing=parts[0].existing;
 if(existing&&parts.every(p=>p.existing===existing)&&root.contains(existing)){
  const first=existing.firstChild,last=existing.lastChild;
  existing.replaceWith(...Array.from(existing.childNodes));
  if(first&&last){const restored=document.createRange();restored.setStartBefore(first);restored.setEndAfter(last);selection.removeAllRanges();selection.addRange(restored);}
  return true;
 }
 // Combine inline fragments, but never nest paragraph/table/list elements,
 // line breaks, existing spoilers or atomic answer/image markers in a spoiler.
 const boundary='p,div,li,ul,ol,h1,h2,h3,table,thead,tbody,tr,td,th,br,[data-spoiler],[data-answer-field],[data-mec-image],[data-gap],[contenteditable="false"]';
 const groups:Range[]=[];
 let active:Range|null=null;
 for(const p of parts){
  if(p.existing){active=null;continue;}
  const piece=document.createRange();piece.setStart(p.node,p.start);piece.setEnd(p.node,p.end);
  if(active){
   const combined=active.cloneRange();combined.setEnd(p.node,p.end);
   if(!combined.cloneContents().querySelector(boundary)){active.setEnd(p.node,p.end);continue;}
  }
  active=piece;groups.push(piece);
 }
 const wrapped:HTMLElement[]=[];
 // Reverse order keeps earlier range boundaries intact.
 for(const group of groups.reverse()){
  if(!group.toString().trim())continue;
  // Include fully selected inline formatting at the edges instead of leaving
  // an empty bold/span wrapper behind when extraction crosses inline siblings.
  const common=group.commonAncestorContainer;
  const inline=/^(B|STRONG|I|EM|U|S|STRIKE|SPAN|A|FONT)$/;
  let start=group.startContainer,end=group.endContainer;
  if(start.nodeType===Node.TEXT_NODE&&group.startOffset===0){
   while(start.parentElement&&start.parentElement!==common&&inline.test(start.parentElement.tagName)&&start===start.parentElement.firstChild)start=start.parentElement;
   if(start!==group.startContainer)group.setStartBefore(start);
  }
  if(end.nodeType===Node.TEXT_NODE&&group.endOffset===(end as Text).length){
   while(end.parentElement&&end.parentElement!==common&&inline.test(end.parentElement.tagName)&&end===end.parentElement.lastChild)end=end.parentElement;
   if(end!==group.endContainer)group.setEndAfter(end);
  }
  const span=document.createElement('span');span.dataset.spoiler='true';
  span.append(group.extractContents());group.insertNode(span);wrapped.unshift(span);
 }
 if(!wrapped.length)return false;
 const restored=document.createRange();restored.setStartBefore(wrapped[0]);restored.setEndAfter(wrapped[wrapped.length-1]);
 selection.removeAllRanges();selection.addRange(restored);
 return true;
}
