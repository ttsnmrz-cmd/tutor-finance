import type {Block} from '../planning/model';
import {blockExchangeMarkdown} from '../exchange/inlineMarkdown';
import {editableText,formatOf,formatPatch,sanitizeHtml} from './textFormatting';
import {entries,token} from './inlineChoiceBulk';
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
 const pattern=kind==='gap'?/_{2,}/g:/⟦choice:[a-f0-9-]+⟧/g;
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
export function resolveBulkMarkdown(before:Block,formatted:Block):Block|null{
 if(hasExistingRichFormatting(formatted))return hasExistingRichFormatting(before)?null:formatted;
 const plain={...before,content:formatted.content,items:formatted.items};
 return preserveInlineFormatting(before,plain);
}
