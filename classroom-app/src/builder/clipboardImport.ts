import {sanitizeHtml,normalizeLeadingParagraph} from './textFormatting';

export function normalizeClipboardText(text:string,compact=false){
 const normalized=text.replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').replace(/[ \t]+(?=\n)/g,'');
 return compact?normalized.replace(/\n[ \t]*\n+/g,'\n').trim():normalized.replace(/\n(?:[ \t]*\n){2,}/g,'\n\n');
}

const blockTags=new Set(['P','DIV','UL','OL','LI','H1','H2','H3','H4','H5','H6','TABLE','TBODY','THEAD','TFOOT','TR','TD','TH','SECTION','ARTICLE','MAIN','BLOCKQUOTE']);
function readClipboardHtml(html:string){
 const t=document.createElement('template');t.innerHTML=html;
 t.content.querySelectorAll('script,style,iframe,object,embed,svg,button,input,textarea,select,template,meta,link,head,[hidden],[aria-hidden="true"]').forEach(n=>n.remove());
 // Discard application-specific markers and attributes from external HTML.
 for(const el of Array.from(t.content.querySelectorAll<HTMLElement>('*'))){
  for(const a of Array.from(el.attributes))if(a.name.startsWith('data-')||a.name.startsWith('on')||a.name==='contenteditable'||a.name==='id')el.removeAttribute(a.name);
  if(['H1','H4','H5','H6'].includes(el.tagName)){
   const h=document.createElement(el.tagName==='H1'?'h2':'h3');h.append(...Array.from(el.childNodes));el.replaceWith(h);continue;
  }
  if(el.tagName==='SPAN'||el.tagName==='P'||el.tagName==='DIV'){
   const tags:string[]=[];
   if(/^(bold|bolder|[6-9]00)$/.test(el.style.fontWeight))tags.push('strong');
   if(el.style.fontStyle==='italic')tags.push('em');
   if(el.style.textDecoration.includes('line-through')||el.style.textDecorationLine.includes('line-through'))tags.push('s');
   if(el.style.textDecoration.includes('underline')||el.style.textDecorationLine.includes('underline'))tags.push('u');
   for(const tag of tags){const wrapper=document.createElement(tag);wrapper.append(...Array.from(el.childNodes));el.append(wrapper);}
  }
 }
 const walker=document.createTreeWalker(t.content,NodeFilter.SHOW_TEXT);const nodes:Text[]=[];
 while(walker.nextNode())nodes.push(walker.currentNode as Text);
 for(const node of nodes){
  if(!node.parentElement?.closest('pre,code')&&!node.data.trim()&&node.data.includes('\n')){
   const isBlock=(n:Node|null)=>n instanceof Element&&blockTags.has(n.tagName);
   if(isBlock(node.previousSibling)||isBlock(node.nextSibling)||(!node.previousSibling&&!node.nextSibling)){node.remove();continue;}
  }
  node.data=normalizeClipboardText(node.data);
 }
 return t;
}

export function clipboardNoteText(data:DataTransfer){
 const html=data.getData('text/html');
 if(html){
  const t=readClipboardHtml(html);
  if(t.content.querySelector('ol,ul')){
   function read(node:Node):string{
    if(node.nodeType===Node.TEXT_NODE)return node.textContent||'';
    if(!(node instanceof HTMLElement))return '';
    if(node.tagName==='BR')return '\n';
    if(node.tagName==='OL'||node.tagName==='UL'){
     const start=Number(node.getAttribute('start')||'1')||1;
     return '\n'+Array.from(node.children).filter(n=>n.tagName==='LI').map((li,i)=>(node.tagName==='OL'?(start+i)+'. ':'• ')+Array.from(li.childNodes).map(read).join('').trim()).join('\n')+'\n';
    }
    const value=Array.from(node.childNodes).map(read).join('');
    return blockTags.has(node.tagName)?'\n'+value+'\n':value;
   }
   const text=Array.from(t.content.childNodes).map(read).join('');
   if(text.trim())return normalizeClipboardText(text,true);
  }
 }
 return normalizeClipboardText(data.getData('text/plain'),true);
}

// Preserve semantic tables, lists and emphasis, never arbitrary page layout or scripts.
export function insertClipboard(root:HTMLElement|null,data:DataTransfer){
 if(!root)return false;
 const selection=getSelection();
 if(!selection?.rangeCount||!root.contains(selection.anchorNode)||!root.contains(selection.focusNode))return false;
 const html=data.getData('text/html'),plain=normalizeClipboardText(data.getData('text/plain'));
 if(html){
  const t=readClipboardHtml(html);
  const cell=(selection.anchorNode instanceof Element?selection.anchorNode:selection.anchorNode?.parentElement)?.closest('td,th');
  if((!cell||!t.content.querySelector('table'))&&t.content.querySelector('table,ol,ul,p,h2,h3,b,strong,i,em,u,s,strike,a,br')){
   const clean=sanitizeHtml(t.innerHTML);
   if(clean.trim()&&document.execCommand('insertHTML',false,clean)){normalizeLeadingParagraph(root);return true;}
  }
 }
 const inserted=document.execCommand('insertText',false,plain);if(inserted)normalizeLeadingParagraph(root);return inserted;
}
