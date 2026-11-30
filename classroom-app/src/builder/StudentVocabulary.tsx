import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {VocabularyTrainer} from './VocabularyListExercise';
import {lookupIpa,formatIpa} from './lookupIpa';
import './vocabulary-list.css';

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
export function StudentVocabulary({client,token,onClose}:{client:SupabaseClient;token:string;onClose:()=>void}){
 const ru=document.documentElement.lang==='ru',tr=(en:string,rus:string)=>ru?rus:en;
 const [saved,setSaved]=useState<Dictionary|null>(null),[rows,setRows]=useState<PersonalWord[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[mode,setMode]=useState<'manual'|'bulk'|'train'>('manual'),[bulk,setBulk]=useState(''),[search,setSearch]=useState('');
 const [sort,setSort]=useState<'newest'|'oldest'|'alphabetical'>('newest'),[excluded,setExcluded]=useState<Set<string>>(new Set());
 const alive=useRef(true);
 const dirty=!!saved&&JSON.stringify(rows)!==JSON.stringify(saved.words);
 async function load(){setBusy(true);setError('');try{const {data,error}=await client.rpc('get_secure_student_vocabulary',{p_access_token:token});if(error)throw error;if(!Number.isSafeInteger(Number(data?.revision))||!Array.isArray(data?.words))throw Error('Invalid response');if(alive.current){const d={revision:Number(data.revision),words:data.words as PersonalWord[]};setSaved(d);setRows(d.words);}}catch{if(alive.current)setError(tr('Could not load vocabulary.','Не удалось загрузить словарь.'));}finally{if(alive.current)setBusy(false);}}
 useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[token]);
 useEffect(()=>{if(!dirty&&!busy&&!bulk.trim())return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,busy,bulk]);
 async function save():Promise<boolean>{
  if(!saved||busy)return false;
  if(!dirty)return true;
  const words=rows.filter(w=>w.word.trim()).map(w=>({word:w.word.trim(),ipa:formatIpa(w.ipa),translation:w.translation.trim()}));
  if(new Set(words.map(w=>key(w.word))).size!==words.length){setError(tr('Duplicate words. Edit or remove duplicates.','Есть повторяющиеся слова. Исправьте или удалите их.'));return false;}
  setBusy(true);setError('');
  try{const {data,error}=await client.rpc('save_secure_student_vocabulary',{p_access_token:token,p_words:words,p_expected_revision:saved.revision});if(error)throw error;const revision=Number(data);if(!Number.isSafeInteger(revision)||revision<=saved.revision)throw Error('Invalid revision');if(alive.current){setSaved({revision,words});setRows(words);return true;}return false;}
  catch{if(alive.current)setError(tr('Save not confirmed. Your edits are still here. Copy them before reloading if another device changed the dictionary.','Сохранение не подтверждено. Изменения остались здесь. Скопируйте их перед перезагрузкой, если словарь изменён на другом устройстве.'));return false;}
  finally{if(alive.current)setBusy(false);}
 }
 async function startPractice(){if(busy||!ready.length)return;if(bulk.trim()){setError(tr('Add the words from Bulk Edit first.','Сначала добавьте слова из массового ввода.'));return;}if(await save())setMode('train');}
 function addWord(){setMode('manual');setSearch('');setSort('newest');setRows(old=>[...old,blank()]);requestAnimationFrame(()=>{const table=document.querySelector('.pp-vocabulary-table');if(table){table.scrollTop=0;(table.querySelector('.mb-vocab-fields:not(.pp-vocabulary-column-head) input[aria-label^="word "]') as HTMLInputElement|null)?.focus();}});}
 function close(){if(busy)return;if((dirty||bulk.trim())&&!confirm(tr('Close without saving changes?','Закрыть без сохранения изменений?')))return;onClose();}
 function patch(i:number,k:keyof PersonalWord,value:string){setRows(old=>old.map((w,j)=>i===j?{...w,[k]:value}:w));}
 async function fillIpa(){setBusy(true);try{const next:PersonalWord[]=[];for(let i=0;i<rows.length;i+=4){if(!alive.current)return;next.push(...await Promise.all(rows.slice(i,i+4).map(async w=>w.word.trim()&&!w.ipa?{...w,ipa:await lookupIpa(w.word,true)}:w)));}if(alive.current)setRows(next);}finally{if(alive.current)setBusy(false);}}
 function applyBulk(){try{setRows(old=>mergeVocabulary(old,parseVocabularyBulk(bulk)));setBulk('');setError('');setMode('manual');}catch{setError(tr('Use word | [IPA] | translation, one word or phrase per line.','Формат: слово | [IPA] | перевод, одна запись на строку.'));}}
 const visible=rows.map((w,i)=>({w,i})).filter(({w})=>!search||Object.values(w).join(' ').toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==='alphabetical'?a.w.word.localeCompare(b.w.word,'en'):sort==='newest'?b.i-a.i:a.i-b.i);
 const learnable=rows.filter(w=>w.word.trim()&&w.translation.trim());
 const ready=learnable.filter(w=>!excluded.has(key(w.word)));
 const missingTranslation=rows.filter(w=>w.word.trim()&&!w.translation.trim()).length;
 const visibleLearnable=visible.filter(({w})=>w.word.trim()&&w.translation.trim()).map(({w})=>key(w.word));
 const allVisible=visibleLearnable.length>0&&visibleLearnable.every(k=>!excluded.has(k));
 function chooseVisible(checked:boolean){setExcluded(old=>{const next=new Set(old);for(const k of visibleLearnable)if(checked)next.delete(k);else next.add(k);return next;});}
 function chooseWord(word:string,checked:boolean){setExcluded(old=>{const next=new Set(old);if(checked)next.delete(key(word));else next.add(key(word));return next;});}
 const exportText=rows.filter(w=>w.word.trim()).map(w=>[w.word,w.ipa,w.translation].join(' | ')).join('\n');
 async function copy(text:string){try{await navigator.clipboard.writeText(text);}catch{setError(tr('Clipboard unavailable.','Не удалось скопировать.'));}}
 return <section className="mb-builder pp-vocabulary-host" data-vocabulary-mode={mode}>
 <header className="pp-vocabulary-heading"><h2>{tr('My Vocabulary','Мой словарь')}</h2>{saved&&<div className="pp-vocabulary-header-actions mb-tf-buttons"><button type="button" className="pp-vocabulary-add" title={tr('Add word','Добавить слово')} aria-label={tr('Add word','Добавить слово')} disabled={busy} onClick={addWord}>+</button><button type="button" aria-pressed={mode==='manual'} disabled={busy} onClick={()=>setMode('manual')}>{tr('Manual Input','Ручной ввод')}</button><button type="button" aria-pressed={mode==='bulk'} disabled={busy} onClick={()=>setMode('bulk')}>{tr('Bulk Edit','Массовый ввод')}</button><button type="button" className="primary pp-vocabulary-start" aria-pressed={mode==='train'} disabled={!ready.length||busy} onClick={()=>void startPractice()}>{tr('Practise words','Тренировать слова')} ({ready.length})</button></div>}<button data-vocabulary-close type="button" disabled={busy} onClick={close} aria-label={tr('Close','Закрыть')}>×</button></header>
 {error&&<p role="alert" className="pp-vocabulary-error">{error}</p>}
 {!saved?<>{busy?<p role="status">{tr('Loading…','Загрузка…')}</p>:<button type="button" onClick={()=>void load()}>{tr('Retry','Повторить')}</button>}</>:<>
 {mode==='manual'&&<><div className="pp-vocabulary-filters"><input aria-label={tr('Search','Поиск')} placeholder={tr('Search words','Поиск слов')} value={search} onChange={e=>setSearch(e.target.value)}/><label><select aria-label={tr('Sort words','Сортировка слов')} value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="newest">{tr('Newest first','Сначала новые')}</option><option value="oldest">{tr('Oldest first','Сначала старые')}</option><option value="alphabetical">A–Z</option></select></label></div><div className="pp-vocabulary-actions pp-vocabulary-selection"><label><input type="checkbox" checked={allVisible} ref={el=>{if(el)el.indeterminate=!allVisible&&visibleLearnable.some(k=>!excluded.has(k));}} disabled={!visibleLearnable.length} onChange={e=>chooseVisible(e.target.checked)}/> {tr('Select all visible','Выбрать все видимые')}</label><span>{ready.length} / {learnable.length} {tr('selected for practice','выбрано для тренировки')}</span></div>{missingTranslation>0&&<p className="pp-vocabulary-missing" role="status">{missingTranslation} {tr('words need a translation before practice. Fill in Translation to practise.','слов без перевода. Заполните перевод, чтобы тренировать их.')}</p>}<div className="pp-vocabulary-table">
 <div className="mb-vocab-fields pp-vocabulary-column-head"><span/><strong>{tr('Word','Слово')}</strong><strong>{tr('Pronunciation','Транскрипция')}</strong><strong>{tr('Translation','Перевод')}</strong><span/></div>
 {!rows.length&&<p className="pp-vocabulary-empty">{tr('Your vocabulary is empty. Add words here or select a word during a lesson.','Словарь пока пуст. Добавьте слова здесь или выделите слово во время урока.')}</p>}
 {visible.map(({w,i})=><div className="mb-vocab-fields" key={i}><input type="checkbox" aria-label={tr('Practise','Тренировать')+' '+w.word} title={!w.translation.trim()?tr('Add a translation to practise this word','Добавьте перевод для тренировки'):undefined} disabled={!w.word.trim()||!w.translation.trim()||busy} checked={!!w.word.trim()&&!!w.translation.trim()&&!excluded.has(key(w.word))} onChange={e=>chooseWord(w.word,e.target.checked)}/>{(['word','ipa','translation'] as const).map(k=><input key={k} aria-label={k+' '+(i+1)} value={w[k]} placeholder={k==='translation'?tr('Add translation','Добавьте перевод'):k==='ipa'?tr('Pronunciation','Транскрипция'):undefined} maxLength={k==='word'?300:500} disabled={busy} onChange={e=>patch(i,k,e.target.value)}/>)}<button type="button" disabled={busy} aria-label={tr('Delete word','Удалить слово')} onClick={()=>setRows(old=>old.filter((_,j)=>i!==j))}>×</button></div>)}
 </div></>}
 {mode==='bulk'&&<div className="pp-vocabulary-workspace"><p>{tr('One word or phrase per line. Format: word | [pronunciation] | translation. Words without translations can be saved and completed later.','Одна запись на строку. Формат: слово | [транскрипция] | перевод. Можно сохранить слова без перевода и заполнить позже.')}</p><textarea rows={7} value={bulk} disabled={busy} onChange={e=>setBulk(e.target.value)} placeholder={'supplier | [səˈplaɪə] | поставщик\nretailer | розничный продавец\ncommute'}/><div className="pp-vocabulary-actions"><button type="button" disabled={!bulk.trim()||busy} onClick={applyBulk}>{tr('Add words','Добавить слова')}</button><button type="button" onClick={()=>void copy('Add British IPA in square brackets and Russian translations to these English words and phrases. Return only one line per entry: word | [IPA] | translation.\n'+(bulk.trim()||exportText))}>{tr('Copy prompt for ChatGPT','Копировать запрос для ChatGPT')}</button></div></div>}
 {mode==='train'&&<div className="pp-vocabulary-workspace"><VocabularyTrainer key={JSON.stringify(ready)} words={ready}/></div>}
 <div className="pp-vocabulary-actions pp-vocabulary-footer" hidden={mode==='train'}><button type="button" title={tr('Copy word list','Копировать список')} aria-label={tr('Copy word list','Копировать список')} onClick={()=>void copy(exportText)}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg></button>{mode==='manual'&&<button type="button" disabled={busy||!rows.some(w=>w.word.trim()&&!w.ipa.trim())} onClick={()=>void fillIpa()}>{tr('Fill pronunciation','Заполнить транскрипцию')}</button>}<button type="button" className="primary" disabled={!dirty||busy} onClick={()=>void save()}>{busy?tr('Working…','Подождите…'):tr('Save','Сохранить')}</button><span role="status" className="pp-vocabulary-save-state" data-state={busy?'busy':dirty?'dirty':'saved'}>{busy?tr('Working…','Подождите…'):dirty?tr('Unsaved changes','Есть несохранённые изменения'):tr('✓ Saved','✓ Сохранено')}</span></div>
 </>}
 </section>;
}
