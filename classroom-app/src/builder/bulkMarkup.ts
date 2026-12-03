import type {Block} from '../planning/model';
import {ordinaryMarkupHtml} from './profiprofitMarkup';
import {editableText,formatOf,formatPatch} from './textFormatting';
import {entries,token,parseInlineChoices,materializeInlineChoices,serializeInlineChoices} from './inlineChoiceBulk';
import {parseTypedGaps,materializeTypedGaps,serializeTypedGaps} from './typedGapBulk';

// Parse the exercise's answer syntax first. Only the surrounding text reaches
// the markup parser. Reject split or extra placeholders before storing HTML.
export function formattedBulkBlock(block:Block,kind:'gap'|'choice'):Block|null{
 const root=document.createElement('div');root.innerHTML=ordinaryMarkupHtml(block.content);
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node:Node|null;const found:string[]=[];
 while(node=walker.nextNode()){
  const value=node.textContent||'';
  const matches=kind==='gap'?(value.match(/_{2,}/g)||[]):(value.match(/⟦choice:[a-f0-9-]+⟧/g)||[]);
  if(matches.length&&node.parentElement?.closest('[data-spoiler]'))return null;
  found.push(...matches);
 }
 const expected=kind==='gap'?block.items.map(()=> '____'):entries(block).map(item=>token(item.inlineChoiceId));
 if(found.length!==expected.length||found.some((v,i)=>v!==expected[i]))return null;
 const content=editableText(root);
 return {...block,content,...formatPatch(block,'content',content,root.innerHTML)};
}
export function hasExistingRichFormatting(block:Block){
 const html=formatOf(block,'content',block.content);
 if(!html)return false;
 const root=document.createElement('div');root.innerHTML=html;
 return Array.from(root.querySelectorAll('*')).some(el=>!['DIV','P','BR','SPAN'].includes(el.tagName)||el.attributes.length>0);
}

// Convert only the losslessly representable subset of stored HTML. The
// exercise parsers verify the answer syntax and the reconstructed DOM must
// match exactly before the rich-text editor can be opened in markup mode.
export function exportBulkMarkup(block:Block,kind:'gap'|'choice'):string|null{
 const html=formatOf(block,'content',block.content);
 if(!html||!hasExistingRichFormatting(block))return null;
 const root=document.createElement('div');root.innerHTML=html;
 let gapIndex=0;
 const literal=(s:string)=>s.replace(/[\\*_[\]~|=#-]/g,'\\$&');
 const text=(s:string)=>s.split(kind==='gap'?/(_{2,})/g:/(⟦choice:[a-f0-9-]+⟧)/g).map(part=>{
  if(kind==='gap'&&/^_{2,}$/.test(part)){
   const item=block.items[gapIndex++];if(!item)throw Error('Missing gap');
   return serializeTypedGaps({...block,content:part,items:[item]});
  }
  if(kind==='choice'&&/^⟦choice:[a-f0-9-]+⟧$/.test(part)){
   if(!entries(block).some(item=>token(item.inlineChoiceId)===part))throw Error('Missing choice');
   return serializeInlineChoices({...block,content:part});
  }
  return literal(part);
 }).join('');
 const wrap=(s:string,a:string,b=a)=>a+s+b;
 function inline(node:Node):string{
  if(node.nodeType===3)return text(node.textContent||'');
  if(!(node instanceof HTMLElement))throw Error('Unsupported node');
  const body=Array.from(node.childNodes).map(inline).join('');
  if(node.tagName==='BR'&&!node.attributes.length)return '\n';
  if(!node.attributes.length){
   if(['STRONG','B'].includes(node.tagName))return wrap(body,'[b]','[/b]');
   if(['EM','I'].includes(node.tagName))return wrap(body,'*');
   if(node.tagName==='U')return wrap(body,'__');
   if(['S','STRIKE'].includes(node.tagName))return wrap(body,'~~');
  }
  if(node.tagName==='SPAN'&&node.attributes.length===1){
   if(node.dataset.spoiler==='true')return wrap(body,'||');
   if(node.hasAttribute('style')&&node.style.length===1){
    if(node.style.backgroundColor==='rgb(243, 223, 171)')return wrap(body,'==');
    const rgb=node.style.color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
    if(rgb)return wrap(body,'[color=#'+rgb.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join('')+']','[/color]');
   }
  }
  throw Error('Unsupported formatting');
 }
 try{
  let source='',previousBlock=false;
  for(const node of Array.from(root.childNodes)){
   const structural=node instanceof HTMLElement&&['H2','H3','UL','OL','TABLE'].includes(node.tagName);
   if(structural){
    if(source&&!source.endsWith('\n'))source+='\n';
    const el=node as HTMLElement;
    if(el.tagName!=='TABLE'&&el.attributes.length)throw Error('Unsupported block');
    if(el.tagName==='TABLE'){
     const table=el as HTMLTableElement;
     if(!table.tHead||table.tHead.rows.length!==1||table.tBodies.length!==1)throw Error('Unsupported table');
     const rows=Array.from(table.rows);
     const width=rows[0].cells.length;
     if(width<2||rows.some(row=>row.cells.length!==width))throw Error('Unsupported table shape');
     const rendered=rows.map(row=>'| '+Array.from(row.cells).map(cell=>{
      const value=Array.from(cell.childNodes).map(inline).join('');
      if(value.includes('\n'))throw Error('Multiline table cell');
      return value;
     }).join(' | ')+' |');
     rendered.splice(1,0,'| '+Array(width).fill('---').join(' | ')+' |');
     source+=rendered.join('\n');
    }else if(el.tagName==='H2'||el.tagName==='H3')source+=(el.tagName==='H2'?'## ':'### ')+Array.from(el.childNodes).map(inline).join('');
    else source+=Array.from(el.children).map((li,i)=>{
     if(li.tagName!=='LI'||li.attributes.length)throw Error('Unsupported list');
     return (el.tagName==='UL'?'- ':String(i+1)+'. ')+Array.from(li.childNodes).map(inline).join('');
    }).join('\n');
   }else{if(previousBlock)source+='\n';source+=inline(node);}
   previousBlock=structural;
  }
  let materialized:Block;
  if(kind==='gap'){
   const parsed=parseTypedGaps(source,true);if(!parsed.ok)return null;
   materialized=materializeTypedGaps(block,parsed);
  }else{
   const parsed=parseInlineChoices(source,true);if(!parsed.ok)return null;
   materialized=materializeInlineChoices(block,parsed.parts);
  }
  const candidate=formattedBulkBlock(materialized,kind);
  if(!candidate||candidate.content!==block.content||candidate.items.length!==block.items.length||!candidate.items.every((item,i)=>item===block.items[i]))return null;
  const canonical=(value:string)=>{const container=document.createElement('div');container.innerHTML=value;
   for(const el of container.querySelectorAll('b,i,strike')){const replacement=document.createElement(el.tagName==='B'?'strong':el.tagName==='I'?'em':'s');for(const attr of Array.from(el.attributes))replacement.setAttribute(attr.name,attr.value);replacement.append(...Array.from(el.childNodes));el.replaceWith(replacement);}
   return container.innerHTML;};
  return canonical(formatOf(candidate,'content',candidate.content)||'')===canonical(html)?source:null;
 }catch{return null;}
}
