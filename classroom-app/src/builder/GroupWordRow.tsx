import {useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import {studyRows,uniqueIpa,wordKey,type ReferenceRow} from './vocabularyMeaningModel';

type Props={
 busy:boolean;
 study?:string|null;
 lookup?:(word:string,signal:AbortSignal,study?:string|null)=>Promise<ReferenceRow[]>;
 exists:(key:string)=>boolean;
 cancel:()=>void;
 save:(word:string,ipa:string,translation:string,selected:boolean)=>Promise<void>;
};

export function GroupWordRow({busy,study,lookup,exists,cancel,save}:Props){
 const [word,setWord]=useState(''),[ipa,setIpa]=useState(''),[translation,setTranslation]=useState('');
 const [selected,setSelected]=useState(true),[error,setError]=useState(''),[finding,setFinding]=useState(false);
 const form=useRef<HTMLFormElement>(null),request=useRef<AbortController|null>(null);
 const duplicate=exists(wordKey(word));
 useEffect(()=>{
  const el=form.current!;
  el.querySelector<HTMLInputElement>('[data-group-word]')?.focus({preventScroll:true});
  el.scrollIntoView({block:'nearest'});
  return()=>request.current?.abort();
 },[]);
 async function find(){
  if(!lookup||!word.trim()||request.current)return;
  const controller=new AbortController();
  request.current=controller;setFinding(true);setError('');
  const timeout=setTimeout(()=>controller.abort(),8000);
  try{
   const rows=await lookup(word.trim(),controller.signal,study);
   const result=uniqueIpa(studyRows(rows,study));
   if(!result||controller.signal.aborted)setError(t('common.notFound'));
   else setIpa(result);
  }catch{setError(t('common.notFound'));}
  finally{clearTimeout(timeout);request.current=null;setFinding(false);}
 }
 async function submit(){
  if(busy||finding||duplicate||!form.current?.reportValidity())return;
  if(!word.trim()||!translation.trim()){setError(t('vocabulary.groups.required'));return;}
  setError('');
  try{await save(word.trim(),ipa.trim(),translation.trim(),selected);}
  catch{setError(t('vocabulary.saveUnconfirmed'));}
 }
 return <form ref={form} className="pp-group-entry" onSubmit={e=>{e.preventDefault();void submit();}}
  onBlur={e=>{
   if(!e.currentTarget.contains(e.relatedTarget)&&word.trim()&&translation.trim())void submit();
  }}
  onKeyDown={e=>{
   if(e.nativeEvent.isComposing)return;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!busy)cancel();}
   if(e.key==='Enter'&&e.target instanceof HTMLInputElement){e.preventDefault();void submit();}
  }}>
  <div className="pp-vocabulary-v2-table-row">
   <input type="checkbox" className="pp-vocabulary-v2-table-check" aria-label={t('vocabulary.practice')} checked={selected} disabled={busy} onChange={e=>setSelected(e.target.checked)}/>
   <input data-group-word required maxLength={300} aria-label={t('vocabulary.word')} placeholder={t('vocabulary.word')} value={word} disabled={busy||finding} onChange={e=>{setWord(e.target.value);setError('');}}/>
   <div className="pp-vocabulary-v2-ipa-cell">
    <input className="pp-vocabulary-v2-inline-ipa" maxLength={500} aria-label={t('vocabulary.pronunciation')} placeholder={t('vocabulary.pronunciation')} value={ipa} disabled={busy||finding} onChange={e=>{setIpa(e.target.value);setError('');}}/>
    <button type="button" className="pp-vocabulary-ipa-lookup" title={t('vocabulary.findPronunciation')} aria-label={t('vocabulary.findPronunciation')} data-loading={finding} disabled={!lookup||!word.trim()||busy||finding} onClick={()=>void find()}>
     <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg>
    </button>
   </div>
   <input data-group-translation className="pp-vocabulary-v2-inline-translation" required maxLength={500} aria-label={t('vocabulary.translation')} placeholder={t('vocabulary.translation')} value={translation} disabled={busy} onChange={e=>{setTranslation(e.target.value);setError('');}}/>
   <div className="pp-vocabulary-v2-table-actions">
    <button className="pp-vocabulary-v2-word-icon" type="submit" disabled={busy||finding||duplicate} aria-label={t('settings.save')} title={t('settings.save')}>✓</button>
    <button className="pp-vocabulary-v2-word-icon" type="button" disabled={busy} onClick={cancel} aria-label={t('common.cancel')} title={t('common.cancel')}>×</button>
   </div>
  </div>
  {(duplicate||error)&&<small role="alert">{duplicate?t('vocabulary.groups.exists'):error}</small>}
  <div className="pp-group-keys"><span><kbd>Enter</kbd> {t('settings.save')}</span><span><kbd>Esc</kbd> {t('common.cancel')}</span></div>
 </form>;
}
