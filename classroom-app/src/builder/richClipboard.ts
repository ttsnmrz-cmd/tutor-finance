import {trimClipboardStart,trimEditorTail} from './trimEditorTail';
import {editableText,sanitizeHtml} from './textFormatting';
import {blockExchangeMarkdown,inlineExchangeMarkdown} from '../exchange/inlineMarkdown';

// Only import editable content, not app UI, foreign image IDs or answer IDs.
export function clipboardMarkup(html:string,reading=false){
 const t=document.createElement('template');t.innerHTML=html;
 t.content.querySelectorAll('script,style,iframe,object,embed,svg,img,video,audio,button,input,select,textarea,meta,link,head').forEach(el=>el.remove());
 t.content.querySelectorAll<HTMLElement>('*').forEach(el=>{
  for(const attr of Array.from(el.attributes)){
   if(reading&&attr.name==='data-spoiler'&&el.matches('span[data-spoiler="true"]'))continue;
   if(attr.name.startsWith('data-')||attr.name==='id'||attr.name==='contenteditable'||attr.name.startsWith('on'))el.removeAttribute(attr.name);
  }
  if(el.tagName==='TABLE')el.dataset.tableWidth='85';
  const tag=el.tagName;
  if(/^H[456]$/.test(tag)){const heading=document.createElement('h3');heading.append(...Array.from(el.childNodes));el.replaceWith(heading);return;}
  if(tag==='DEL'){const strike=document.createElement('s');strike.append(...Array.from(el.childNodes));el.replaceWith(strike);return;}
  const weight=el.style.fontWeight,decoration=el.style.textDecorationLine||el.style.textDecoration;
  const wrappers:string[]=[];
  if(!['B','STRONG'].includes(tag)&&(weight==='bold'||weight==='bolder'||Number(weight)>=600))wrappers.push('strong');
  if(!['I','EM'].includes(tag)&&el.style.fontStyle==='italic')wrappers.push('em');
  if(tag!=='U'&&decoration.includes('underline'))wrappers.push('u');
  if(!['S','STRIKE'].includes(tag)&&decoration.includes('line-through'))wrappers.push('s');
  if(wrappers.length&&!['TABLE','THEAD','TBODY','TR','UL','OL'].includes(tag)){let node:HTMLElement=el;for(const name of wrappers){const wrap=document.createElement(name);wrap.append(...Array.from(node.childNodes));node.append(wrap);node=wrap;}}
 });
 const cleaned=document.createElement('div');cleaned.innerHTML=sanitizeHtml(t.innerHTML);trimClipboardStart(cleaned);trimEditorTail(cleaned);
 if(reading&&cleaned.textContent?.includes('||'))markReadingSpoilers(cleaned);
 return cleaned.innerHTML;
}

// Treat the HTML as the source of formatting. Ask the Exchange parser only
// for spoiler boundaries, keeping offsets aligned with the original text.
function markReadingSpoilers(root:HTMLElement){
 let nodes:Text[]=[];
 function flush(){
  const run=nodes;nodes=[];
  const text=run.map(n=>n.data).join('');
  if(!text.includes('||'))return;
  const mask=text.replace(/\\[\\|]/g,'xx').replace(/[^\s|]/g,'x');
  const parsed=inlineExchangeMarkdown(mask);
  if(!parsed)return;
  const template=document.createElement('template');template.innerHTML=parsed.html;
  let offset=0,index=0,base=0;
  function point(pos:number){
   while(index<run.length-1&&pos>=base+run[index].length)base+=run[index++].length;
   return {node:run[index],offset:pos-base};
  }
  const matches=[];
  for(const part of template.content.childNodes){
   const length=part.nodeName==='BR'?1:part.textContent?.length||0;
   if(part instanceof HTMLElement&&part.dataset.spoiler==='true'){
    matches.push([point(offset),point(offset+1),point(offset+2+length),point(offset+3+length)]);
    offset+=4;
   }
   offset+=length;
  }
  // Work backwards so splitting a text node leaves earlier offsets valid.
  for(const [start,body,end,last] of matches.reverse()){
   const range=document.createRange();
   range.setStart(start.node,start.offset);range.setEnd(last.node,last.offset+1);
   const inner=document.createRange();
   inner.setStart(body.node,body.offset+1);inner.setEnd(end.node,end.offset);
   const spoiler=document.createElement('span');spoiler.dataset.spoiler='true';
   spoiler.append(inner.cloneContents());
   range.deleteContents();range.insertNode(spoiler);
  }
 }
 function visit(parent:HTMLElement){
  for(const child of Array.from(parent.childNodes)){
   if(child instanceof Text){nodes.push(child);continue;}
   if(!(child instanceof HTMLElement))continue;
   if(child.matches('strong,b,i,em,u,s,strike,span:not([data-spoiler]),sup,sub'))visit(child);
   else{
    flush();
    if(!child.matches('a,code,pre,[data-spoiler]'))visit(child);
    flush();
   }
  }
 }
 visit(root);flush();
}

/** Recognize explicit Markdown tables and rectangular tab-separated clipboard data. */
export function plainTableMarkup(text:string):string{
 const lines=text.replace(/\r\n?/g,'\n').trim().split('\n');
 if(lines.length<2||lines.length>500)return '';
 const splitPipe=(line:string)=>{let value=line.trim();if(value.startsWith('|'))value=value.slice(1);if(value.endsWith('|')&&!value.endsWith('\\|'))value=value.slice(0,-1);return value.split(/(?<!\\)\|/).map(s=>s.trim().replace(/\\\|/g,'|'));};
 let rows:string[][],markdown=false;
 const header=splitPipe(lines[0]),separator=splitPipe(lines[1]);
 if(header.length>=2&&separator.length===header.length&&separator.every(s=>/^:?-{3,}:?$/.test(s))){
  markdown=true;rows=[header,...lines.slice(2).map(splitPipe)];
 }else if(lines.every(l=>l.includes('\t'))){rows=lines.map(l=>l.split('\t').map(s=>s.trim()));}
 else return '';
 const width=rows[0].length;
 if(width<2||width>50||rows.some(row=>row.length!==width))return '';
 const table=document.createElement('table');table.dataset.tableWidth='85';
 const body=table.createTBody();
 rows.forEach((row,i)=>{
  const tr=markdown&&i===0?table.createTHead().insertRow():body.insertRow();
  row.forEach(value=>{const cell=document.createElement(markdown&&i===0?'th':'td');cell.textContent=value;tr.append(cell);});
 });
 return sanitizeHtml(table.outerHTML);
}

// Choice labels permit a smaller inline-only subset. Unsupported constructs
// remain literal, rather than silently discarding links or spoiler semantics.
export function labelMarkdown(text:string){
 if(/[\r\n]/.test(text))return undefined;
 const rich=inlineExchangeMarkdown(text);if(!rich)return undefined;
 const root=document.createElement('template');root.innerHTML=sanitizeHtml(rich.html);
 if(Array.from(root.content.querySelectorAll('*')).some(el=>!['B','STRONG','I','EM','U','S','STRIKE','SPAN','CODE','SUP','SUB'].includes(el.tagName)||el.hasAttribute('data-spoiler')))return undefined;
 return {plain:rich.plain,html:root.innerHTML};
}
export function literalPasteKey(e:{ctrlKey:boolean;metaKey:boolean;shiftKey:boolean;key:string}){
 return (e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='v';
}
// Chromium otherwise joins the final pasted paragraph with the existing text
// when the caret is at the very start of that text's paragraph.
function atStartOfExistingParagraph(root:HTMLElement,range:Range){
 if(!range.collapsed)return false;
 const node=range.startContainer;
 const element=node instanceof Element?node:node.parentElement;
 const paragraph=element?.closest('p,div');
 if(paragraph===root)return node.nodeType===Node.TEXT_NODE&&node===root.firstChild&&range.startOffset===0&&!!node.textContent?.trim();
 if(!paragraph||!root.contains(paragraph)||
  paragraph.closest('td,th,li,blockquote,[data-callout]')||!paragraph.textContent?.trim())return false;
 const prefix=range.cloneRange();prefix.selectNodeContents(paragraph);prefix.setEnd(node,range.startOffset);
 return !prefix.toString()&&!prefix.cloneContents().querySelector('br,img,[contenteditable="false"],[data-mec-image]');
}
export function insertRichClipboard(root:HTMLElement|null,data:DataTransfer,mode:'live-note'|'normal'|'reading'|'markdown'|'literal'|'interactive'|'label'='normal'){
 const selection=window.getSelection();
 if(!root||!selection?.rangeCount||!root.contains(selection.getRangeAt(0).commonAncestorContainer))return false;
 const range=selection.getRangeAt(0);
 const cell=(n:Node)=>(n instanceof Element?n:n.parentElement)?.closest('td,th');
 if(mode==='live-note'){
  let plain=data.getData('text/plain');
  if(!plain){
   const container=document.createElement('div');
   container.innerHTML=clipboardMarkup(data.getData('text/html'));
   plain=editableText(container);
  }
  const lines=plain.split(/\r\n?|\n|\u2028|\u2029/).filter(line=>/[^\s\u200b]/.test(line));
  return lines.length>0&&document.execCommand('insertText',false,lines.join('\n'));
 }
 const text=data.getData('text/plain').replace(/(?:[ \t\u00a0]*[\r\n])+[\s\u200B\uFEFF]*$/,'');
 const rich=mode==='literal'?'':clipboardMarkup(data.getData('text/html'),mode==='reading');
 // Only ordinary rich fields opt into interpreting intentional plain Markdown.
 // Real rich clipboard content retains the existing precedence and TSV behavior.
 // Reuse Exchange's parser, not a second dialect; sanitize its generated HTML.
 const markdown=!rich&&text?(mode==='label'?labelMarkdown(text):(mode==='reading'||mode==='markdown'||mode==='interactive'&&!/_{2,}|⟦choice:/.test(text))?blockExchangeMarkdown(text):undefined):undefined;
 const html=mode==='literal'?'':markdown?sanitizeHtml(markdown.html):mode==='label'?rich:/<table[\s>]/i.test(rich)?rich:plainTableMarkup(text)||rich;
 // Prevent nested tables and cross-cell deletion; use the plain representation in a cell.
 if(cell(range.startContainer)!==cell(range.endContainer))return false;
 if(html&&(!cell(range.startContainer)||!/<table[\s>]/i.test(html))){
  const keepBoundary=html===rich&&/<\/(?:p|div)>\s*$/i.test(rich)&&atStartOfExistingParagraph(root,range);
  // This editing-engine marker requests a boundary without adding an empty
  // paragraph. It is not part of the stored markup.
  if(document.execCommand('insertHTML',false,keepBoundary?html+'<br class="Apple-interchange-newline">':html))return true;
  const template=document.createElement('template');template.innerHTML=html;
  const last=template.content.lastChild;
  if(last){range.deleteContents();range.insertNode(template.content);range.setStartAfter(last);range.collapse(true);selection.removeAllRanges();selection.addRange(range);return true;}
 }
 if(!text)return false;
 return document.execCommand('insertText',false,text);
}
