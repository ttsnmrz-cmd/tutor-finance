import type {VocabularySet} from './vocabularyModel.ts';

export type SetLink={id:string;name:string;count:number;missing?:boolean};
export type WordMode='words'|'pictures'|'translations'|'memory'|'code';
export type SourceSelection={sources:SetLink[];pool:string[][]};

export function resolveSets(links:SetLink[],sets:VocabularySet[]):SourceSelection{
 const byId=new Map(sets.map(s=>[s.id,s]));
 const pool:string[][]=[];
 const sources=links.map(link=>{
  const set=byId.get(link.id);
  if(!set)return {...link,missing:true};
  pool.push(...set.pairs);
  return {id:set.id,name:set.name,count:set.pairs.length};
 });
 return {sources,pool};
}

export function eligibleWords(pool:string[][],mode:WordMode){
 const unique=new Map<string,string[]>(),skipped=new Map<string,string>();
 for(const [raw,image='',translation=''] of pool){
  const word=raw.trim(),key=word.normalize('NFKC').toLowerCase();
  if(!key||unique.has(key))continue;
  const fits=mode==='pictures'?image.trim():mode==='translations'?translation.trim():
   mode==='memory'?image.trim()||translation.trim():mode==='code'?/^[A-Z]{1,24}$/.test(word.toUpperCase()):true;
  if(!fits){skipped.set(key,word);continue;}
  skipped.delete(key);
  unique.set(key,[word,image,translation]);
 }
 return {pairs:[...unique.values()],skipped:[...skipped.values()]};
}
