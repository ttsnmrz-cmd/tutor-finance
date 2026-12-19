import {labelMarkdown} from './richClipboard';
import {bulkLabel,serializeBulkLabel} from './structuredBulkMarkdown';
import {formatPatch,sanitizeHtml} from './textFormatting';
import {sentenceRow,sentenceLine,blankSentence,rebuildSentence,updateSentence,tileText,type SentenceItem,type SentenceTile} from './sentenceData';

// The stored tile boundaries, not Markdown delimiters, determine grouping.
// Export each tile independently; unsupported styles remain in Manual Input.
export function serializeSentenceBulk(item:SentenceItem):string{
 const source=item.sentenceTiles.map(tile=>serializeBulkLabel(bulkLabel(tile,'text',tileText(tile)))).join(' ');
 // Adjacent markers or literal text can be ambiguous. Fall back to the
 // original sentence rather than showing a representation that changes it.
 const parsed=labelMarkdown(source);
 return sentenceLine({...item,prompt:parsed?.plain===item.prompt?source:item.prompt});
}

// Slice the shared inline parser's DOM into the existing tile boundaries.
// No tags or Markdown syntax become spelling/order keys.
function formattedTiles(source:string,old:SentenceTile[],rich=labelMarkdown(source)):SentenceTile[]{
 const plain=rich?.plain??source;
 const tiles=rebuildSentence(plain,old);
 if(!rich)return tiles;
 const root=document.createElement('div');root.innerHTML=rich.html;
 if(root.textContent!==plain)return tiles;
 const words=Array.from(plain.matchAll(/\S+/g));
 let word=0;
 function slice(start:number,end:number):string{
  let offset=0;
  function copy(node:Node):Node|null{
   if(node.nodeType===3){
    const value=node.textContent||'',from=offset;offset+=value.length;
    const part=value.slice(Math.max(0,start-from),Math.max(0,Math.min(value.length,end-from)));
    return part?document.createTextNode(part):null;
   }
   if(!(node instanceof HTMLElement))return null;
   const el=node.cloneNode(false) as HTMLElement;
   for(const child of node.childNodes){const part=copy(child);if(part)el.append(part);}
   return el.childNodes.length?el:null;
  }
  const out=document.createElement('div');
  for(const node of root.childNodes){const part=copy(node);if(part)out.append(part);}
  const html=sanitizeHtml(out.innerHTML);
  // Preserve old styles for untouched plain tiles. Explicit inline styles
  // replace only the matched tile's presentation, never its identity.
  if(!out.querySelector('*'))return '';
  return html;
 }
 return tiles.map(tile=>{
  const first=words[word],last=words[word+tile.parts.length-1];word+=tile.parts.length;
  if(!first||!last)return tile;
  const start=first.index!,end=last.index!+last[0].length;
  if(plain.slice(start,end)!==tileText(tile))return tile;
  const html=slice(start,end);
  return html?{...tile,...formatPatch(tile,'text',tileText(tile),html)}:tile;
 });
}

export function reconcileSentenceBulk(items:SentenceItem[],value:string,markdown=true):SentenceItem[]{
 const sources=value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const rows=sources.map(sentenceRow);
 const exported=items.map(item=>markdown?serializeSentenceBulk(item):sentenceLine(item)),used=new Set<number>();
 const plain=rows.map(({answer:source})=>markdown?(labelMarkdown(source)?.plain??source):source);
 const matches=sources.map(source=>{
  const i=items.findIndex((_,j)=>!used.has(j)&&exported[j]===source);
  if(i>=0)used.add(i);return i;
 });
 for(let i=0;i<sources.length;i++){
  if(matches[i]>=0)continue;
  const j=items.findIndex((item,k)=>!used.has(k)&&item.prompt.trim()===rows[i].answer);
  if(j>=0){used.add(j);matches[i]=j;}
 }
 for(let i=0;i<sources.length;i++){
  if(matches[i]>=0)continue;
  const j=items.findIndex((item,k)=>!used.has(k)&&item.prompt.trim()===plain[i]);
  if(j>=0){used.add(j);matches[i]=j;}
 }
 return rows.map(({answer:source,hint},i)=>{
  const old=items[matches[i]];
  if(old&&(sources[i]===exported[matches[i]]||source===old.prompt.trim()))
   return (old.sentenceHint||'')===hint?old:{...old,sentenceHint:hint};
  const item=old??blankSentence();
  const tiles=markdown?formattedTiles(source,item.sentenceTiles):rebuildSentence(source,item.sentenceTiles);
  return updateSentence({...item,sentenceHint:hint},tiles);
 });
}

// Apply only the clipboard fragment, not pre-existing literal Markdown.
// The sentence authoring textarea stays plain; styles belong to its tiles.
export function pasteSentenceMarkdown(item:SentenceItem,before:string,source:string,after:string):SentenceItem|null{
 const parsed=labelMarkdown(source.replace(/[\r\n\u2028\u2029]+/g,' '));
 if(!parsed)return null;
 const root=document.createElement('div'),fragment=document.createElement('template');fragment.innerHTML=parsed.html;
 root.append(document.createTextNode(before),fragment.content,document.createTextNode(after));
 const plain=before+parsed.plain+after;
 return updateSentence(item,formattedTiles(plain,item.sentenceTiles,{plain,html:root.innerHTML}));
}
