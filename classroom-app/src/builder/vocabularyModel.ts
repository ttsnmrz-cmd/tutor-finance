// Existing pairs are [word, picture]. The optional third field is the translation.
export type Properties={audience:string;levels:string[];study:string;translation:string;tags:string[]};
export type VocabularySet={id:string;name:string;pairs:string[][];properties?:Properties;created_at?:string;updated_at?:string};
export const levels=['A1','A2','B1','B2','C1','C2'];
export const columns='id,name,pairs,properties,created_at,updated_at';
export function properties(set:VocabularySet):Properties{
 const p=set.properties;
 return {audience:p?.audience||'all',levels:levels.filter(l=>p?.levels?.includes(l)),study:p?.study||'',translation:p?.translation||'',tags:Array.isArray(p?.tags)?p.tags:[]};
}
export function combine(sets:VocabularySet[]):VocabularySet{
 const pairs=new Map<string,string[]>();
 for(const set of sets)for(const [word,picture='',translation=''] of set.pairs){
  const pair=[word,picture,translation];
  pairs.set(JSON.stringify(pair),pair);
 }
 return {id:'',name:sets.map(s=>s.name).join(' · '),pairs:[...pairs.values()]};
}
export function bulkPairs(raw:string,original:string[][]){
 const pictures=new Map(original.map(([word,image])=>[word,image]));
 return raw.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
  const [word,...parts]=line.split(/\t|\s*\|\s*/);
  return [word.trim(),pictures.get(word.trim())||'',parts.join('|').trim()];
 });
}
export const isPicture=(value:string)=>/^(https:\/\/|data:image\/webp;base64,)/i.test(value);
export const byLevel=(s:VocabularySet)=>levels.findIndex(l=>properties(s).levels.includes(l))+1||7;

export function vocabularyHref(id?:string){
 return '/materials?vocabulary='+encodeURIComponent(id||'');
}
