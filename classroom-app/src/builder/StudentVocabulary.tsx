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
 const [pronunciation,setPronunciation]=useState<{i:number;word:string;state:'ready'|'loading'|'missing';left:number;top:number}|null>(null);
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
  catch{if(alive.current)setError(tr('Save not confirmed. Your edits are still here. Keep this window open; saving may require resolving a conflict from another device.','Сохранение не подтверждено. Изменения остались здесь. Не закрывайте окно: возможно, нужно разрешить конфликт изменений с другого устройства.'));return false;}
  finally{if(alive.current)setBusy(false);}
 }
 async function startPractice(){if(busy||!ready.length)return;if(bulk.trim()){setError(tr('Add the words from Bulk Edit first.','Сначала добавьте слова из массового ввода.'));return;}if(await save()){setPronunciation(null);setMode('train');}}
 function addWord(){setPronunciation(null);setMode('manual');setSearch('');setSort('newest');setRows(old=>[...old,blank()]);requestAnimationFrame(()=>{const table=document.querySelector('.pp-vocabulary-table');if(table){table.scrollTop=0;(table.querySelector('.mb-vocab-fields:not(.pp-vocabulary-column-head) input[aria-label^="word "]') as HTMLInputElement|null)?.focus();}});}
 function close(){if(busy)return;if((dirty||bulk.trim())&&!confirm(tr('Close without saving changes?','Закрыть без сохранения изменений?')))return;onClose();}
 function patch(i:number,k:keyof PersonalWord,value:string){setPronunciation(null);setRows(old=>old.map((w,j)=>i===j?{...w,[k]:value}:w));}
 function pronunciationPosition(i:number){const host=document.querySelector('.pp-vocabulary-host'),field=host?.querySelector('input[aria-label="word '+(i+1)+'"]');if(!host||!field)return {left:0,top:0};const h=host.getBoundingClientRect(),a=field.getBoundingClientRect(),width=Math.min(340,h.width);return {left:Math.max(0,Math.min(a.left-h.left,h.width-width)),top:Math.max(0,Math.min(a.bottom-h.top+4,h.height-118))};}
 async function findPronunciation(i:number){
  const word=rows[i]?.word.trim();if(!word||busy)return;
  const position=pronunciation?.i===i?{left:pronunciation.left,top:pronunciation.top}:pronunciationPosition(i);setPronunciation({i,word,state:'loading',...position});setBusy(true);
  try{const ipa=await lookupIpa(word,true);if(!alive.current)return;if(ipa){setRows(old=>old.map((w,j)=>i===j&&w.word.trim()===word&&!w.ipa.trim()?{...w,ipa}:w));setPronunciation(null);}else setPronunciation({i,word,state:'missing',...position});}
  catch{if(alive.current)setPronunciation({i,word,state:'missing',...position});}
  finally{if(alive.current)setBusy(false);}
 }
 function applyBulk(){try{setRows(old=>mergeVocabulary(old,parseVocabularyBulk(bulk)));setBulk('');setError('');setMode('manual');}catch{setError(tr('Use word | [IPA] | translation, one word or phrase per line.','Формат: слово | [IPA] | перевод, одна запись на строку.'));}}
 const visible=rows.map((w,i)=>({w,i})).filter(({w})=>!search||Object.values(w).join(' ').toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==='alphabetical'?a.w.word.localeCompare(b.w.word,'en'):sort==='newest'?b.i-a.i:a.i-b.i);
 const learnable=rows.filter(w=>w.word.trim()&&w.translation.trim());
 const ready=learnable.filter(w=>!excluded.has(key(w.word)));
 const visibleLearnable=visible.filter(({w})=>w.word.trim()&&w.translation.trim()).map(({w})=>key(w.word));
 const allVisible=visibleLearnable.length>0&&visibleLearnable.every(k=>!excluded.has(k));
 const someVisible=visibleLearnable.some(k=>!excluded.has(k));
 function chooseVisible(checked:boolean){setExcluded(old=>{const next=new Set(old);for(const k of visibleLearnable)if(checked)next.delete(k);else next.add(k);return next;});}
 function chooseWord(word:string,checked:boolean){setExcluded(old=>{const next=new Set(old);if(checked)next.delete(key(word));else next.add(key(word));return next;});}
 return <section className="mb-builder pp-vocabulary-host" data-vocabulary-mode={mode}>
 <header className="pp-vocabulary-heading pp-vocabulary-compact-header">
 <div className="pp-vocabulary-top-row"><h2>{tr('My Vocabulary','Мой словарь')}</h2>{saved&&<span role="status" className="pp-vocabulary-save-state" data-state={busy?'busy':dirty?'dirty':'saved'} title={dirty?tr('Unsaved changes','Есть несохранённые изменения'):tr('Saved','Сохранено')}>{busy?tr('Working…','Подождите…'):dirty?tr('Unsaved','Не сохранено'):tr('✓ Saved','✓ Сохранено')}</span>}<button data-vocabulary-close type="button" disabled={busy} onClick={close} aria-label={tr('Close','Закрыть')}>×</button></div>
 {saved&&<div className="pp-vocabulary-command-row">
 <div className="pp-vocabulary-header-actions mb-tf-buttons"><button type="button" aria-pressed={mode==='manual'} disabled={busy} onClick={()=>{setPronunciation(null);setMode('manual');}}>{tr('Manual Input','Ручной ввод')}</button><button type="button" aria-pressed={mode==='bulk'} disabled={busy} onClick={()=>{setPronunciation(null);setMode('bulk');}}>{tr('Bulk Edit','Массовый ввод')}</button><button type="button" className="primary pp-vocabulary-start" aria-pressed={mode==='train'} disabled={!ready.length||busy} onClick={()=>void startPractice()}>{tr('Practise words','Тренировать слова')} ({ready.length})</button></div>
 {mode!=='train'&&<div className="pp-vocabulary-right-actions">
{mode==='manual'&&<div className="pp-vocabulary-filters"><input aria-label={tr('Search','Поиск')} placeholder={tr('Search','Поиск')} value={search} onChange={e=>{setPronunciation(null);setSearch(e.target.value);}}/><label><select aria-label={tr('Sort words','Сортировка слов')} value={sort} onChange={e=>{setPronunciation(null);setSort(e.target.value as typeof sort);}}><option value="newest">{tr('Newest first','Сначала новые')}</option><option value="oldest">{tr('Oldest first','Сначала старые')}</option><option value="alphabetical">A–Z</option></select></label></div>}

 {mode==='manual'&&<button type="button" className="pp-vocabulary-add" title={tr('Add word','Добавить слово')} aria-label={tr('Add word','Добавить слово')} disabled={busy} onClick={addWord}>+</button>}
 {mode==='bulk'&&<button type="button" disabled={!bulk.trim()||busy} onClick={applyBulk}>{tr('Add words','Добавить слова')}</button>}
 <button type="button" className="primary pp-vocabulary-save" disabled={!dirty||busy} onClick={()=>void save()}>{tr('Save','Сохранить')}</button>
 </div>}
 </div>}
 </header>
 {error&&<p role="alert" className="pp-vocabulary-error">{error}</p>}
 {mode==='manual'&&pronunciation&&<div className="pp-vocabulary-lookup-popover" role="status" style={{left:pronunciation.left,top:pronunciation.top}}><strong>{pronunciation.word}</strong>{pronunciation.state==='ready'?<button type="button" disabled={busy||!!rows[pronunciation.i]?.ipa.trim()} onClick={()=>void findPronunciation(pronunciation.i)}>{tr('Find pronunciation','Найти транскрипцию')}</button>:<span>{pronunciation.state==='loading'?tr('Looking up…','Ищем…'):tr('Pronunciation not found. Enter it manually or look it up in a dictionary.','Транскрипция не найдена. Введите её вручную или найдите в словаре.')}</span>}<button type="button" disabled={busy} aria-label={tr('Dismiss pronunciation message','Закрыть подсказку')} onClick={()=>setPronunciation(null)}>×</button></div>}
 {!saved?<>{busy?<p role="status">{tr('Loading…','Загрузка…')}</p>:<button type="button" onClick={()=>void load()}>{tr('Retry','Повторить')}</button>}</>:<>
 {mode==='manual'&&<><div className="pp-vocabulary-table" onScroll={()=>{if(!busy)setPronunciation(null);}}>
 <div className="mb-vocab-fields pp-vocabulary-column-head"><input type="checkbox" className="pp-vocabulary-select-all" aria-label={tr('Select all visible words','Выбрать все видимые слова')} title={allVisible?tr('Deselect all visible words','Снять выбор со всех видимых слов'):tr('Select all visible words','Выбрать все видимые слова')} aria-checked={someVisible&&!allVisible?'mixed':allVisible} checked={allVisible} ref={el=>{if(el)el.indeterminate=someVisible&&!allVisible;}} disabled={busy||!visibleLearnable.length} onChange={()=>chooseVisible(!allVisible)}/><strong>{tr('Word','Слово')}</strong><strong>{tr('Pronunciation','Транскрипция')}</strong><strong>{tr('Translation','Перевод')}</strong><span/></div>
 {!rows.length&&<p className="pp-vocabulary-empty">{tr('Your vocabulary is empty. Add words here or select a word during a lesson.','Словарь пока пуст. Добавьте слова здесь или выделите слово во время урока.')}</p>}
 {visible.map(({w,i})=><div className="mb-vocab-fields" key={i}><span className="pp-vocabulary-word-select" title={!w.translation.trim()&&w.word.trim()?tr('Fill in Translation to practise this word.','Заполните перевод, чтобы тренировать это слово.'):undefined} tabIndex={!w.translation.trim()&&w.word.trim()?0:undefined} aria-label={!w.translation.trim()&&w.word.trim()?tr('Fill in Translation to practise this word.','Заполните перевод, чтобы тренировать это слово.'):undefined}><input type="checkbox" aria-label={tr('Practise','Тренировать')+' '+w.word} title={!w.translation.trim()?tr('Add a translation to practise this word','Добавьте перевод для тренировки'):undefined} disabled={!w.word.trim()||!w.translation.trim()||busy} checked={!!w.word.trim()&&!!w.translation.trim()&&!excluded.has(key(w.word))} onChange={e=>chooseWord(w.word,e.target.checked)}/></span><input aria-label={'word '+(i+1)} value={w.word} maxLength={300} disabled={busy} onChange={e=>patch(i,'word',e.target.value)} onSelect={e=>{const el=e.currentTarget;if(!busy&&w.word.trim()&&el.selectionStart!==el.selectionEnd)setPronunciation({i,word:w.word.trim(),state:'ready',...pronunciationPosition(i)});}}/>
 <div className="pp-vocabulary-pronunciation"><input aria-label={'ipa '+(i+1)} value={w.ipa} placeholder={tr('Pronunciation','Транскрипция')} maxLength={500} disabled={busy} onChange={e=>patch(i,'ipa',e.target.value)}/><button type="button" className="pp-vocabulary-ipa-lookup" title={tr('Find pronunciation','Найти транскрипцию')} aria-label={tr('Find pronunciation for ','Найти транскрипцию: ')+w.word} disabled={busy||!w.word.trim()||!!w.ipa.trim()} onClick={()=>void findPronunciation(i)}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg></button></div>
 <input aria-label={'translation '+(i+1)} value={w.translation} placeholder={tr('Add translation','Добавьте перевод')} maxLength={500} disabled={busy} onChange={e=>patch(i,'translation',e.target.value)}/><button type="button" disabled={busy} aria-label={tr('Delete word','Удалить слово')} onClick={()=>{setPronunciation(null);setRows(old=>old.filter((_,j)=>i!==j));}}>×</button></div>)}
 </div></>}
 {mode==='bulk'&&<div className="pp-vocabulary-workspace"><p>{tr('One word or phrase per line. Format: word | [pronunciation] | translation. Words without translations can be saved and completed later.','Одна запись на строку. Формат: слово | [транскрипция] | перевод. Можно сохранить слова без перевода и заполнить позже.')}</p><textarea rows={7} value={bulk} disabled={busy} onChange={e=>setBulk(e.target.value)} placeholder={'supplier | [səˈplaɪə] | поставщик\nretailer | розничный продавец\ncommute'}/></div>}
 {mode==='train'&&<div className="pp-vocabulary-workspace"><VocabularyTrainer key={JSON.stringify(ready)} words={ready}/></div>}

 </>}
 </section>;
}
