import {useMemo,useState} from 'react';
import type {Block} from '../planning/model';
import {getLanguage,t} from '../i18n';
import {formatOf} from './textFormatting';
import {preserveInlineFormatting,replaceInlineFormatting} from './inlineChoiceBulkFormatting';
import {parseTypedGaps,serializeTypedGaps,materializeTypedGaps} from './typedGapBulk';
import {ExercisePresentation} from './ExercisePreview';

export function TypedGapBulkEditor({block,onChange,manual}:{block:Block;onChange:(b:Block)=>void;manual:React.ReactNode}){
 const original=serializeTypedGaps(block);
 const [draft,setDraft]=useState(original),[bulk,setBulk]=useState(false),[preview,setPreview]=useState(false);
 const ru=getLanguage()==='ru',tr=(en:string,other:string)=>ru?other:en;
 const parsed=useMemo(()=>parseTypedGaps(draft),[draft]);
 const orphanItems=block.items.length>(block.content.match(/_{2,}/g)||[]).length;
 const materialized=useMemo(()=>parsed.ok&&!orphanItems?materializeTypedGaps(block,parsed):null,[block,parsed,orphanItems]);
 const unchanged=draft===original;
 const formatted=useMemo(()=>materialized&&!unchanged?replaceInlineFormatting(block,materialized):null,[block,materialized,unchanged]);
 const formattingInvalid=!unchanged&&!!materialized&&!formatted;
 const next=useMemo(()=>{
  if(unchanged)return block;
  if(!formatted)return null;
  const candidate=materialized?preserveInlineFormatting(block,materialized):null;
  if(!candidate)return null;
  // Each placeholder must survive as a complete text node token, not a
  // sequence split across differently formatted elements.
  const html=formatOf(candidate,'content',candidate.content);
  if(html){
   const root=document.createElement('div');root.innerHTML=html;
   const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let count=0,node:Node|null;
   while(node=walker.nextNode())if(!node.parentElement?.closest('[data-answer-field],[data-mec-image]'))count+=(node.textContent?.match(/_{2,}/g)||[]).length;
   if(count!==candidate.items.length)return null;
  }
  return candidate;
 },[block,unchanged,formatted,materialized]);
 function apply(value:Block){onChange(value);setBulk(false);setPreview(false);}
 function open(){setDraft(original);setPreview(false);setBulk(true);}
 function close(){
  if(draft===original){setBulk(false);return;}
  if(next){apply(next);return;}
   document.querySelector<HTMLElement>('.mb-inline-bulk [role="alert"]')?.scrollIntoView({block:'nearest'});
   // An invalid draft stays visible; only the explicit Cancel action discards it.
 }
 const errors={ambiguous:t('bulk.ambiguous'),unclosed:t('bulk.unclosed'),empty:t('bulk.emptyAnswer'),multiline:t('bulk.multiline'),'raw-gap':t('bulk.rawGap')};
 return <div className="mb-typed-gap-author">
  <div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!bulk} onClick={()=>{if(bulk)close();}}>{t('vocabulary.manual')}</button><button type="button" aria-pressed={bulk} onClick={()=>{if(!bulk)open();}}>{t('vocabulary.bulk')}</button></div>
  {!bulk?manual:<section className="mb-inline-bulk" aria-label={t('bulk.edit')}>
   <div><p style={{margin:'0 0 6px'}}>{t('bulk.gapHint').split('. ')[0].replace(/\.$/,'')+'.'}</p><code>{tr('I would prefer an **aisle seat** (seat near the aisle).','I would prefer an **aisle seat** (место у прохода).')}</code></div>
   <textarea rows={9} autoFocus aria-label={t('inlineChoice.exerciseText')} aria-invalid={!parsed.ok||formattingInvalid} value={draft} onChange={e=>{setDraft(e.target.value);setPreview(false);}}/>
   {(formatted&&!next)?<p className="mb-help" role="alert">{getLanguage()==='ru'?'Изменения пока не применены: сохранение исходного оформления невозможно. Исправьте текст или выберите «'+t('bulk.replaceText')+'» (оформление может быть потеряно).':getLanguage()==='pl'?'Zmiany nie zostały zastosowane: nie można zachować formatowania. Popraw tekst lub wybierz „'+t('bulk.replaceText')+'” (formatowanie może zostać utracone).':'Changes not applied: original formatting cannot be preserved. Revise the text or choose “'+t('bulk.replaceText')+'” (formatting may be lost).'}</p>:(!parsed.ok||formattingInvalid||orphanItems)?null:<p className="mb-help">{t('bulk.applyManual')}</p>}
   <p role="status">{t('bulk.gapsFound')}: {parsed.ok?parsed.answers.length:'—'}</p>
   {!parsed.ok&&<p role="alert">{t('bulk.line')} {parsed.line}. {errors[parsed.code]}</p>}
   {orphanItems&&<p role="alert">{t('bulk.missingPlaceholders')}</p>}
   {formattingInvalid&&<p role="alert">{t('bulk.markerSafety')}</p>}

   <div className="mb-dialog-actions"><button type="button" disabled={!next} aria-expanded={preview} onClick={()=>setPreview(v=>!v)}>{t('builder.preview')}</button><button type="button" onClick={()=>{setBulk(false);setPreview(false);}}>{t('common.cancel')}</button>{formatted&&!next&&<button type="button" onClick={()=>{if(window.confirm(t('bulk.replaceGapConfirm')))apply(formatted);}}>{t('bulk.replaceText')}</button>}</div>
   {preview&&next&&<section aria-label={t('builder.preview')} className="mb-inline-bulk-preview"><ExercisePresentation key={draft} block={next} teacherHints/></section>}
  </section>}
 </div>;
}
