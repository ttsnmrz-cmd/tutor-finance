// UI-only vocabulary grouping prototype. Real source authorization and server
// timestamps must be supplied by a separately reviewed database/API implementation.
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
  const c=x===undefined&&y===undefined?a.i-b.i:x===undefined?-1:y===undefined?1:x-y||a.i-b.i;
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
// Preview-only labels; move to the shared catalog at product integration.
export const previewGroupLabels={
 en:{back:'Back to words',shortPractice:'Practise',addMenu:'Add words',byLesson:'By lesson',other:'Other words',select:'Select words from',practice:'Practise group',noResults:'No matching words'},
 ru:{back:'К списку слов',shortPractice:'Тренировка',addMenu:'Добавить слова',byLesson:'По урокам',other:'Другие слова',select:'Выбрать слова из',practice:'Тренировать группу',noResults:'Слова не найдены'},
 pl:{back:'Do listy słów',shortPractice:'Ćwicz',addMenu:'Dodaj słowa',byLesson:'Według lekcji',other:'Inne słowa',select:'Wybierz słowa z',practice:'Ćwicz grupę',noResults:'Nie znaleziono słów'}
};
