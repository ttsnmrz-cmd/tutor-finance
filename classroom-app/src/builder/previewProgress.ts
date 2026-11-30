import type {Block} from '../planning/model';

type PreviewProgress={answers:Record<string,unknown>;passed:string[]};
type StoredProgress=PreviewProgress&{version:1;blocks:Record<string,string>};
const empty=():PreviewProgress=>({answers:{},passed:[]});

// Stable across JSON object property ordering and database round trips.
// A change to an exercise invalidates only that exercise's test attempt.
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&typeof value==='object'){
  const object=value as Record<string,unknown>;
  return '{'+Object.keys(object).filter(k=>object[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(object[k])).join(',')+'}';
 }
 return JSON.stringify(value)??'null';
}
function fingerprint(block:Block){
 const text=canonical(block);let a=2166136261,b=0x9e3779b9;
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,0x85ebca6b);}
 return text.length+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);
}
function signatures(blocks:readonly Block[]){return Object.fromEntries(blocks.map(block=>[block.id,fingerprint(block)]));}
export function previewProgressKey(scope:string,homeworkPreview:boolean){
 return 'pp-teacher-preview-progress:v1:'+JSON.stringify([scope,homeworkPreview?'homework':'lesson']);
}
export function readPreviewProgress(key:string,blocks:readonly Block[]):PreviewProgress{
 try{
  const value=JSON.parse(localStorage.getItem(key)||'null') as StoredProgress|null;
  if(!value||value.version!==1||!value.blocks||!value.answers||typeof value.answers!=='object'||Array.isArray(value.answers)||!Array.isArray(value.passed))return empty();
  const current=signatures(blocks);
  const valid=new Set(Object.keys(current).filter(id=>current[id]===value.blocks[id]));
  return {answers:Object.fromEntries(Object.entries(value.answers).filter(([k])=>valid.has(k.split(':')[0]))),passed:value.passed.filter(id=>typeof id==='string'&&valid.has(id))};
 }catch{return empty();}
}
export function writePreviewProgress(key:string,blocks:readonly Block[],progress:PreviewProgress):boolean{
 try{
  const current=signatures(blocks),ids=new Set(Object.keys(current));
  const value:StoredProgress={version:1,blocks:current,answers:Object.fromEntries(Object.entries(progress.answers).filter(([k])=>ids.has(k.split(':')[0]))),passed:progress.passed.filter(id=>ids.has(id))};
  localStorage.setItem(key,JSON.stringify(value));return true;
 }catch{return false;}
}
