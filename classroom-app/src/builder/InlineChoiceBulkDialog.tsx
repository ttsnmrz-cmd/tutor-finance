import {useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {Block} from '../planning/model';
import {getLanguage} from '../i18n';
import {materializeInlineChoices,parseInlineChoices,serializeInlineChoices} from './inlineChoiceBulk';
import {preserveInlineFormatting,replaceInlineFormatting} from './inlineChoiceBulkFormatting';

const syntax='[Option 1 | *Correct option | Option 3]';
const example='We [go | *went | have gone] to the cinema yesterday.';

export function InlineChoiceBulkDialog({block,onApply,onClose,renderPreview}:{block:Block;onApply:(block:Block)=>void;onClose:()=>void;renderPreview:(block:Block)=>React.ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null);
 const title=useId(),hint=useId();
 const [draft,setDraft]=useState(()=>serializeInlineChoices(block));
 const [preview,setPreview]=useState(false);
 const [replaceFormatting,setReplaceFormatting]=useState(false);
 const [copyStatus,setCopyStatus]=useState('');
 const ru=getLanguage()==='ru';
 const tr=(en:string,ruText:string)=>ru?ruText:en;
 const parsed=useMemo(()=>parseInlineChoices(draft),[draft]);
 const materialized=useMemo(()=>parsed.ok?materializeInlineChoices(block,parsed.parts):null,[block,parsed]);
 const preserved=useMemo(()=>materialized?preserveInlineFormatting(block,materialized):null,[block,materialized]);
 const needsReplacement=!!materialized&&!preserved;
 const next=preserved||(replaceFormatting&&materialized?replaceInlineFormatting(block,materialized):null);
 useLayoutEffect(()=>{
  const opener=document.activeElement as HTMLElement|null;
  const el=dialog.current;
  el?.showModal();
  return()=>{el?.close();opener?.focus();};
 },[]);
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
 async function copyExample(){
  try{await navigator.clipboard.writeText(example);setCopyStatus(tr('Copied.','Пример скопирован.'));}
  catch{setCopyStatus(tr('Select the example and copy it manually.','Выделите пример и скопируйте вручную.'));}
 }
 return <dialog ref={dialog} className="mb-dialog mb-inline-bulk" aria-labelledby={title} onCancel={e=>{e.preventDefault();onClose();}}>
  <div className="mb-dialog-heading"><h2 id={title}>{tr('Bulk Edit','Массовое редактирование')}</h2><button type="button" onClick={onClose} aria-label={tr('Close','Закрыть')}>×</button></div>
  <div id={hint}>
   <p>{tr('Put each choice in brackets, separate options with |, and mark the correct one with *.','Заключайте каждый элемент в квадратные скобки, разделяйте варианты знаком | и отмечайте правильный звёздочкой *.')}</p>
   <p><code>{syntax}</code></p>
   <p><code>{example}</code></p>
   <button type="button" onClick={()=>void copyExample()}>{tr('Copy Example','Копировать пример')}</button> <span role="status">{copyStatus}</span>
  </div>
  <textarea autoFocus rows={8} aria-label={tr('Exercise text','Текст упражнения')} aria-describedby={hint} aria-invalid={!!error} value={draft} onChange={e=>{setDraft(e.target.value);setPreview(false);}}/>
  <p role="status">{tr('Choices found','Распознано элементов')}: {parsed.count}</p>
  {error&&<p role="alert">{error}</p>}
  {needsReplacement&&<label className="mb-inline-bulk-replace"><input type="checkbox" checked={replaceFormatting} onChange={e=>{setReplaceFormatting(e.target.checked);setPreview(false);}}/>{tr('Replace exercise text and remove its previous formatting and embedded content.','Заменить текст упражнения и удалить прежнее форматирование и встроенные элементы.')}</label>}
  <div className="mb-dialog-actions">
   <button type="button" disabled={!next} onClick={()=>setPreview(open=>!open)} aria-expanded={preview}>{tr('Preview','Предпросмотр')}</button>
   <button type="button" onClick={onClose}>{tr('Cancel','Отмена')}</button>
   <button type="button" className="primary" disabled={!next} onClick={()=>{if(next)onApply(next);}}>{tr('Apply','Применить')}</button>
  </div>
  {preview&&next&&<section aria-label={tr('Preview','Предпросмотр')} className="mb-inline-bulk-preview">{renderPreview(next)}</section>}
 </dialog>;
}
