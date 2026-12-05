import type {Block,Item} from '../planning/model';

type Parsed={ok:true;content:string;answers:string[]}|{ok:false;line:number;code:'unclosed'|'empty'|'multiline'|'raw-gap'|'ambiguous'};
const escape=(s:string)=>s.replace(/[\\*]/g,'\\$&');
export function serializeTypedGaps(block:Block){
 let index=0;
 return block.content.split(/(_{2,})/g).map(part=>{
  if(!/^_{2,}$/.test(part))return escape(part);
  const item=block.items[index++];
  return '**'+escape(item?.expected??item?.prompt??'')+'**';
 }).join('');
}
export function parseTypedGaps(input:string,markdown=false):Parsed{
 const source=input.replace(/\r\n?/g,'\n');
 let content='',answer='',open=false,line=1,start=1;
 const answers:string[]=[];
 for(let i=0;i<source.length;i++){
  const c=source[i];
  if(c==='\\'&&/[\\*]/.test(source[i+1]||'')){
   const value=source[++i];if(open)answer+=value;else content+=(markdown?'\\':'')+value;continue;
  }
  if(c==='*'&&source[i+1]==='*'){
   if(markdown&&source[i+2]==='*')return {ok:false,line,code:'ambiguous'};
   i++;
   if(!open){open=true;start=line;answer='';}
   else{
    const trimmed=answer.trim();
    if(!trimmed)return {ok:false,line:start,code:'empty'};
    if(content.endsWith('_'))return {ok:false,line:start,code:'raw-gap'};
    answers.push(trimmed);content+='____';open=false;
   }
   continue;
  }
  if(c==='\n'){if(open)return {ok:false,line:start,code:'multiline'};line++;}
  if(!open&&c==='_'&&(source[i+1]==='_'||content.endsWith('_'))){
   if(markdown&&source.slice(i).startsWith('__')&&!source.slice(i).startsWith('___')&&!content.endsWith('_')){content+='__';i++;continue;}
   return {ok:false,line,code:'raw-gap'};
  }
  if(open)answer+=c;else content+=c;
 }
 if(open)return {ok:false,line:start,code:'unclosed'};
 return {ok:true,content,answers};
}
export function materializeTypedGaps(block:Block,parsed:Extract<Parsed,{ok:true}>):Block{
 const old=block.items,used=new Set<number>();
 const matched=parsed.answers.map(answer=>{
  const index=old.findIndex((item,i)=>!used.has(i)&&(item.expected??item.prompt)===answer);
  if(index>=0)used.add(index);
  return index;
 });
 const items:Item[]=parsed.answers.map((answer,i)=>{
  let index=matched[i];
  // Retain field-size metadata for an edited answer in the same position,
  // but never move metadata away from an unchanged answer matched above.
  if(index<0&&old.length===parsed.answers.length&&!used.has(i)){index=i;used.add(i);}
  const previous=index>=0?old[index]:undefined;
  if(previous&&(previous.expected??previous.prompt)===answer)return previous;
  return {...(previous||{}),prompt:answer,expected:answer,options:undefined};
 });
 return {...block,content:parsed.content,items};
}
