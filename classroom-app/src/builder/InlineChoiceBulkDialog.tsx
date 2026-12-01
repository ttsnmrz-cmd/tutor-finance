import {useId,useMemo,useState} from 'react';
import type {Block} from '../planning/model';
import {formatOf} from './textFormatting';
import {getLanguage} from '../i18n';
import {materializeInlineChoices,parseInlineChoices,serializeInlineChoices} from './inlineChoiceBulk';
import {appendInlineFormatting,preserveInlineFormatting,replaceInlineFormatting} from './inlineChoiceBulkFormatting';

const syntax='[Option 1 | *Correct option | Option 3]';
const example='We [go | *went | have gone] to the cinema yesterday.';

export function InlineChoiceSyntaxHelp(){
 const hint=useId(),[helpOpen,setHelpOpen]=useState(false),[copyStatus,setCopyStatus]=useState('');
 const tr=(en:string,ruText:string)=>getLanguage()==='ru'?ruText:en;
 async function copyExample(){
  try{await navigator.clipboard.writeText(example);setCopyStatus(tr('Copied.','Пример скопирован.'));}
  catch{setCopyStatus(tr('Select the example and copy it manually.','Выделите пример и скопируйте вручную.'));}
 }

 return <div className="mb-inline-syntax-help" onKeyDown={e=>{if(e.key==='Escape'){setHelpOpen(false);e.currentTarget.querySelector('button')?.focus();}}}>
    <button type="button" className="mb-inline-help-button" aria-label={tr('Bulk input format','Формат массового ввода')} aria-expanded={helpOpen} aria-controls={hint} onClick={()=>setHelpOpen(v=>!v)}>ⓘ</button>
    <div id={hint} className="mb-inline-syntax-popup" hidden={!helpOpen}>
     <p>{tr('Put each choice in brackets, separate options with |, and mark the correct one with *.','Заключайте каждый элемент в квадратные скобки, разделяйте варианты знаком | и отмечайте правильный звёздочкой *.')}</p>
     <p><code>{syntax}</code></p>
     <p><code>{example}</code></p>
     <button type="button" onClick={()=>void copyExample()}>{tr('Copy Example','Копировать пример')}</button> <span role="status">{copyStatus}</span>
    </div>
   </div>;
}

export function InlineChoiceBulkDialog({block,onApply,onClose,renderPreview,externalHelp=false}:{externalHelp?:boolean;block:Block;onApply:(block:Block)=>void;onClose:()=>void;renderPreview:(block:Block)=>React.ReactNode}){
 const original=serializeInlineChoices(block);
 const [draft,setDraft]=useState(original);
 const hasExisting=!!(block.content.trim()||block.items.length||/data-mec-image|data-answer-field|<table\b/i.test(formatOf(block,'content',block.content)||''));
 const [preview,setPreview]=useState(false);
 const ru=getLanguage()==='ru';
 const tr=(en:string,ruText:string)=>ru?ruText:en;
 const parsed=useMemo(()=>parseInlineChoices(draft),[draft]);
 const materialized=useMemo(()=>parsed.ok&&(draft.trim()||hasExisting)?materializeInlineChoices(block,parsed.parts):null,[block,parsed,draft,hasExisting]);
 const next=useMemo(()=>{
  if(!materialized)return null;
  // A suffix typed into the full editor is an ordinary edit, but reuse the
  // original rich DOM when the preceding text and choices are unchanged.
  if(hasExisting&&original.trim()&&draft.startsWith(original+'\n')){
   const suffix=draft.slice(original.length+1),tail=parseInlineChoices(suffix);
   if(tail.ok&&suffix.trim()){
    const fragment=materializeInlineChoices({...block,content:'',items:[]},tail.parts);
    return appendInlineFormatting(block,fragment);
   }
  }
  return preserveInlineFormatting(block,materialized);
 },[block,materialized,draft,original,hasExisting]);
 const needsReplacement=!!materialized&&!next;
 function replaceEntire(){
  if(!materialized||!needsReplacement)return;
  if(window.confirm(tr('Replace the entire exercise text, including its previous formatting and embedded content?','Заменить весь текст упражнения вместе с прежним форматированием и встроенными элементами?')))onApply(replaceInlineFormatting(block,materialized));
 }
 const errors={
  syntax:tr('Invalid bracket or marker syntax.','Неверное использование скобок или маркера.'),
  unclosed:tr('Close the brackets on the same line.','Закройте скобки в той же строке.'),
  few:tr('Enter at least two options.','Введите минимум два варианта.'),
  empty:tr('Fill in every option.','Заполните все варианты.'),
  missing:tr('Mark the correct option with *.','Отметьте правильный вариант звёздочкой *.'),
  multiple:tr('Mark only one correct option.','Отметьте только один правильный вариант.'),
 };
 const error=!parsed.ok?tr('Line','Строка')+' '+parsed.line+', '+tr('item','элемент')+' '+parsed.item+'. '+errors[parsed.code]:
  '';
 return <section className="mb-inline-bulk" aria-label={tr('Bulk Edit','Массовое редактирование')}>
  {!externalHelp&&<div className="mb-inline-bulk-top"><InlineChoiceSyntaxHelp/></div>}
  <textarea autoFocus rows={8} aria-label={tr('Exercise text','Текст упражнения')} aria-invalid={!!error} value={draft} onChange={e=>{setDraft(e.target.value);setPreview(false);}}/>
  <p role="status">{tr('Choices found','Распознано элементов')}: {parsed.count}</p>
  {error&&<p role="alert">{error}</p>}
  {needsReplacement&&<p className="mb-help">{tr('This full-text edit cannot preserve the original formatting. Return to Manual Input to preserve embedded content, or explicitly replace the entire exercise.','При редактировании всего текста не удаётся сохранить исходное форматирование. Вернитесь к ручному вводу, чтобы сохранить встроенные элементы, или явно замените всё упражнение.')}</p>}
  <div className="mb-dialog-actions">
   <button type="button" disabled={!next} onClick={()=>setPreview(open=>!open)} aria-expanded={preview}>{tr('Preview','Предпросмотр')}</button>
   <button type="button" onClick={()=>{if(draft===original||window.confirm(tr('Discard unsaved changes?','Отменить несохранённые изменения?')))onClose();}}>{tr('Cancel','Отмена')}</button>
   {needsReplacement&&<button type="button" onClick={replaceEntire}>{tr('Replace entire text','Заменить весь текст')}</button>}
   <button type="button" className="primary" disabled={!next} onClick={()=>{if(next)onApply(next);}}>{tr('Apply','Применить')}</button>
  </div>
  {preview&&next&&<section aria-label={tr('Preview','Предпросмотр')} className="mb-inline-bulk-preview">{renderPreview(next)}</section>}
 </section>;
}
