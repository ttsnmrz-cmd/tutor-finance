import './grammar-hints.css';
import {LiveAnswerBlock,LiveAnswerContext,useLiveAnswer,useAnswerIntent} from './liveAnswers';
import {InlineImage,validImageId,validStickerUrl} from './inlineImages';
import {createElement,Fragment,useContext,useState,type ReactNode} from 'react';
export type FormatEntry={plain:string;html:string};
type Owner={editorFormatting?:Record<string,FormatEntry>};
export function formatOf(owner:object,key:string,value:string){const entry=(owner as Owner).editorFormatting?.[key];return entry?.plain===value?entry.html:undefined;}
export function formatPatch(owner:object,key:string,value:string,html:string){return {editorFormatting:{...(owner as Owner).editorFormatting,[key]:{plain:value,html:sanitizeHtml(html)}}};}
export const calloutTypes=['information','attention','tip','remember','mistake','example'] as const;
export function validCallout(value:string|undefined){return calloutTypes.some(t=>t===value);}
const grammarRoles=new Set(['question','auxiliary','subject','verb','object','other']);
const validGrammarRole=(value:string|undefined)=>!!value&&grammarRoles.has(value);
const tags=new Set(['B','STRONG','I','EM','U','S','STRIKE','P','DIV','BR','UL','OL','LI','H1','H2','H3','SPAN','A','FONT','TABLE','TBODY','THEAD','TR','TD','TH','BLOCKQUOTE','CODE','PRE','SUP','SUB','HR']);
const validFieldId=(id:string)=>/^[a-f0-9-]{36}$/i.test(id);
export function tableWidths(table:HTMLElement){const n=(table as HTMLTableElement).rows?.[0]?.cells.length||0;const a=(table.dataset.columnWidths||'').split(',').map(Number);return n>1&&a.length===n&&a.every(v=>Number.isFinite(v)&&v>0)&&Math.abs(a.reduce((x,y)=>x+y,0)-100)<0.2?a:null;}
export function sanitizeHtml(html:string){const template=document.createElement('template');template.innerHTML=html;
 function clean(node:Node):Node{if(node.nodeType===3)return document.createTextNode(node.textContent||'');if(!(node instanceof HTMLElement))return document.createTextNode('');if(node.tagName==='SPAN'&&validFieldId(node.dataset.answerField||'')){const field=document.createElement('span');field.dataset.answerField=node.dataset.answerField;field.dataset.answerSize=['long','multiline'].includes(node.dataset.answerSize||'')?node.dataset.answerSize:'short';field.contentEditable='false';field.textContent='□';return field;}if(node.tagName==='SPAN'&&validImageId(node.dataset.mecImage||'')){const marker=document.createElement('span');marker.dataset.mecImage=node.dataset.mecImage;if(validStickerUrl(node.dataset.stickerUrl))marker.dataset.stickerUrl=node.dataset.stickerUrl;if(/^[-a-f0-9]{36}\/[-a-f0-9]{36}\.(png|jpg|webp|gif|avif|svg)$/.test(node.dataset.storagePath||''))marker.dataset.storagePath=node.dataset.storagePath;marker.dataset.wrap=['left','right','block'].includes(node.dataset.wrap||'')?node.dataset.wrap:'left';marker.dataset.width=String(Math.max(5,Math.min(100,Number(node.dataset.width)||40)));marker.dataset.alt=(node.dataset.alt||'').slice(0,500);return marker;}if(['SCRIPT','STYLE','IFRAME','IMG','VIDEO','AUDIO','OBJECT','SVG','MATH'].includes(node.tagName))return document.createTextNode('');if(node.tagName==='SPAN'&&node.dataset.spoiler==='true'){const spoiler=document.createElement('span');spoiler.dataset.spoiler='true';spoiler.append(...Array.from(node.childNodes).map(clean));return spoiler;}const children=Array.from(node.childNodes).map(clean);if(node.tagName==='MARK'){const highlight=document.createElement('span');highlight.style.backgroundColor='#F3DFAB';highlight.append(...children);return highlight;}if(!tags.has(node.tagName)){const frag=document.createDocumentFragment();frag.append(...children);return frag;}const el=document.createElement(node.tagName==='FONT'?'span':node.tagName.toLowerCase());if(node.tagName==='TABLE'){el.dataset.tableBorders=node.dataset.tableBorders==='hidden'?'hidden':'visible';const width=Number(node.dataset.tableWidth);el.dataset.tableWidth=String(Number.isFinite(width)&&width>=15&&width<=85?Math.round(width):50);el.style.setProperty('--pp-table-width',el.dataset.tableWidth+'%');const outer=Number(node.dataset.tableOuterWidth);if(Number.isFinite(outer)&&outer>=15&&outer<=100){el.dataset.tableOuterWidth=String(Math.round(outer));el.style.width=el.dataset.tableOuterWidth+'%';}const widths=tableWidths(node);if(widths)el.dataset.columnWidths=widths.join(',');}if(['TD','TH'].includes(node.tagName)){const table=node.closest('table');const widths=table&&tableWidths(table);if(widths)el.style.width=widths[(node as HTMLTableCellElement).cellIndex]+'%';}if(node.tagName==='DIV'&&validCallout(node.dataset.callout))el.dataset.callout=node.dataset.callout;if(node.tagName==='SPAN'&&validGrammarRole(node.dataset.grammarRole)){el.dataset.grammarRole=node.dataset.grammarRole;if(node.dataset.grammarBox==='true')el.dataset.grammarBox='true';}for(const prop of ['color','background-color','text-align']){const value=prop==='color'&&node.tagName==='FONT'?node.getAttribute('color')||'':node.style.getPropertyValue(prop);if(prop==='text-align'?/^(left|center|right|justify)$/.test(value):/^(#[0-9a-f]{3,8}|rgba?\([\d.,%\s]+\))$/i.test(value))el.style.setProperty(prop,value);}if(node.tagName==='A'){const href=node.getAttribute('href')||'';if(/^(https?:\/\/|mailto:)/i.test(href)){el.setAttribute('href',href);el.setAttribute('rel','noopener noreferrer');el.setAttribute('target','_blank');}}el.append(...children);return el;}
 const out=document.createElement('div');out.append(...Array.from(template.content.childNodes).map(clean));return out.innerHTML;
}
// Notes are text-only: no student answer inputs or separately shared media assets.
/** Inline labels must never contain nested buttons, links or answer controls. */
export function sanitizeChoiceLabelHtml(html:string){
 const template=document.createElement('template');template.innerHTML=sanitizeHtml(html);
 const allowed=new Set(['B','STRONG','I','EM','U','S','STRIKE','SPAN','BR','CODE','SUP','SUB']);
 for(const node of Array.from(template.content.querySelectorAll<HTMLElement>('*'))){
  if(node.hasAttribute('data-mec-image')){node.replaceWith(document.createTextNode(node.getAttribute('data-alt')||''));continue;}
  if(node.hasAttribute('data-answer-field')){node.replaceWith(document.createTextNode(node.textContent||'□'));continue;}
  if(!allowed.has(node.tagName)){
   const block=['DIV','P','LI','H1','H2','H3','TR','TD','TH','BLOCKQUOTE','PRE','HR'].includes(node.tagName);
   node.replaceWith(...(block&&node.previousSibling?[document.createElement('br')]:[]),...Array.from(node.childNodes));continue;
  }
  node.removeAttribute('data-spoiler');
 }
 return template.innerHTML;
}
export function ChoiceLabelText({text,html}:{text:string;html?:string}){
 return <FormattedText text={text} html={html?sanitizeChoiceLabelHtml(html):undefined}/>;
}
export function sanitizeTeacherNoteHtml(html:string){
 const template=document.createElement('template');template.innerHTML=sanitizeHtml(html);
 template.content.querySelectorAll('[data-mec-image]').forEach(node=>node.replaceWith(document.createTextNode(node.getAttribute('data-alt')||'')));
 template.content.querySelectorAll('[data-answer-field]').forEach(node=>node.replaceWith(document.createTextNode(node.textContent||'□')));
 return template.innerHTML;
}
// Private note preview is plain text, but HTML retains the list structure that
// editableText intentionally omits. Project it without mutating stored data.
export function teacherNoteDisplayText(value:string,html?:string):string{
 if(!html)return value.trim();
 const template=document.createElement('template');template.innerHTML=sanitizeTeacherNoteHtml(html);
 if(!template.content.querySelector('ol,ul,li,p,div,br,h1,h2,h3,blockquote,pre,table'))return value.trim();
 let out='';
 const line=()=>{out=out.replace(/[ \t]+$/,'');if(out&&!out.endsWith('\n'))out+='\n';};
 const read=(node:Node,depth=0)=>{
  if(node.nodeType===3){
   const text=(node.textContent||'').replace(/\s+/g,' ');
   if(!text.trim()){if(out&&!/[\s]$/.test(out))out+=' ';return;}
   out+=!out||out.endsWith('\n')?text.trimStart():text;return;
  }
  if(!(node instanceof HTMLElement))return;
  const tag=node.tagName;
  if(tag==='BR'){out=out.replace(/[ \t]+$/,'')+'\n';return;}
  if(tag==='OL'||tag==='UL'){
   line();let index=0;
   for(const item of Array.from(node.children)){
    if(item.tagName!=='LI'){read(item,depth);continue;}
    line();index++;
    out+='  '.repeat(depth)+(tag==='OL'?index+'. ':'• ');
    // Paragraph wrappers in a copied list item must not separate the marker
    // from its first sentence. Nested lists still get their own line.
    for(const child of Array.from(item.childNodes)){
     if(child instanceof HTMLElement&&['P','DIV'].includes(child.tagName)){
      if(out.trimEnd().endsWith(tag==='OL'?index+'.':'•'))Array.from(child.childNodes).forEach(n=>read(n,depth+1));
      else read(child,depth+1);
     }else read(child,depth+1);
    }
    line();
   }
   return;
  }
  if(tag==='PRE'){line();out+=node.textContent||'';line();return;}
  const block=['P','DIV','LI','H1','H2','H3','BLOCKQUOTE','TR'].includes(tag);
  if(block)line();
  const before=out;
  Array.from(node.childNodes).forEach(n=>read(n,depth));
  if(tag==='TD'||tag==='TH')out+=' ';
  if(block){if(out===before&&out.endsWith('\n'))out+='\n';else line();}
 };
 Array.from(template.content.childNodes).forEach(n=>read(n));
 return out.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim()||value.trim();
}
// Static, sanitized teacher-only presentation: never instantiate shared-answer widgets.
export function teacherNotePreviewHtml(value:string,html?:string):string|undefined{
 const template=document.createElement('template');template.innerHTML=html?sanitizeTeacherNoteHtml(html):'';
 // Recover old literal numbered lists (including a number on its own line).
 // Do not rewrite the saved note or guess missing markers.
 if(!template.content.querySelector('ol,ul')){
  const text=teacherNoteDisplayText(value,html).replace(/^([ \t]*\d+[.)])[ \t]*\n[ \t]*/gm,'$1 ');
  const lines=text.split('\n').filter(line=>line.trim());
  const items=lines.map(line=>line.match(/^\s*(\d+)[.)][ \t]+(.+)$/));
  if(items.length>1&&items.every(Boolean)){
   const list=document.createElement('ol');
   for(const match of items){const li=document.createElement('li');li.value=Number(match![1]);li.textContent=match![2];list.append(li);}
   return list.outerHTML;
  }
 }
 if(!html)return undefined;
 const allowed=new Set(['B','STRONG','I','EM','U','S','STRIKE','P','DIV','BR','OL','UL','LI','SPAN','CODE','PRE','SUP','SUB','BLOCKQUOTE','H1','H2','H3','TABLE','TBODY','THEAD','TR','TD','TH','HR']);
 for(const el of Array.from(template.content.querySelectorAll('*'))){
  if(!allowed.has(el.tagName)){el.replaceWith(...Array.from(el.childNodes));continue;}
  for(const attr of Array.from(el.attributes))el.removeAttribute(attr.name);
 }
 // Ignore clipboard indentation between list items; preserve author text inside.
 for(const list of Array.from(template.content.querySelectorAll('ol,ul'))){
  for(const child of Array.from(list.childNodes))if(child.nodeType===3&&!child.textContent?.trim())child.remove();
 }
 for(const item of Array.from(template.content.querySelectorAll('li'))){
  while(item.firstChild&&(item.firstChild.nodeType===3&&!item.firstChild.textContent?.trim()||item.firstChild instanceof HTMLElement&&(item.firstChild.tagName==='BR'||['P','DIV'].includes(item.firstChild.tagName)&&!item.firstChild.textContent?.trim()&&!item.firstChild.querySelector('ol,ul'))))item.firstChild.remove();
 }
 return template.innerHTML;
}
export function editableText(root:Node):string{function read(n:Node):string{if(n.nodeType===3)return n.textContent||'';if(!(n instanceof HTMLElement))return '';if(n.dataset.answerField)return '□';if(n.dataset.mecImage)return '';if(n.dataset.gap)return '____';if(n.tagName==='BR')return '\n';if(n.tagName==='HR')return '\n---\n';const text=Array.from(n.childNodes).map(read).join('');return ['DIV','P','LI','H1','H2','H3','TR','TD','TH','BLOCKQUOTE','PRE'].includes(n.tagName)&&n!==root?'\n'+text:text;}return Array.from(root.childNodes).map(read).join('');}
export function storedHtml(el:HTMLElement){const clone=el.cloneNode(true) as HTMLElement;clone.querySelectorAll('[data-gap]').forEach(n=>n.replaceWith(document.createTextNode('____')));return sanitizeHtml(clone.innerHTML);}
function Spoiler({children,answerKey}:{children:ReactNode;answerKey:string}){const block=useContext(LiveAnswerBlock);const review=useContext(LiveAnswerContext)?.review===true;const submit=useAnswerIntent(block);const [savedOpen,setSavedOpen]=useLiveAnswer(block+':spoiler:'+answerKey,false);const [reviewOpen,setReviewOpen]=useState(false);const open=review?reviewOpen:savedOpen;return <button className="mb-text-spoiler" data-review-spoiler={review||undefined} type="button" aria-label={open?'Hide spoiler':'Reveal spoiler'} aria-pressed={open} onClick={event=>{if(review){event.stopPropagation();setReviewOpen(v=>!v);}else submit({kind:'scalar',field:'spoiler:'+answerKey,value:!open},()=>setSavedOpen(v=>!v));}} style={{display:'inline',font:'inherit',lineHeight:'inherit',padding:'0 3px',borderRadius:4,border:'none',cursor:'pointer',background:open?'transparent':'#514765',color:open?'inherit':'transparent',textShadow:open?'none':'0 0 9px #c8bed9',verticalAlign:'baseline'}}>{children}</button>;}
function AnswerField({id,size}:{id:string;size?:string}){const block=useContext(LiveAnswerBlock);const context=useContext(LiveAnswerContext);const submit=useAnswerIntent(block);const [value,setValue]=useLiveAnswer(block+':free-field:'+id,'');const props={className:'mb-free-answer-field', 'data-answer-size':size||'short','aria-label':'Answer / Ответ',value,readOnly:context?.review===true||context?.readOnly===true,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>{const value=e.target.value;submit({kind:'scalar',field:'free-field:'+id,value},()=>setValue(value),true);},autoComplete:'off',spellCheck:false};return size==='multiline'?<textarea {...props} rows={3}/>:<input {...props}/>;}
export function FormattedText({text,html,gaps=false,dropdown=false,compactGaps,renderGap,renderToken}:{text:string;html?:string;gaps?:boolean;dropdown?:boolean;compactGaps?:boolean[];renderGap?:(index:number)=>ReactNode;renderToken?:(id:string)=>ReactNode}){let gapIndex=0,spoilerIndex=0;const slot=()=>renderGap?renderGap(gapIndex++):<span className="mb-preview-gap" aria-label="Answer space">{dropdown?'⌄':'\u00a0'}</span>;const template=document.createElement('template');template.innerHTML=html?sanitizeHtml(html):'';
 // Keep a stem and its inline field together at line breaks. Oversized
 // words can still wrap inside the available width.
 function gapText(value:string){
  const fields=(run:string)=>run.split(/_{2,}/g).map((part,i)=><Fragment key={i}>{i>0&&slot()}{part}</Fragment>);
  if(!compactGaps)return fields(value);
  return value.split(/(\s+)/u).map((run,i)=>{
   if(!run.includes('__'))return run;
   const start=gapIndex,children=fields(run);
   return compactGaps.slice(start,gapIndex).some(Boolean)
    ?<span key={i} style={{display:'inline-block',maxWidth:'100%'}}>{children}</span>
    :<Fragment key={i}>{children}</Fragment>;
  });
 }
 function render(node:Node,key:number):React.ReactNode{if(node.nodeType===3){const value=node.textContent||'';return renderToken?value.split(/(⟦choice:[a-f0-9-]+⟧)/g).map((part,i)=><Fragment key={i}>{part.startsWith('⟦choice:')?renderToken(part.slice(8,-1)):part}</Fragment>):gaps?gapText(value):value;}if(!(node instanceof HTMLElement))return null;if(validFieldId(node.dataset.answerField||''))return <AnswerField key={key} id={node.dataset.answerField!} size={node.dataset.answerSize}/>;if(validImageId(node.dataset.mecImage||''))return <InlineImage key={key} id={node.dataset.mecImage!} storagePath={node.dataset.storagePath} stickerUrl={node.dataset.stickerUrl} wrap={node.dataset.wrap||'left'} width={Number(node.dataset.width)||40} alt={node.dataset.alt||''}/>;if(node.dataset.spoiler==='true')return <Spoiler key={key} answerKey={JSON.stringify([text,spoilerIndex++])}>{Array.from(node.childNodes).map(render)}</Spoiler>;return createElement(node.tagName==='FONT'?'span':node.tagName.toLowerCase(),{key,...(node.tagName==='TABLE'?{'data-table-borders':node.dataset.tableBorders,'data-table-width':node.dataset.tableWidth,'data-table-outer-width':node.dataset.tableOuterWidth,'data-column-widths':node.dataset.columnWidths}:{}),...(validCallout(node.dataset.callout)?{'data-callout':node.dataset.callout}:{}),...(node.tagName==='SPAN'&&validGrammarRole(node.dataset.grammarRole)?{'data-grammar-role':node.dataset.grammarRole,'data-grammar-box':node.dataset.grammarBox==='true'?'true':undefined}:{}),style:{...(node.tagName==='TABLE'?{'--pp-table-width':node.dataset.tableWidth+'%'}:{}),color:node.style.color,backgroundColor:node.style.backgroundColor,textAlign:node.style.textAlign as 'left',width:node.style.width||undefined},...(node.tagName==='A'?{href:node.getAttribute('href')||undefined,target:'_blank',rel:'noopener noreferrer'}:{})},...(['BR','HR'].includes(node.tagName)?[]:Array.from(node.childNodes).map(render)));}
 return <>{html?Array.from(template.content.childNodes).map(render):gaps?gapText(text):renderToken?text.split(/(⟦choice:[a-f0-9-]+⟧)/g).map((part,i)=><Fragment key={i}>{part.startsWith('⟦choice:')?renderToken(part.slice(8,-1)):part}</Fragment>):text}</>;
}
