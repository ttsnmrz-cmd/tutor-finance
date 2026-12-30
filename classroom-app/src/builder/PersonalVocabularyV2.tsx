import {useGroupLayout,GroupActions,GroupEditor} from './PersonalGroupControls';
import {GroupWordRow} from './GroupWordRow';
import {renameLayoutWord,updateSection,sections,type Section} from './personalGroupLayout';
import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {t,useLanguage} from '../i18n';
import {VocabularyTrainer} from './VocabularyListExercise';
import {parseVocabularyGrouping,sortPreviewRows,previewGroupLabels,type PreviewGrouping,type PreviewSort} from './vocabularyGroups';
import {uniqueIpa,blankMeaning,profileTranslationLanguage,wordKey,displayVocabularyIpa,plainTranslation,readMeaningDocument,deleteMeaningGroup,mergeLegacyBulk,saveLegacyBulk,initialMeanings,saveMeaningGroup,meaningKey,type Meaning,type MeaningDocument,type ReferenceRow} from './vocabularyMeaningModel';
import {parseVocabularyBulk} from './StudentVocabulary';
import {personalPracticeGroups,selectedPracticeCards,type PersonalPracticeCard,type PersonalPracticeGroup} from './vocabularyMeaningPractice';
import {studyRows} from './vocabularyMeaningModel';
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
type Props={client:SupabaseClient;token:string;onClose:()=>void;personal:ReturnType<typeof useGroupLayout>;onEdit:(word:string)=>void;lookup?:(word:string,signal:AbortSignal,study?:string|null)=>Promise<ReferenceRow[]>};
/** Isolated candidate list. No production mount until bulk editing and real staging checks. */
export function PersonalVocabularyV2({client,token,onClose,onEdit,lookup,personal}:Props){
 const labels=previewGroupLabels[useLanguage()];
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(false),[attempt,retry]=useState(0);
 const [search,setSearch]=useState(''),[grouped,setGrouped]=useState(true),[sort,setSort]=useState<PreviewSort>('newest');
 const [excluded,setExcluded]=useState<Set<string>>(new Set()),[collapsed,setCollapsed]=useState<Set<string>>(new Set());
 const [training,setTraining]=useState<PersonalPracticeCard[]|null>(null);
 const [bulk,setBulk]=useState<string|null>(null),[busy,setBusy]=useState(false),[writeError,setWriteError]=useState('');
 const [edits,setEdits]=useState<Record<string,Meaning[]>>(()=>Object.create(null));
 const [entry,setEntry]=useState<string|null>(null);
 const [rename,setRename]=useState<{key:string;sectionId:string;text:string;failed:boolean}|null>(null);
 const dirty=Object.keys(edits).length>0;
 const [ipaFocus,setIpaFocus]=useState<string|null>(null),[ipaPending,setIpaPending]=useState<string|null>(null),[ipaError,setIpaError]=useState<string|null>(null);
 const ipaRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>{ipaRequest.current?.abort();ipaRequest.current=null;},[]);
 const writing=useRef(false),alive=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(!busy&&!bulk?.trim()&&!dirty&&!entry&&!rename)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[busy,bulk,dirty,entry,rename]);
 useEffect(()=>{let active=true;setSnapshot(null);setError(false);setExcluded(new Set());setTraining(null);void readPersonalVocabularySnapshot(client,token).then(s=>{if(active)setSnapshot(s);},()=>{if(active)setError(true);});return()=>{active=false;};},[client,token,attempt]);
 const groups=snapshot?personalPracticeGroups(snapshot.doc):[];
 const searchKey=search.trim().toLowerCase();
 const visible=groups.filter(g=>!searchKey||g.cards.some(c=>[c.word,c.ipa,c.translation,c.definition,c.example,c.pos].join(' ').toLowerCase().includes(searchKey)));
 const [reveal,setReveal]=useState<string>();
 const list=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!snapshot||!personal.ready||!reveal)return;
  const row=Array.from(list.current?.querySelectorAll<HTMLElement>('[data-section]')??[]).find(el=>el.dataset.section===reveal);
  row?.scrollIntoView({block:'start'});
  setReveal(undefined);
 },[snapshot,personal.ready,reveal]);
 const [editor,setEditor]=useState<Section|null|undefined>();
 const ordered=snapshot?sortPreviewRows(groups.map((g,i)=>({i,w:{word:g.word,ipa:g.cards[0]?.ipa||'',translation:g.cards[0]?.translation||'',group:g}})),snapshot.metadata,sort).map(r=>r.w.group):[];
 const matches=new Set(visible);
 const allSources=snapshot&&grouped?sections(ordered,snapshot.metadata,sort,personal.layout,labels.other):[];
 const sources=searchKey?allSources.map(s=>({...s,words:s.words.filter(w=>matches.has(w))})).filter(s=>s.words.length):allSources;
 const allCollapsed=allSources.length>0&&allSources.every(source=>collapsed.has(source.id));
 const toggleLabel=allCollapsed?labels.expandAll:labels.collapseAll;
 const selected=new Set(groups.flatMap(g=>g.cards.map(c=>c.id)).filter(id=>!excluded.has(id)));
 const activeCards=selectedPracticeCards(groups,selected);
 const ids=(gs:PersonalPracticeGroup[])=>[...new Set(gs.flatMap(g=>g.cards.map(c=>c.id)))];
 function choose(values:string[],checked:boolean){setExcluded(old=>{const next=new Set(old);for(const id of values)checked?next.delete(id):next.add(id);return next;});}
 function launch(gs:PersonalPracticeGroup[]){const cards=selectedPracticeCards(gs,selected);if(cards.length)setTraining(cards);}
 function close(){if(writing.current)return;if((bulk?.trim()||dirty||entry||rename)&&!confirm(t('common.closeUnsaved')))return;onClose();}
 async function remove(g:PersonalPracticeGroup){if(!snapshot||writing.current||dirty)return;writing.current=true;setBusy(true);setWriteError('');try{await deleteMeaningGroup(client,token,g.word,snapshot.doc.revision);if(alive.current)retry(n=>n+1);}catch{if(alive.current)setWriteError(t('vocabulary.saveUnconfirmed'));}finally{writing.current=false;if(alive.current)setBusy(false);}}
 async function saveBulk(){if(!snapshot||writing.current||dirty||bulk===null||!bulk.trim())return;let rows;try{rows=parseVocabularyBulk(bulk);const merged=mergeLegacyBulk(snapshot.doc,rows);if(merged.protectedWords&&!confirm(t('vocabulary.bulkProtected').replace('{count}',String(merged.protectedWords))))return;}catch{setWriteError(t('vocabulary.bulkFormat'));return;}writing.current=true;setBusy(true);setWriteError('');try{await saveLegacyBulk(client,token,snapshot.doc,rows);if(alive.current){setBulk(null);retry(n=>n+1);}}catch{if(alive.current)setWriteError(t('vocabulary.saveUnconfirmed'));}finally{writing.current=false;if(alive.current)setBusy(false);}}
 async function findIpa(g:PersonalPracticeGroup,id:string){
  if(!lookup||!snapshot||busy||writing.current||ipaRequest.current)return;
  const controller=new AbortController();ipaRequest.current=controller;setIpaPending(id);setIpaError(null);
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{const rows=await Promise.race([lookup(g.word,controller.signal,snapshot.doc.learningLanguage),new Promise<ReferenceRow[]>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('timeout'));},8000);})]);
   if(!alive.current||controller.signal.aborted)return;
   const matching=studyRows(rows,snapshot.doc.learningLanguage);
   const ipa=uniqueIpa(matching);
   const group=Object.hasOwn(edits,g.key)?edits[g.key]:initialMeanings(snapshot.doc,g.key);
   const next=group.map(m=>{
    if(group.length>1&&m.ipa.trim())return m;
    const found=matching.find(row=>row.id===m.sourceSenseId&&row.ipa.trim())?.ipa||ipa;
    return found&&found!==m.ipa?{...m,ipa:found}:m;
   });
   if(next.some((m,i)=>m!==group[i])){setEdits(old=>({...old,[g.key]:next}));queueSave(g.key);}
   else if(!ipa)setIpaError(id);
  }catch{if(alive.current&&ipaRequest.current===controller)setIpaError(id);}
  finally{clearTimeout(timer);if(ipaRequest.current===controller){ipaRequest.current=null;if(alive.current)setIpaPending(null);}}
 }
 function inlineEdit(g:PersonalPracticeGroup,index:number,field:'ipa'|'translation'|'definition'|'example',value:string){
  if(!snapshot||busy)return;
  setEdits(old=>{const group=Object.hasOwn(old,g.key)?old[g.key]:initialMeanings(snapshot.doc,g.key);const next=group.map((m,i)=>i===index?{...m,[field]:value}:m);return {...old,[g.key]:next};});setWriteError('');
 }
 // Serialize writes against the document revision without disabling the next row.
 const [pending,setPending]=useState<string[]>([]);
 const [failed,setFailed]=useState<Set<string>>(new Set());
 function queueSave(key:string){
  setPending(old=>old.includes(key)?old:[...old,key]);
 }
 useEffect(()=>{
  if(!snapshot||busy||writing.current||ipaPending!==null||!pending.length)return;
  const key=pending[0];
  setPending(old=>old.slice(1));
  if(!Object.hasOwn(edits,key))return;
  const cards=edits[key],doc=snapshot.doc;
  const original=doc.words.find(w=>w.word.trim().toLowerCase()===key);
  const fail=()=>setFailed(old=>new Set(old).add(key));
  if(!original||cards.some(c=>!c.translation.trim()&&!c.definition.trim())||new Set(cards.map(meaningKey)).size!==cards.length){fail();return;}
  writing.current=true;
  void saveMeaningGroup(client,token,original.word,cards,doc.revision).then(revision=>{
   if(!alive.current)return;
   const primary=cards[0];
   setSnapshot({...snapshot,doc:{...doc,revision,
    words:doc.words.map(w=>w===original?{...w,ipa:primary.ipa,translation:primary.translation}:w),
    meaningGroups:{...doc.meaningGroups,[key]:cards}}});
   setEdits(old=>{
    if(old[key]!==cards)return old;
    const next={...old};delete next[key];return next;
   });
   setFailed(old=>{const next=new Set(old);next.delete(key);return next;});
   setExcluded(old=>{const next=new Set(old);if(next.delete('legacy:'+key))next.add(primary.id);return next;});
  }).catch(()=>{if(alive.current)fail();}).finally(()=>{
   writing.current=false;
   if(alive.current)setPending(old=>[...old]);
  });
 },[pending,snapshot,edits,busy,ipaPending,client,token]);
 async function addToGroup(section:Section,word:string,ipa:string,translation:string,checked:boolean){
  if(!snapshot||writing.current)return;
  writing.current=true;setBusy(true);
  try{
   const key=wordKey(word),doc=snapshot.doc;
   const card={...blankMeaning(profileTranslationLanguage(doc),ipa),translation};
   const revision=await saveMeaningGroup(client,token,word,[card],doc.revision);
   if(!alive.current)return;
   if(section.id!=='other'){
    const keys=new Set(section.words.map(w=>w.key));
    keys.add(key);
    personal.save(updateSection(personal.layout,section.id,section.name,section.original,keys));
   }
   setSnapshot({...snapshot,doc:{...doc,revision,words:[...doc.words,{word,ipa,translation}],meaningGroups:{...doc.meaningGroups,[key]:[card]}}});
   choose([card.id],checked);
   setEntry(null);
  }finally{writing.current=false;if(alive.current)setBusy(false);}
 }
 async function saveName(g:PersonalPracticeGroup){
  if(!snapshot||!rename||writing.current)return;
  const word=rename.text.trim(),key=wordKey(word);
  if(!word||groups.some(item=>item.key!==g.key&&item.key===key))return;
  if(word===g.word){setRename(null);return;}
  writing.current=true;setBusy(true);
  try{
   const {doc,metadata}=snapshot;
   const {data,error}=await client.rpc('rename_secure_student_vocabulary_word',{
    p_access_token:token,p_old_word:g.word,p_new_word:word,p_expected_revision:doc.revision
   });
   const revision=Number(data);
   if(error||!Number.isSafeInteger(revision)||revision!==doc.revision+1)throw Error('Rename not confirmed');
   if(!alive.current)return;
   const rekey=<T,>(record:Readonly<Record<string,T>>)=>{
    if(key===g.key||!Object.hasOwn(record,g.key))return record;
    const copy={...record,[key]:record[g.key]};
    delete copy[g.key];
    return copy;
   };
   const words=doc.words.map(w=>wordKey(w.word)===g.key?{...w,word}:w);
   setSnapshot({doc:{...doc,revision,words,meaningGroups:rekey(doc.meaningGroups)},metadata:rekey(metadata)});
   if(key!==g.key){
    personal.save(renameLayoutWord(personal.layout,g.key,key));
    setExcluded(old=>{const next=new Set(old);if(next.delete('legacy:'+g.key))next.add('legacy:'+key);return next;});
   }
   setRename(null);
   if(searchKey)setSearch('');
  }catch{if(alive.current)setRename({...rename,failed:true});}
  finally{writing.current=false;if(alive.current)setBusy(false);}
 }
 function renderGroup(g:PersonalPracticeGroup,sectionId=''){
  const editing=rename?.key===g.key&&rename.sectionId===sectionId;
  const collision=editing&&groups.some(item=>item.key!==g.key&&item.key===wordKey(rename.text));
  const draft=Object.hasOwn(edits,g.key)?edits[g.key]:undefined;
  const cards=draft??g.cards,m=cards[0],multi=cards.length>1,ipaId=g.key;
  const values=g.cards.map(c=>c.id),all=values.every(id=>selected.has(id)),some=values.some(id=>selected.has(id));
  const rawIpas=[...new Set(cards.map(c=>c.ipa.trim()).filter(Boolean))];
  const shownIpas=[...new Set(rawIpas.map(displayVocabularyIpa))];
  const translations=[...new Set(cards.map(c=>plainTranslation(c.translation).trim()).filter(Boolean))];
  const combined=(translations.length?translations:[...new Set(cards.map(c=>c.definition.trim()).filter(Boolean))]).join(', ');
  const openEdit=()=>{if(!busy&&!dirty&&!ipaRequest.current)onEdit(g.word);};
  return <section inert={!!entry||!!rename&&!editing} className="pp-vocabulary-v2-word-group pp-vocabulary-v2-table-group" key={g.key}
   onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))queueSave(g.key);}}
   onKeyDown={e=>{
    if(e.nativeEvent.isComposing||editing||multi)return;
    if(e.key==='Enter'&&e.target instanceof HTMLInputElement&&e.target.type!=='checkbox'){
     e.preventDefault();queueSave(g.key);
    }
    if(e.key==='Escape'&&Object.hasOwn(edits,g.key)&&!writing.current){
     e.preventDefault();e.stopPropagation();
     setEdits(old=>{const next={...old};delete next[g.key];return next;});
     setFailed(old=>{const next=new Set(old);next.delete(g.key);return next;});
    }
   }}>
   {failed.has(g.key)&&<small role="alert">{t('vocabulary.saveUnconfirmed')} <button type="button" onClick={()=>queueSave(g.key)}>{t('common.retry')}</button></small>}
   <div className="pp-vocabulary-v2-table-row">
    <input type="checkbox" className="pp-vocabulary-v2-table-check" aria-label={t('vocabulary.practice')+' '+g.word} checked={all} ref={el=>{if(el)el.indeterminate=some&&!all;}} onChange={e=>choose(values,e.target.checked)}/>
    <div className="pp-vocabulary-v2-table-word">
     {editing?<input className="pp-word-rename" autoFocus aria-label={t('vocabulary.word')} maxLength={300}
      value={rename.text} disabled={busy} aria-invalid={collision||!rename.text.trim()}
      onChange={e=>setRename({...rename,text:e.target.value,failed:false})}
      onKeyDown={e=>{
       if(e.nativeEvent.isComposing)return;
       if(e.key==='Enter'){e.preventDefault();void saveName(g);}
       if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setRename(null);}
      }}/>:
      <button type="button" className="pp-word-label" title={t('common.edit')} disabled={busy||dirty||!personal.ready||ipaPending!==null}
       onClick={()=>setRename({key:g.key,sectionId,text:g.word,failed:false})}><strong>{g.word}</strong></button>}
    </div>
    <div inert={editing} className="pp-vocabulary-v2-ipa-cell"><input className="pp-vocabulary-v2-inline-ipa" aria-label={t('vocabulary.pronunciation')+' '+g.word} placeholder="—" value={multi?shownIpas.join(', '):ipaFocus===ipaId?m.ipa:displayVocabularyIpa(m.ipa)} readOnly={multi} title={multi?t('common.edit'):undefined} maxLength={500} disabled={busy||ipaPending===ipaId||multi&&dirty} onClick={multi?openEdit:undefined} onKeyDown={multi?e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openEdit();}}:undefined} onFocus={()=>setIpaFocus(ipaId)} onBlur={()=>setIpaFocus(null)} onChange={e=>{if(!multi){setIpaError(null);inlineEdit(g,0,'ipa',e.target.value);}}}/>{lookup&&(!multi||!rawIpas.length)&&<button type="button" className="pp-vocabulary-ipa-lookup" title={t('vocabulary.findPronunciation')} aria-label={t('vocabulary.findPronunciationFor')+g.word} data-loading={ipaPending===ipaId} disabled={busy||ipaPending!==null} onClick={()=>void findIpa(g,ipaId)}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg></button>}{ipaError===ipaId&&<small role="status">{t('common.notFound')}</small>}</div>
    <div inert={editing} className="pp-vocabulary-v2-table-translation"><input className="pp-vocabulary-v2-inline-translation pp-vocabulary-v2-meaning-text" aria-label={t('vocabulary.translation')+' '+g.word} placeholder={t('vocabulary.addTranslation')} value={multi?combined:plainTranslation(m.translation)} readOnly={multi} title={multi?combined:undefined} maxLength={multi?undefined:500} disabled={busy||multi&&(dirty||ipaPending!==null)} onClick={multi?openEdit:undefined} onKeyDown={multi?e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openEdit();}}:undefined} onChange={e=>{if(!multi)inlineEdit(g,0,'translation',e.target.value);}}/>
     {!multi&&(m.definition||m.example)&&<details className="pp-vocabulary-v2-inline-details"><summary>{m.definition||m.example}</summary><textarea rows={2} aria-label={t('vocabulary.englishDefinition')+' '+g.word} value={m.definition} maxLength={2000} disabled={busy} onChange={e=>inlineEdit(g,0,'definition',e.target.value)}/><textarea rows={2} aria-label={t('vocabulary.example')+' '+g.word} value={m.example} maxLength={2000} disabled={busy} onChange={e=>inlineEdit(g,0,'example',e.target.value)}/></details>}
    </div>
    {editing?<div className="pp-vocabulary-v2-table-actions">
     <button type="button" className="pp-vocabulary-v2-word-icon" aria-label={t('settings.save')} disabled={busy||collision||!rename.text.trim()} onClick={()=>void saveName(g)}>✓</button>
     <button type="button" className="pp-vocabulary-v2-word-icon" aria-label={t('common.cancel')} disabled={busy} onClick={()=>setRename(null)}>×</button>
    </div>:<div className="pp-vocabulary-v2-table-actions"><button type="button" disabled={!window.speechSynthesis||typeof window.SpeechSynthesisUtterance!=='function'} aria-label={t('live.pronounce')+': '+g.word} onClick={()=>pronounceBritish(g.word,snapshot?.doc.learningLanguage)} className="pp-vocabulary-v2-word-icon" title={t('live.pronounce')}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg></button><button type="button" className="pp-vocabulary-v2-word-icon" disabled={busy||ipaPending!==null||dirty} data-v2-delete-word aria-label={t('vocabulary.deleteWord')+': '+g.word} onClick={()=>void remove(g)}>×</button></div>}
   </div>{editing&&(collision||rename.failed)&&<small role="alert">{t(collision?'vocabulary.duplicates':'vocabulary.saveUnconfirmed')}</small>}</section>;
 }
 return <section className="mb-builder pp-vocabulary-host pp-vocabulary-v2-list">
 <header className="pp-vocabulary-heading pp-vocabulary-compact-header"><div className="pp-vocabulary-top-row"><h2>{t('portal.vocabulary')}</h2><div className="pp-vocabulary-title-actions">
  <button data-vocabulary-close type="button" disabled={busy} onClick={close} aria-label={t('guide.closeLabel')}>×</button></div></div></header>
 {writeError&&<p role="alert" className="pp-vocabulary-error">{writeError}</p>}
 {!snapshot?(error?<><p role="alert">{t('vocabulary.loadFailed')}</p><button type="button" onClick={()=>retry(n=>n+1)}>{t('common.retry')}</button></>:<div className="pp-vocabulary-v2-loading" role="status" aria-live="polite" data-v2-initial-loading><span className="pp-vocabulary-v2-spinner" aria-hidden="true"/><span>{t('common.loading')}</span></div>):training?<><button type="button" onClick={()=>setTraining(null)}>{labels.back}</button><div className="pp-vocabulary-training-scroll"><VocabularyTrainer key={JSON.stringify(training)} words={training} meaningMode/></div></>:bulk!==null?<div className="pp-vocabulary-workspace"><p>{t('vocabulary.bulkHint')}</p><textarea rows={7} value={bulk} disabled={busy} onChange={e=>{setBulk(e.target.value);setWriteError('');}}/><div className="pp-vocabulary-quick-actions"><button type="button" disabled={busy} onClick={()=>{if(!bulk.trim()||confirm(t('common.closeUnsaved'))){setBulk(null);setWriteError('');}}}>{t('common.cancel')}</button><button type="button" className="primary" disabled={busy||!bulk.trim()} onClick={()=>void saveBulk()}>{t('settings.save')}</button></div></div>:<>
  <div inert={!!entry||!!rename} className="pp-vocabulary-v2-controls pp-vocabulary-v2-toolbar"><input className="pp-vocabulary-v2-search" aria-label={t('common.search')} placeholder={t('common.search')} value={search} onChange={e=>setSearch(e.target.value)}/><button type="button" className="pp-vocabulary-view" onClick={()=>setGrouped(v=>!v)}>{grouped?labels.list:labels.byLesson}</button><button type="button" disabled={busy||ipaPending!==null||dirty} onClick={()=>onEdit('')}>+ {t('vocabulary.addWord')}</button><button type="button" disabled={busy||ipaPending!==null||dirty} onClick={()=>{setBulk('');setWriteError('');}}>{t('vocabulary.bulk')}</button>
  <div className="pp-vocabulary-v2-order"><select className="pp-vocabulary-v2-sort" aria-label={t('vocabulary.sort')} title={t('vocabulary.sort')} value={sort} onChange={e=>setSort(e.target.value as PreviewSort)}><option value="newest">↓</option><option value="oldest">↑</option><option value="alphabetical">A–Z</option></select>
  {grouped&&allSources.length>0&&<button type="button" className="pp-vocabulary-collapse-all" title={toggleLabel} aria-label={toggleLabel} disabled={busy}
   onClick={()=>setCollapsed(allCollapsed?new Set():new Set(allSources.map(source=>source.id)))}>
   <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={allCollapsed?'m5 9 7-6 7 6M5 15l7 6 7-6':'m5 4 7 6 7-6M5 20l7-6 7 6'}/>
   </svg>
  </button>}
  </div>
  <button type="button" className="primary" disabled={busy||ipaPending!==null||dirty||!activeCards.length} onClick={()=>launch(groups)}>{t('vocabulary.practiceWords')} ({new Set(activeCards.map(c=>c.word)).size})</button></div>

  {!!visible.length&&<div className="pp-vocabulary-v2-table-row pp-vocabulary-v2-table-head"><input type="checkbox" className="pp-vocabulary-v2-table-check" aria-label={t('vocabulary.selectVisible')} checked={ids(visible).every(id=>selected.has(id))} ref={el=>{if(el)el.indeterminate=ids(visible).some(id=>selected.has(id))&&!ids(visible).every(id=>selected.has(id));}} onChange={e=>choose(ids(visible),e.target.checked)}/><strong>{t('vocabulary.word')}</strong><strong>{t('vocabulary.pronunciation')}</strong><strong>{t('vocabulary.translation')}</strong><span/></div>}
  {personal.failed&&<small role="alert">{t('vocabulary.groups.failed')}</small>}
  {editor!==undefined&&<GroupEditor section={editor} words={ordered} all={allSources} layout={personal.layout} onSave={(layout,id)=>{
   personal.save(layout);
   if(!editor){setSearch('');setReveal(id);}
  }} onClose={()=>setEditor(undefined)}/>}
  {grouped&&!allSources.length&&<button type="button" disabled={!personal.ready||busy} onClick={()=>setEditor(null)}>{t('vocabulary.groups.new')}</button>}
  <div ref={list} className="pp-vocabulary-v2-rows" key={grouped?'groups':'list'}>
  {!groups.length&&!sources.length?<p>{t('vocabulary.empty')}</p>:!visible.length&&searchKey?<p>{labels.noResults}</p>:grouped?sources.map(source=>{
   const gs=source.words,values=ids(gs),all=values.length>0&&values.every(id=>selected.has(id)),some=values.some(id=>selected.has(id)),isClosed=collapsed.has(source.id);
   const fullSection=allSources.find(s=>s.id===source.id)!;
   const addWord=()=>{
    setSearch('');setWriteError('');
    setCollapsed(old=>{const next=new Set(old);next.delete(source.id);return next;});
    setEntry(source.id);
   };
   const locked=!personal.ready||busy||dirty||ipaPending!==null;
   return <div key={source.id} data-section={source.id} className="pp-vocabulary-group">
    <div inert={!!entry||!!rename} className="pp-vocabulary-group-head">
     <input type="checkbox" disabled={!values.length} aria-label={labels.select+' '+source.name} checked={all} ref={el=>{if(el)el.indeterminate=some&&!all;}} onChange={()=>choose(values,!all)}/>
     <GroupActions section={fullSection} addWord={addWord} all={allSources} layout={personal.layout} save={personal.save} edit={setEditor} disabled={locked} filtered={!!searchKey} expanded={!isClosed} toggle={()=>setCollapsed(old=>{const next=new Set(old);if(!next.delete(source.id))next.add(source.id);return next;})}>
      <button type="button" className="pp-vocabulary-group-practice" disabled={busy||ipaPending!==null||dirty||!selectedPracticeCards(gs,selected).length} onClick={()=>launch(gs)}>{labels.practice}</button>
     </GroupActions>
    </div>
    {!isClosed&&gs.map(g=>renderGroup(g,source.id))}
    {!isClosed&&(entry===source.id?
     <GroupWordRow study={snapshot.doc.learningLanguage} lookup={lookup} busy={busy}
      exists={key=>groups.some(g=>g.key===key)} cancel={()=>setEntry(null)}
      save={(...args)=>addToGroup(fullSection,...args)}/>:
     <button className="pp-group-add" type="button" disabled={locked||!!entry||!!rename} onClick={addWord}><span aria-hidden="true">＋</span>{t('vocabulary.addWord')}</button>)}
   </div>;
  }):ordered.filter(g=>matches.has(g)).map(g=>renderGroup(g))}
  </div>
 </>}
 </section>;
}
