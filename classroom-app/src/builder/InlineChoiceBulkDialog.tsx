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
 const [mode,setMode]=useState<'append'|'edit'>('edit');
 const [draft,setDraft]=useState(()=>serializeInlineChoices(block));
 const hasExisting=!!(block.content.trim()||block.items.length||/data-mec-image|data-answer-field|<table\b/i.test(formatOf(block,'content',block.content)||''));
 const [preview,setPreview]=useState(false);
 const ru=getLanguage()==='ru';
 const tr=(en:string,ruText:string)=>ru?ruText:en;
 const parsed=useMemo(()=>parseInlineChoices(draft),[draft]);
 const materialized=useMemo(()=>parsed.ok&&(draft.trim()||mode==='edit'&&hasExisting)?materializeInlineChoices(mode==='append'?{...block,content:'',items:[]}:block,parsed.parts):null,[block,parsed,mode,draft,hasExisting]);
 const next=useMemo(()=>materialized?(mode==='append'?appendInlineFormatting(block,materialized):preserveInlineFormatting(block,materialized)):null,[block,materialized,mode]);
 const needsReplacement=mode==='edit'&&!!materialized&&!next;
 function switchMode(value:'append'|'edit'){
  if(value===mode)return;
  if(draft!==(mode==='edit'?serializeInlineChoices(block):'')&&draft.trim()&&!window.confirm(tr('Discard the current bulk input?','Отменить текущий массовый ввод?')))return;
  setMode(value);setDraft(value==='edit'?serializeInlineChoices(block):'');setPreview(false);
 }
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
  {(hasExisting||!externalHelp)&&<div className="mb-inline-bulk-top">
   {hasExisting&&<label className="mb-inline-append-toggle"><input type="checkbox" checked={mode==='append'} onChange={e=>switchMode(e.target.checked?'append':'edit')}/>{tr('Append to existing text','Добавить в конец текста')}</label>}

   {!externalHelp&&<InlineChoiceSyntaxHelp/>}
  </div>}
  <textarea autoFocus rows={8} aria-label={tr('Exercise text','Текст упражнения')} aria-invalid={!!error} value={draft} onChange={e=>{setDraft(e.target.value);setPreview(false);}}/>
  <p role="status">{tr('Choices found','Распознано элементов')}: {parsed.count}</p>
  {error&&<p role="alert">{error}</p>}
  {needsReplacement&&<p className="mb-help">{tr('This full-text edit cannot preserve the original formatting. You can append to the existing text instead, or explicitly replace the entire exercise.','При редактировании всего текста не удаётся сохранить исходное форматирование. Можно добавить новый текст или явно заменить всё упражнение.')}</p>}
  <div className="mb-dialog-actions">
   <button type="button" disabled={!next} onClick={()=>setPreview(open=>!open)} aria-expanded={preview}>{tr('Preview','Предпросмотр')}</button>
   <button type="button" onClick={onClose}>{tr('Cancel','Отмена')}</button>
   {needsReplacement&&<button type="button" onClick={replaceEntire}>{tr('Replace entire text','Заменить весь текст')}</button>}
   <button type="button" className="primary" disabled={!next} onClick={()=>{if(next)onApply(next);}}>{tr('Apply','Применить')}</button>
  </div>
  {preview&&next&&<section aria-label={tr('Preview','Предпросмотр')} className="mb-inline-bulk-preview">{renderPreview(next)}</section>}
 </section>;
}
