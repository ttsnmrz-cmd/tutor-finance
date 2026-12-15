import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {t,useLanguage} from '../i18n';
import {pronounceBritish} from './pronounceBritish';
import type {VocabularySource} from './vocabularyCapture';
import {blankMeaning,initialMeanings,meaningKey,readMeaningDocument,saveMeaningGroup,suggestions,wordKey,type Meaning,type MeaningDocument,type ReferenceRow,type TranslationLanguage,type Suggestion} from './vocabularyMeaningModel';
import './vocabulary-list.css';

type Props={client:SupabaseClient;token:string;initialWord:string;source?:VocabularySource;lookup:(word:string,signal:AbortSignal)=>Promise<ReferenceRow[]>;onClose:()=>void;onSaved?:()=>void};
type Draft={cards:Meaning[];chosen:Record<string,string>;dirty:boolean;ipaOverride:string|null};
type Result={key:string;state:'loading'|'ready'|'error';rows:ReferenceRow[]};
const fresh=():Draft=>({cards:[],chosen:Object.create(null),dirty:false,ipaOverride:null});
export function QuickVocabularyV2({client,token,initialWord,source,lookup,onClose,onSaved}:Props){
 const locale=useLanguage(),[language,setLanguage]=useState<TranslationLanguage>(locale==='pl'?'pl':locale==='ru'?'ru':'en');
 const [word,setWord]=useState(initialWord),key=wordKey(word);
 const [doc,setDoc]=useState<MeaningDocument|null>(null),[readAttempt,retryRead]=useState(0),[loadError,setLoadError]=useState(false);
 const [drafts,setDrafts]=useState<Record<string,Draft>>(()=>Object.create(null));
 const [result,setResult]=useState<Result>({key:'',state:'loading',rows:[]}),[lookupAttempt,retryLookup]=useState(0);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),saving=useRef(false),mounted=useRef(false);
 const [showAll,setShowAll]=useState(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{let active=true;setLoadError(false);setDoc(null);setDrafts(Object.create(null));void readMeaningDocument(client,token).then(d=>{if(active)setDoc(d);},()=>{if(active)setLoadError(true);});return()=>{active=false;};},[client,token,readAttempt]);
 useEffect(()=>{if(!doc||!key)return;setDrafts(old=>Object.hasOwn(old,key)?old:{...old,[key]:{...fresh(),cards:initialMeanings(doc,key)}});},[doc,key]);
 useEffect(()=>{
  if(!doc||!key)return;
  let active=true;const controller=new AbortController();setResult({key,state:'loading',rows:[]});setShowAll(false);
  let timeout:ReturnType<typeof setTimeout>|undefined;
  const timer=setTimeout(()=>{
   timeout=setTimeout(()=>{controller.abort();if(active)setResult({key,state:'error',rows:[]});},8000);
   void Promise.resolve().then(()=>lookup(key,controller.signal)).then(rows=>{if(active&&!controller.signal.aborted)setResult({key,state:'ready',rows});},()=>{if(active&&!controller.signal.aborted)setResult({key,state:'error',rows:[]});}).finally(()=>clearTimeout(timeout));
  },600);
  return()=>{active=false;clearTimeout(timer);clearTimeout(timeout);controller.abort();};
 },[doc,key,lookup,lookupAttempt]);
 const draft=Object.hasOwn(drafts,key)?drafts[key]:undefined;
 const cards=draft?.cards??[];
 const pending=!!key&&(result.key!==key||result.state==='loading');
 const options=result.key===key&&result.state==='ready'?suggestions(result.rows,language):[];
 const ranked=[...options.filter(o=>o.meaning.translation),...options.filter(o=>!o.meaning.translation)];
 const visible=showAll?ranked:ranked.slice(0,12);
 const dirty=Object.values(drafts).some(d=>d.dirty);
 const duplicates=new Set(cards.map(meaningKey)).size!==cards.length;
 const canSave=!!doc&&!!draft&&!!key&&!pending&&!busy&&cards.length>0&&cards.length<=50&&!duplicates;
 const ipaHint=result.key===key&&result.state==='ready'?result.rows.find(r=>r.ipa)?.ipa||'':'';
 const differentIpa=new Set(cards.map(c=>c.ipa)).size>1;
 const commonIpa=draft?.ipaOverride??(cards.length?(differentIpa?'':cards[0].ipa):ipaHint);
 function change(fn:(d:Draft)=>Draft){if(!draft||busy)return;setDrafts(old=>({...old,[key]:{...fn(old[key]),dirty:true}}));setError('');}
 function edit(id:string,field:Exclude<keyof Meaning,'id'|'sourceSenseId'>,value:string){change(d=>({...d,cards:d.cards.map(c=>c.id===id?{...c,[field]:value}:c)}));}
 function select(o:Suggestion,checked:boolean){
  change(d=>{
   if(!checked){const id=d.chosen[o.key];const chosen={...d.chosen};delete chosen[o.key];return {...d,chosen,cards:d.cards.filter(c=>c.id!==id)};}
   if(d.cards.length>=50||d.cards.some(c=>meaningKey(c)===meaningKey(o.meaning)))return d;
   const card={...o.meaning,ipa:d.ipaOverride??o.meaning.ipa,id:crypto.randomUUID()};
   return {...d,chosen:{...d.chosen,[o.key]:card.id},cards:[...d.cards,card]};
  });
 }
 function add(){change(d=>d.cards.length>=50?d:{...d,cards:[...d.cards,blankMeaning(language,d.ipaOverride??ipaHint)]});}
 function remove(id:string){change(d=>({...d,cards:d.cards.filter(c=>c.id!==id),chosen:Object.fromEntries(Object.entries(d.chosen).filter(([,v])=>v!==id))}));}
 function close(){if(saving.current)return;if(dirty&&!confirm(t('common.closeUnsaved')))return;onClose();}
 useEffect(()=>{if(!dirty&&!busy)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,busy]);
 async function save(){
  if(!canSave||!doc||saving.current)return;
  if(Object.entries(drafts).some(([k,d])=>k!==key&&d.dirty)&&!confirm(t('vocabulary.otherDrafts')))return;
  saving.current=true;setBusy(true);setError('');
  try{await saveMeaningGroup(client,token,word,cards,doc.revision,source);if(mounted.current)(onSaved??onClose)();}
  catch{if(mounted.current)setError(t('vocabulary.saveUnconfirmed'));}
  finally{saving.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="mb-builder pp-vocabulary-host pp-vocabulary-quick-form pp-vocabulary-v2" data-vocabulary-mode="quick">
 <header className="pp-vocabulary-heading pp-vocabulary-compact-header"><div className="pp-vocabulary-top-row"><h2>{t('vocabulary.addWord')}</h2><div className="pp-vocabulary-title-actions"><button data-vocabulary-close type="button" disabled={busy} onClick={close} aria-label={t('guide.closeLabel')}>×</button></div></div></header>
 {!doc?(loadError?<><p role="alert">{t('vocabulary.loadFailed')}</p><button type="button" onClick={()=>retryRead(n=>n+1)}>{t('common.retry')}</button></>:<p role="status">{t('common.loading')}</p>):<form onSubmit={e=>{e.preventDefault();void save();}} onKeyDown={e=>{if(e.key==='Enter'&&(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229||pending))e.preventDefault();}}>
  <label>{t('vocabulary.word')}<input data-v2-word autoFocus value={word} maxLength={300} disabled={busy} onChange={e=>{const next=e.target.value;if(wordKey(next)!==key)setResult({key:wordKey(next),state:'loading',rows:[]});setWord(next);setError('');}}/></label>
  <div className="pp-vocabulary-v2-controls"><label>{t('vocabulary.pronunciation')}<input value={commonIpa} maxLength={500} disabled={busy||!draft||differentIpa} onChange={e=>{const ipa=e.target.value;change(d=>({...d,ipaOverride:ipa,cards:d.cards.map(c=>({...c,ipa}))}));}}/></label><button type="button" disabled={!key||busy||!window.speechSynthesis||typeof window.SpeechSynthesisUtterance!=='function'} title={t('live.pronounce')} aria-label={t('live.pronounce')+': '+word} onClick={()=>pronounceBritish(word)}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg></button><label>{t('vocabulary.translationLanguage')}<select data-v2-language value={language} disabled={busy} onChange={e=>setLanguage(e.target.value as TranslationLanguage)}><option value="ru">Русский</option><option value="pl">Polski</option><option value="en">English</option></select></label></div>
  {pending?<p role="status">{t('common.loading')}</p>:key&&result.state==='error'?<div role="status">{t('vocabulary.referenceUnavailable')} <button type="button" disabled={busy} onClick={()=>{setResult({key,state:'loading',rows:[]});retryLookup(n=>n+1);}}>{t('common.retry')}</button></div>:key&&!options.length?<p role="status">{t('vocabulary.referenceEmpty')}</p>:null}
  {!!visible.length&&<div className="pp-vocabulary-v2-suggestions" aria-label={t('vocabulary.chooseMeanings')}>{visible.map(o=>{
   const selectedId=draft?.chosen[o.key],selected=cards.some(c=>c.id===selectedId),existing=!selected&&cards.some(c=>meaningKey(c)===meaningKey(o.meaning));
   return <label className="pp-vocabulary-v2-option" key={o.key}><input type="checkbox" checked={selected||existing} disabled={busy||!draft||existing||!selected&&cards.length>=50} onChange={e=>select(o,e.target.checked)}/><span><strong>{o.meaning.translation||o.meaning.definition}</strong>{o.meaning.pos&&<small> · {o.meaning.pos}</small>}{existing&&<small> · {t('vocabulary.inDictionary')}</small>}{o.meaning.translation&&o.meaning.definition&&<span>{o.meaning.definition}</span>}{o.context&&<small>{t('vocabulary.sourceContext')}: {o.context}</small>}</span></label>;
  })}{ranked.length>12&&!showAll&&<button type="button" onClick={()=>setShowAll(true)}>{t('vocabulary.moreMeanings')} ({ranked.length-12})</button>}</div>}
  {cards.map((c,i)=><fieldset className="pp-vocabulary-v2-card" key={c.id}><legend>{t('vocabulary.meaning')} {i+1}</legend><div className="pp-vocabulary-v2-controls"><label>{t('vocabulary.translation')}<input data-v2-translation value={c.translation} maxLength={500} disabled={busy} onChange={e=>edit(c.id,'translation',e.target.value)}/></label><button type="button" disabled={busy} aria-label={t('vocabulary.removeMeaning')+' '+(i+1)} onClick={()=>remove(c.id)}>×</button></div>{differentIpa&&<label>{t('vocabulary.pronunciation')}<input value={c.ipa} maxLength={500} disabled={busy} onChange={e=>edit(c.id,'ipa',e.target.value)}/></label>}<label>{t('vocabulary.englishDefinition')}<input data-v2-definition value={c.definition} maxLength={2000} disabled={busy} onChange={e=>edit(c.id,'definition',e.target.value)}/></label><label>{t('vocabulary.example')}<input value={c.example} maxLength={2000} disabled={busy} onChange={e=>edit(c.id,'example',e.target.value)}/></label><div className="pp-vocabulary-v2-controls"><label>{t('vocabulary.partOfSpeech')}<input value={c.pos} maxLength={80} disabled={busy} onChange={e=>edit(c.id,'pos',e.target.value)}/></label><label>CEFR<select value={c.level} disabled={busy} onChange={e=>edit(c.id,'level',e.target.value)}>{['','A1','A2','B1','B2','C1','C2'].map(l=><option key={l} value={l}>{l||'—'}</option>)}</select></label><label>{t('vocabulary.translationLanguage')}<select value={c.language} disabled={busy} onChange={e=>edit(c.id,'language',e.target.value)}><option value="">—</option><option value="ru">Русский</option><option value="pl">Polski</option><option value="en">English</option></select></label></div></fieldset>)}
  <button type="button" className="pp-vocabulary-v2-custom" disabled={busy||!draft||cards.length>=50} onClick={add}>+ {t('vocabulary.ownMeaning')}</button>
  {duplicates&&<p role="alert">{t('vocabulary.duplicateMeanings')}</p>}
  {error&&<p role="alert" className="pp-vocabulary-error">{error}</p>}
  <div className="pp-vocabulary-quick-actions"><button type="button" disabled={busy} onClick={close}>{t('common.cancel')}</button><button type="submit" className="primary" disabled={!canSave}>{busy?t('common.working'):t('settings.save')}</button></div>
 </form>}
 </section>;
}
