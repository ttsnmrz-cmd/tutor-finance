import {t,useLanguage} from '../i18n';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {VocabularyTrainer,speak} from './VocabularyListExercise';
import {lookupIpa,formatIpa} from './lookupIpa';
import './vocabulary-list.css';
import {appDialog} from '../ui/appDialog';
import {groupPreviewRows,sortPreviewRows,previewGroupLabels,parseVocabularyGrouping,type PreviewGrouping} from './vocabularyGroups';
import {vocabularyGroupsUnavailable,saveSelectedVocabulary,type VocabularySource} from './vocabularyCapture';

export type PersonalWord={word:string;ipa:string;translation:string};
type Dictionary={revision:number;words:PersonalWord[]};
const blank=():PersonalWord=>({word:'',ipa:'',translation:''});
const key=(word:string)=>word.trim().toLocaleLowerCase();
export function parseVocabularyBulk(text:string):PersonalWord[]{
 return text.split(/\r?\n/).filter(s=>s.trim()).map(line=>{
  const parts=line.split('|').map(s=>s.trim());
  if(parts.length>3||!parts[0]||parts[0].length>300||parts.some(s=>s.length>500))throw Error('Invalid vocabulary line');
  return {word:parts[0],ipa:parts.length===3?formatIpa(parts[1]):'',translation:parts.length===3?parts[2]:parts[1]||''};
 });
}
export function mergeVocabulary(existing:PersonalWord[],incoming:PersonalWord[]){
 const map=new Map(existing.filter(w=>w.word.trim()).map(w=>[key(w.word),w]));
 for(const w of incoming){const k=key(w.word);if(!k)continue;const old=map.get(k);map.set(k,old?{word:old.word,ipa:old.ipa||w.ipa,translation:old.translation||w.translation}:w);}
 return [...map.values()];
}
export function StudentVocabulary({client,token,onClose,previewGrouping,initialWord,source}:{client:SupabaseClient;token:string;onClose:()=>void;previewGrouping?:PreviewGrouping;initialWord?:string;source?:VocabularySource}){
 const language=useLanguage();
 // Prefer server metadata; fixtures may explicitly provide synthetic metadata.
 const groupLabels=previewGroupLabels[language];
 const [serverGrouping,setServerGrouping]=useState<PreviewGrouping|null>(null);
 const grouping=previewGrouping??serverGrouping;
 const [grouped,setGrouped]=useState(!!previewGrouping),[collapsed,setCollapsed]=useState<Set<string>>(new Set());
 const [practiceScope,setPracticeScope]=useState<Set<string>|null>(null);
 const practicePending=useRef(false);
 const [toolbarMenu,setToolbarMenu]=useState<'sort'|'add'|null>(null);
 const toolbarRef=useRef<HTMLDivElement>(null);
 const practiceCommandRef=useRef<HTMLDivElement>(null),tableRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!toolbarMenu)return;
  const dismiss=(e:PointerEvent)=>{if(!toolbarRef.current?.contains(e.target as Node))setToolbarMenu(null);};
  const keyboard=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();toolbarRef.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();setToolbarMenu(null);}};
  document.addEventListener('pointerdown',dismiss);document.addEventListener('keydown',keyboard);
  return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',keyboard);};
 },[toolbarMenu]);
 const [saved,setSaved]=useState<Dictionary|null>(null),[rows,setRows]=useState<PersonalWord[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[mode,setMode]=useState<'manual'|'bulk'|'train'>('manual'),[bulk,setBulk]=useState(''),[search,setSearch]=useState('');
 const [sort,setSort]=useState<'newest'|'oldest'|'alphabetical'>('newest'),[excluded,setExcluded]=useState<Set<string>>(new Set());
 const [lookupWord,setLookupWord]=useState<string|null>(null),[lookupError,setLookupError]=useState<{word:string;message:string}|null>(null);
 const lookupRef=useRef(false);
 useEffect(()=>{if(!lookupError)return;const timer=window.setTimeout(()=>setLookupError(null),2500);return()=>window.clearTimeout(timer);},[lookupError]);
 const alive=useRef(true);
 const quickWord=initialWord?.trim().replace(/\s+/g,' ')||'';
 const [quickTranslation,setQuickTranslation]=useState(''),[quickBaseline,setQuickBaseline]=useState('');
 const [quickIpa,setQuickIpa]=useState(''),[quickIpaLoading,setQuickIpaLoading]=useState(false);
 const quickIpaPromise=useRef<Promise<string>|null>(null);
 const dirty=!!saved&&(quickWord?(quickTranslation!==quickBaseline):!!bulk.trim()||JSON.stringify(rows)!==JSON.stringify(saved.words));
 // Align the global practice action with group actions, including a non-overlay table scrollbar.
 useLayoutEffect(()=>{
  const table=tableRef.current,command=practiceCommandRef.current;
  if(mode!=='manual'||!table||!command)return;
  const align=()=>command.style.setProperty('--pp-vocabulary-scrollbar',Math.max(0,table.offsetWidth-table.clientWidth)+'px');
  align();const observer=new ResizeObserver(align);observer.observe(table);
  return()=>observer.disconnect();
 },[mode,saved]);
 async function readDictionary(){
  // Quick add only needs the private word document and revision, not source metadata.
  // Use the ordinary token-scoped reader directly; never bypass a failed authorization.
  if(!quickWord&&!previewGrouping){
   const {data,error}=await client.rpc('get_secure_student_vocabulary_groups',{p_access_token:token});
   if(!error){if(!Number.isSafeInteger(Number(data?.revision))||!Array.isArray(data?.words))throw Error('Invalid response');return {dictionary:{revision:Number(data.revision),words:data.words as PersonalWord[]},metadata:parseVocabularyGrouping(data.metadata)};}
   if(!vocabularyGroupsUnavailable(error))throw error;
  }
  const {data,error}=await client.rpc('get_secure_student_vocabulary',{p_access_token:token});
  if(error)throw error;if(!Number.isSafeInteger(Number(data?.revision))||!Array.isArray(data?.words))throw Error('Invalid response');
  return {dictionary:{revision:Number(data.revision),words:data.words as PersonalWord[]},metadata:null};
 }
 async function load(){setBusy(true);setError('');try{const {dictionary,metadata}=await readDictionary();if(alive.current){setSaved(dictionary);setRows(dictionary.words);setServerGrouping(metadata);setGrouped(!!(previewGrouping??metadata));if(quickWord){const existing=dictionary.words.find(w=>key(w.word)===key(quickWord));const translation=existing?.translation||'';setQuickTranslation(translation);setQuickBaseline(translation);setQuickIpa(existing?.ipa||'');}}}catch(failure){if(alive.current){const code=(failure as {code?:unknown})?.code;console.warn('[ProfiProfit vocabulary] load failed',quickWord?'quick':'full',typeof code==='string'&&/^[A-Z0-9]{5,8}$/.test(code)?code:'CLIENT_OR_RESPONSE');setError(t('vocabulary.loadFailed'));}}finally{if(alive.current)setBusy(false);}}
 useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[token]);
 useEffect(()=>{
  if(!quickWord||!saved)return;
  const existing=saved.words.find(w=>key(w.word)===key(quickWord))?.ipa||'';
  if(existing.trim()){quickIpaPromise.current=Promise.resolve(existing);setQuickIpa(existing);setQuickIpaLoading(false);return;}
  const controller=new AbortController();let active=true;let timer:ReturnType<typeof setTimeout>;
  setQuickIpaLoading(true);
  const pending=Promise.race([lookupIpa(quickWord,true,controller.signal),new Promise<string>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve('');},7500);})]).then(value=>{const ipa=formatIpa(value);return ipa.length<=500?ipa:'';}).catch(()=>'').finally(()=>{clearTimeout(timer);controller.abort();});
  quickIpaPromise.current=pending;
  void pending.then(ipa=>{if(active){setQuickIpa(ipa);setQuickIpaLoading(false);}});
  return()=>{active=false;controller.abort();};
 },[quickWord,saved]);
 useEffect(()=>{if(!dirty&&!busy&&!bulk.trim())return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,busy,bulk]);
 async function save():Promise<boolean>{
  if(!saved||busy)return false;
  if(!dirty)return true;
  let source=rows;
  try{if(bulk.trim())source=mergeVocabulary(rows,parseVocabularyBulk(bulk));}catch{setError(t('vocabulary.bulkFormat'));return false;}
  const words=source.filter(w=>w.word.trim()).map(w=>({word:w.word.trim(),ipa:formatIpa(w.ipa),translation:w.translation.trim()}));
  if(new Set(words.map(w=>key(w.word))).size!==words.length){setError(t('vocabulary.duplicates'));return false;}
  setBusy(true);setError('');
  try{const {data,error}=await client.rpc('save_secure_student_vocabulary',{p_access_token:token,p_words:words,p_expected_revision:saved.revision});if(error)throw error;const revision=Number(data);if(!Number.isSafeInteger(revision)||revision<=saved.revision)throw Error('Invalid revision');if(serverGrouping){try{const latest=await readDictionary();if(alive.current&&latest.dictionary.revision===revision)setServerGrouping(latest.metadata);}catch{/* The confirmed save remains valid; reload metadata on reopen. */}}if(alive.current){setSaved({revision,words});if(bulk.trim()){setBulk('');setMode('manual');}setRows(current=>words.map(w=>{const latest=current.find(x=>key(x.word)===key(w.word));return !w.ipa&&latest?.ipa?{...w,ipa:formatIpa(latest.ipa)}:w;}));return true;}return false;}
  catch{if(alive.current)setError(t('vocabulary.saveUnconfirmed'));return false;}
  finally{if(alive.current)setBusy(false);}
 }
 async function startPractice(scope?:Set<string>){
  if(busy||practicePending.current)return;
  const selected=ready.filter(w=>!scope||scope.has(key(w.word)));
  if(!selected.length)return;
  if(bulk.trim()){setError(t('vocabulary.applyBulkFirst'));return;}
  const eligible=selected.filter(w=>w.translation.trim());
  const missing=selected.length-eligible.length;
  practicePending.current=true;
  try{
   if(missing){
    const title=t('vocabulary.incompletePracticeTitle');
    if(!eligible.length){
     await appDialog(title,t('vocabulary.noTranslatedWords'),[{value:'cancel',label:t('portal.vocabulary'),primary:true}]);
     return;
    }
    const message=t('vocabulary.skipMissingTranslations').replace('{missing}',String(missing)).replace('{total}',String(selected.length));
    const choice=await appDialog(title,message,[{value:'cancel',label:t('common.cancel')},{value:'start',label:t('vocabulary.startEligiblePractice').replace('{count}',String(eligible.length)),primary:true}]);
    if(choice!=='start'||!alive.current)return;
   }
   if(alive.current&&await save()){
    setPracticeScope(new Set(eligible.map(w=>key(w.word))));
    setMode('train');
   }
  }finally{practicePending.current=false;}
 }
 async function saveQuick(){
  if(!saved||busy||!quickWord)return;
  setBusy(true);setError('');
  try{await saveSelectedVocabulary(client,token,quickWord,quickTranslation,quickBaseline,source,quickIpaPromise.current?()=>quickIpaPromise.current!:lookupIpa);if(alive.current)onClose();}
  catch{if(alive.current)setError(t('vocabulary.saveUnconfirmed'));}
  finally{if(alive.current)setBusy(false);}
 }
 function addWord(){setMode('manual');setGrouped(false);setSearch('');setSort('newest');setRows(old=>[...old,blank()]);requestAnimationFrame(()=>{const table=document.querySelector('.pp-vocabulary-table');if(table){table.scrollTop=0;(table.querySelector('.mb-vocab-fields:not(.pp-vocabulary-column-head) input[aria-label^="word "]') as HTMLInputElement|null)?.focus();}});}
 function close(){if(busy)return;if((dirty||bulk.trim())&&!confirm(t('common.closeUnsaved')))return;onClose();}
 function patch(i:number,k:keyof PersonalWord,value:string){setRows(old=>old.map((w,j)=>i===j?{...w,[k]:value}:w));}
 async function findPronunciation(i:number){
  const word=rows[i]?.word.trim();if(!word||busy||lookupRef.current)return;
  lookupRef.current=true;setLookupWord(word);setLookupError(null);
  try{const ipa=await lookupIpa(word,true);if(!alive.current)return;if(ipa){setRows(old=>old.map(w=>w.word.trim()===word&&!w.ipa.trim()?{...w,ipa}:w));}else setLookupError({word,message:t('common.notFound')});}
  catch{if(alive.current)setLookupError({word,message:t('common.notFound')});}
  finally{lookupRef.current=false;if(alive.current)setLookupWord(null);}
 }
 const matching=rows.map((w,i)=>({w,i})).filter(({w})=>!search||Object.values(w).join(' ').toLowerCase().includes(search.toLowerCase()));
 const visible=grouping?sortPreviewRows(matching,grouping,sort):matching.sort((a,b)=>sort==='alphabetical'?a.w.word.localeCompare(b.w.word,'en'):sort==='newest'?b.i-a.i:a.i-b.i);
 const groups=grouping&&grouped?groupPreviewRows(visible,grouping,sort):[];
 const allGroupIds=grouping&&grouped?(search?groupPreviewRows(rows.map((w,i)=>({w,i})),grouping,sort):groups).map(g=>g.id):[];
 const allGroupsCollapsed=allGroupIds.length>0&&allGroupIds.every(id=>collapsed.has(id));
 const collapseLabel=allGroupsCollapsed?groupLabels.expandAll:groupLabels.collapseAll;
 const learnable=rows.filter(w=>w.word.trim());
 const ready=learnable.filter(w=>!excluded.has(key(w.word)));
 const practiceWords=ready.filter(w=>w.translation.trim()&&(!practiceScope||practiceScope.has(key(w.word))));
 const visibleLearnable=visible.filter(({w})=>w.word.trim()).map(({w})=>key(w.word));
 const allVisible=visibleLearnable.length>0&&visibleLearnable.every(k=>!excluded.has(k));
 const someVisible=visibleLearnable.some(k=>!excluded.has(k));
 function chooseKeys(keys:string[],checked:boolean){setExcluded(old=>{const next=new Set(old);for(const k of keys)if(checked)next.delete(k);else next.add(k);return next;});}
 function chooseVisible(checked:boolean){chooseKeys(visibleLearnable,checked);}
 function chooseWord(word:string,checked:boolean){setExcluded(old=>{const next=new Set(old);if(checked)next.delete(key(word));else next.add(key(word));return next;});}
 const renderRow=({w,i}:{w:PersonalWord;i:number})=><div className="mb-vocab-fields" key={i}><span className="pp-vocabulary-word-select"><input type="checkbox" aria-label={t('vocabulary.practice')+' '+w.word} title={!w.translation.trim()?t('vocabulary.addTranslationHint'):undefined} disabled={!w.word.trim()||busy} checked={!!w.word.trim()&&!excluded.has(key(w.word))} onChange={e=>chooseWord(w.word,e.target.checked)}/></span><input aria-label={'word '+(i+1)} value={w.word} maxLength={300} disabled={busy} onChange={e=>patch(i,'word',e.target.value)}/>
 <div className="pp-vocabulary-pronunciation"><input aria-label={'ipa '+(i+1)} value={w.ipa} placeholder={t('vocabulary.pronunciation')} maxLength={500} disabled={busy} onChange={e=>patch(i,'ipa',e.target.value)}/>{!!w.word.trim()&&!w.ipa.trim()&&<button type="button" className="pp-vocabulary-ipa-lookup" data-missing={!!w.word.trim()&&!w.ipa.trim()} data-loading={lookupWord===w.word.trim()} title={t('vocabulary.findPronunciation')} aria-label={t('vocabulary.findPronunciationFor')+w.word} disabled={busy||lookupWord!==null||!w.word.trim()||!!w.ipa.trim()} onClick={()=>void findPronunciation(i)}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg></button>}{lookupError?.word===w.word.trim()&&!w.ipa.trim()&&<span className="pp-vocabulary-ipa-error" role="alert">{lookupError.message}</span>}</div>
 <input aria-label={'translation '+(i+1)} value={w.translation} placeholder={t('vocabulary.addTranslation')} maxLength={500} disabled={busy} onChange={e=>patch(i,'translation',e.target.value)}/><button type="button" disabled={busy} aria-label={t('vocabulary.deleteWord')} onClick={()=>{setRows(old=>old.filter((_,j)=>i!==j));}}>×</button></div>;
 if(quickWord)return <section className="mb-builder pp-vocabulary-host pp-vocabulary-quick-form" data-vocabulary-mode="quick">
  <header className="pp-vocabulary-heading pp-vocabulary-compact-header"><div className="pp-vocabulary-top-row"><h2>{t('vocabulary.addWord')}</h2><div className="pp-vocabulary-title-actions"><button data-vocabulary-close type="button" disabled={busy} onClick={close} aria-label={t('guide.closeLabel')}>×</button></div></div></header>
  {error&&<p role="alert" className="pp-vocabulary-error">{error}</p>}
  {!saved?(busy?<p role="status">{t('common.loading')}</p>:<button type="button" onClick={()=>void load()}>{t('common.retry')}</button>):<form onSubmit={e=>{e.preventDefault();void saveQuick();}}>
   <label>{t('vocabulary.word')}<input value={quickWord} readOnly aria-label={t('vocabulary.word')}/></label>
   <div className="pp-vocabulary-quick-pronunciation"><label htmlFor="pp-quick-vocabulary-ipa">{t('vocabulary.pronunciation')}</label><div className="pp-vocabulary-quick-ipa-row"><input id="pp-quick-vocabulary-ipa" value={quickIpa} readOnly aria-label={t('vocabulary.pronunciation')} placeholder={quickIpaLoading?t('common.loading'):t('common.notFound')}/><button type="button" className="pp-vocabulary-quick-listen" aria-label={t('live.pronounce')+': '+quickWord} title={t('live.pronounce')} disabled={busy||!window.speechSynthesis||typeof window.SpeechSynthesisUtterance!=='function'} onClick={()=>speak(quickWord)}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg></button></div></div>
   <label>{t('vocabulary.translation')}<input autoFocus value={quickTranslation} onChange={e=>setQuickTranslation(e.target.value)} maxLength={500} placeholder={t('vocabulary.addTranslation')} disabled={busy}/></label>
   <div className="pp-vocabulary-quick-actions"><button type="button" disabled={busy} onClick={close}>{t('common.cancel')}</button><button type="submit" className="primary" disabled={busy}>{busy?t('common.working'):t('settings.save')}</button></div>
  </form>}
 </section>;
 return <section className="mb-builder pp-vocabulary-host" data-vocabulary-mode={mode}>
 <header className="pp-vocabulary-heading pp-vocabulary-compact-header">
 <div className="pp-vocabulary-top-row"><h2>{t('portal.vocabulary')}</h2>{saved&&<span role="status" className="pp-vocabulary-save-state" data-state={busy?'busy':dirty?'dirty':'saved'} title={dirty?t('common.unsavedChanges'):t('common.saved')}>{busy?t('common.working'):dirty?t('common.unsaved'):t('common.savedCheck')}</span>}<div className="pp-vocabulary-title-actions">{saved&&dirty&&mode!=='train'&&<button type="button" className="primary pp-vocabulary-preview-save" disabled={busy} onClick={()=>void save()}>{t('settings.save')}</button>}<button data-vocabulary-close type="button" disabled={busy} onClick={close} aria-label={t('guide.closeLabel')}>×</button></div></div>
 {saved&&<div ref={practiceCommandRef} className={"pp-vocabulary-command-row pp-vocabulary-preview-command"+(mode==='manual'&&grouping&&grouped?' pp-vocabulary-aligned-practice':'')}>
  {mode==='manual'&&<div className="pp-vocabulary-right-actions" ref={toolbarRef}>
   <div className="pp-vocabulary-filters">
    <input aria-label={t('common.search')} placeholder={t('common.search')} value={search} onChange={e=>{setToolbarMenu(null);setSearch(e.target.value);}}/>
    <div className="pp-vocabulary-menu-anchor">
     <button type="button" className="pp-vocabulary-icon pp-vocabulary-sort-toggle" title={t('vocabulary.sort')} aria-label={t('vocabulary.sort')} aria-expanded={toolbarMenu==='sort'} aria-controls="pp-vocabulary-sort-options" disabled={busy} onClick={()=>setToolbarMenu(v=>v==='sort'?null:'sort')}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4v16m-3-3 3 3 3-3M10 5h11M10 10h8M10 15h5"/></svg></button>
     {toolbarMenu==='sort'&&<div id="pp-vocabulary-sort-options" className="pp-vocabulary-toolbar-popover" role="group" aria-label={t('vocabulary.sort')}>
      {(['newest','oldest','alphabetical'] as const).map(value=><button type="button" key={value} aria-pressed={sort===value} onClick={()=>{setSort(value);setToolbarMenu(null);}}><span aria-hidden="true">{sort===value?'✓':' '}</span>{value==='newest'?t('students.newest'):value==='oldest'?t('students.oldest'):'A–Z'}</button>)}
     </div>}
    </div>
    {grouping&&<button type="button" className="pp-vocabulary-icon pp-vocabulary-group-toggle" aria-pressed={grouped} title={groupLabels.byLesson} aria-label={groupLabels.byLesson} disabled={busy} onClick={()=>{setToolbarMenu(null);setGrouped(v=>!v);}}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16M4 4v16m0-10h5m-5 8h5m4-8h7m-7 8h7"/></svg></button>}
    {grouping&&grouped&&<button type="button" className="pp-vocabulary-icon pp-vocabulary-collapse-all" title={collapseLabel} aria-label={collapseLabel} disabled={busy||!allGroupIds.length} onClick={()=>{setToolbarMenu(null);setCollapsed(allGroupsCollapsed?new Set():new Set(allGroupIds));}}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{allGroupsCollapsed?<path d="m5 9 7-6 7 6M5 15l7 6 7-6"/>:<path d="m5 4 7 6 7-6M5 20l7-6 7 6"/>}</svg></button>}
    <div className="pp-vocabulary-menu-anchor">
     <button type="button" className="pp-vocabulary-icon pp-vocabulary-add-menu" title={grouping?groupLabels.addMenu:t('common.add')} aria-label={grouping?groupLabels.addMenu:t('common.add')} aria-expanded={toolbarMenu==='add'} aria-controls="pp-vocabulary-add-options" disabled={busy} onClick={()=>setToolbarMenu(v=>v==='add'?null:'add')}>+</button>
     {toolbarMenu==='add'&&<div id="pp-vocabulary-add-options" className="pp-vocabulary-toolbar-popover" role="group" aria-label={grouping?groupLabels.addMenu:t('common.add')}>
      <button type="button" onClick={()=>{setToolbarMenu(null);addWord();}}><span aria-hidden="true">+</span>{t('vocabulary.addWord')}</button>
      <button type="button" onClick={()=>{setToolbarMenu(null);setMode('bulk');}}><span aria-hidden="true">≡</span>{t('vocabulary.bulk')}</button>
     </div>}
    </div>
   </div>
  </div>}
  <div className="pp-vocabulary-header-actions mb-tf-buttons">
   {mode!=='manual'&&<button type="button" className="pp-vocabulary-back" disabled={busy} onClick={()=>{setToolbarMenu(null);setPracticeScope(null);setMode('manual');}} title={grouping?groupLabels.back:t('portal.vocabulary')}>← {grouping?groupLabels.back:t('portal.vocabulary')}</button>}
   {mode==='manual'&&<button type="button" className="primary pp-vocabulary-start" disabled={!ready.length||busy} onClick={()=>{setToolbarMenu(null);void startPractice();}}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m8 5 12 7-12 7z"/></svg> {grouping?groupLabels.shortPractice:t('vocabulary.practice')} ({ready.length})</button>}
  </div>
 </div>}

 </header>
 {error&&<p role="alert" className="pp-vocabulary-error">{error}</p>}
 {!saved?<>{busy?<p role="status">{t('common.loading')}</p>:<button type="button" onClick={()=>void load()}>{t('common.retry')}</button>}</>:<>
 {mode==='manual'&&<><div className="pp-vocabulary-table" ref={tableRef}>
 <div className="mb-vocab-fields pp-vocabulary-column-head"><input type="checkbox" className="pp-vocabulary-select-all" aria-label={t('vocabulary.selectVisible')} title={allVisible?t('vocabulary.deselectVisible'):t('vocabulary.selectVisible')} aria-checked={someVisible&&!allVisible?'mixed':allVisible} checked={allVisible} ref={el=>{if(el)el.indeterminate=someVisible&&!allVisible;}} disabled={busy||!visibleLearnable.length} onChange={()=>chooseVisible(!allVisible)}/><strong>{t('vocabulary.word')}</strong><strong>{t('vocabulary.pronunciation')}</strong><strong>{t('vocabulary.translation')}</strong><span/></div>
 {!rows.length&&<p className="pp-vocabulary-empty">{t('vocabulary.empty')}</p>}
 {grouping&&grouped?groups.map(group=>{
   const keys=[...new Set(group.rows.filter(({w})=>w.word.trim()).map(({w})=>key(w.word)))];
   const all=keys.length>0&&keys.every(k=>!excluded.has(k)),some=keys.some(k=>!excluded.has(k));
   const title=group.source?.title||groupLabels.other;
   const isCollapsed=collapsed.has(group.id);
   return <div key={group.id} className="pp-vocabulary-group">
    <div className="pp-vocabulary-group-head">
     <input type="checkbox" aria-label={groupLabels.select+' '+title} aria-checked={some&&!all?'mixed':all} checked={all} ref={el=>{if(el)el.indeterminate=some&&!all;}} disabled={busy||!keys.length} onChange={()=>chooseKeys(keys,!all)}/>
     <button type="button" className="pp-vocabulary-group-name" aria-expanded={!isCollapsed} onClick={()=>setCollapsed(old=>{const next=new Set(old);if(next.has(group.id))next.delete(group.id);else next.add(group.id);return next;})}><span aria-hidden="true">{isCollapsed?'▸':'▾'}</span><strong>{title}</strong>{group.source?.date&&<small>{new Date(group.source.date+'T00:00:00Z').toLocaleDateString(language,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}</small>}<small>· {group.rows.length}</small></button>
     <button type="button" className="pp-vocabulary-group-practice" disabled={busy||!some} onClick={()=>void startPractice(new Set(keys))}>{groupLabels.practice}</button>
    </div>
    {!isCollapsed&&group.rows.map(renderRow)}
   </div>;
 }):visible.map(renderRow)}
 {grouping&&rows.length>0&&!visible.length&&<p className="pp-vocabulary-empty">{groupLabels.noResults}</p>}
 </div></>}
 {mode==='bulk'&&<div className="pp-vocabulary-workspace"><p>{t('vocabulary.bulkHint')}</p><textarea rows={7} value={bulk} disabled={busy} onChange={e=>setBulk(e.target.value)} placeholder={'supplier | [səˈplaɪə] | поставщик\nretailer | розничный продавец\ncommute'}/></div>}
 {mode==='train'&&<div className="pp-vocabulary-workspace"><VocabularyTrainer key={JSON.stringify(practiceWords)} words={practiceWords}/></div>}

 </>}
 </section>;
}
