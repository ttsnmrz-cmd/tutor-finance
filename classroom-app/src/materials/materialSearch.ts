import type {Plan} from '../planning/model';
import type {LibraryPlan,MaterialSection} from './repository';

export type SearchField='all'|'title'|'grammar'|'vocabulary'|'topic';
export type MaterialFilters={field:SearchField;location:'library'|'folder';level:string;age:string;status:string;duration:string};
export const defaultMaterialFilters:MaterialFilters={field:'all',location:'library',level:'',age:'',status:'',duration:''};
const norm=(value:string)=>value.normalize('NFKC').trim().toLocaleLowerCase();
const textTags=(value:unknown)=>typeof value==='string'?value.split(/[,;\n]/).map(s=>s.trim()).filter(Boolean):[];
const distinct=(values:string[])=>[...new Map(values.filter(s=>s.trim()).map(s=>[norm(s),s.trim()])).values()];
export function materialTags(plan:Plan){
 const topics=(plan as Plan&{topicTags?:unknown}).topicTags;
 return {grammar:textTags(plan.grammar),vocabulary:textTags(plan.vocabulary),topic:Array.isArray(topics)?topics.filter((t):t is string=>typeof t==='string'&&!!t.trim()).map(t=>t.trim()):[]};
}
function searchableTags(plan:Plan,field:SearchField){
 const tags=materialTags(plan);
 return field==='title'?[]:field==='all'?distinct([...tags.grammar,...tags.vocabulary,...tags.topic]):distinct(tags[field]);
}
export type TagCategory='grammar'|'vocabulary'|'topic';
export function categorizedMaterialTags(plan:Plan,query:string,field:SearchField){
 const groups=materialTags(plan),q=norm(query);
 return (['grammar','vocabulary','topic'] as const).flatMap(category=>distinct(groups[category]).map(tag=>({category,tag,match:!!q&&(field==='all'||field===category)&&norm(tag).includes(q)})));
}
export function matchingTags(plan:Plan,query:string,field:SearchField){
 const q=norm(query);
 return q?searchableTags(plan,field).filter(t=>norm(t).includes(q)):[];
}
export function tagSuggestions(rows:LibraryPlan[],field:SearchField){
 return distinct(rows.flatMap(row=>searchableTags(row.body,field))).sort((a,b)=>a.localeCompare(b));
}
export function hasMetadataFilters(f:MaterialFilters){return !!(f.level||f.age||f.status||f.duration);}
export function filterCount(f:MaterialFilters){return Number(f.field!=='all')+Number(f.location!=='library')+[f.level,f.age,f.status,f.duration].filter(Boolean).length;}
export function searchActive(query:string,f:MaterialFilters){return !!query.trim()||hasMetadataFilters(f);}
export function matchesMaterial(plan:Plan,query:string,f:MaterialFilters){
 if(f.level&&norm(plan.cefr||'')!==norm(f.level))return false;
 if(f.age&&norm(plan.age||'')!==norm(f.age))return false;
 if(f.status&&(plan.readiness==='ready'?'ready':'draft')!==f.status)return false;
 if(f.duration&&String(plan.duration||0)!==f.duration)return false;
 const q=norm(query);
 return !q||((f.field==='all'||f.field==='title')&&norm(plan.title).includes(q))||matchingTags(plan,q,f.field).length>0;
}
export function matchesFolder(title:string,query:string,f:MaterialFilters){
 return !!query.trim()&&!hasMetadataFilters(f)&&(f.field==='all'||f.field==='title')&&norm(title).includes(norm(query));
}
/** Cycle-safe folder traversal. Null is the library root. */
export function folderScope(sections:MaterialSection[],root:string|null){
 const result=new Set<string|null>([root]),queue=[root];
 for(let i=0;i<queue.length;i++)for(const section of sections)if(section.parent_id===queue[i]&&!result.has(section.id)){result.add(section.id);queue.push(section.id);}
 return result;
}
export function folderPath(sections:MaterialSection[],id:string|null){
 const seen=new Set<string>(),names:string[]=[];
 while(id&&!seen.has(id)){seen.add(id);const section=sections.find(s=>s.id===id);if(!section)break;names.unshift(section.title);id=section.parent_id;}
 return names.join(' / ');
}
