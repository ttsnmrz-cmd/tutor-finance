import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {t,useLanguage} from '../i18n';
import {VocabularyTrainer} from './VocabularyListExercise';
import {parseVocabularyGrouping,groupPreviewRows,sortPreviewRows,previewGroupLabels,type PreviewGrouping,type PreviewSort} from './vocabularyGroups';
import {displayVocabularyIpa,plainTranslation,readMeaningDocument,deleteMeaningGroup,mergeLegacyBulk,saveLegacyBulk,type MeaningDocument} from './vocabularyMeaningModel';
import {parseVocabularyBulk} from './StudentVocabulary';
import {personalPracticeGroups,selectedPracticeCards,type PersonalPracticeCard,type PersonalPracticeGroup} from './vocabularyMeaningPractice';
import {pronounceBritish} from './pronounceBritish';
import './vocabulary-list.css';

type Snapshot={doc:MeaningDocument;metadata:PreviewGrouping};
/** Metadata remains word-level. Never pair a stale source snapshot with newer meanings. */
export async function readPersonalVocabularySnapshot(client:SupabaseClient,token:string):Promise<Snapshot>{
 for(let attempt=0;attempt<2;attempt++){
  const doc=await readMeaningDocument(client,token);
  const {data,error}=await client.rpc('get_secure_student_vocabulary_groups',{p_access_token:token});
  if(error)throw error;
  if(!Number.isSafeInteger(Number(data?.revision))||!Array.isArray(data?.words))throw Error('Invalid vocabulary metadata');
  if(Number(data.revision)!==doc.revision)continue;
  if(JSON.stringify(data.words)!==JSON.stringify(doc.words)){
   // JSON object property order may differ. Compare the three known fields.
   if(data.words.length!==doc.words.length||doc.words.some((w,i)=>w.word!==data.words[i]?.word||w.ipa!==data.words[i]?.ipa||w.translation!==data.words[i]?.translation))throw Error('Inconsistent vocabulary snapshot');
  }
  return {doc,metadata:parseVocabularyGrouping(data.metadata)};
 }
 throw Error('Vocabulary revision conflict');
}
type Props={client:SupabaseClient;token:string;onClose:()=>void;onEdit:(word:string)=>void};
/** Isolated candidate list. No production mount until bulk editing and real staging checks. */
export function PersonalVocabularyV2({client,token,onClose,onEdit}:Props){
 const labels=previewGroupLabels[useLanguage()];
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(false),[attempt,retry]=useState(0);
 const [search,setSearch]=useState(''),[grouped,setGrouped]=useState(true),[sort,setSort]=useState<PreviewSort>('newest');
 const [excluded,setExcluded]=useState<Set<string>>(new Set()),[collapsed,setCollapsed]=useState<Set<string>>(new Set());
 const [training,setTraining]=useState<PersonalPracticeCard[]|null>(null);
 const [bulk,setBulk]=useState<string|null>(null),[busy,setBusy]=useState(false),[writeError,setWriteError]=useState('');
 const writing=useRef(false),alive=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(!busy&&!bulk?.trim())return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[busy,bulk]);
 useEffect(()=>{let active=true;setSnapshot(null);setError(false);setExcluded(new Set());setTraining(null);void readPersonalVocabularySnapshot(client,token).then(s=>{if(active)setSnapshot(s);},()=>{if(active)setError(true);});return()=>{active=false;};},[client,token,attempt]);
 const groups=snapshot?personalPracticeGroups(snapshot.doc):[];
 const searchKey=search.trim().toLowerCase();
 const visible=groups.filter(g=>!searchKey||g.cards.some(c=>[c.word,c.ipa,c.translation,c.definition,c.example,c.pos].join(' ').toLowerCase().includes(searchKey)));
 const rows=snapshot?sortPreviewRows(visible.map((g,i)=>({i,w:{word:g.word,ipa:g.cards[0]?.ipa||'',translation:g.cards[0]?.translation||'',group:g}})),snapshot.metadata,sort):[];
 const sources=snapshot&&grouped?groupPreviewRows(rows,snapshot.metadata,sort):[];
 const selected=new Set(groups.flatMap(g=>g.cards.map(c=>c.id)).filter(id=>!excluded.has(id)));
 const activeCards=selectedPracticeCards(groups,selected);
 const ids=(gs:PersonalPracticeGroup[])=>[...new Set(gs.flatMap(g=>g.cards.map(c=>c.id)))];
 function choose(values:string[],checked:boolean){setExcluded(old=>{const next=new Set(old);for(const id of values)checked?next.delete(id):next.add(id);return next;});}
 function launch(gs:PersonalPracticeGroup[]){const cards=selectedPracticeCards(gs,selected);if(cards.length)setTraining(cards);}
 function close(){if(writing.current)return;if(bulk?.trim()&&!confirm(t('common.closeUnsaved')))return;onClose();}
 async function remove(g:PersonalPracticeGroup){if(!snapshot||writing.current||!confirm(t('columns.deleteWordConfirm')+' '+g.word))return;writing.current=true;setBusy(true);setWriteError('');try{await deleteMeaningGroup(client,token,g.word,snapshot.doc.revision);if(alive.current)retry(n=>n+1);}catch{if(alive.current)setWriteError(t('vocabulary.saveUnconfirmed'));}finally{writing.current=false;if(alive.current)setBusy(false);}}
 async function saveBulk(){if(!snapshot||writing.current||bulk===null||!bulk.trim())return;let rows;try{rows=parseVocabularyBulk(bulk);const merged=mergeLegacyBulk(snapshot.doc,rows);if(merged.protectedWords&&!confirm(t('vocabulary.bulkProtected').replace('{count}',String(merged.protectedWords))))return;}catch{setWriteError(t('vocabulary.bulkFormat'));return;}writing.current=true;setBusy(true);setWriteError('');try{await saveLegacyBulk(client,token,snapshot.doc,rows);if(alive.current){setBulk(null);retry(n=>n+1);}}catch{if(alive.current)setWriteError(t('vocabulary.saveUnconfirmed'));}finally{writing.current=false;if(alive.current)setBusy(false);}}
 function renderGroup(g:PersonalPracticeGroup){
  return <section className="pp-vocabulary-v2-word-group" key={g.key}><div className="pp-vocabulary-v2-word-heading"><strong>{g.word}</strong><button type="button" disabled={!window.speechSynthesis||typeof window.SpeechSynthesisUtterance!=='function'} aria-label={t('live.pronounce')+': '+g.word} onClick={()=>pronounceBritish(g.word)} className="pp-vocabulary-v2-word-icon" title={t('live.pronounce')}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg></button><button type="button" className="pp-vocabulary-v2-word-icon" data-v2-edit-word disabled={busy} aria-label={t('common.edit')+': '+g.word+' · '+t('vocabulary.meaning')+' ('+g.cards.length+')'} title={t('common.edit')+' · '+t('vocabulary.meaning')+' ('+g.cards.length+')'} onClick={()=>onEdit(g.word)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button><button type="button" className="pp-vocabulary-v2-word-icon" disabled={busy} aria-label={t('vocabulary.deleteWord')+': '+g.word} onClick={()=>void remove(g)}>×</button></div>
  {g.cards.map(c=><label key={c.id} className="pp-vocabulary-v2-option"><input type="checkbox" checked={selected.has(c.id)} onChange={e=>choose([c.id],e.target.checked)}/><span>{c.ipa&&<small>{displayVocabularyIpa(c.ipa)} </small>}<span className="pp-vocabulary-v2-meaning-text">{plainTranslation(c.translation)||c.definition||'—'}</span>{c.translation&&c.definition&&<span>{c.definition}</span>}{c.example&&<small className="pp-vocabulary-v2-example-text"><em>{c.example}</em></small>}{c.pos&&<small> · {c.pos}</small>}</span></label>)}</section>;
 }
 return <section className="mb-builder pp-vocabulary-host pp-vocabulary-v2-list">
 <header className="pp-vocabulary-heading pp-vocabulary-compact-header"><div className="pp-vocabulary-top-row"><h2>{t('portal.vocabulary')}</h2><div className="pp-vocabulary-title-actions"><button data-vocabulary-close type="button" disabled={busy} onClick={close} aria-label={t('guide.closeLabel')}>×</button></div></div></header>
 {writeError&&<p role="alert" className="pp-vocabulary-error">{writeError}</p>}
 {!snapshot?(error?<><p role="alert">{t('vocabulary.loadFailed')}</p><button type="button" onClick={()=>retry(n=>n+1)}>{t('common.retry')}</button></>:<p role="status">{t('common.loading')}</p>):training?<><button type="button" onClick={()=>setTraining(null)}>{labels.back}</button><VocabularyTrainer key={JSON.stringify(training)} words={training} meaningMode/></>:bulk!==null?<div className="pp-vocabulary-workspace"><p>{t('vocabulary.bulkHint')}</p><textarea rows={7} value={bulk} disabled={busy} onChange={e=>{setBulk(e.target.value);setWriteError('');}}/><div className="pp-vocabulary-quick-actions"><button type="button" disabled={busy} onClick={()=>{if(!bulk.trim()||confirm(t('common.closeUnsaved'))){setBulk(null);setWriteError('');}}}>{t('common.cancel')}</button><button type="button" className="primary" disabled={busy||!bulk.trim()} onClick={()=>void saveBulk()}>{t('settings.save')}</button></div></div>:<>
  <div className="pp-vocabulary-v2-controls"><input aria-label={t('common.search')} placeholder={t('common.search')} value={search} onChange={e=>setSearch(e.target.value)}/><button type="button" aria-pressed={grouped} onClick={()=>setGrouped(v=>!v)}>{labels.byLesson}</button><button type="button" disabled={busy} onClick={()=>onEdit('')}>+ {t('vocabulary.addWord')}</button><button type="button" disabled={busy} onClick={()=>{setBulk('');setWriteError('');}}>{t('vocabulary.bulk')}</button><button type="button" className="primary" disabled={busy||!activeCards.length} onClick={()=>launch(groups)}>{t('vocabulary.practiceWords')} ({activeCards.length})</button></div>
  <div className="pp-vocabulary-v2-controls"><button type="button" onClick={()=>choose(ids(visible),true)}>{t('vocabulary.selectVisible')}</button><button type="button" onClick={()=>choose(ids(visible),false)}>{t('vocabulary.deselectVisible')}</button><label>{t('vocabulary.sort')}<select value={sort} onChange={e=>setSort(e.target.value as PreviewSort)}><option value="newest">↓</option><option value="oldest">↑</option><option value="alphabetical">A–Z</option></select></label></div>
  {!groups.length?<p>{t('vocabulary.empty')}</p>:!visible.length?<p>{labels.noResults}</p>:grouped?sources.map(source=>{const gs=source.rows.map(r=>r.w.group),values=ids(gs),all=values.every(id=>selected.has(id)),some=values.some(id=>selected.has(id)),isClosed=collapsed.has(source.id);return <div className="pp-vocabulary-group" key={source.id}><div className="pp-vocabulary-group-head"><input type="checkbox" aria-label={labels.select+' '+(source.source?.title||labels.other)} checked={all} ref={el=>{if(el)el.indeterminate=some&&!all;}} onChange={()=>choose(values,!all)}/><button type="button" className="pp-vocabulary-group-name" aria-expanded={!isClosed} onClick={()=>setCollapsed(old=>{const next=new Set(old);if(next.has(source.id))next.delete(source.id);else next.add(source.id);return next;})}><span aria-hidden="true">{isClosed?'▸':'▾'}</span><span className="pp-vocabulary-v2-source-title">{source.source?.title||labels.other}</span></button><button type="button" className="pp-vocabulary-group-practice" disabled={busy||!selectedPracticeCards(gs,selected).length} onClick={()=>launch(gs)}>{labels.practice}</button></div>{!isClosed&&gs.map(renderGroup)}</div>;}):rows.map(r=>renderGroup(r.w.group))}
 </>}
 </section>;
}
