import type {Block} from '../planning/model';
import {useMemo,useState,useRef,useEffect,useContext,useLayoutEffect,type ReactNode} from 'react';
import {lookupIpa,formatIpa} from './lookupIpa';
import {displayVocabularyIpa} from './vocabularyMeaningModel';
import {ui,t} from '../i18n';
import {practiceRound,eligiblePracticeIndices,practiceContent,type PracticeCard,type PracticeDirection} from './vocabularyMeaningPractice';
import './vocabulary-list.css';
import {LiveAnswerContext} from './liveAnswers';
import {supabase} from '../supabase';
import {importVocabularyWords} from './vocabularyCapture';
type Word={word:string;ipa:string;translation:string};
type VocabularyBlock=Block&{vocabularyWords?:Word[];wordsPerColumn?:number};
const blank=()=>({word:'',ipa:'',translation:''});
export function speak(word:string){if(!window.speechSynthesis||typeof window.SpeechSynthesisUtterance!=='function')return;const u=new SpeechSynthesisUtterance(word);u.lang='en-GB';const voice=speechSynthesis.getVoices().find(v=>v.lang==='en-GB');if(voice)u.voice=voice;speechSynthesis.cancel();speechSynthesis.speak(u);}
export function VocabularyListEditor({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 const b=block as VocabularyBlock,words=b.vocabularyWords?.length?b.vocabularyWords:[blank()],[bulk,setBulk]=useState(''),[bulkMode,setBulkMode]=useState(false);const ru=document.documentElement.lang==='ru';
 const latest=useRef({b,onChange});latest.current={b,onChange};
 const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const pending=useRef(new Map<string,Promise<void>>());
 const [filling,setFilling]=useState(false),[missing,setMissing]=useState<string[]>([]);
 const batchBusy=useRef(false);
 function fillIpa(word:string):Promise<void>{
  word=word.trim();if(!word)return Promise.resolve();
  const running=pending.current.get(word);if(running)return running;
  const task=(async()=>{try{
   const ipa=await lookupIpa(word,true);if(!mounted.current)return;
   if(!ipa){setMissing(old=>old.includes(word)?old:[...old,word]);return;}
   setMissing(old=>old.filter(x=>x!==word));
   const current=latest.current;const rows=current.b.vocabularyWords||[];
   if(!rows.some(w=>w.word.trim()===word&&!w.ipa.trim()))return;
   const next={...current.b,vocabularyWords:rows.map(w=>w.word.trim()===word&&!w.ipa.trim()?{...w,ipa}:w)};
   latest.current={...current,b:next};current.onChange(next);
  }catch{if(mounted.current)setMissing(old=>old.includes(word)?old:[...old,word]);}
  finally{pending.current.delete(word);}})();
  pending.current.set(word,task);return task;
 }
 async function fillMissingIpa(){
  if(batchBusy.current)return;batchBusy.current=true;setFilling(true);
  try{
   const targets=[...new Set((latest.current.b.vocabularyWords||[]).filter(w=>w.word.trim()&&!w.ipa.trim()).map(w=>w.word.trim()))];
   setMissing(old=>old.filter(w=>!targets.includes(w)));
   for(let i=0;i<targets.length&&mounted.current;i+=3)await Promise.all(targets.slice(i,i+3).map(fillIpa));
  }finally{batchBusy.current=false;if(mounted.current)setFilling(false);}
 }
 const unresolved=missing.filter(word=>words.some(w=>w.word.trim()===word&&!w.ipa.trim()));
 const patch=(p:Partial<VocabularyBlock>)=>onChange({...b,...p});
 function serialize(rows:Word[]){return rows.filter(w=>w.word.trim()||w.ipa.trim()||w.translation.trim()).map(w=>[w.word,w.ipa,w.translation].join(' | ')).join('\n');}
 const bulkOriginal=useRef('');
 function openBulk(){const value=serialize(b.vocabularyWords||[]);bulkOriginal.current=value;setBulk(value);setBulkMode(true);}
 function closeBulk(){
  if(!bulkMode)return;
  if(bulk!==bulkOriginal.current){
   const current=latest.current;
   // Pipe is the canonical separator. Keep the existing tab/dash paste aliases.
   const rows=bulk.split(/\r?\n/).filter(x=>x.trim()).map(line=>{
    const parts=(line.includes('|')?line.split('|'):line.includes('\t')?line.split('\t'):line.split(/\s+[—–-]\s+/)).map(x=>x.trim());
    return {word:parts[0],ipa:parts.length>2?parts[1]:'',translation:parts.length>2?parts.slice(2).join(' | '):parts[1]||''};
   });
   const next={...current.b,vocabularyWords:rows};
   latest.current={...current,b:next};current.onChange(next);
   for(const w of rows)if(!w.ipa&&w.word)void fillIpa(w.word);
  }
  setBulkMode(false);setBulk('');
 }
 return <div className="mb-vocab-editor"><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}><div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!bulkMode} onClick={closeBulk}>{ru?'Ручной ввод':'Manual Input'}</button><button type="button" aria-pressed={bulkMode} onClick={()=>{if(!bulkMode)openBulk();}}>{ru?'Массовый ввод':'Bulk Edit'}</button></div><label style={{display:'flex',alignItems:'center',gap:8}}> {ui('Words per column')} <input type="number" style={{width:64,minHeight:32,padding:6}} min={1} max={50} value={b.wordsPerColumn||5} onChange={e=>patch({wordsPerColumn:Math.max(1,Math.min(50,Number(e.target.value)||1))})}/></label></div>
 {!bulkMode&&<><div className="mb-vocab-fields"><strong>{ui('Word')}</strong><strong>IPA</strong><strong>{ui('Translation')}</strong><span/></div>
 {words.map((w,i)=><div className="mb-vocab-fields" key={i}>{(['word','ipa','translation'] as const).map(k=><input style={{minHeight:36,padding:8}} key={k} aria-label={k+' '+(i+1)} value={w[k]} onBlur={k==='word'?e=>{if(!w.ipa.trim())void fillIpa(e.currentTarget.value);}:undefined} onChange={e=>patch({vocabularyWords:words.map((x,j)=>j===i?{...x,[k]:e.target.value}:x)})}/>)}<button type="button" aria-label={ui('Delete item')} onClick={()=>patch({vocabularyWords:words.filter((_,j)=>j!==i)})}>×</button></div>)}
 {(filling||words.some(w=>w.word.trim()&&!w.ipa.trim()))&&<button type="button" disabled={filling} aria-busy={filling} title={ru?'Поиск британской транскрипции. Для выражений возможна транскрипция отдельных слов.':'Find British IPA. Phrases may use individual word pronunciations.'} onClick={()=>void fillMissingIpa()}>{filling?(ru?'Поиск транскрипции…':'Looking up IPA…'):ui('Fill missing IPA')}</button>}
 {unresolved.length>0&&!filling&&<p role="status" style={{fontSize:12,color:'var(--muted)',overflowWrap:'anywhere'}}>{ru?'Транскрипция не найдена: ':'IPA not found: '}{unresolved.join(', ')}. {ru?'Можно повторить поиск или заполнить вручную.':'Retry or enter it manually.'}</p>}
 <button type="button" onClick={()=>patch({vocabularyWords:[...words,blank()]})}>+ {ui('Add word')}</button>
 </>}{bulkMode&&<div><p className="mb-help">{ru?'Одна строка — одно слово. Переключитесь на ручной ввод, чтобы применить изменения.':'One word per line. Switch to Manual Input to apply changes.'}</p><textarea rows={5} aria-label={ru?'Список слов':'Vocabulary list'} placeholder={'word | [IPA] | translation\nword | translation'} value={bulk} onChange={e=>setBulk(e.target.value)}/></div>}</div>;
}
export function VocabularyListPreview({block,showTitle=true}:{block:Block;showTitle?:boolean}){
 const b=block as VocabularyBlock,words=(b.vocabularyWords||[]).filter(w=>w.word.trim()),n=Math.max(1,Math.min(50,Math.floor(b.wordsPerColumn||5))),columns=Array.from({length:Math.ceil(words.length/n)},(_,i)=>words.slice(i*n,(i+1)*n));
 const [training,setTraining]=useState(false);
 const context=useContext(LiveAnswerContext),token=context?.student&&!context.review?new URLSearchParams(location.search).get('token'):null;
 const [importState,setImportState]=useState<'idle'|'busy'|'saved'|'error'>('idle');const importing=useRef(false);
 async function importAll(){if(!token||importing.current||document.getElementById('pp-vocabulary-dialog'))return;importing.current=true;setImportState('busy');const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);try{await importVocabularyWords(supabase,token!,words,context?.vocabularySource);setImportState('saved');}catch{setImportState('error');}finally{importing.current=false;window.removeEventListener('beforeunload',warn);}}
 const learnable=words.filter(w=>w.translation.trim());
 const ru=document.documentElement.lang==='ru';
 return <>{(showTitle&&(block.title||'').trim()||learnable.length>0||!!token&&words.length>0&&!training)&&<div className="mb-vocab-trainer-launch">{showTitle&&(block.title||'').trim()&&<h2 className="mb-preview-instruction">{block.title}</h2>}{token&&words.length>0&&!training&&<button type="button" className="mb-vocab-import" disabled={importState==='busy'} onClick={()=>void importAll()}>{importState==='busy'?(ru?'Добавление…':'Adding…'):importState==='saved'?(ru?'✓ Добавлено':'✓ Added'):(ru?'В мой словарь':'Add to My Vocabulary')}</button>}{learnable.length>0&&<button type="button" className="primary" onClick={()=>setTraining(v=>!v)}>{training?(ru?'К списку слов':'Back to word list'):(ru?'Тренировать слова':'Practise words')}</button>}</div>}{importState==='error'&&<small role="alert">{ru?'Не удалось подтвердить сохранение. Попробуйте ещё раз.':'Save not confirmed. Please try again.'}</small>}{training&&learnable.length?<VocabularyTrainer key={JSON.stringify(learnable)} words={learnable}/>:<div className="mb-vocab-columns">{columns.map((col,i)=><div className="mb-vocab-column" key={i}>{col.map((w,j)=><div className="mb-vocab-word" key={j}><div><strong>{w.word}</strong> <button type="button" aria-label={'Listen: '+w.word} title={'Listen: '+w.word} onClick={()=>speak(w.word)}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg></button></div>{w.ipa&&<span className="mb-vocab-ipa">{formatIpa(w.ipa)}</span>}{w.translation&&<span>{w.translation}</span>}</div>)}</div>)}</div>}</>;
}

/** Fit the real rendered text into its reserved card slot without moving the card controls. */
function FittedVocabularySlot({kind,contentKey,children}:{kind:'prompt'|'answer';contentKey:string;children:ReactNode}){
 const ref=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const slot=ref.current;if(!slot)return;
  let disposed=false;
  const fit=()=>{
   if(disposed||!slot.clientWidth||!slot.clientHeight)return;
   const main=slot.querySelector<HTMLElement>(kind==='prompt'?'.mb-vocab-flashcard-prompt':'.mb-vocab-flashcard-answer');
   const ipa=slot.querySelector<HTMLElement>('.mb-vocab-card-ipa');
   if(!main){slot.removeAttribute('data-fit-overflow');return;}
   // Reset to the responsive stylesheet size on every fit, including after widening.
   main.style.removeProperty('font-size');ipa?.style.removeProperty('font-size');
   slot.removeAttribute('data-fit-overflow');
   const normal=parseFloat(getComputedStyle(main).fontSize);
   const normalIpa=ipa?parseFloat(getComputedStyle(ipa).fontSize):0;
   if(!Number.isFinite(normal)||normal<=0)return;
   const fits=()=>slot.scrollHeight<=slot.clientHeight+1&&slot.scrollWidth<=slot.clientWidth+1;
   if(fits())return;
   const min=Math.min(normal,12);
   const apply=(size:number)=>{
    main.style.setProperty('font-size',size+'px','important');
    if(ipa&&normalIpa)ipa.style.setProperty('font-size',Math.min(normalIpa,Math.max(11,normalIpa*size/normal))+'px','important');
   };
   apply(min);
   if(!fits()){
    // Exceptionally long entries stay fully accessible rather than becoming unreadable.
    slot.setAttribute('data-fit-overflow','true');return;
   }
   let low=min,high=normal;
   while(high-low>.25){const mid=(low+high)/2;apply(mid);if(fits())low=mid;else high=mid;}
   apply(low);
  };
  fit();
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(fit);
  observer?.observe(slot);
  window.addEventListener('resize',fit);
  document.fonts?.ready.then(()=>{if(!disposed)fit();});
  return()=>{disposed=true;observer?.disconnect();window.removeEventListener('resize',fit);};
 },[kind,contentKey]);
 return <div ref={ref} className={kind==='prompt'?'mb-vocab-primary-word mb-vocab-fit-slot':'mb-vocab-flashcard-context mb-vocab-fit-slot'}>{children}</div>;
}

/** A private self-study round: it never changes the live answers or homework grade. */
const cardCounts=[1,3,5,10] as const;
type CardCount=typeof cardCounts[number];
const cardCountKey='pp-vocab-trainer-card-count';
function savedCardCount():CardCount{try{const n=Number(localStorage.getItem(cardCountKey));if(cardCounts.includes(n as CardCount))return n as CardCount;}catch{}return 5;}
export function VocabularyTrainer({words,meaningMode=false}:{words:PracticeCard[];meaningMode?:boolean}){
 const ru=document.documentElement.lang==='ru',tr=(en:string,rus:string)=>ru?rus:en;
 const initialDirection:PracticeDirection=meaningMode&&!eligiblePracticeIndices(words,'en').length?'definition':'en';
 const [direction,setDirection]=useState<PracticeDirection>(initialDirection);
 const rounds=useMemo(()=>meaningMode?{en:practiceRound(words,'en'),explain:practiceRound(words,'explain'),ru:words,definition:words}:null,[words,meaningMode]);
 const idsFor=(d:PracticeDirection)=>rounds?eligiblePracticeIndices(rounds[d],d):words.map((_,i)=>i);
 const [deck,setDeck]=useState(()=>idsFor(initialDirection));
 const [count,setCount]=useState<CardCount>(savedCardCount);
 const [index,setIndex]=useState(0),[revealed,setRevealed]=useState<Record<number,boolean>>({}),[grades,setGrades]=useState<Record<number,boolean>>({});
 const batch=deck.slice(index,index+count),finished=index>=deck.length;
 const missed=deck.filter(id=>grades[id]===false),known=deck.filter(id=>grades[id]===true).length;
 const graded=known+missed.length;
 function start(ids:number[],nextDirection=direction){
  setDirection(nextDirection);setDeck([...ids]);setIndex(0);setRevealed({});setGrades({});
 }
 function grade(id:number,knownWord:boolean){
  if(!revealed[id]||Object.prototype.hasOwnProperty.call(grades,id)||!batch.includes(id))return;
  setGrades(old=>Object.prototype.hasOwnProperty.call(old,id)?old:{...old,[id]:knownWord});
  if(count===1)setIndex(i=>i+1);
 }
 function advanceBatch(){
  setGrades(old=>{const next={...old};for(const id of batch)if(!Object.prototype.hasOwnProperty.call(next,id))next[id]=false;return next;});
  setIndex(i=>Math.min(deck.length,i+batch.length));
 }
 function changeCount(value:CardCount){setCount(value);try{localStorage.setItem(cardCountKey,String(value));}catch{}}
 if(!words.length||!deck.length)return null;
 return <section className="mb-vocab-trainer" data-card-count={count} aria-label={tr('Vocabulary trainer','Тренажёр слов')}>
  <div className="mb-vocab-trainer-toolbar"><div className="mb-vocab-trainer-modes" role="group" aria-label={tr('Practice direction','Направление тренировки')}>
   <button type="button" aria-pressed={direction==='en'} disabled={!idsFor('en').length} onClick={()=>{if(direction!=='en')start(idsFor('en'),'en');}}>EN → {tr('Translation','Перевод')}</button>
   <button type="button" aria-pressed={direction==='ru'} disabled={!idsFor('ru').length} onClick={()=>{if(direction!=='ru')start(idsFor('ru'),'ru');}}>{tr('Translation','Перевод')} → EN</button>
   {meaningMode&&<><button type="button" aria-pressed={direction==='definition'} disabled={!idsFor('definition').length} onClick={()=>{if(direction!=='definition')start(idsFor('definition'),'definition');}}>{t('vocabulary.englishDefinition')} → EN</button><button type="button" aria-pressed={direction==='explain'} disabled={!idsFor('explain').length} onClick={()=>{if(direction!=='explain')start(idsFor('explain'),'explain');}}>EN → {t('vocabulary.englishDefinition')}</button></>}
  </div>
  <div className="mb-vocab-trainer-settings"><label>{tr('Cards per batch','Карточек за раз')} <select aria-label={tr('Cards per batch','Карточек за раз')} value={count} onChange={e=>{const n=Number(e.target.value) as CardCount;if(cardCounts.includes(n))changeCount(n);}}>{cardCounts.map(n=><option key={n} value={n}>{n}</option>)}</select></label></div></div>
  <div className="mb-vocab-trainer-progress"><div className="mb-vocab-progress-track" role="progressbar" aria-valuenow={graded} aria-valuemax={deck.length} aria-valuemin={0}><span style={{width:(graded/deck.length*100)+"%"}}/></div><span role="status">{graded} / {deck.length}</span></div>
  {finished?<div className="mb-vocab-trainer-result">
   <h3>{tr('Round complete','Раунд завершён')}</h3>
   <p>{tr('Known','Знаю')}: <strong>{known}</strong> · {tr('Repeat','Повторить')}: <strong>{missed.length}</strong></p>
   {missed.length>0&&<button type="button" className="primary" onClick={()=>start(missed)}>{tr('Practise missed words','Повторить незнакомые слова')}</button>}
   <button type="button" onClick={()=>start(idsFor(direction))}>{tr('Start again','Начать заново')}</button>
  </div>:<>
   <div className="mb-vocab-card-grid" style={{'--mb-vocab-count':count} as React.CSSProperties}>
    {batch.map(id=>{const current=(rounds?.[direction]??words)[id],open=!!revealed[id],done=Object.prototype.hasOwnProperty.call(grades,id),content=practiceContent(current,direction),englishPrimary=content.englishPrompt;return <article key={current.id??id} className="mb-vocab-flashcard" data-grade={done?(grades[id]?'known':'repeat'):undefined}>
     <div className="mb-vocab-flashcard-audio">{(englishPrimary||open)&&<button type="button" className="mb-vocab-listen" aria-label={tr('Listen','Прослушать')+': '+current.word} onClick={()=>speak(current.word)}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg> <span>{tr('Listen','Прослушать')}</span></button>}</div>
     <FittedVocabularySlot kind="prompt" contentKey={JSON.stringify([direction,content.prompt,content.cue,current.ipa])}><button type="button" className="mb-vocab-flashcard-prompt" aria-expanded={open} onClick={()=>setRevealed(old=>({...old,[id]:!old[id]}))}>{content.prompt}</button>{meaningMode&&content.cue&&<span className="mb-vocab-card-ipa pp-vocabulary-sense-cue">{content.cue}</span>}{englishPrimary&&current.ipa&&<span className="mb-vocab-card-ipa">{meaningMode?displayVocabularyIpa(current.ipa):formatIpa(current.ipa)}</span>}</FittedVocabularySlot>
     <FittedVocabularySlot kind="answer" contentKey={JSON.stringify([open,direction,content.answer,current.ipa])}>{open&&<div className="mb-vocab-flashcard-answer"><strong>{content.answer}</strong>{content.englishAnswer&&current.ipa&&<span className="mb-vocab-card-ipa">{meaningMode?displayVocabularyIpa(current.ipa):formatIpa(current.ipa)}</span>}</div>}</FittedVocabularySlot>
     <div className="mb-vocab-card-actions">{done?<span className="mb-vocab-card-status">{grades[id]?tr('✓ Known','✓ Знаю'):tr('↻ Repeat','↻ Повторить')}</span>:<div className="mb-vocab-trainer-actions" data-revealed={open}>{open&&<button type="button" onClick={()=>grade(id,false)}>{tr('Repeat','Повторить')}</button>}<button type="button" className="primary mb-vocab-reveal" onClick={()=>{if(open)grade(id,true);else setRevealed(old=>({...old,[id]:true}));}}>{open?tr('I know it','Знаю'):tr('Show answer','Показать ответ')}</button></div>}</div>
    </article>;})}
   </div>
   {count>1&&<div className="mb-vocab-batch-nav"><span>{index+1}–{Math.min(index+count,deck.length)} / {deck.length}</span><button type="button" className="primary" onClick={advanceBatch}>{index+batch.length>=deck.length?tr('Finish round','Завершить раунд'):tr('Next batch','Следующая партия')}</button></div>}
  </>}
 </section>;
}
