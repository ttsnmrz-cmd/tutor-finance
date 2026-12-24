import {choiceMarker} from './inlineChoiceMarkers.ts';
import {editableText,formatOf,formatPatch} from './textFormatting';
import type {Block} from '../planning/model';

const atomPattern=new RegExp(choiceMarker.source+String.raw`|[\p{L}\p{M}\p{N}]+|[^]`,'gu');
type Segment={node:Node;text:string;virtual:boolean};

// Bulk import is a complete text edit. Plain editor wrappers are not rich formatting.
export function replaceInlineFormatting(before:Block,after:Block):Block {
 const root=document.createElement('div');
 root.textContent=after.content;
 return {...after,...formatPatch(before,'content',after.content,root.innerHTML)};
}
function hasRichContent(root:HTMLElement){
 return Array.from(root.querySelectorAll('*')).some(el=>!['DIV','P','BR','SPAN'].includes(el.tagName)||el.attributes.length>0);
}

// Deleting complete lines is a normal bulk operation. Preserve the actual DOM
// of remaining lines rather than diffing through virtual paragraph boundaries.
// Only accept an exact plain-text match; never silently remove embedded assets.
function removeWholeLines(root:HTMLElement,before:string,after:string):string|null{
 if(after.length>=before.length||!before.includes('\n'))return null;
 const candidate=root.cloneNode(true) as HTMLElement;
 const rows:{nodes:Node[];text:string}[]=[{nodes:[],text:''}];
 for(const node of Array.from(candidate.childNodes)){
  if(node instanceof Text&&node.data.includes('\n')){
   const parts=node.data.split('\n'),fragment=document.createDocumentFragment();
   for(let i=0;i<parts.length;i++){
    if(i)fragment.append(document.createElement('br'));
    if(parts[i])fragment.append(document.createTextNode(parts[i]));
   }
   node.replaceWith(fragment);
  }
 }
 for(const node of Array.from(candidate.childNodes)){
  const wrapper=document.createElement('div');wrapper.append(node.cloneNode(true));
  const text=editableText(wrapper);
  if(text.startsWith('\n')&&!text.slice(1).includes('\n'))rows.push({nodes:[node],text:text.slice(1)});
  else if(text.includes('\n'))return null;
  else{const row=rows[rows.length-1];row.nodes.push(node);row.text+=text;}
 }
 if(rows.map(row=>row.text).join('\n')!==before)return null;
 const target=after.split('\n'),keep=new Set<number>();let next=0;
 for(let i=0;i<rows.length&&next<target.length;i++)if(rows[i].text===target[next]){keep.add(i);next++;}
 if(next!==target.length)return null;
 for(let i=0;i<rows.length;i++)if(!keep.has(i)){
  for(const node of rows[i].nodes){
   if(node instanceof Element&&(node.matches('[data-mec-image],[data-answer-field],table')||node.querySelector('[data-mec-image],[data-answer-field],table')))return null;
   node.parentNode?.removeChild(node);
  }
 }
 return editableText(candidate)===after?candidate.innerHTML:null;
}

// Keep the original DOM and change only the text spans touched by the bulk edit.
export function preserveInlineFormatting(before:Block,after:Block):Block|null {
 const html=formatOf(before,'content',before.content);
 if(!html||before.content===after.content)return after;
 const root=document.createElement('div');root.innerHTML=html;
 if(!hasRichContent(root))return replaceInlineFormatting(before,after);
 const removedLines=removeWholeLines(root,before.content,after.content);
 if(removedLines!==null)return {...after,...formatPatch(before,'content',after.content,removedLines)};
 // A full-text draft can add rows at the end without a separate append mode.
 // Keep the original rich DOM intact and only attach the new plain fragment
 // when the unchanged prefix and existing choice identities match exactly.
 if(after.content.startsWith(before.content+'\n')&&before.items.every((item,i)=>after.items[i]===item)){
  const fragment={...after,content:after.content.slice(before.content.length+1),items:after.items.slice(before.items.length)};
  const appended=appendInlineFormatting(before,fragment);
  if(appended.content===after.content)return appended;
 }

 const segments:Segment[]=[];
 function scan(node:Node){
  if(node instanceof Text){segments.push({node,text:node.data,virtual:false});return;}
  if(!(node instanceof HTMLElement)||node.dataset.mecImage)return;
  if(node.tagName==='BR'||node.dataset.answerField){
   segments.push({node,text:node.tagName==='BR'?'\n':'□',virtual:true});return;
  }
  if(node!==root&&['DIV','P','LI','H2','H3','TR','TD','TH'].includes(node.tagName)){
   segments.push({node,text:'\n',virtual:true});
  }
  node.childNodes.forEach(scan);
 }
 scan(root);
 if(segments.map(s=>s.text).join('')!==before.content)return null;
 const old=before.content.match(atomPattern)||[],next=after.content.match(atomPattern)||[];
 let prefix=0,suffix=0;
 while(prefix<old.length&&old[prefix]===next[prefix])prefix++;
 while(suffix<old.length-prefix&&suffix<next.length-prefix&&old[old.length-1-suffix]===next[next.length-1-suffix])suffix++;
 const a=old.slice(prefix,old.length-suffix),b=next.slice(prefix,next.length-suffix);
 // Bound the work for unusually large edits of rich text.
 if((a.length+1)*(b.length+1)>2_000_000)return null;
 const width=b.length+1, lengths=new Uint32Array((a.length+1)*width);
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--){
  const at=i*width+j;
  lengths[at]=a[i]===b[j]?1+lengths[at+width+1]:Math.max(lengths[at+width],lengths[at+1]);
 }
 let i=0,j=0,offset=old.slice(0,prefix).join('').length;
 const edits:{start:number;end:number;text:string}[]=[];
 while(i<a.length||j<b.length){
  if(i<a.length&&j<b.length&&a[i]===b[j]){offset+=a[i++].length;j++;continue;}
  const start=offset;let text='';
  while(i<a.length||j<b.length){
   if(i<a.length&&j<b.length&&a[i]===b[j])break;
   if(i<a.length&&(j===b.length||lengths[(i+1)*width+j]>=lengths[i*width+j+1]))offset+=a[i++].length;
   else text+=b[j++];
  }
  edits.push({start,end:offset,text});
 }
 const indexed=segments.map((segment,i)=>({...segment,start:0,end:0,index:i}));
 let at=0;
 for(const segment of indexed){segment.start=at;at+=segment.text.length;segment.end=at;}
 for(const edit of edits.reverse()){
  const touched=indexed.filter(s=>s.start<edit.end&&edit.start<s.end);
  if(touched.some(s=>s.virtual&&(!(s.node instanceof HTMLElement)||s.node.tagName!=='BR')))return null;
  const start=touched[0]||indexed.find(s=>s.start<=edit.start&&edit.start<s.end)||indexed.at(-1);
  if(start&&!start.virtual){
   const node=start.node as Text;
   const from=Math.min(node.length,Math.max(0,edit.start-start.start));
   node.replaceData(from,Math.max(0,Math.min(edit.end,start.end)-edit.start),edit.text);
  }else if(start){
   const element=start.node as HTMLElement;
   if(edit.start===start.start)element.before(document.createTextNode(edit.text));
   else element.after(document.createTextNode(edit.text));
  }else root.append(document.createTextNode(edit.text));
  for(const s of touched){
   if(s.virtual)(s.node as HTMLElement).remove();
   else if(s!==start)(s.node as Text).deleteData(0,Math.min(edit.end,s.end)-s.start);
  }
 }
 if(editableText(root)!==after.content)return null;
 return {...after,...formatPatch(before,'content',after.content,root.innerHTML)};
}

// Append fresh choice IDs without reconstructing the existing rich document.
export function appendInlineFormatting(before:Block,fragment:Block):Block {
 const root=document.createElement('div'),html=formatOf(before,'content',before.content);
 if(html)root.innerHTML=html;else root.textContent=before.content;
 const existing=!!before.content.trim()||!!root.querySelector('[data-mec-image],[data-answer-field],table');
 if(!existing)root.replaceChildren();
 const prefix=existing?editableText(root):'';
 const separator=existing&&!prefix.endsWith('\n')&&!fragment.content.startsWith('\n')?'\n':'';
 root.append(document.createTextNode(separator+fragment.content));
 const content=editableText(root);
 return {...before,content,items:[...before.items,...fragment.items],...formatPatch(before,'content',content,root.innerHTML)};
}

// Formatting may be discarded, but not embedded images or authored answer fields.
export function losesEmbeddedContent(before:Block,after:Block){
 const ids=(block:Block)=>{const root=document.createElement('div');root.innerHTML=formatOf(block,'content',block.content)||'';return Array.from(root.querySelectorAll<HTMLElement>('[data-mec-image],[data-answer-field]')).map(node=>node.dataset.mecImage?'image:'+node.dataset.mecImage:'field:'+node.dataset.answerField);};
 const remaining=ids(after);return ids(before).some(id=>{const index=remaining.indexOf(id);if(index<0)return true;remaining.splice(index,1);return false;});
}
