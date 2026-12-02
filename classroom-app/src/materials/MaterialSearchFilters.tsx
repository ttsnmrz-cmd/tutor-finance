import {getLanguage,ui} from '../i18n';
import {defaultMaterialFilters,filterCount,tagSuggestions,categorizedMaterialTags,type MaterialFilters,type SearchField} from './materialSearch';
import type {LibraryPlan} from './repository';
import type {Plan} from '../planning/model';
const tr=(en:string,ru:string)=>getLanguage()==='en'?en:ru;
export function SearchFilterButton({open,filters,onClick}:{open:boolean;filters:MaterialFilters;onClick:()=>void}){
 const count=filterCount(filters);
 return <button type="button" className="ml-search-filter-toggle" aria-label={tr('Filters','Фильтры')} aria-expanded={open} aria-controls="ml-search-filters" title={open?tr('Collapse filters','Свернуть фильтры'):tr('Show filters','Показать фильтры')} data-active={count>0||open} onClick={onClick}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="var(--card)"/><circle cx="15" cy="12" r="2" fill="var(--card)"/><circle cx="9" cy="18" r="2" fill="var(--card)"/></svg><span className="ml-filter-label">{tr('Filters','Фильтры')}</span>{count>0&&<small>{count}</small>}<svg className="ml-filter-chevron" aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d={open?'m4 10 4-4 4 4':'m4 6 4 4 4-4'}/></svg></button>;
}
export function SearchSuggestions({rows,field,query}:{rows:LibraryPlan[];field:SearchField;query:string}){
 const q=query.trim().toLocaleLowerCase();
 const tags=q?tagSuggestions(rows,field).filter(tag=>tag.toLocaleLowerCase().includes(q)).slice(0,30):[];
 return <datalist id="ml-search-tags">{tags.map(tag=><option key={tag} value={tag}/>)}</datalist>;
}
export function MaterialSearchFilters({filters,onChange,rows}:{filters:MaterialFilters;onChange:(value:MaterialFilters)=>void;rows:LibraryPlan[]}){
 const patch=(p:Partial<MaterialFilters>)=>onChange({...filters,...p});
 const levels=[...new Set(['A1','A2','B1','B2','C1','C2',...rows.map(r=>r.body.cefr),filters.level].filter(Boolean))];
 const ages=[...new Set(['Kids','Teens','Adults','All ages',...rows.map(r=>r.body.age),filters.age].filter(Boolean))];
 const durations=[...new Set([...rows.map(r=>String(r.body.duration||0)),filters.duration].filter(Boolean))].sort((a,b)=>Number(a)-Number(b));
 return <div id="ml-search-filters" className="ml-search-filters">
 <label>{tr('Search in','Искать в')}<select aria-label={tr('Search in','Искать в')} value={filters.field} onChange={e=>patch({field:e.target.value as SearchField})}><option value="all">{tr('Everything','Везде')}</option><option value="title">{tr('Title','Название')}</option><option value="grammar">{ui('Grammar tags')}</option><option value="vocabulary">{ui('Vocabulary tags')}</option><option value="topic">{ui('Topic tags')}</option></select></label>
 <label>{tr('Location','Где искать')}<select aria-label={tr('Search location','Область поиска')} value={filters.location} onChange={e=>patch({location:e.target.value as MaterialFilters['location']})}><option value="library">{tr('All materials','Вся библиотека')}</option><option value="folder">{tr('Current folder & subfolders','Текущая папка и подпапки')}</option></select></label>
 <label>{ui('CEFR level')}<select aria-label={ui('CEFR level')} value={filters.level} onChange={e=>patch({level:e.target.value})}><option value="">{tr('All levels','Все уровни')}</option>{levels.map(l=><option key={l}>{l}</option>)}</select></label>
 <label>{ui('Student age group')}<select aria-label={ui('Student age group')} value={filters.age} onChange={e=>patch({age:e.target.value})}><option value="">{tr('Any age','Любой возраст')}</option>{ages.map(a=><option key={a} value={a}>{ui(a)}</option>)}</select></label>
 <label>{ui('Status')}<select aria-label={ui('Status')} value={filters.status} onChange={e=>patch({status:e.target.value})}><option value="">{tr('Any status','Любой статус')}</option><option value="draft">{ui('Draft')}</option><option value="ready">{ui('Ready')}</option></select></label>
 <label>{tr('Duration','Длительность')}<select aria-label={tr('Duration','Длительность')} value={filters.duration} onChange={e=>patch({duration:e.target.value})}><option value="">{tr('Any duration','Любая длительность')}</option>{durations.map(d=><option key={d} value={d}>{d==='0'?ui('Not specified'):d+' '+ui('min')}</option>)}</select></label>
 <button type="button" className="ml-search-reset" onClick={()=>onChange({...defaultMaterialFilters})}>{tr('Reset filters','Сбросить фильтры')}</button>
 </div>;
}

/** Show saved metadata on every lesson, not just during a search. Matching
 * tags use the same normalized labels as the search engine. */
export function MaterialListTags({plan,query,field}:{plan:Plan;query:string;field:SearchField}){
 const tags=categorizedMaterialTags(plan,query,field);
 const labels={grammar:ui('Grammar tags'),vocabulary:ui('Vocabulary tags'),topic:ui('Topic tags')};
 if(!tags.length)return null;
 return <span className={'ml-material-tags'+(tags.some(t=>t.match)?' ml-search-matches':'')}>{tags.map(({category,tag,match})=><span key={category+':'+tag} className="ml-material-tag" data-category={category} data-match={match||undefined} title={labels[category]+': '+tag} aria-label={labels[category]+': '+tag}>{tag}</span>)}</span>;
}
