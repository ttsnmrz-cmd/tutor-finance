import {t} from '../i18n';
import {defaultMaterialFilters,filterCount,tagSuggestions,categorizedMaterialTags,type MaterialFilters,type SearchField} from './materialSearch';
import type {LibrarySummary,MaterialMetadata} from './repository';
export function SearchSuggestions({rows,field,query}:{rows:LibrarySummary[];field:SearchField;query:string}){
 const q=query.trim().toLocaleLowerCase();
 const tags=q?tagSuggestions(rows,field).filter(tag=>tag.toLocaleLowerCase().includes(q)).slice(0,30):[];
 return <datalist id="ml-search-tags">{tags.map(tag=><option key={tag} value={tag}/>)}</datalist>;
}
export function MaterialSearchFilters({filters,onChange,rows}:{filters:MaterialFilters;onChange:(value:MaterialFilters)=>void;rows:LibrarySummary[]}){
 const patch=(p:Partial<MaterialFilters>)=>onChange({...filters,...p});
 const levels=[...new Set(['A1','A2','B1','B2','C1','C2',...rows.map(r=>r.body.cefr),filters.level].filter(Boolean))];
 const ageLabels:Record<string,string>={Kids:t('materials.kids'),Teens:t('materials.teens'),Adults:t('materials.adults'),'All ages':t('materials.allAges')};
 const ages=[...new Set(['Kids','Teens','Adults','All ages',...rows.map(r=>r.body.age),filters.age].filter(Boolean))];
 return <div id="ml-search-filters" className="ml-search-filters">
 <label>{t('materials.filterField')}<select aria-label={t('materials.filterField')} value={filters.field} onChange={e=>patch({field:e.target.value as SearchField})}><option value="all">{t('materials.filterAll')}</option><option value="title">{t('materials.name')}</option><option value="grammar">{t('materialSettings.grammarTags')}</option><option value="vocabulary">{t('materialSettings.vocabularyTags')}</option><option value="topic">{t('materialSettings.topicTags')}</option></select></label>
 <label>{t('materials.location')}<select aria-label={t('materials.locationLabel')} value={filters.location} onChange={e=>patch({location:e.target.value as MaterialFilters['location']})}><option value="library">{t('materials.allMaterials')}</option><option value="folder">{t('materials.inFolder')}</option></select></label>
 <label>{t('materials.cefrLevel')}<select aria-label={t('materials.cefrLevel')} value={filters.level} onChange={e=>patch({level:e.target.value})}><option value="">{t('materials.allLevels')}</option>{levels.map(l=><option key={l}>{l}</option>)}</select></label>
 <label>{t('materialSettings.ageGroup')}<select aria-label={t('materialSettings.ageGroup')} value={filters.age} onChange={e=>patch({age:e.target.value})}><option value="">{t('materials.anyAge')}</option>{ages.map(a=><option key={a} value={a}>{ageLabels[a]??a}</option>)}</select></label>
 <label>{t('materials.status')}<select aria-label={t('materials.status')} value={filters.status} onChange={e=>patch({status:e.target.value})}><option value="">{t('materials.anyStatus')}</option><option value="draft">{t('materials.draftStatus')}</option><option value="ready">{t('materials.readyStatus')}</option></select></label>
 <button type="button" className="ml-search-reset" aria-label={t('materials.resetFilters')} title={t('materials.resetFilters')} disabled={filterCount(filters)===0} onClick={()=>onChange({...defaultMaterialFilters})}><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 1 3 6.7M3 12V5m0 7h7"/></svg></button>
 </div>;
}

/** Show saved metadata on every lesson, not just during a search. Matching
 * tags use the same normalized labels as the search engine. */
export function MaterialListTags({plan,query,field}:{plan:MaterialMetadata;query:string;field:SearchField}){
 const tags=categorizedMaterialTags(plan,query,field);
 const labels={grammar:t('materialSettings.grammarTags'),vocabulary:t('materialSettings.vocabularyTags'),topic:t('materialSettings.topicTags')};
 if(!tags.length)return null;
 return <span className={'ml-material-tags'+(tags.some(t=>t.match)?' ml-search-matches':'')}>{tags.map(({category,tag,match})=><span key={category+':'+tag} className="ml-material-tag" data-category={category} data-match={match||undefined} title={labels[category]+': '+tag} aria-label={labels[category]+': '+tag}>{tag}</span>)}</span>;
}
