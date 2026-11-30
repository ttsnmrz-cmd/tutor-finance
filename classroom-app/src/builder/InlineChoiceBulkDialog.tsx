import {useId,useMemo,useState} from 'react';
import type {Block} from '../planning/model';
import {getLanguage} from '../i18n';
import {materializeInlineChoices,parseInlineChoices,serializeInlineChoices} from './inlineChoiceBulk';
import {appendInlineFormatting,preserveInlineFormatting,replaceInlineFormatting} from './inlineChoiceBulkFormatting';

const syntax='[Option 1 | *Correct option | Option 3]';
const example='We [go | *went | have gone] to the cinema yesterday.';

export function InlineChoiceBulkDialog({block,onApply,onClose,renderPreview}:{block:Block;onApply:(block:Block)=>void;onClose:()=>void;renderPreview:(block:Block)=>React.ReactNode}){
 const hint=useId();
 const [mode,setMode]=useState<'append'|'edit'>('append');
 const [draft,setDraft]=useState('');
 const [preview,setPreview]=useState(false);
 const [copyStatus,setCopyStatus]=useState('');
 const ru=getLanguage()==='ru';
 const tr=(en:string,ruText:string)=>ru?ruText:en;
 const parsed=useMemo(()=>parseInlineChoices(draft),[draft]);
 const materialized=useMemo(()=>parsed.ok&&(mode==='edit'||draft.trim())?materializeInlineChoices(mode==='append'?{...block,content:'',items:[]}:block,parsed.parts):null,[block,parsed,mode,draft]);
 const next=useMemo(()=>materialized?(mode==='append'?appendInlineFormatting(block,materialized):preserveInlineFormatting(block,materialized)):null,[block,materialized,mode]);
 const needsReplacement=mode==='edit'&&!!materialized&&!next;
 function switchMode(value:'append'|'edit'){
  if(value===mode)return;
  if(draft.trim()&&!window.confirm(tr('Discard the current bulk input?','Отменить текущий массовый ввод?')))return;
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
 async function copyExample(){
  try{await navigator.clipboard.writeText(example);setCopyStatus(tr('Copied.','Пример скопирован.'));}
  catch{setCopyStatus(tr('Select the example and copy it manually.','Выделите пример и скопируйте вручную.'));}
 }
 return <section className="mb-inline-bulk" aria-label={tr('Bulk Edit','Массовое редактирование')}>
  <div className="mb-inline-bulk-mode mb-tf-buttons" role="group" aria-label={tr('Bulk edit mode','Режим массового ввода')}><button type="button" aria-pressed={mode==='append'} onClick={()=>switchMode('append')}>{tr('Add text','Добавить текст')}</button><button type="button" aria-pressed={mode==='edit'} onClick={()=>switchMode('edit')}>{tr('Edit entire exercise','Редактировать всё упражнение')}</button></div>
  <p className="mb-help">{mode==='append'?tr('Paste new text. It will be added to the existing exercise.','Вставьте новый текст. Он будет добавлен к существующему упражнению.'):tr('Edit the full exercise text.','Редактируйте полный текст упражнения.')}</p>
  <div id={hint}>
   <p>{tr('Put each choice in brackets, separate options with |, and mark the correct one with *.','Заключайте каждый элемент в квадратные скобки, разделяйте варианты знаком | и отмечайте правильный звёздочкой *.')}</p>
   <p><code>{syntax}</code></p>
   <p><code>{example}</code></p>
   <button type="button" onClick={()=>void copyExample()}>{tr('Copy Example','Копировать пример')}</button> <span role="status">{copyStatus}</span>
  </div>
  <textarea autoFocus rows={8} aria-label={tr('Exercise text','Текст упражнения')} aria-describedby={hint} aria-invalid={!!error} value={draft} onChange={e=>{setDraft(e.target.value);setPreview(false);}}/>
  <p role="status">{tr('Choices found','Распознано элементов')}: {parsed.count}</p>
  {error&&<p role="alert">{error}</p>}
  {needsReplacement&&<p className="mb-help">{tr('This full-text edit cannot preserve the original formatting. You can use Add text instead, or explicitly replace the entire exercise.','При редактировании всего текста не удаётся сохранить исходное форматирование. Можно добавить новый текст или явно заменить всё упражнение.')}</p>}
  <div className="mb-dialog-actions">
   <button type="button" disabled={!next} onClick={()=>setPreview(open=>!open)} aria-expanded={preview}>{tr('Preview','Предпросмотр')}</button>
   <button type="button" onClick={onClose}>{tr('Cancel','Отмена')}</button>
   {needsReplacement&&<button type="button" onClick={replaceEntire}>{tr('Replace entire text','Заменить весь текст')}</button>}
   <button type="button" className="primary" disabled={!next} onClick={()=>{if(next)onApply(next);}}>{tr('Apply','Применить')}</button>
  </div>
  {preview&&next&&<section aria-label={tr('Preview','Предпросмотр')} className="mb-inline-bulk-preview">{renderPreview(next)}</section>}
 </section>;
}
