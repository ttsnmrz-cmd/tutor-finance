// Never descend into tables, list items, callouts or authored interactive content.
const protectedContent='table,ul,ol,img,video,audio,svg,hr,[data-mec-image],[data-gap],[data-choice],[data-answer-field],[data-callout],[contenteditable="false"]';
const blankWrapper=/^(P|DIV|SPAN|B|STRONG|I|EM|U|S|STRIKE|FONT|BR)$/;
const invisible=/^[\s\u200B\uFEFF]*$/;
function blank(node:Node):boolean{
 if(node.nodeType===Node.TEXT_NODE)return invisible.test(node.textContent||'');
 if(!(node instanceof HTMLElement)||!blankWrapper.test(node.tagName)||node.matches(protectedContent)||node.querySelector(protectedContent))return false;
 return Array.from(node.childNodes).every(blank);
}
/** Trim empty leading nodes only from a detached clipboard fragment, never from authored content. */
export function trimClipboardStart(root:HTMLElement){
 while(root.firstChild&&blank(root.firstChild))root.firstChild.remove();
}
/** Only the document tail is cleaned. Interior paragraphs and meaningful nodes stay intact. */
export function trimEditorTail(root:HTMLElement|null):boolean{
 if(!root)return false;
 let changed=false;
 function trim(parent:HTMLElement){
  while(parent.lastChild){
   const node=parent.lastChild;
   if(blank(node)){node.remove();changed=true;continue;}
   if(node.nodeType===Node.TEXT_NODE){
    const value=node.textContent||'';
    const next=value.replace(/(?:[ \t\u00a0]*[\r\n])+[\s\u200B\uFEFF]*$/,'');
    if(next!==value){node.textContent=next;changed=true;}
   }else if(node instanceof HTMLElement&&/^(P|DIV)$/.test(node.tagName)&&!node.matches(protectedContent)){
    trim(node);
   }
   break;
  }
 }
 trim(root);
 return changed;
}
