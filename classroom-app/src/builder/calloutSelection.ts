import {validCallout} from './textFormatting';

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
 const fragment=selected.extractContents();
 fragment.querySelectorAll('[data-callout]').forEach(n=>n.removeAttribute('data-callout'));
 const box=document.createElement('div');box.dataset.callout=value;box.append(fragment);selected.insertNode(box);
 const restored=document.createRange();restored.selectNodeContents(box);selection.removeAllRanges();selection.addRange(restored);return true;
}
