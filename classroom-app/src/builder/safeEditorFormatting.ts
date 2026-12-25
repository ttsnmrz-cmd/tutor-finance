// Formatting commands on contenteditable=false inline chips can cause Chromium to
// duplicate or drop neighboring text. Build ordinary whole-exercise lists
// from DOM nodes, and refuse any native list operation that changes content.
const atomic='[data-choice],[data-gap],[data-answer-field],[data-mec-image],[contenteditable="false"]';
const inProgress=new WeakSet<HTMLElement>();
export const formattingInProgress=(root:HTMLElement|null)=>!!root&&inProgress.has(root);
const inlineTags=new Set(['SPAN','B','STRONG','I','EM','U','S','STRIKE','A','FONT','CODE','SUP','SUB']);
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
type Row={nodes:Line;kind:'DIV'|'P'|'OL'|'UL'};
function simpleRows(root:HTMLElement):Row[]|null{
 const rows:Row[]=[];let run:Node[]=[];
 function append(nodes:Node[],kind:Row['kind']){
  const lines=nodes.length===1&&nodes[0] instanceof HTMLElement&&nodes[0].tagName==='BR'?[[]]:splitInline(nodes);
  if(!lines)return false;
  for(const nodes of lines)rows.push({nodes,kind});return true;
 }
 function flush(){if(!run.length)return true;const nodes=run;run=[];return append(nodes,'DIV');}
 for(const node of Array.from(root.childNodes)){
  if(node instanceof HTMLElement&&['DIV','P','OL','UL'].includes(node.tagName)){
   if(node.attributes.length||!flush())return null;
   if(node.tagName==='OL'||node.tagName==='UL'){
    for(const li of Array.from(node.childNodes)){
     if(li.nodeType===Node.TEXT_NODE&&!li.textContent?.trim())continue;
     if(!(li instanceof HTMLElement)||li.tagName!=='LI'||li.attributes.length||!append(Array.from(li.childNodes),node.tagName))return null;
    }
   }else if(!append(Array.from(node.childNodes),node.tagName as 'DIV'|'P'))return null;
  }else run.push(node);
 }
 return flush()&&rows.length?rows:null;
}
const textLength=(node:Node)=>(node.textContent||'').replace(/[\r\n]/g,'').length;
function selectionRows(root:HTMLElement,range:Range,rows:Row[]):[number,number]|null{
 if(!range.collapsed&&range.cloneContents().textContent===root.textContent)return [0,rows.length-1];
 const prefix=document.createRange();prefix.selectNodeContents(root);
 prefix.setEnd(range.startContainer,range.startOffset);
 const start=textLength(prefix.cloneContents());
 prefix.setEnd(range.endContainer,range.endOffset);
 const end=textLength(prefix.cloneContents());
 const ends:number[]=[];let total=0;
 for(const row of rows){total+=row.nodes.reduce((n,node)=>n+textLength(node),0);ends.push(total);}
 if(total!==textLength(root)||start>total||end>total)return null;
 // A selection ending at the start of the next row must not include that row.
 // A partially selected sentence is still one list item, as in ordinary editors.
 let first=ends.findIndex(n=>n>start);if(first<0)first=rows.length-1;
 if(range.collapsed)return [first,first];
 if(end<=start)return null;
 let last=ends.findIndex(n=>n>=end);if(last<0)last=rows.length-1;
 return last>=first?[first,last]:null;
}
function buildList(rows:Row[],first:number,last:number,tag:'OL'|'UL'){
 const unwrap=rows.slice(first,last+1).every(row=>row.kind===tag);
 const fragment=document.createDocumentFragment(),elements:HTMLElement[]=[];
 let list:HTMLElement|null=null;
 for(const [index,row] of rows.entries()){
  const kind=index>=first&&index<=last?(unwrap?'DIV':tag):row.kind;
  const listed=kind==='OL'||kind==='UL';
  const item=document.createElement(listed?'li':kind.toLowerCase());
  item.append(...row.nodes);
  if(!item.childNodes.length)item.append(document.createElement('br'));
  if(listed){if(!list||list.tagName!==kind){list=document.createElement(kind);fragment.append(list);}list.append(item);}
  else{list=null;fragment.append(item);}
  elements.push(item);
 }
 return {fragment,elements};
}
function fingerprint(root:HTMLElement){
 const clone=root.cloneNode(true) as HTMLElement;
 const atoms=Array.from(clone.querySelectorAll<HTMLElement>(atomic)).map(el=>{const html=el.outerHTML;el.replaceWith(document.createTextNode('⟦protected:'+html+'⟧'));return html;});
 function read(node:Node):string{
  if(node.nodeType===Node.TEXT_NODE)return node.textContent||'';
  if(!(node instanceof HTMLElement))return '';
  if(node.tagName==='BR')return '\n';
  const text=Array.from(node.childNodes).map(read).join('');
  return ['P','DIV','LI','H1','H2','H3','TD','TH','TR','BLOCKQUOTE','PRE'].includes(node.tagName)?'\n'+text+'\n':text;
 }
 return JSON.stringify([read(clone).replace(/\s+/g,' ').trim(),atoms]);
}

// Structural indentation: move existing DOM nodes, including protected chips.
type ListLevelCommand='indentList'|'outdentList';
const isList=(el:Element|null):el is HTMLElement=>!!el&&['UL','OL'].includes(el.tagName);
function listSelection(root:HTMLElement,range:Range){
 const closest=(n:Node)=>(n instanceof Element?n:n.parentElement)?.closest<HTMLLIElement>('li');
 const first=closest(range.startContainer),last=closest(range.endContainer);
 if(!first||!last||!root.contains(first)||first.parentElement!==last.parentElement||!isList(first.parentElement))return null;
 const list=first.parentElement;
 const siblings=Array.from(list.children);
 if(siblings.some(n=>n.tagName!=='LI'))return null;
 const start=siblings.indexOf(first),end=siblings.indexOf(last);
 if(start<0||end<start)return null;
 return {list,items:siblings.slice(start,end+1) as HTMLLIElement[],previous:siblings[start-1] as HTMLLIElement|undefined,following:siblings.slice(end+1) as HTMLLIElement[]};
}
function listLevelTarget(root:HTMLElement,range:Range,command:ListLevelCommand){
 const selected=listSelection(root,range);if(!selected)return null;
 const parent=selected.list.parentElement;
 if(command==='indentList'){
  if(!selected.previous)return null;
  let depth=0;for(let el:Element|null=selected.list;el&&el!==root;el=el.parentElement)if(isList(el))depth++;
  let descendants=0;for(const item of selected.items)for(const child of item.querySelectorAll('ul,ol')){
   let n=0;for(let el:Element|null=child;el&&el!==item;el=el.parentElement)if(isList(el))n++;
   descendants=Math.max(descendants,n);
  }
  if(depth+descendants>=8)return null;
 }else if(parent?.tagName!=='LI'||!isList(parent.parentElement)||!root.contains(parent.parentElement))return null;
 return selected;
}
export function canChangeListLevel(root:HTMLElement,command:ListLevelCommand){
 const sel=getSelection(),range=sel?.rangeCount?sel.getRangeAt(0):null;
 return !!range&&!!listLevelTarget(root,range,command);
}
function moveListLevel(root:HTMLElement,range:Range,command:ListLevelCommand){
 const target=listLevelTarget(root,range,command);if(!target)return false;
 const {list,items,previous,following}=target;
 if(command==='indentList'){
  const last=previous!.lastElementChild;
  const nested=isList(last)&&last.tagName===list.tagName&&previous!.lastChild===last?last:document.createElement(list.tagName.toLowerCase());
  if(!nested.parentElement)previous!.append(nested);
  nested.append(...items);
 }else{
  const parent=list.parentElement!;
  // Trailing siblings remain nested beneath the last promoted item so document order is unchanged.
  if(following.length){
   const tail=document.createElement(list.tagName.toLowerCase());
   tail.append(...following);items[items.length-1].append(tail);
  }
  let anchor:HTMLElement=parent;for(const item of items){anchor.after(item);anchor=item;}
  if(!list.children.length)list.remove();
 }
 return true;
}
export function handleListLevelKey(root:HTMLElement,event:{key:string;shiftKey:boolean;altKey:boolean;ctrlKey:boolean;metaKey:boolean;target:EventTarget|null;preventDefault:()=>void},commit:()=>void){
 if(event.key!=='Tab'||event.altKey||event.ctrlKey||event.metaKey||event.target!==root)return false;
 const command=event.shiftKey?'outdentList':'indentList';
 // At the outermost / first item, normal keyboard focus movement remains available.
 if(!canChangeListLevel(root,command))return false;
 event.preventDefault();
 if(formatEditorSafely(root,command))commit();
 return true;
}

// Native removeFormat clears browser styling, not our spoiler data attribute.
function clearSpoilerFormatting(root:HTMLElement,selection:Selection){
 if(!selection.rangeCount)return;
 const range=selection.getRangeAt(0).cloneRange();
 if(!root.contains(range.commonAncestorContainer))return;
 let split=false;
 for(const spoiler of Array.from(root.querySelectorAll<HTMLSpanElement>('span[data-spoiler="true"]')).reverse()){
  if(spoiler.closest(atomic))continue;
  // Empty wrappers can survive a cut and have no selectable text. Keep their
  // children (including line breaks) but remove the orphaned spoiler marker.
  if(!(spoiler.textContent||'').replace(/[\s\u200b\ufeff]/g,'')&&!spoiler.querySelector(atomic)){
   spoiler.removeAttribute('data-spoiler');continue;
  }
  if(range.collapsed||!range.intersectsNode(spoiler))continue;
  const startInside=spoiler.contains(range.startContainer),endInside=spoiler.contains(range.endContainer);
  if(!startInside&&!endInside){spoiler.removeAttribute('data-spoiler');continue;}
  const selected=document.createRange();selected.selectNodeContents(spoiler);
  if(startInside)selected.setStart(range.startContainer,range.startOffset);
  if(endInside)selected.setEnd(range.endContainer,range.endOffset);
  if(selected.collapsed||!selected.toString().length)continue;
  const before=selected.cloneRange();before.setEnd(selected.startContainer,selected.startOffset);before.setStart(spoiler,0);
  const after=selected.cloneRange();after.setStart(selected.endContainer,selected.endOffset);after.setEnd(spoiler,spoiler.childNodes.length);
  const hasContent=(part:Range)=>{
   const fragment=part.cloneContents();
   return !!fragment.textContent||!!fragment.querySelector('br,'+atomic);
  };
  const keepBefore=hasContent(before),keepAfter=hasContent(after);
  if(!keepBefore&&!keepAfter){spoiler.removeAttribute('data-spoiler');continue;}
  // A partial selection reveals only that text, not the rest of the answer.
  for(const [part,keep,position] of [[after,keepAfter,'after'],[before,keepBefore,'before']] as const){
   if(!keep)continue;
   const side=spoiler.cloneNode(false) as HTMLSpanElement;side.append(part.extractContents());
   if(position==='before')spoiler.before(side);else spoiler.after(side);
  }
  spoiler.removeAttribute('data-spoiler');
  if(startInside)range.setStart(spoiler,0);
  if(endInside)range.setEnd(spoiler,spoiler.childNodes.length);
  split=true;
 }
 if(split){selection.removeAllRanges();selection.addRange(range);}
}

export function formatEditorSafely(root:HTMLElement,command:string,value?:string):boolean{
 const sel=getSelection(),range=sel?.rangeCount?sel.getRangeAt(0):null;
 if(!sel||!range||!root.contains(range.startContainer)||!root.contains(range.endContainer))return false;
 const before=root.innerHTML,original=fingerprint(root);
 const isList=command==='insertOrderedList'||command==='insertUnorderedList';
 const rows=isList?simpleRows(root):null;
 const selected=rows?selectionRows(root,range,rows):null;
 let formatted:HTMLElement[]|null=null;
 const path=(node:Node)=>{const indices:number[]=[];let n=node;while(n!==root&&n.parentNode){indices.unshift(Array.prototype.indexOf.call(n.parentNode.childNodes,n));n=n.parentNode;}return indices;};
 const startNode=range.startContainer,endNode=range.endContainer;
 const startPath=path(range.startContainer),endPath=path(range.endContainer),startOffset=range.startOffset,endOffset=range.endOffset;
 const resolve=(indices:number[])=>indices.reduce<Node|undefined>((node,i)=>node?.childNodes[i],root);
 inProgress.add(root);
 let failed=false;
 try{if(rows&&selected){
  const [first,last]=selected;
  const built=buildList(rows,first,last,command==='insertOrderedList'?'OL':'UL');
  formatted=built.elements.slice(first,last+1);
  root.replaceChildren(built.fragment);
  }else if(command==='indentList'||command==='outdentList'){
  if(!moveListLevel(root,range,command))failed=true;
  else{
   const updated=document.createRange();updated.setStart(startNode,startOffset);updated.setEnd(endNode,endOffset);sel.removeAllRanges();sel.addRange(updated);
  }
 }else if(command==='inlineCode'){
  if(range.collapsed||Array.from(root.querySelectorAll(atomic)).some(node=>range.intersectsNode(node))||range.cloneContents().querySelector('div,p,li,h1,h2,h3,table,pre,blockquote,hr'))failed=true;
  else{
   const code=document.createElement('code');code.append(range.extractContents());range.insertNode(code);range.selectNodeContents(code);sel.removeAllRanges();sel.addRange(range);
  }
 }else if(command==='insertHorizontalRule'){
  // A separator is an insertion, never a replacement of the selected text.
  if(!range.collapsed||Array.from(root.querySelectorAll(atomic)).some(node=>range.intersectsNode(node)))failed=true;
  else document.execCommand(command,false,value);
 }else{
  // More complex/partial selections still use the native editor. Guard
  // against the known destructive browser behavior before committing.
  document.execCommand(command,false,value);
  if(command==='removeFormat')clearSpoilerFormatting(root,sel);
 }}catch{failed=true;}
 try{
 if(failed||fingerprint(root)!==original){
  if(root.innerHTML!==before)root.innerHTML=before;
  const restored=document.createRange();const start=resolve(startPath),end=resolve(endPath);
  try{if(!start||!end)throw Error('selection unavailable');restored.setStart(start,startOffset);restored.setEnd(end,endOffset);}catch{restored.selectNodeContents(root);restored.collapse(false);}
  sel.removeAllRanges();sel.addRange(restored);
  return false;
 }
 if(formatted?.length){const updated=document.createRange();updated.setStart(formatted[0],0);const last=formatted[formatted.length-1];updated.setEnd(last,last.childNodes.length);sel.removeAllRanges();sel.addRange(updated);}
 return true;
 }finally{inProgress.delete(root);}
}
