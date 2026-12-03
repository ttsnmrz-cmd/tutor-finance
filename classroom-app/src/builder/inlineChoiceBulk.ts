import type {Block} from '../planning/model';
import {answerIndex,type ChoiceItem} from './choiceData';

export type InlineItem=ChoiceItem&{inlineChoiceId:string;originalHtml?:string};
export const token=(id:string)=>'⟦choice:'+id+'⟧';
export const entries=(block:Block)=>block.items as InlineItem[];
const escape=(text:string)=>text.replace(/[\\[\]|*]/g,'\\$&');

export function serializeInlineChoices(block:Block){
 const items=new Map(entries(block).map(item=>[item.inlineChoiceId,item]));
 return block.content.split(/(⟦choice:[a-f0-9-]+⟧)/g).map(part=>{
  const item=part.startsWith('⟦choice:')?items.get(part.slice(8,-1)):undefined;
  return item?'['+(item.options||[]).map((option,i)=>(i===answerIndex(item)?'*':'')+escape(option)).join(' | ')+']':escape(part);
 }).join('');
}

type Choice={options:string[];correct:number};
type ErrorCode='syntax'|'unclosed'|'few'|'empty'|'missing'|'multiple';
type Result={ok:true;parts:(string|Choice)[];count:number}|{ok:false;code:ErrorCode;line:number;item:number;count:number};
export function parseInlineChoices(source:string,markup=false):Result{
 const parts:(string|Choice)[]=[];
 let line=1,itemLine=1,count=0,options:string[]|null=null,correct:number[]=[];
 let buffer='',marked=false,slashMode=false;
 const error=(code:ErrorCode):Result=>({ok:false,code,line:options?itemLine:line,item:count+1,count});
 const option=()=>{if(marked)correct.push(options!.length);options!.push(buffer.trim());buffer='';marked=false;};
 source=source.replace(/\r\n?/g,'\n');
 for(let i=0;i<source.length;i++){
  const c=source[i];
  if(c==='\\'&&/[\\[\]|*]/.test(source[i+1]||'')){if(markup&&!options)buffer+=c;buffer+=source[++i];continue;}
  if(markup&&!options&&c==='['){
   const marker=source.slice(i).match(/^\[(?:b|\/b|color=#[a-fA-F0-9]{6}|\/color)\]/);
   if(marker){buffer+=marker[0];i+=marker[0].length-1;continue;}
  }
  if(c==='⟦'&&source.startsWith('⟦choice:',i))return error('syntax');
  if(c==='['){
   if(options)return error('syntax');
   parts.push(buffer);buffer='';options=[];correct=[];itemLine=line;
   // Legacy slash-separated choices are recognized only without an unescaped pipe.
   // Require whitespace on at least one side of slash, so and/or and URLs stay literal.
   let pipe=false;
   for(let j=i+1;j<source.length&&source[j]!==']'&&source[j]!=='\n';j++){
    if(source[j]==='\\'&&/[\\[\]|*]/.test(source[j+1]||'')){j++;continue;}
    if(source[j]==='|'){pipe=true;break;}
   }
   slashMode=!pipe;
  }else if(c===']'){
   if(!options)return error('syntax');
   option();
   if(options.some(o=>!o))return error('empty');
   if(options.length<2)return error('few');
   if(!correct.length)return error('missing');
   if(correct.length>1)return error('multiple');
   parts.push({options,correct:correct[0]});count++;options=null;
  }else if(options&&(c==='|'||slashMode&&c==='/'&&(/\s/.test(source[i-1]||'')||/\s/.test(source[i+1]||''))))option();
  else if(c==='*'&&options&&!buffer.trim()){
   if(marked)return error('syntax');
   marked=true;
  }else{
   if(c==='\n'){if(options)return error('unclosed');line++;}
   buffer+=c;
  }
 }
 if(options)return error('unclosed');
 parts.push(buffer);
 return {ok:true,parts,count};
}

export function materializeInlineChoices(block:Block,parts:(string|Choice)[]){
 const previous=new Map<string,InlineItem[]>();
 const byId=new Map(entries(block).map(item=>[item.inlineChoiceId,item]));
 const signature=(options:string[]|undefined,correct:number|undefined)=>JSON.stringify([options,correct]);
 for(const match of block.content.matchAll(/⟦choice:([a-f0-9-]+)⟧/g)){
  const item=byId.get(match[1]);if(!item)continue;
  const key=signature(item.options,answerIndex(item));
  const queue=previous.get(key)||[];queue.push(item);previous.set(key,queue);
 }
 const items:InlineItem[]=[];
 const content=parts.map(part=>{
  if(typeof part==='string')return part;
  const old=previous.get(signature(part.options,part.correct))?.shift();
  const correct=part.options[part.correct];
  const item=old||{inlineChoiceId:crypto.randomUUID(),prompt:correct,options:part.options,expected:correct,choiceAnswerIndex:part.correct};
  items.push(item);return token(item.inlineChoiceId);
 }).join('');
 return {...block,content,items};
}
