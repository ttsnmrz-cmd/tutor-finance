import {validCallout} from './textFormatting';

// A text selection can end at the last character of a list item without
// including its element boundary. Extracting that range clones the list into
// the callout but leaves an empty <ul><li></li></ul> (a visible extra marker).
// Expand only exact edges; never consume unselected text, line breaks or rows.
const edgeWrapper=/^(B|STRONG|I|EM|U|S|STRIKE|SPAN|A|FONT|CODE|SUP|SUB|P|DIV|H1|H2|H3|BLOCKQUOTE|LI|UL|OL)$/;
function includeCompleteEdges(range:Range,common:Node){
 for(const start of [true,false]){
  let node=start?range.startContainer:range.endContainer;
  let offset=start?range.startOffset:range.endOffset;
  while(node!==common&&node.parentNode){
   if(start?offset!==0:offset!==(node.nodeType===Node.TEXT_NODE?(node as Text).length:node.childNodes.length))break;
   if(node.nodeType!==Node.TEXT_NODE&&(!(node instanceof HTMLElement)||!edgeWrapper.test(node.tagName)||node.matches('[contenteditable="false"],[data-choice],[data-gap],[data-answer-field],[data-mec-image]')))break;
   if(start)range.setStartBefore(node);else range.setEndAfter(node);
   node=start?range.startContainer:range.endContainer;
   offset=start?range.startOffset:range.endOffset;
  }
 }
}
function listStart(list:HTMLOListElement){return list.hasAttribute('start')?list.start:1;}
function setListStart(list:HTMLElement,start:number){if(list.tagName==='OL'&&(list.hasAttribute('start')||start!==1))list.setAttribute('start',String(start));}
// Preserve continuation numbers when an exact selection consumes leading
// items of a numbered list which also contains unselected items.
function rememberOrderedHead(range:Range,common:Node){
 const list=range.startContainer;
 if(!(list instanceof HTMLOListElement)||list.contains(range.endContainer))return;
 const skipped=Array.from(list.childNodes).slice(0,range.startOffset).filter(n=>n instanceof HTMLElement&&n.tagName==='LI').length;
 if(!skipped)return;
 let depth=0;for(let parent:Node|null=list.parentNode;parent&&parent!==common;parent=parent.parentNode)depth++;
 return {depth,start:listStart(list)+skipped};
}
function rememberOrderedTail(range:Range){
 const list=range.endContainer;
 if(!(list instanceof HTMLOListElement)||list.contains(range.startContainer))return;
 const items=Array.from(list.children),following=Array.from(list.childNodes).slice(range.endOffset).find(n=>n instanceof HTMLElement&&n.tagName==='LI');
 const index=following instanceof Element?items.indexOf(following):-1;
 if(index>0)return {list,following,start:listStart(list)+index};
}


// All full exercise text editors share this operation. Work on the saved range,
// not toolbar focus; do not partially extract interactive chips or table cells.
export function editTextCallout(root:HTMLElement,selected:Range|undefined,selection:Selection|null,value:string|undefined){
 if(!selected||!selection||!root.contains(selected.startContainer)||!root.contains(selected.endContainer))return false;
 const element=(n:Node)=>n instanceof Element?n:n.parentElement;
 const existing=element(selected.startContainer)?.closest<HTMLElement>('[data-callout]');
 if(value==='remove'){
  const boxes=Array.from(root.querySelectorAll<HTMLElement>('[data-callout]')).filter(box=>selected.collapsed?box===existing:selected.intersectsNode(box));
  for(const box of boxes)box.removeAttribute('data-callout');
  return boxes.length>0;
 }
 if(!validCallout(value))return false;
 if(existing&&root.contains(existing)&&existing.contains(selected.endContainer)){existing.dataset.callout=value;return true;}
 if(selected.collapsed||element(selected.startContainer)?.closest('td,th')!==element(selected.endContainer)?.closest('td,th'))return false;
 for(const node of root.querySelectorAll('[data-choice],[data-gap],[data-answer-field],[data-mec-image],[contenteditable="false"]')){
  if(!selected.intersectsNode(node))continue;
  if(node.contains(selected.startContainer)||node.contains(selected.endContainer))return false;
 }
 const common=selected.commonAncestorContainer;
 const exact=selected.cloneRange();includeCompleteEdges(exact,common);
 // Wrapping a whole list must include its outer element, not insert a DIV
 // as an invalid direct child of UL/OL. Partial selections within one list
 // retain the established behavior unless they consist of whole list rows.
 if(common instanceof HTMLElement&&['UL','OL'].includes(common.tagName)){
  if(exact.startContainer===common&&exact.endContainer===common&&exact.startOffset===0&&exact.endOffset===common.childNodes.length){
   exact.selectNode(common);
  }else if(exact.startContainer===common&&exact.endContainer===common&&Array.from(common.childNodes).every(n=>n instanceof HTMLElement?n.tagName==='LI':n.nodeType===Node.TEXT_NODE&&!n.textContent?.trim())){
   const children=Array.from(common.childNodes),first=exact.startOffset,last=exact.endOffset;
   const count=(nodes:Node[])=>nodes.filter(n=>n instanceof HTMLElement&&n.tagName==='LI').length;
   const before=children.slice(0,first),middle=children.slice(first,last),after=children.slice(last);
   if(count(middle)>0){
    const begin=common instanceof HTMLOListElement?listStart(common):1;
    const chosen=common.cloneNode(false) as HTMLElement;setListStart(chosen,begin+count(before));chosen.append(...middle);
    chosen.querySelectorAll('[data-callout]').forEach(n=>n.removeAttribute('data-callout'));
    const box=document.createElement('div');box.dataset.callout=value;box.append(chosen);
    const tail=common.cloneNode(false) as HTMLElement;setListStart(tail,begin+count(before)+count(middle));tail.append(...after);
    if(count(before))common.after(box);else common.replaceWith(box);
    if(count(after))box.after(tail);
    const restored=document.createRange();restored.selectNodeContents(box);selection.removeAllRanges();selection.addRange(restored);return true;
   }
  }else{
   exact.setStart(selected.startContainer,selected.startOffset);exact.setEnd(selected.endContainer,selected.endOffset);
  }
 }
 const head=rememberOrderedHead(exact,common),tail=rememberOrderedTail(exact);
 const fragment=exact.extractContents();
 if(head){
  let first=fragment.firstElementChild;for(let i=0;i<head.depth&&first;i++)first=first.firstElementChild;
  if(first instanceof HTMLOListElement)setListStart(first,head.start);
 }
 if(tail&&root.contains(tail.list)&&tail.list.firstElementChild===tail.following)setListStart(tail.list,tail.start);
 fragment.querySelectorAll('[data-callout]').forEach(n=>n.removeAttribute('data-callout'));
 const box=document.createElement('div');box.dataset.callout=value;box.append(fragment);exact.insertNode(box);
 const restored=document.createRange();restored.selectNodeContents(box);selection.removeAllRanges();selection.addRange(restored);return true;
}
