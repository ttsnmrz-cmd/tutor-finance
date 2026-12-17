// Grouping view model. Metadata is returned by a token-scoped server RPC or synthetic fixtures.
export type PreviewWord={word:string;ipa:string;translation:string};
export type PreviewRow<T extends PreviewWord=PreviewWord>={w:T;i:number};
export type PreviewSource={id:string;title:string;date?:string};
export type PreviewGrouping=Readonly<Record<string,{addedAt?:string;sources:readonly PreviewSource[]}>>;
export type PreviewSort='newest'|'oldest'|'alphabetical';
export const wordKey=(word:string)=>word.trim().toLocaleLowerCase();
const timestamp=(value?:string)=>{const n=value?Date.parse(value):NaN;return Number.isFinite(n)?n:undefined;};
export function sortPreviewRows<T extends PreviewWord>(rows:readonly PreviewRow<T>[],meta:PreviewGrouping,sort:PreviewSort):PreviewRow<T>[]{
 return [...rows].sort((a,b)=>{
  if(sort==='alphabetical')return a.w.word.localeCompare(b.w.word,'en')||a.i-b.i;
  // A new unsaved blank stays reachable. Unknown historical timestamps stay
  // unknown; preserve relative insertion order rather than inventing dates.
  if(!a.w.word.trim()||!b.w.word.trim()){
   if(!a.w.word.trim()&&!b.w.word.trim())return b.i-a.i;
   return !a.w.word.trim()?-1:1;
  }
  const x=timestamp(meta[wordKey(a.w.word)]?.addedAt),y=timestamp(meta[wordKey(b.w.word)]?.addedAt);
  // Equal known timestamps identify an atomic import batch: keep its stored order in both chronological views.
  if(x!==undefined&&x===y)return a.i-b.i;
  const c=x===undefined&&y===undefined?a.i-b.i:x===undefined?-1:y===undefined?1:x-y;
  return sort==='newest'?-c:c;
 });
}
export function groupPreviewRows<T extends PreviewWord>(rows:readonly PreviewRow<T>[],meta:PreviewGrouping,sort:PreviewSort){
 const groups=new Map<string,{id:string;source?:PreviewSource;rows:PreviewRow<T>[]}>();
 for(const row of rows){
  const sources=meta[wordKey(row.w.word)]?.sources||[];
  const unique=[...new Map(sources.filter(s=>s.id).map(s=>[s.id,s])).values()];
  const refs=unique.length?unique.map(source=>({id:'source:'+source.id,source})):[{id:'other',source:undefined}];
  for(const ref of refs){
   let group=groups.get(ref.id);
   if(!group){group={...ref,rows:[]};groups.set(ref.id,group);}
   group.rows.push(row);
  }
 }
 return [...groups.values()].sort((a,b)=>{
  if(!a.source||!b.source)return !a.source&&!b.source?0:!a.source?1:-1;
  const title=a.source.title.localeCompare(b.source.title,'en')||a.id.localeCompare(b.id);
  if(sort==='alphabetical')return title;
  const x=timestamp(a.source.date),y=timestamp(b.source.date);
  if(x===undefined||y===undefined)return x===undefined&&y===undefined?title:x===undefined?1:-1;
  return (sort==='newest'?y-x:x-y)||title;
 });
}
// Localized vocabulary group labels; keep all supported languages in parity.
export const previewGroupLabels={
 en:{back:'Back to words',shortPractice:'Practise',addMenu:'Add words',list:'List',byLesson:'By lesson',collapseAll:'Collapse all',expandAll:'Expand all',other:'Other words',select:'Select words from',practice:'Practise group',noResults:'No matching words'},
 ru:{back:'К списку слов',shortPractice:'Тренировка',addMenu:'Добавить слова',list:'Список',byLesson:'По урокам',collapseAll:'Свернуть все',expandAll:'Развернуть все',other:'Другие слова',select:'Выбрать слова из',practice:'Тренировать группу',noResults:'Слова не найдены'},
 pl:{back:'Do listy słów',shortPractice:'Ćwicz',addMenu:'Dodaj słowa',list:'Lista',byLesson:'Według lekcji',collapseAll:'Zwiń wszystkie',expandAll:'Rozwiń wszystkie',other:'Inne słowa',select:'Wybierz słowa z',practice:'Ćwicz grupę',noResults:'Nie znaleziono słów'}
};

/** Normalize server keys to match the dictionary lookup without trusting inherited object properties. */
export function parseVocabularyGrouping(value:unknown):PreviewGrouping{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid vocabulary metadata');
 const metadata:Record<string,{addedAt?:string;sources:PreviewSource[]}>=Object.create(null);
 for(const [word,raw] of Object.entries(value)){
  if(!raw||typeof raw!=='object'||!Array.isArray(raw.sources))throw Error('Invalid vocabulary metadata entry');
  const addedAt=raw.addedAt==null?undefined:raw.addedAt;
  if(addedAt!==undefined&&(typeof addedAt!=='string'||!Number.isFinite(Date.parse(addedAt))))throw Error('Invalid vocabulary timestamp');
  const sources:PreviewSource[]=raw.sources.map((s:unknown)=>{
   if(!s||typeof s!=='object')throw Error('Invalid vocabulary source');
   const src=s as Record<string,unknown>;
   if(typeof src.id!=='string'||!src.id||typeof src.title!=='string'||(src.date!=null&&(typeof src.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(src.date))))throw Error('Invalid vocabulary source');
   return {id:src.id,title:src.title,date:typeof src.date==='string'?src.date:undefined};
  });
  const k=wordKey(word);if(Object.hasOwn(metadata,k))throw Error('Duplicate vocabulary metadata key');metadata[k]={addedAt,sources};
 }
 return metadata;
}
