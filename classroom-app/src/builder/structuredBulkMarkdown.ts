import {labelMarkdown} from './richClipboard';
import {formatOf,sanitizeHtml} from './textFormatting';

type Label={plain:string;html?:string};
type Row=Label&{oldIndex:number};
export function bulkLabel(owner:object,key:string,plain:string):Label{
 return {plain,html:formatOf(owner,key,plain)||undefined};
}
// Reuse the inline clipboard grammar, not a second Markdown parser. A bulk
// row is one card; block elements, links and spoilers are not card markup.
export function parseBulkLabel(source:string):Label{
 return labelMarkdown(source)??{plain:source};
}
function canonical(html:string){
 const root=document.createElement('div');root.innerHTML=sanitizeHtml(html);
 for(const el of root.querySelectorAll('b,i,strike')){
  const next=document.createElement(el.tagName==='B'?'strong':el.tagName==='I'?'em':'s');
  for(const attr of Array.from(el.attributes))next.setAttribute(attr.name,attr.value);
  next.append(...Array.from(el.childNodes));el.replaceWith(next);
 }
 return root.innerHTML;
}
// Only expose Markdown that reproduces exactly the saved inline formatting.
// Unsupported HTML stays editable via the existing formatting toolbar.
export function serializeBulkLabel(label:Label):string{
 if(!label.html||label.html.length>20000||/[\r\n]/.test(label.plain))return label.plain;
 const root=document.createElement('div');root.innerHTML=label.html;
 function emit(n:Node):string{
  if(n.nodeType===3)return (n.textContent||'').replace(/[\\*_=~|\x60\[\]]/g,'\\$&');
  if(!(n instanceof HTMLElement))throw Error('Unsupported node');
  const body=Array.from(n.childNodes).map(emit).join('');
  if(!n.attributes.length){
   if(['B','STRONG'].includes(n.tagName))return '**'+body+'**';
   if(['I','EM'].includes(n.tagName))return '*'+body+'*';
   if(n.tagName==='U')return '__'+body+'__';
   if(['S','STRIKE'].includes(n.tagName))return '~~'+body+'~~';
  }
  if(n.tagName==='SPAN'&&n.attributes.length===1&&n.style.length===1&&n.style.backgroundColor==='rgb(243, 223, 171)')return '=='+body+'==';
  throw Error('Unsupported formatting');
 }
 try{
  const source=Array.from(root.childNodes).map(emit).join('');
  const parsed=labelMarkdown(source);
  return parsed&&parsed.plain===label.plain&&canonical(parsed.html)===canonical(label.html)?source:label.plain;
 }catch{return label.plain;}
}
// Match exact exported or literal rows before normalized text, reserving
// identities globally so duplicates/reorders cannot steal another answer key.
// Plain rows keep existing rich formatting; explicit Markdown can update it.
export function reconcileBulkLabels(sources:string[],previous:Label[],markdown=true):Row[]{
 const parsed=sources.map(source=>markdown?parseBulkLabel(source):{plain:source}),used=new Set<number>(),exported=previous.map(label=>markdown?serializeBulkLabel(label):label.plain);
 const matches=sources.map((source,i)=>{
  const j=previous.findIndex((_,k)=>!used.has(k)&&exported[k]===source);
  if(j>=0)used.add(j);
  return j;
 });
 for(let i=0;i<sources.length;i++){
  if(matches[i]>=0)continue;
  const j=previous.findIndex((p,k)=>!used.has(k)&&p.plain===sources[i]);
  if(j>=0){used.add(j);matches[i]=j;}
 }
 for(let i=0;i<sources.length;i++){
  if(matches[i]>=0)continue;
  const j=previous.findIndex((p,k)=>!used.has(k)&&p.plain===parsed[i].plain);
  if(j>=0){used.add(j);matches[i]=j;}
 }
 return sources.map((source,i)=>{
  const oldIndex=matches[i],old=previous[oldIndex];
  if(old&&(source===exported[oldIndex]||source===old.plain))return {...old,oldIndex};
  return {...parsed[i],oldIndex};
 });
}
