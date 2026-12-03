// Formatting commands on contenteditable=false inline chips can cause Chromium to
// duplicate or drop neighboring text. Build ordinary whole-exercise lists
// from DOM nodes, and refuse any native list operation that changes content.
const atomic='[data-choice],[data-gap],[data-answer-field],[data-mec-image],[contenteditable="false"]';
const inProgress=new WeakSet<HTMLElement>();
export const formattingInProgress=(root:HTMLElement|null)=>!!root&&inProgress.has(root);
const inlineTags=new Set(['SPAN','B','STRONG','I','EM','U','S','STRIKE','A','FONT']);
type Line=Node[];

function splitInline(nodes:readonly Node[]):Line[]|null{
 const lines:Line[]=[[]];
 for(const node of nodes){
  let parts:Line[];
  if(node.nodeType===Node.TEXT_NODE){
   parts=(node.textContent||'').split(/\r\n?|\n/).map(text=>text?[document.createTextNode(text)]:[]);
  }else if(node instanceof HTMLElement&&node.matches(atomic)){
   parts=[[node.cloneNode(true)]];
  }else if(node instanceof HTMLElement&&node.tagName==='BR'){
   parts=[[],[]];
  }else if(node instanceof HTMLElement&&inlineTags.has(node.tagName)){
   const inner=splitInline(Array.from(node.childNodes));
   if(!inner)return null;
   parts=inner.map(children=>{if(!children.length)return [];const clone=node.cloneNode(false);for(const child of children)clone.appendChild(child);return [clone];});
  }else return null;
  lines[lines.length-1].push(...parts[0]);
  lines.push(...parts.slice(1));
 }
 return lines;
}
function simpleLines(root:HTMLElement):{lines:Line[];listTag:string|null}|null{
 const children=Array.from(root.childNodes);
 if(children.length===1&&children[0] instanceof HTMLElement&&['OL','UL'].includes(children[0].tagName)){
  const list=children[0];
  if(list.attributes.length)return null;
  const lines:Line[]=[];
  for(const item of Array.from(list.childNodes)){
   if(!(item instanceof HTMLElement)||item.tagName!=='LI'||item.attributes.length)return null;
   const parts=item.childNodes.length===1&&item.firstChild instanceof HTMLElement&&item.firstChild.tagName==='BR'?[[]]:splitInline(Array.from(item.childNodes));if(!parts)return null;
   lines.push(...parts);
  }
  return lines.length?{lines,listTag:list.tagName}:null;
 }
 const lines:Line[]=[];
 let run:Node[]=[];
 function flush(){if(!run.length)return true;const parts=splitInline(run);run=[];if(!parts)return false;lines.push(...parts);return true;}
 for(const node of children){
  if(node instanceof HTMLElement&&['DIV','P'].includes(node.tagName)){
   if(node.attributes.length||!flush())return null;
   const parts=node.childNodes.length===1&&node.firstChild instanceof HTMLElement&&node.firstChild.tagName==='BR'?[[]]:splitInline(Array.from(node.childNodes));if(!parts)return null;
   lines.push(...parts);
  }else run.push(node);
 }
 return flush()&&lines.length?{lines,listTag:null}:null;
}
function fingerprint(root:HTMLElement){
 const clone=root.cloneNode(true) as HTMLElement;
 const atoms=Array.from(clone.querySelectorAll<HTMLElement>(atomic)).map(el=>{const html=el.outerHTML;el.replaceWith(document.createTextNode('⟦protected:'+html+'⟧'));return html;});
 function read(node:Node):string{
  if(node.nodeType===Node.TEXT_NODE)return node.textContent||'';
  if(!(node instanceof HTMLElement))return '';
  if(node.tagName==='BR')return '\n';
  const text=Array.from(node.childNodes).map(read).join('');
  return ['P','DIV','LI','H2','H3','TD','TH','TR'].includes(node.tagName)?'\n'+text+'\n':text;
 }
 return JSON.stringify([read(clone).replace(/\s+/g,' ').trim(),atoms]);
}

export function formatEditorSafely(root:HTMLElement,command:string,value?:string):boolean{
 const sel=getSelection(),range=sel?.rangeCount?sel.getRangeAt(0):null;
 if(!sel||!range||!root.contains(range.startContainer)||!root.contains(range.endContainer))return false;
 const before=root.innerHTML,original=fingerprint(root);
 const whole=!range.collapsed&&range.cloneContents().textContent===root.textContent;
 const isList=command==='insertOrderedList'||command==='insertUnorderedList';
 const simple=whole&&isList?simpleLines(root):null;
 const path=(node:Node)=>{const indices:number[]=[];let n=node;while(n!==root&&n.parentNode){indices.unshift(Array.prototype.indexOf.call(n.parentNode.childNodes,n));n=n.parentNode;}return indices;};
 const startPath=path(range.startContainer),endPath=path(range.endContainer),startOffset=range.startOffset,endOffset=range.endOffset;
 const resolve=(indices:number[])=>indices.reduce<Node|undefined>((node,i)=>node?.childNodes[i],root);
 inProgress.add(root);
 let failed=false;
 try{if(simple){
  const tag=command==='insertOrderedList'?'OL':'UL';
  const unwrap=simple.listTag===tag;
  const wrapper=document.createElement(tag),fragment=document.createDocumentFragment();
  for(const line of simple.lines){
   const item=document.createElement(unwrap?'div':'li');
   item.append(...line);
   if(!item.childNodes.length)item.append(document.createElement('br'));
   (unwrap?fragment:wrapper).append(item);
  }
  root.replaceChildren(unwrap?fragment:wrapper);
 }else{
  // More complex/partial selections still use the native editor. Guard
  // against the known destructive browser behavior before committing.
  document.execCommand(command,false,value);
 }}catch{failed=true;}
 try{
 if(failed||fingerprint(root)!==original){
  if(root.innerHTML!==before)root.innerHTML=before;
  const restored=document.createRange();const start=resolve(startPath),end=resolve(endPath);
  try{if(!start||!end)throw Error('selection unavailable');restored.setStart(start,startOffset);restored.setEnd(end,endOffset);}catch{restored.selectNodeContents(root);restored.collapse(false);}
  sel.removeAllRanges();sel.addRange(restored);
  return false;
 }
 if(simple){const updated=document.createRange();updated.selectNodeContents(root);sel.removeAllRanges();sel.addRange(updated);}
 return true;
 }finally{inProgress.delete(root);}
}
