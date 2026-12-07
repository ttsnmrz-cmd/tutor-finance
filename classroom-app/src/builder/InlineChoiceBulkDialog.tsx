import {useId,useMemo,useState,useLayoutEffect,type MutableRefObject} from 'react';
import type {Block} from '../planning/model';
import {formatOf} from './textFormatting';
import {getLanguage,t} from '../i18n';
import {materializeInlineChoices,parseInlineChoices,serializeInlineChoices} from './inlineChoiceBulk';
import {exportBulkMarkdown,formattedBulkBlock,resolveBulkMarkdown} from './bulkMarkdown';

const syntax='[Option 1 | *Correct option | Option 3]';
const example='We [go | *went | have gone] to the cinema yesterday.';

export function InlineChoiceSyntaxHelp(){
 const hint=useId(),[helpOpen,setHelpOpen]=useState(false),[copyStatus,setCopyStatus]=useState('');
 const tr=(en:string,ruText:string)=>getLanguage()==='ru'?ruText:en;
 async function copyExample(){
  try{await navigator.clipboard.writeText(example);setCopyStatus(t('bulk.exampleCopied'));}
  catch{setCopyStatus(t('bulk.copyManual'));}
 }

 return <div className="mb-inline-syntax-help" onKeyDown={e=>{if(e.key==='Escape'){setHelpOpen(false);e.currentTarget.querySelector('button')?.focus();}}}>
    <button type="button" className="mb-inline-help-button" aria-label={t('bulk.format')} aria-expanded={helpOpen} aria-controls={hint} onClick={()=>setHelpOpen(v=>!v)}>ⓘ</button>
    <div id={hint} className="mb-inline-syntax-popup" hidden={!helpOpen}>
     <p>{t('bulk.choiceHint')}</p>
     <p><code>{syntax}</code></p>
     <p><code>{example}</code></p>
     <p>{t('bulk.choiceMarkdown')}</p>
     <button type="button" onClick={()=>void copyExample()}>{t('bulk.copyExample')}</button> <span role="status">{copyStatus}</span>
    </div>
   </div>;
}

export function InlineChoiceBulkDialog({block,onApply,onClose,renderPreview,externalHelp=false,manualSwitchRef}:{manualSwitchRef?:MutableRefObject<(()=>void)|null>;externalHelp?:boolean;block:Block;onApply:(block:Block)=>void;onClose:()=>void;renderPreview:(block:Block)=>React.ReactNode}){
 const exported=useMemo(()=>exportBulkMarkdown(block,'choice'),[block]);
 const original=exported??serializeInlineChoices(block);
 const [draft,setDraft]=useState(()=>original);
 const hasExisting=!!(block.content.trim()||block.items.length||/data-mec-image|data-answer-field|<table\b/i.test(formatOf(block,'content',block.content)||''));
 const [preview,setPreview]=useState(false);
 const ru=getLanguage()==='ru';
 const tr=(en:string,ruText:string)=>ru?ruText:en;
 const parsed=useMemo(()=>parseInlineChoices(draft,true),[draft]);
 const materialized=useMemo(()=>parsed.ok&&(draft.trim()||hasExisting)?materializeInlineChoices(block,parsed.parts):null,[block,parsed,draft,hasExisting]);
 const unchanged=draft===original;
 const formatted=useMemo(()=>materialized&&!unchanged?formattedBulkBlock(materialized,'choice'):null,[materialized,unchanged]);
 const next=useMemo(()=>unchanged?block:formatted?resolveBulkMarkdown(block,formatted,exported!==null):null,[block,unchanged,formatted,exported]);
 const formattingInvalid=!unchanged&&!!materialized&&!formatted;
 const needsReplacement=!!formatted&&!next;
 // The Manual Input tab is another view of the same exercise. Commit valid
 // edits when switching; keep invalid or unsafe drafts visible until resolved.
 useLayoutEffect(()=>{
  if(!manualSwitchRef)return;
  manualSwitchRef.current=()=>{
   if(draft===original){onClose();return;}
   if(next){onApply(next);return;}
   document.querySelector<HTMLElement>('.mb-inline-bulk [role="alert"]')?.scrollIntoView({block:'nearest'});
   // An invalid draft stays visible; only the explicit Cancel action discards it.
  };
  return ()=>{manualSwitchRef.current=null;};
 });
 function replaceEntire(){
  if(!formatted||!needsReplacement)return;
  if(window.confirm(t('bulk.replaceChoiceConfirm')))onApply(formatted);
 }
 const errors={
  syntax:t('bulk.invalidSyntax'),
  unclosed:t('bulk.closeBrackets'),
  few:t('bulk.minimumOptions'),
  empty:t('bulk.fillOptions'),
  missing:t('bulk.markCorrect'),
  multiple:t('bulk.oneCorrect'),
 };
 const error=!parsed.ok?t('bulk.line')+' '+parsed.line+', '+t('bulk.item')+' '+parsed.item+'. '+errors[parsed.code]:
  '';
 return <section className="mb-inline-bulk" aria-label={t('bulk.edit')}>
  {!externalHelp&&<div className="mb-inline-bulk-top"><InlineChoiceSyntaxHelp/></div>}
  <textarea autoFocus rows={8} aria-label={t('inlineChoice.exerciseText')} aria-invalid={!!error||formattingInvalid} value={draft} onChange={e=>{setDraft(e.target.value);setPreview(false);}}/>
  {manualSwitchRef&&<>{(needsReplacement)?<p className="mb-help" role="alert">{getLanguage()==='ru'?'Изменения пока не применены: сохранение исходного оформления невозможно. Исправьте текст или выберите «'+t('bulk.replaceText')+'» (оформление может быть потеряно).':getLanguage()==='pl'?'Zmiany nie zostały zastosowane: nie można zachować formatowania. Popraw tekst lub wybierz „'+t('bulk.replaceText')+'” (formatowanie może zostać utracone).':'Changes not applied: original formatting cannot be preserved. Revise the text or choose “'+t('bulk.replaceText')+'” (formatting may be lost).'}</p>:(error||formattingInvalid)?null:<p className="mb-help">{t('bulk.applyManual')}</p>}</>}
  <p role="status">{t('bulk.choicesFound')}: {parsed.count}</p>
  {error&&<p role="alert">{error}</p>}
  {formattingInvalid&&<p role="alert">{t('bulk.markerSafety')}</p>}
  {!manualSwitchRef&&needsReplacement&&<p role="alert" className="mb-help">{t('bulk.choiceFormatUnsafe')}</p>}
  <div className="mb-dialog-actions">
   <button type="button" disabled={!next} onClick={()=>setPreview(open=>!open)} aria-expanded={preview}>{t('builder.preview')}</button>
   <button type="button" onClick={onClose}>{t('common.cancel')}</button>
   {needsReplacement&&<button type="button" onClick={replaceEntire}>{t('bulk.replaceText')}</button>}
   {!manualSwitchRef&&<button type="button" className="primary" disabled={!next} onClick={()=>{if(next)onApply(next);}}>{t('common.apply')}</button>}
  </div>
  {preview&&next&&<section aria-label={t('builder.preview')} className="mb-inline-bulk-preview">{renderPreview(next)}</section>}
 </section>;
}
