import type {Block} from '../planning/model';
import {ordinaryMarkupHtml} from './profiprofitMarkup';
import {editableText,formatOf,formatPatch} from './textFormatting';
import {entries,token} from './inlineChoiceBulk';

// Parse the exercise's answer syntax first. Only the surrounding text reaches
// the markup parser. Reject split or extra placeholders before storing HTML.
export function formattedBulkBlock(block:Block,kind:'gap'|'choice'):Block|null{
 const root=document.createElement('div');root.innerHTML=ordinaryMarkupHtml(block.content);
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node:Node|null;const found:string[]=[];
 while(node=walker.nextNode()){
  const value=node.textContent||'';
  if(kind==='gap')found.push(...(value.match(/_{2,}/g)||[]));
  else found.push(...(value.match(/⟦choice:[a-f0-9-]+⟧/g)||[]));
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
