import {useEffect,useRef,useState} from 'react';
import {t,useLanguage} from '../i18n';
import {supabase} from '../supabase';
import {VocabularySets,type VocabularySet} from './VocabularySets';
import {vocabularyHref} from './vocabularyModel';
import {eligibleWords,resolveSets,type SourceSelection,type WordMode,type SetLink} from './gameSources';
import './word-source.css';

export async function readLinkedSets(links:SetLink[]){
 const ids=[...new Set(links.map(s=>s.id).filter(id=>!id.startsWith('preset:')))];
 if(!ids.length)return [];
 const {data,error}=await supabase.from('vocabulary_sets').select('id,name,pairs').in('id',ids);
 if(error)throw error;
 return (data||[]) as VocabularySet[];
}
export function useRefreshLinks(links:SetLink[],refresh:(sets:VocabularySet[])=>void){
 const current=useRef(refresh);
 current.current=refresh;
 const [failed,fail]=useState(false);
 const key=JSON.stringify(links.map(s=>s.id));
 useEffect(()=>{
  let request=0;
  fail(false);
  if(!links.length||links.every(s=>s.id.startsWith('preset:')))return;
  async function load(){
   const token=++request;
   try{
    const sets=await readLinkedSets(links);
    if(request===token){fail(false);current.current(sets);}
   }catch{if(request===token)fail(true);}
  }
  const saved=(e:StorageEvent)=>{if(e.key?.startsWith('pp-vocabulary-draft:')&&e.key.endsWith(':saved'))void load();};
  void load();
  window.addEventListener('focus',load);
  window.addEventListener('storage',saved);
  return()=>{request++;window.removeEventListener('focus',load);window.removeEventListener('storage',saved);};
 },[key]);
 return failed;
}

export function WordStatus({pool,mode,required}:{pool:string[][];mode:WordMode;required:number}){
 const {pairs,skipped}=eligibleWords(pool,mode);
 const enough=pairs.length>=required;
 return <div className="ws-status" role="status">
  <span data-enough={enough}>{enough?'✓ ':''}{t('ws.ready')} {pairs.length} / {required}{enough?' · '+t('ws.enough'):''}</span>
  {!!skipped.length&&<details className="pp-game-validation">
   <summary>{(mode==='pictures'?t('ws.images'):mode==='translations'?t('ws.translations'):mode==='memory'?t('ws.memory'):t('ws.code')).replace('{count}',String(skipped.length))}</summary>
   <div>{skipped.join(' · ')}</div>
  </details>}
 </div>;
}

export function WordSource({sources,pool,mode,required,onUse,presets=[],onOpen,refresh=false}:SourceSelection&{
 mode:WordMode;required:number;presets?:VocabularySet[];onUse:(selection:SourceSelection)=>void;
 onOpen?:(open:boolean)=>void;refresh?:boolean
}){
 const lang=useLanguage(),plural=new Intl.PluralRules(lang);
 const [open,setOpen]=useState(false),[error,setError]=useState(false),[busy,setBusy]=useState(false);
 const failed=useRefreshLinks(refresh?sources:[],sets=>onUse(resolveSets(sources,[...sets,...presets])));
 function show(value:boolean){setOpen(value);onOpen?.(value);setError(false);}
 async function remove(id:string){
  const next=sources.filter(s=>s.id!==id);
  setBusy(true);
  try{onUse(resolveSets(next,[...await readLinkedSets(next),...presets]));show(false);}
  catch{setError(true);}
  finally{setBusy(false);}
 }
 return <div className="gf-source ws-source">
  <div className="ws-line"><strong>{t('materials.vocabularySets')}</strong>
   <button className="ws-pick" type="button" disabled={busy} aria-expanded={open} onClick={()=>show(!open)}>{open?t('common.cancel'):'+ '+t('ws.choose')}</button>
  </div>
  {open&&<VocabularySets pickerOnly presets={presets} initialIds={sources.map(s=>s.id)}
   onPlay={(_,sets)=>{onUse(resolveSets(sets.map(s=>({id:s.id,name:s.name,count:s.pairs.length})),sets));show(false);}}/>}
  {!!sources.length&&<div className="ws-tags">{sources.map(s=>{
   const form=plural.select(s.count);
   return <span key={s.id} className="ws-tag">
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 5h7l2 3h9v12H3zM3 11h18"/></svg>
    {s.id.startsWith('preset:')?<b>{s.name}</b>:<a href={vocabularyHref(s.id)} target="_blank" rel="noopener">{s.name}</a>}
    <small>{s.missing?t('common.notFound'):s.count+' '+(form==='one'?t('sets.wordOne'):form==='few'?t('sets.wordFew'):t('sets.wordMany'))}</small>
    <button type="button" disabled={busy} aria-label={t('ws.remove')+' · '+s.name} onClick={()=>void remove(s.id)}>×</button>
   </span>;
  })}</div>}
  {(error||failed)&&<p role="alert">{t('game.setLoadError')}</p>}
  <div className="ws-line"><WordStatus pool={pool} mode={mode} required={required}/>
   <a href={vocabularyHref()} target="_blank" rel="noopener">{t('ws.open')} ↗</a>
  </div>
 </div>;
}
