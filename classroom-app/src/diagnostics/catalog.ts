import {gapCount,type Exercise,type Topic} from './model.ts';

export const aspects=['grammar','vocabulary','reading','listening','writing','speaking'] as const;
export type Aspect=typeof aspects[number];
export type Branch={
 id:string;language:string;aspect:Aspect;parent:string|null;title:string;
 tags:string[];exercises:string[];revision:number;
};
type Item=Pick<Exercise,'number'|'id'|'prompt'|'topicIds'|'sentences'> & {units:{topicIds?:string[]}[]};
export type CatalogMaterial={
 id:string;title:string;language:string;catalogId:string;
 topics:Pick<Topic,'id'|'title'|'rule'>[]|null;exercises:Item[];
};
export type Catalog={hidden?:string[];materials:CatalogMaterial[];nodes:Branch[];editable:boolean};

export function effectiveTopics(exercise:Pick<Item,'units'|'sentences'|'topicIds'>){
 const inherited=(exercise.sentences??[]).flatMap(sentence=>
  Array.from({length:Math.min(gapCount(sentence.prompt),exercise.units.length)},()=>sentence.topicIds??exercise.topicIds));
 return exercise.units.map((unit,i)=>unit.topicIds??inherited[i]??exercise.topicIds);
}

export function catalogIndex(materials:CatalogMaterial[],language:string){
 const tags=new Map<string,string>();
 const rows=materials.filter(m=>m.language.toLowerCase()===language).flatMap(m=>{
  // A topic ID only has meaning inside its language and source catalog.
  const key=(id:string)=>JSON.stringify([language,m.catalogId,id]);
  for(const topic of m.topics??[]) tags.set(key(topic.id),[...new Set([topic.title,topic.rule].filter(Boolean)),m.catalogId].join(' · '));
  return m.exercises.map(e=>({
   id:JSON.stringify([m.id,m.catalogId,e.id]),material:m.id,exercise:e.id,
   title:m.title,number:e.number,prompt:e.prompt,
   tags:[...new Set(effectiveTopics(e).flat().map(key))]
  }));
 });
 return {rows,tags};
}

export function branchRows(rows:ReturnType<typeof catalogIndex>['rows'],branches:Branch[]){
 const tags=new Set(branches.flatMap(n=>n.tags));
 const ids=new Set(branches.flatMap(n=>n.exercises));
 return rows.filter(r=>ids.has(r.id)||r.tags.some(id=>tags.has(id)));
}
