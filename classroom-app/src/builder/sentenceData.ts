import {seededShuffle} from './liveAnswers';
import type {Item} from '../planning/model';
export type SentenceTile={id:string;parts:string[];editorFormatting?:Record<string,{plain:string;html:string}>};
export type SentenceItem=Item&{sentenceHint?:string;sentenceId:string;sentenceTiles:SentenceTile[]};
export const tileText=(tile:SentenceTile)=>tile.parts.join(' ');
export function rebuildSentence(text:string,old:SentenceTile[]=[]):SentenceTile[]{
 const words=text.match(/\S+/g)||[],used=new Set<string>(),tiles:SentenceTile[]=[];
 for(let i=0;i<words.length;){const found=old.find(t=>!used.has(t.id)&&t.parts.length>0&&t.parts.every((p,j)=>words[i+j]===p));
 if(found){tiles.push({...found,parts:[...found.parts]});used.add(found.id);i+=found.parts.length;}else{tiles.push({id:crypto.randomUUID(),parts:[words[i]]});i++;}}
 return tiles;
}
export function updateSentence(item:SentenceItem,tiles:SentenceTile[]):SentenceItem{const prompt=tiles.map(tileText).join(' ');return {...item,prompt,expected:prompt,options:tiles.map(tileText),sentenceTiles:tiles};}
export function blankSentence(text=''):SentenceItem{return updateSentence({sentenceId:crypto.randomUUID(),sentenceTiles:[],prompt:''},rebuildSentence(text));}
// Bulk syntax follows Build a Word. Only a separate pipe is a delimiter.
export function sentenceRow(source:string){
 const match=/^(.*?)\s+\|(?:\s+|$)(.*)$/.exec(source);
 return {answer:(match?.[1]??source).trim(),hint:match?.[2].trim()||''};
}
export function sentenceLine(item:SentenceItem){
 return item.prompt+(item.sentenceHint?.trim()?' | '+item.sentenceHint.trim():'');
}
export function readSentence(item:SentenceItem):SentenceItem{
 const answer=item.sentenceTiles.map(tileText).join(' ');
 const clean=(s:string)=>s.trim().replace(/\s+/g,' ');
 const prompt=clean(item.prompt);
 if(item.sentenceHint!==undefined)return item;
 // Older imports may have a separate question, while Builder mirrored the answer.
 if(prompt!==answer && (!item.expected||clean(item.expected)===answer))
  return {...item,prompt:answer,sentenceHint:item.prompt.trim()};
 const row=sentenceRow(answer);
 const divider=item.sentenceTiles.findIndex(t=>tileText(t)==='|');
 if(divider>0&&prompt===answer){
  return updateSentence({...item,sentenceHint:row.hint},item.sentenceTiles.slice(0,divider));
 }
 return item;
}

export function shuffledTiles(tiles:SentenceTile[],seed='sentence'){
 const words=tiles.map(tileText);
 const pairs=new Set(words.slice(1).map((w,i)=>JSON.stringify([words[i],w])));
 let best=tiles,lowest=Infinity;
 // Penalize both fixed words and intact phrases, including shifted runs.
 for(let attempt=0;attempt<=12;attempt++){
  const order=attempt===12?[...tiles].reverse():seededShuffle(tiles,seed+':'+attempt);
  const labels=order.map(tileText);
  let fixed=0,adjacent=0;
  labels.forEach((word,i)=>{
   if(word===words[i])fixed++;
   if(i&&pairs.has(JSON.stringify([labels[i-1],word])))adjacent++;
  });
  const score=fixed===words.length?Infinity:fixed+adjacent;
  if(score<lowest){best=order;lowest=score;}
  if(lowest<=Math.floor(words.length/3))break;
 }
 return best.map(t=>t.id);
}
