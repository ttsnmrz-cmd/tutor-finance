import {sanitizeHtml} from './textFormatting';

// Only import editable content, not app UI, foreign image IDs or answer IDs.
export function clipboardMarkup(html:string){
 const t=document.createElement('template');t.innerHTML=html;
 t.content.querySelectorAll('script,style,iframe,object,embed,svg,img,video,audio,button,input,select,textarea,meta,link,head').forEach(el=>el.remove());
 t.content.querySelectorAll<HTMLElement>('*').forEach(el=>{
  for(const attr of Array.from(el.attributes))if(attr.name.startsWith('data-')||attr.name==='id'||attr.name==='contenteditable'||attr.name.startsWith('on'))el.removeAttribute(attr.name);
  if(el.tagName==='TABLE')el.dataset.tableWidth='85';
  const tag=el.tagName;
  if(/^H[1456]$/.test(tag)){const heading=document.createElement(tag==='H1'?'h2':'h3');heading.append(...Array.from(el.childNodes));el.replaceWith(heading);return;}
  if(tag==='DEL'){const strike=document.createElement('s');strike.append(...Array.from(el.childNodes));el.replaceWith(strike);return;}
  const weight=el.style.fontWeight,decoration=el.style.textDecorationLine||el.style.textDecoration;
  const wrappers:string[]=[];
  if(!['B','STRONG'].includes(tag)&&(weight==='bold'||weight==='bolder'||Number(weight)>=600))wrappers.push('strong');
  if(!['I','EM'].includes(tag)&&el.style.fontStyle==='italic')wrappers.push('em');
  if(tag!=='U'&&decoration.includes('underline'))wrappers.push('u');
  if(!['S','STRIKE'].includes(tag)&&decoration.includes('line-through'))wrappers.push('s');
  if(wrappers.length&&!['TABLE','THEAD','TBODY','TR','UL','OL'].includes(tag)){let node:HTMLElement=el;for(const name of wrappers){const wrap=document.createElement(name);wrap.append(...Array.from(node.childNodes));node.append(wrap);node=wrap;}}
 });
 return sanitizeHtml(t.innerHTML);
}
export function insertRichClipboard(root:HTMLElement|null,data:DataTransfer){
 const selection=window.getSelection();
 if(!root||!selection?.rangeCount||!root.contains(selection.getRangeAt(0).commonAncestorContainer))return false;
 const range=selection.getRangeAt(0);
 const cell=(n:Node)=>(n instanceof Element?n:n.parentElement)?.closest('td,th');
 const html=clipboardMarkup(data.getData('text/html'));
 const text=data.getData('text/plain');
 // Prevent nested tables and cross-cell deletion; use the plain representation in a cell.
 if(cell(range.startContainer)!==cell(range.endContainer))return false;
 if(html&&(!cell(range.startContainer)||!/<table[\s>]/i.test(html))){
  if(document.execCommand('insertHTML',false,html))return true;
  const template=document.createElement('template');template.innerHTML=html;
  const last=template.content.lastChild;
  if(last){range.deleteContents();range.insertNode(template.content);range.setStartAfter(last);range.collapse(true);selection.removeAllRanges();selection.addRange(range);return true;}
 }
 if(!text)return false;
 return document.execCommand('insertText',false,text);
}
