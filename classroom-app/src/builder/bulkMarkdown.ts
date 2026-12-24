import {choiceMarker,choiceSplit,wholeChoice} from './inlineChoiceMarkers.ts';
import type {Block} from '../planning/model';
import {blockExchangeMarkdown} from '../exchange/inlineMarkdown';
import {editableText,formatOf,formatPatch,sanitizeHtml} from './textFormatting';
import {entries,token,parseInlineChoices,materializeInlineChoices,serializeInlineChoices} from './inlineChoiceBulk';
import {parseTypedGaps,materializeTypedGaps,serializeTypedGaps} from './typedGapBulk';
import {preserveInlineFormatting} from './inlineChoiceBulkFormatting';

// The existing answer parser must run first. This adapter does not parse answer labels.
// The gap dialect reserves **answer**; a simple [b]...[/b] alias is recognized only
// in surrounding text, outside escaped characters and inline/fenced code.
function gapBold(source:string){
 return source.replace(/\\[\s\S]|`{3,}[\s\S]*?`{3,}|~{3,}[\s\S]*?~{3,}|`[^`\r\n]*`|\[b\]([^\[\]\\*\x60\r\n]+)\[\/b\]/g,(whole,body:string|undefined)=>body===undefined?whole:'**'+body+'**');
}
export function hasExistingRichFormatting(block:Block){
 const html=formatOf(block,'content',block.content);
 if(!html)return false;
 const root=document.createElement('div');root.innerHTML=html;
 return Array.from(root.querySelectorAll('*')).some(el=>!['DIV','P','BR','SPAN'].includes(el.tagName)||el.attributes.length>0);
}
export function formattedBulkBlock(block:Block,kind:'gap'|'choice'):Block|null{
 const source=kind==='gap'?gapBold(block.content):block.content;
 const rich=blockExchangeMarkdown(source);
 const root=document.createElement('div');
 if(rich)root.innerHTML=sanitizeHtml(rich.html);else root.textContent=source;
 const pattern=kind==='gap'?/_{2,}/g:choiceMarker;
 const expected=kind==='gap'?block.items.map(()=> '____'):entries(block).map(item=>token(item.inlineChoiceId));
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node:Node|null;const found:string[]=[];
 while(node=walker.nextNode()){
  const matches=(node.textContent||'').match(pattern)||[];
  if(matches.length&&node.parentElement?.closest('[data-spoiler],a,code,pre'))return null;
  found.push(...matches);
 }
 const content=editableText(root),plainTokens=content.match(pattern)||[];
 if(found.length!==expected.length||found.some((v,i)=>v!==expected[i])||plainTokens.length!==expected.length||plainTokens.some((v,i)=>v!==expected[i]))return null;
 // Invalid/unclosed underline must not be interpreted as a gap. All tokens
 // must have survived once, in order, as complete text-node placeholders.
 return {...block,content,...formatPatch(block,'content',content,root.innerHTML)};
}

// Plain edits continue through the existing rich-DOM preservation path. New
// Markdown formatting may replace a plain exercise, but replacing rich content
// requires explicit confirmation until a lossless roundtrip is available.
export function resolveBulkMarkdown(before:Block,formatted:Block,verifiedRoundtrip=false):Block|null{
 if(verifiedRoundtrip)return formatted;
 if(hasExistingRichFormatting(formatted))return hasExistingRichFormatting(before)?null:formatted;
 const plain={...before,content:formatted.content,items:formatted.items};
 return preserveInlineFormatting(before,plain);
}


// Export only representations whose full parse/materialize/sanitize roundtrip
// reproduces the saved plain text, answer identities and formatting exactly.
// Unsupported DOM stays on the existing guarded plain-edit path.
export function exportBulkMarkdown(block:Block,kind:'gap'|'choice'):string|null{
 const html=formatOf(block,'content',block.content);
 if(!html||html.length>200000||!hasExistingRichFormatting(block))return null;
 const root=document.createElement('div');root.innerHTML=html;
 let gapIndex=0;
 const literal=(s:string)=>s.replace(/[\\*_=~|\x60\[\]]/g,'\\$&');
 function text(s:string):string{
  return s.split(kind==='gap'?/(_{2,})/g:choiceSplit).map(part=>{
   if(kind==='gap'&&/^_{2,}$/.test(part)){
    const item=block.items[gapIndex++];if(!item)throw Error('Missing gap');
    return serializeTypedGaps({...block,content:part,items:[item]});
   }
   if(kind==='choice'&&wholeChoice.test(part)){
    if(!entries(block).some(item=>token(item.inlineChoiceId)===part))throw Error('Missing choice');
    return serializeInlineChoices({...block,content:part});
   }
   return literal(part);
  }).join('');
 }
 const children=(node:Node)=>Array.from(node.childNodes).map(inline).join('');
 function inline(node:Node):string{
  if(node.nodeType===3)return text(node.textContent||'');
  if(!(node instanceof HTMLElement))throw Error('Unsupported node');
  const body=children(node);
  if(!node.attributes.length){
   if(node.tagName==='BR')return '\n';
   if(['STRONG','B'].includes(node.tagName))return kind==='gap'?'[b]'+body+'[/b]':'**'+body+'**';
   if(['EM','I'].includes(node.tagName))return '*'+body+'*';
   if(node.tagName==='U')return '__'+body+'__';
   if(['S','STRIKE'].includes(node.tagName))return '~~'+body+'~~';
  }
  if(node.tagName==='SPAN'&&node.attributes.length===1){
   if(node.dataset.spoiler==='true')return '||'+body+'||';
   if(node.hasAttribute('style')&&node.style.length===1&&node.style.backgroundColor==='rgb(243, 223, 171)')return '=='+body+'==';
  }
  throw Error('Unsupported inline formatting');
 }
 function list(el:HTMLElement,depth=0):string{
  if(el.attributes.length||depth>8)throw Error('Unsupported list');
  return Array.from(el.children).map((li,i)=>{
   if(li.tagName!=='LI'||li.attributes.length)throw Error('Unsupported list item');
   const nodes=Array.from(li.childNodes),nested=nodes.filter(n=>n instanceof HTMLElement&&['UL','OL'].includes(n.tagName)) as HTMLElement[];
   if(nested.length>1||(nested.length&&nodes.at(-1)!==nested[0]))throw Error('Unsupported nested list');
   const body=nodes.filter(n=>n!==nested[0]).map(inline).join('');
   if(body.includes('\n'))throw Error('Multiline list item');
   return '  '.repeat(depth)+(el.tagName==='UL'?'- ':String(i+1)+'. ')+body+(nested.length?'\n'+list(nested[0],depth+1):'');
  }).join('\n');
 }
 function table(el:HTMLTableElement):string{
  if(!el.tHead||el.tHead.rows.length!==1||el.tBodies.length!==1)throw Error('Unsupported table');
  const rows=Array.from(el.rows),width=rows[0].cells.length;
  if(width<2||width>50||rows.some(row=>row.cells.length!==width))throw Error('Unsupported table shape');
  const rendered=rows.map(row=>'| '+Array.from(row.cells).map(cell=>{
   const value=children(cell);
   if(value.includes('\n'))throw Error('Multiline table cell');
   return value;
  }).join(' | ')+' |');
  const separator=Array.from(rows[0].cells).map(cell=>cell.style.textAlign==='center'?':---:':cell.style.textAlign==='right'?'---:':cell.style.textAlign==='left'?':---':'---');
  rendered.splice(1,0,'| '+separator.join(' | ')+' |');
  return rendered.join('\n');
 }
 function top(node:Node):string{
  if(node instanceof HTMLElement){
   if(/^H[123]$/.test(node.tagName)&&!node.attributes.length)return '#'.repeat(Number(node.tagName[1]))+' '+children(node);
   if(['UL','OL'].includes(node.tagName))return list(node);
   if(node.tagName==='TABLE')return table(node as HTMLTableElement);
   if(node.tagName==='BLOCKQUOTE'&&!node.attributes.length)return children(node).split('\n').map(line=>'> '+line).join('\n');
   if(node.tagName==='HR'&&!node.attributes.length)return '---';
  }
  return inline(node);
 }
 const canonical=(value:string)=>{
  const div=document.createElement('div');div.innerHTML=value;
  for(const el of div.querySelectorAll('b,i,strike')){
   const replacement=document.createElement(el.tagName==='B'?'strong':el.tagName==='I'?'em':'s');
   for(const attr of Array.from(el.attributes))replacement.setAttribute(attr.name,attr.value);
   replacement.append(...Array.from(el.childNodes));el.replaceWith(replacement);
  }
  return div.innerHTML;
 };
 try{
  const source=Array.from(root.childNodes).map(top).join('');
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
  return canonical(formatOf(candidate,'content',candidate.content)||'')===canonical(html)?source:null;
 }catch{return null;}
}
