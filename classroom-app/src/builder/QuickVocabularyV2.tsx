import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {t,useLanguage} from '../i18n';
import {pronounceBritish} from './pronounceBritish';
import type {VocabularySource} from './vocabularyCapture';
import {uniqueIpa,studyRows,blankMeaning,initialMeanings,meaningKey,readMeaningDocument,saveMeaningGroup,suggestions,wordKey,type Meaning,type MeaningDocument,type ReferenceRow,profileTranslationLanguage,displayVocabularyIpa,plainTranslation,type Suggestion} from './vocabularyMeaningModel';
import './vocabulary-list.css';

type Props={client:SupabaseClient;token:string;initialWord:string;source?:VocabularySource;lookup:(word:string,signal:AbortSignal,study?:string|null)=>Promise<ReferenceRow[]>;onClose:()=>void;groupName?:string;onSaved?:(word:string)=>void;fullEdit?:boolean};
type Draft={cards:Meaning[];chosen:Record<string,string>;dirty:boolean;ipaOverride:string|null;customId?:string};
type Result={key:string;state:'loading'|'ready'|'error';rows:ReferenceRow[]};
const fresh=():Draft=>({cards:[],chosen:Object.create(null),dirty:false,ipaOverride:null});
function ExampleText({example,word}:{example:string;word:string}){
 const value=word.trim();
 if(!value)return <em>{example}</em>;
 const escaped=value.replace(/[.*+?^${}()|[\]\\]/g,match=>'\\'+match);
 const parts=example.split(new RegExp('(?<![\\p{L}\\p{N}])('+escaped+')(?![\\p{L}\\p{N}])','giu'));
 return <em>{parts.map((part,i)=>i%2?<strong key={i}>{part}</strong>:part)}</em>;
}
function IpaField({value,onChange,disabled,className}:{value:string;onChange:(value:string)=>void;disabled:boolean;className?:string}){
 const [editing,setEditing]=useState(false);
 return <input className={className} aria-label={t('vocabulary.pronunciation')} placeholder="[IPA]" value={editing?value:displayVocabularyIpa(value)} maxLength={500} disabled={disabled} onFocus={()=>setEditing(true)} onBlur={()=>setEditing(false)} onChange={e=>onChange(e.target.value)}/>;
}
export function QuickVocabularyV2({client,token,initialWord,source,lookup,onClose,onSaved,groupName,fullEdit=false}:Props){
 useLanguage();
 const [word,setWord]=useState(initialWord),key=wordKey(word);
 const [initialReady,setInitialReady]=useState(()=>!wordKey(initialWord));
 const [doc,setDoc]=useState<MeaningDocument|null>(null),[readAttempt,retryRead]=useState(0),[loadError,setLoadError]=useState(false);
 const language=profileTranslationLanguage(doc);
 const [drafts,setDrafts]=useState<Record<string,Draft>>(()=>Object.create(null));
 const [result,setResult]=useState<Result>({key:'',state:'loading',rows:[]}),[lookupAttempt,retryLookup]=useState(0);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),saving=useRef(false),mounted=useRef(false);
 const autoOpened=useRef(new Set<string>());
 const [showAll,setShowAll]=useState(false),[editingId,setEditingId]=useState<string|null>(null),[exampleFor,setExampleFor]=useState<string|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{let active=true;autoOpened.current.clear();setLoadError(false);setDoc(null);setDrafts(Object.create(null));void readMeaningDocument(client,token).then(d=>{if(active)setDoc(d);},()=>{if(active)setLoadError(true);});return()=>{active=false;};},[client,token,readAttempt]);
 useEffect(()=>{if(!doc||!key)return;setDrafts(old=>Object.hasOwn(old,key)?old:{...old,[key]:{...fresh(),cards:initialMeanings(doc,key)}});},[doc,key]);
 useEffect(()=>{
  if(!doc||!key)return;
  let active=true;const controller=new AbortController();setResult({key,state:'loading',rows:[]});setShowAll(false);
  let timeout:ReturnType<typeof setTimeout>|undefined;
  const timer=setTimeout(()=>{
   timeout=setTimeout(()=>{controller.abort();if(active)setResult({key,state:'error',rows:[]});},8000);
   void Promise.resolve().then(()=>lookup(key,controller.signal,doc.learningLanguage)).then(rows=>{if(active&&!controller.signal.aborted)setResult({key,state:'ready',rows});},()=>{if(active&&!controller.signal.aborted)setResult({key,state:'error',rows:[]});}).finally(()=>clearTimeout(timeout));
  },600);
  return()=>{active=false;clearTimeout(timer);clearTimeout(timeout);controller.abort();};
 },[doc,key,lookup,lookupAttempt]);
 const draft=Object.hasOwn(drafts,key)?drafts[key]:undefined;
 const cards=draft?.cards??[];
 const activeEditor=fullEdit?editingId:draft?.customId??null;
 const pending=!!key&&(result.key!==key||result.state==='loading');
 const options=result.key===key&&result.state==='ready'?suggestions(studyRows(result.rows,doc?.learningLanguage),language):[];
 const ranked=[...options.filter(o=>o.meaning.translation),...options.filter(o=>!o.meaning.translation)];
 // Limit initial display by source sense, never split a sense's translation alternatives.
 // For a translation dictionary, do not offer fresh English-only senses. Preserve existing cards; English profiles still use definitions.
 const displayOptions=language==='en'?ranked:ranked.filter(o=>!!o.meaning.translation.trim());
 // Unaligned definitions are reference text only. Never copy them into a selected translation.
 const independent=language==='en'?[]:options.filter(o=>!o.meaning.translation.trim()&&o.meaning.definition);
 const senseIds=[...new Set(displayOptions.map(o=>o.meaning.sourceSenseId))];
 const shownSenses=new Set(showAll?senseIds:senseIds.slice(0,5));
 const visible=displayOptions.filter(o=>shownSenses.has(o.meaning.sourceSenseId));
 // A selected meaning occupies its original reference row, never a second editor above it.
 const linked=new Map<string,Meaning>(),claimed=new Set<string>();
 for(const o of ranked){const c=cards.find(c=>c.id===draft?.chosen[o.key]);if(c&&!claimed.has(c.id)){linked.set(o.key,c);claimed.add(c.id);}}
 for(const o of ranked){if(linked.has(o.key))continue;const c=cards.find(c=>!claimed.has(c.id)&&(meaningKey(c)===meaningKey(o.meaning)||!!c.sourceSenseId&&c.sourceSenseId===o.meaning.sourceSenseId&&c.language===o.meaning.language&&plainTranslation(c.translation).trim().toLowerCase()===plainTranslation(o.meaning.translation).trim().toLowerCase()));if(c){linked.set(o.key,c);claimed.add(c.id);}}
 type Entry={key:string;card?:Meaning;option?:Suggestion};
 const groups=new Map<string,Map<string,Entry[]>>();
 const append=(pos:string,row:Entry)=>{const senses=groups.get(pos)??new Map<string,Entry[]>();const sense=row.option?.meaning.sourceSenseId||'personal:'+row.card!.id;const items=senses.get(sense)??[];items.push(row);senses.set(sense,items);groups.set(pos,senses);};
 for(const c of cards)if(!claimed.has(c.id))append(c.pos,{key:'personal:'+c.id,card:c});
 const shown=new Set(visible.map(o=>o.key));
 for(const o of ranked){const card=linked.get(o.key);if(card||shown.has(o.key))append(card?.pos||o.meaning.pos,{key:o.key,card,option:o});}
 const remaining=new Set(displayOptions.filter(o=>!shown.has(o.key)&&!linked.has(o.key)).map(o=>o.meaning.sourceSenseId)).size;
 const dirty=Object.values(drafts).some(d=>d.dirty);
 const duplicates=new Set(cards.map(meaningKey)).size!==cards.length;
 const complete=cards.length>0&&cards.every(c=>!!(c.translation.trim()||c.definition.trim()));
 const canSave=!!doc&&!!draft&&!!key&&!pending&&!busy&&complete&&cards.length<=50&&!duplicates;
 const ipaHint=result.key===key&&result.state==='ready'?uniqueIpa(studyRows(result.rows,doc?.learningLanguage)):'';
 const knownIpas=[...new Set(cards.map(c=>c.ipa.trim()).filter(Boolean))];
 const differentIpa=knownIpas.length>1;
 const commonIpa=draft?.ipaOverride??(differentIpa?'':knownIpas[0]||ipaHint);
 const noMatch=!!key&&!pending&&result.key===key&&result.state==='ready'&&!displayOptions.length;
 useEffect(()=>{
  if(fullEdit||!noMatch||!draft||draft.cards.length||autoOpened.current.has(key))return;
  autoOpened.current.add(key);
  const card=blankMeaning(language,draft.ipaOverride??ipaHint);
  setDrafts(old=>{const current=old[key];if(!current||current.cards.length)return old;return {...old,[key]:{...current,cards:[card],customId:card.id}};});
 },[fullEdit,noMatch,draft,key,language,ipaHint]);
 useEffect(()=>{
  if(initialReady||!doc||!draft||pending)return;
  if(!fullEdit&&noMatch&&!draft.cards.length)return; // Wait for the auto-opened manual field as well.
  setInitialReady(true);
 },[initialReady,doc,draft,pending,fullEdit,noMatch]);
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
 function add(){if(!draft||cards.length>=50||!fullEdit&&cards.some(c=>c.id===activeEditor&&!c.translation.trim()))return;const card=blankMeaning(language,draft.ipaOverride??ipaHint);change(d=>({...d,cards:[...d.cards,card],...(!fullEdit?{customId:card.id}:{})}));setEditingId(card.id);setExampleFor(null);}
 function remove(id:string){change(d=>({...d,cards:d.cards.filter(c=>c.id!==id),customId:d.customId===id?undefined:d.customId,chosen:Object.fromEntries(Object.entries(d.chosen).filter(([,v])=>v!==id))}));if(editingId===id)setEditingId(null);}
 function close(){if(saving.current)return;if(dirty&&!confirm(t('common.closeUnsaved')))return;onClose();}
 useEffect(()=>{if(!dirty&&!busy)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,busy]);
 async function save(){
  if(!canSave||!doc||saving.current)return;
  if(Object.entries(drafts).some(([k,d])=>k!==key&&d.dirty)&&!confirm(t('vocabulary.otherDrafts')))return;
  saving.current=true;setBusy(true);setError('');
  try{await saveMeaningGroup(client,token,word,cards.map(c=>draft?.ipaOverride===null&&!c.ipa&&ipaHint?{...c,ipa:ipaHint}:c),doc.revision,source);if(mounted.current){if(onSaved)onSaved(word);else onClose();}}
  catch{if(mounted.current)setError(t('vocabulary.saveUnconfirmed'));}
  finally{saving.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="mb-builder pp-vocabulary-host pp-vocabulary-quick-form pp-vocabulary-v2" data-vocabulary-mode="quick" data-v2-full-edit={fullEdit}>
 <header className="pp-vocabulary-heading pp-vocabulary-compact-header"><div className="pp-vocabulary-top-row"><h2>{t('vocabulary.addWord')}{groupName&&' · '+groupName}</h2><div className="pp-vocabulary-title-actions"><button data-vocabulary-close type="button" disabled={busy} onClick={close} aria-label={t('guide.closeLabel')}>×</button></div></div></header>
 {!doc||!initialReady?(loadError?<><p role="alert">{t('vocabulary.loadFailed')}</p><button type="button" onClick={()=>retryRead(n=>n+1)}>{t('common.retry')}</button></>:<div className="pp-vocabulary-v2-loading" role="status" aria-live="polite" data-v2-initial-loading><span className="pp-vocabulary-v2-spinner" aria-hidden="true"/><span>{t('common.loading')}</span></div>):<form onSubmit={e=>{e.preventDefault();void save();}} onKeyDown={e=>{if(e.key==='Enter'&&(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229||pending))e.preventDefault();}}>
  <div className="pp-vocabulary-v2-top-fields"><label><span className="pp-vocabulary-v2-sr-only">{t('vocabulary.word')}</span><input data-v2-word aria-label={t('vocabulary.word')} placeholder={t('vocabulary.word')} autoFocus value={word} maxLength={300} disabled={busy} onChange={e=>{const next=e.target.value;if(wordKey(next)!==key){setResult({key:wordKey(next),state:'loading',rows:[]});setEditingId(null);setExampleFor(null);}setWord(next);setError('');}}/></label>
  <div className="pp-vocabulary-v2-controls pp-vocabulary-v2-ipa"><label><IpaField className="pp-vocabulary-v2-main-ipa" value={commonIpa} disabled={busy||!draft||differentIpa} onChange={ipa=>change(d=>({...d,ipaOverride:ipa,cards:d.cards.map(c=>({...c,ipa}))}))}/></label><button type="button" disabled={!key||busy||!window.speechSynthesis||typeof window.SpeechSynthesisUtterance!=='function'} title={t('live.pronounce')} aria-label={t('live.pronounce')+': '+word} onClick={()=>pronounceBritish(word,doc?.learningLanguage)}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg></button></div></div>
  {pending?<p role="status">{t('common.loading')}</p>:key&&result.state==='error'?<div role="status">{t('vocabulary.referenceUnavailable')} <button type="button" disabled={busy} onClick={()=>{setResult({key,state:'loading',rows:[]});retryLookup(n=>n+1);}}>{t('common.retry')}</button></div>:noMatch?<p role="status">{t(fullEdit?'vocabulary.referenceEmpty':'vocabulary.translationNotFound')}</p>:null}
  {doc.nativeLanguage==null&&<small className="pp-vocabulary-v2-profile-hint" role="status">{t('students.nativeLanguage')}: {t('students.nativeLanguageUnset')}</small>}
  {!!groups.size&&<div className="pp-vocabulary-v2-suggestions" aria-label={t('vocabulary.chooseMeanings')}>{[...groups].map(([pos,senses])=><section className="pp-vocabulary-pos-group" key={pos} data-v2-pos={pos}>{[...senses].map(([sense,items])=>{
   const first=items[0],source=first.option,gloss=source?(source.meaning.definition||source.context):first.card?.definition||'';
   const translated=items.some(({card,option})=>!!(card??option!.meaning).translation.trim());
   return <div key={sense} className="pp-vocabulary-v2-sense" data-v2-sense={sense}>
    {(pos||translated&&gloss)&&<div className="pp-vocabulary-v2-sense-title">{pos&&<span className="pp-vocabulary-v2-pos">{pos}</span>}{pos&&translated&&gloss&&<span aria-hidden="true"> | </span>}{translated&&gloss&&<>{source?.context&&<span>{t('vocabulary.sourceContext')} · </span>}<em>{gloss}</em></>}</div>}
    <div className="pp-vocabulary-v2-sense-choices">{items.map(({key:entryKey,card:c,option:o})=>{
   const m=c??o!.meaning,expanded=!!c&&activeEditor===c.id,context=o?.context??'',title=plainTranslation(m.translation)||m.definition||context||t('vocabulary.ownMeaning');
   return <div key={entryKey} className={'pp-vocabulary-v2-entry'+(expanded?' pp-vocabulary-v2-option-wide':'')} data-v2-selected={!!c}>
    <div className="pp-vocabulary-v2-entry-head"><label className="pp-vocabulary-v2-option"><input type="checkbox" aria-label={title} checked={!!c} disabled={busy||!draft||!c&&cards.length>=50} onChange={e=>{if(c)remove(c.id);else if(o)select(o,e.target.checked);}}/><span>{!expanded&&<><strong className={m.translation?'pp-vocabulary-v2-translation-text':'pp-vocabulary-v2-definition-text'}>{title}</strong>{m.translation&&m.definition&&m.definition!==gloss&&<span className="pp-vocabulary-v2-definition-text"><em>{m.definition}</em></span>}{m.example&&<span className="pp-vocabulary-v2-example-text"><ExampleText example={m.example} word={word}/></span>}</>}</span></label>
    {fullEdit&&c&&<button type="button" className="pp-vocabulary-v2-edit" data-v2-edit aria-expanded={expanded} disabled={busy} title={t(expanded?'common.done':'common.edit')} aria-label={t(expanded?'common.done':'common.edit')+': '+title} onClick={()=>{if(!expanded&&o&&!draft?.chosen[o.key])change(d=>({...d,chosen:{...d.chosen,[o.key]:c.id}}));setEditingId(expanded?null:c.id);setExampleFor(null);}}>{expanded?'✓':<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>}</button>}</div>
    {!fullEdit&&c&&expanded&&<input className="pp-vocabulary-v2-custom-input" data-v2-translation autoFocus aria-label={t('vocabulary.translation')} placeholder={t('vocabulary.translation')} value={c.translation} maxLength={500} disabled={busy} onChange={e=>edit(c.id,'translation',e.target.value)}/>}
    {fullEdit&&c&&expanded&&<fieldset className="pp-vocabulary-v2-card"><legend className="pp-vocabulary-v2-sr-only">{t('vocabulary.meaning')}</legend><div className="pp-vocabulary-v2-card-grid"><input data-v2-translation aria-label={t('vocabulary.translation')} placeholder={t('vocabulary.translation')} value={c.translation} maxLength={500} disabled={busy} onChange={e=>edit(c.id,'translation',e.target.value)}/><textarea data-v2-definition aria-label={t('vocabulary.englishDefinition')} placeholder={t('vocabulary.englishDefinition')} rows={Math.min(4,Math.max(1,Math.ceil(c.definition.length/30)))} value={c.definition} maxLength={2000} disabled={busy} onChange={e=>edit(c.id,'definition',e.target.value)}/>{differentIpa&&<IpaField className="pp-vocabulary-v2-meaning-ipa" value={c.ipa} disabled={busy} onChange={value=>edit(c.id,'ipa',value)}/>}
    {c.example||exampleFor===c.id?<textarea className="pp-vocabulary-v2-example" aria-label={t('vocabulary.example')} placeholder={t('vocabulary.example')} rows={Math.min(3,Math.max(1,Math.ceil(c.example.length/45)))} value={c.example} maxLength={2000} disabled={busy} onChange={e=>edit(c.id,'example',e.target.value)}/>:<button type="button" className="pp-vocabulary-v2-add-example" disabled={busy} onClick={()=>setExampleFor(c.id)}>+ {t('vocabulary.example')}</button>}</div></fieldset>}
   </div>;
  })}</div></div>;
 })}</section>)}{remaining>0&&!showAll&&<button type="button" className="pp-vocabulary-v2-more" onClick={()=>setShowAll(true)}>{t('vocabulary.moreMeanings')} ({remaining})</button>}</div>}
  {independent.length>0&&<details key={key} data-v2-definitions className="pp-vocabulary-v2-sense-title">
   <summary>{t('vocabulary.independentDefinitions')} ({independent.length})</summary>
   <ol>{independent.map(({key:id,meaning:m})=><li key={id}>{m.pos&&<span className="pp-vocabulary-v2-pos">{m.pos} · </span>}{m.definition}</li>)}</ol>
  </details>}
  {(fullEdit||!cards.some(c=>c.id===activeEditor&&!c.translation.trim()))&&<button type="button" className="pp-vocabulary-v2-custom" disabled={busy||!draft||cards.length>=50} onClick={add}>+ {t('vocabulary.ownMeaning')}</button>}
  {key&&!pending&&!complete&&(fullEdit||!noMatch&&!activeEditor)&&<small className="pp-vocabulary-v2-selection-hint" role="status">{t('vocabulary.chooseMeanings')} · {t('vocabulary.addTranslationHint')}</small>}
  {duplicates&&<p role="alert">{t('vocabulary.duplicateMeanings')}</p>}
  {error&&<p role="alert" className="pp-vocabulary-error">{error}</p>}
  {['https://ttsnmrz-cmd.github.io','https://profiprofit.com'].includes(location.origin)&&doc.learningLanguage!=='pl'&&
   <a className="pp-vocabulary-v2-profile-hint" href={location.origin==="https://profiprofit.com"?"/vocabulary-reference/sources.html":"/profiprofit-staging/vocabulary/sources.html"} rel="noreferrer" target="_blank">{t('vocabulary.sources')}</a>}
  <div className="pp-vocabulary-quick-actions"><button type="button" disabled={busy} onClick={close}>{t('common.cancel')}</button><button type="submit" className="primary" disabled={!canSave}>{busy?t('common.working'):t('settings.save')}</button></div>
 </form>}
 </section>;
}
