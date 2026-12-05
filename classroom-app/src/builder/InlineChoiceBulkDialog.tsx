import {useId,useMemo,useState,useLayoutEffect,type MutableRefObject} from 'react';
import type {Block} from '../planning/model';
import {formatOf} from './textFormatting';
import {getLanguage} from '../i18n';
import {materializeInlineChoices,parseInlineChoices,serializeInlineChoices} from './inlineChoiceBulk';
import {preserveInlineFormatting,replaceInlineFormatting} from './inlineChoiceBulkFormatting';
import {formattedBulkBlock,hasExistingRichFormatting} from './bulkMarkdown';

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

export function InlineChoiceBulkDialog({block,onApply,onClose,renderPreview,externalHelp=false,manualSwitchRef}:{manualSwitchRef?:MutableRefObject<(()=>void)|null>;externalHelp?:boolean;block:Block;onApply:(block:Block)=>void;onClose:()=>void;renderPreview:(block:Block)=>React.ReactNode}){
 const original=serializeInlineChoices(block);
 const [draft,setDraft]=useState(()=>original);
 const hasExisting=!!(block.content.trim()||block.items.length||/data-mec-image|data-answer-field|<table\b/i.test(formatOf(block,'content',block.content)||''));
 const [preview,setPreview]=useState(false),[markdown,setMarkdown]=useState(false);
 const ru=getLanguage()==='ru';
 const tr=(en:string,ruText:string)=>ru?ruText:en;
 const parsed=useMemo(()=>parseInlineChoices(draft,markdown),[draft,markdown]);
 const materialized=useMemo(()=>parsed.ok&&(draft.trim()||hasExisting)?materializeInlineChoices(block,parsed.parts):null,[block,parsed,draft,hasExisting]);
 const formatted=useMemo(()=>markdown&&materialized?formattedBulkBlock(materialized,'choice'):null,[markdown,materialized]);
 const next=useMemo(()=>materialized?(markdown?(hasExistingRichFormatting(block)?null:formatted):preserveInlineFormatting(block,materialized)):null,[block,materialized,markdown,formatted]);
 const formattingInvalid=markdown&&!!materialized&&!formatted;
 const needsReplacement=!!materialized&&!next&&!formattingInvalid;
 // The Manual Input tab is another view of the same exercise. Commit valid
 // edits when switching; keep invalid or unsafe drafts visible until resolved.
 useLayoutEffect(()=>{
  if(!manualSwitchRef)return;
  manualSwitchRef.current=()=>{
   if(draft===original){onClose();return;}
   if(next){onApply(next);return;}
   // An invalid draft stays visible; only the explicit Cancel action discards it.
  };
  return ()=>{manualSwitchRef.current=null;};
 });
 function replaceEntire(){
  if(!materialized||!needsReplacement)return;
  if(window.confirm(tr('Replace the entire exercise text, including its previous formatting and embedded content?','Заменить весь текст упражнения вместе с прежним форматированием и встроенными элементами?')))onApply(markdown&&formatted?formatted:replaceInlineFormatting(block,materialized));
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
  <label><input type="checkbox" checked={markdown} onChange={e=>{setMarkdown(e.target.checked);setPreview(false);}}/> Markdown</label>
  {markdown&&<p className="mb-help">{tr('Format the text outside answer groups. Escape literal brackets; answer options remain plain.','Форматируйте текст вне вариантов ответа. Экранируйте буквальные скобки; варианты остаются обычным текстом.')}</p>}
  <textarea autoFocus rows={8} aria-label={tr('Exercise text','Текст упражнения')} aria-invalid={!!error||formattingInvalid} value={draft} onChange={e=>{setDraft(e.target.value);setPreview(false);}}/>
  {manualSwitchRef&&<p className="mb-help">{tr('Switch to Manual Input to apply changes.','Переключитесь на ручной ввод, чтобы применить изменения.')}</p>}
  <p role="status">{tr('Choices found','Распознано элементов')}: {parsed.count}</p>
  {error&&<p role="alert">{error}</p>}
  {formattingInvalid&&<p role="alert">{tr('Formatting must not hide, split or add answer fields. Check your markers.','Форматирование не должно скрывать, разделять или добавлять поля ответа. Проверьте маркеры.')}</p>}
  {needsReplacement&&<p className="mb-help">{tr('This edit cannot preserve the original formatting. Use Manual Input to keep formatting, or explicitly replace the text.','Не удаётся сохранить исходное форматирование. Используйте ручной ввод или подтвердите замену текста.')}</p>}
  <div className="mb-dialog-actions">
   <button type="button" disabled={!next} onClick={()=>setPreview(open=>!open)} aria-expanded={preview}>{tr('Preview','Предпросмотр')}</button>
   <button type="button" onClick={onClose}>{tr('Cancel','Отмена')}</button>
   {needsReplacement&&<button type="button" onClick={replaceEntire}>{tr('Replace entire text','Заменить весь текст')}</button>}
   {!manualSwitchRef&&<button type="button" className="primary" disabled={!next} onClick={()=>{if(next)onApply(next);}}>{tr('Apply','Применить')}</button>}
  </div>
  {preview&&next&&<section aria-label={tr('Preview','Предпросмотр')} className="mb-inline-bulk-preview">{renderPreview(next)}</section>}
 </section>;
}
