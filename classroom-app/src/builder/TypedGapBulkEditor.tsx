import {formattedBulkBlock,hasExistingRichFormatting,exportBulkMarkup} from './bulkMarkup';
import {useMemo,useState} from 'react';
import type {Block} from '../planning/model';
import {getLanguage} from '../i18n';
import {formatOf} from './textFormatting';
import {preserveInlineFormatting,replaceInlineFormatting} from './inlineChoiceBulkFormatting';
import {parseTypedGaps,serializeTypedGaps,materializeTypedGaps} from './typedGapBulk';
import {ExercisePresentation} from './ExercisePreview';

export function TypedGapBulkEditor({block,onChange,manual}:{block:Block;onChange:(b:Block)=>void;manual:React.ReactNode}){
 const exported=useMemo(()=>exportBulkMarkup(block,'gap'),[block]);
 const plainOriginal=serializeTypedGaps(block);
 const [markup,setMarkup]=useState(false);
 const original=markup&&exported!==null?exported:plainOriginal;
 const [draft,setDraft]=useState(plainOriginal),[bulk,setBulk]=useState(false),[preview,setPreview]=useState(false);
 const ru=getLanguage()==='ru',tr=(en:string,other:string)=>ru?other:en;
 const parsed=useMemo(()=>parseTypedGaps(draft,markup),[draft,markup]);
 const orphanItems=block.items.length>(block.content.match(/_{2,}/g)||[]).length;
 const materialized=useMemo(()=>parsed.ok&&!orphanItems?materializeTypedGaps(block,parsed):null,[block,parsed,orphanItems]);
 const formatted=useMemo(()=>markup&&materialized?formattedBulkBlock(materialized,'gap'):null,[markup,materialized]);
 const next=useMemo(()=>{
  if(!materialized)return null;
  const candidate=markup?(hasExistingRichFormatting(block)&&exported===null?null:formatted):preserveInlineFormatting(block,materialized);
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
 },[block,materialized,markup,formatted,exported]);
 function apply(value:Block){onChange(value);setBulk(false);setPreview(false);}
 function open(){setMarkup(exported!==null);setDraft(exported??plainOriginal);setPreview(false);setBulk(true);}
 function close(){
  if(draft===original&&(!markup||exported!==null)){setBulk(false);return;}
  if(next){apply(next);return;}
   // An invalid draft stays visible; only the explicit Cancel action discards it.
 }
 const errors={unclosed:tr('Close the answer with **.','Закройте ответ двумя звёздочками.'),empty:tr('Enter an answer between ** markers.','Впишите ответ между звёздочками.'),multiline:tr('Keep each marked answer on one line.','Оставьте каждый отмеченный ответ на одной строке.'),'raw-gap':tr('Replace underscores with **answer**.','Замените подчёркивания на **ответ**.')};
 return <div className="mb-typed-gap-author">
  <div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!bulk} onClick={()=>{if(bulk)close();}}>{tr('Manual Input','Ручной ввод')}</button><button type="button" aria-pressed={bulk} onClick={()=>{if(!bulk)open();}}>{tr('Bulk Edit','Массовый ввод')}</button></div>
  {!bulk?manual:<section className="mb-inline-bulk" aria-label={tr('Bulk Edit','Массовое редактирование')}>
   <div><p style={{margin:'0 0 6px'}}>{tr('Mark every missing answer with two asterisks on each side. All other text remains visible to the student.','Выделите каждый правильный ответ двумя звёздочками с обеих сторон. Остальной текст увидит ученик.')}</p><code>{tr('I would prefer an **aisle seat** (seat near the aisle).','I would prefer an **aisle seat** (место у прохода).')}</code></div>
   <label><input type="checkbox" checked={markup} disabled={exported!==null&&draft!==original} onChange={e=>{if(exported!==null)setDraft(e.target.checked?exported:plainOriginal);setMarkup(e.target.checked);setPreview(false);}}/> ProfiProfit Markup</label>
   {markup&&<p className="mb-help">{tr('**answer** makes a gap; [b]text[/b] makes bold text.','**ответ** создаёт пропуск; [b]текст[/b] — жирный текст.')}</p>}
   {markup&&materialized&&!formatted&&<p role="alert">{tr('Formatting conflicts with gap markers. Correct the markup.','Форматирование конфликтует с пропусками. Исправьте разметку.')}</p>}
   <textarea rows={9} autoFocus aria-label={tr('Exercise text','Текст упражнения')} aria-invalid={!parsed.ok} value={draft} onChange={e=>{setDraft(e.target.value);setPreview(false);}}/>
   <p className="mb-help">{tr('Switch to Manual Input to apply changes.','Переключитесь на ручной ввод, чтобы применить изменения.')}</p>
   <p role="status">{tr('Gaps found','Распознано пропусков')}: {parsed.ok?parsed.answers.length:'—'}</p>
   {!parsed.ok&&<p role="alert">{tr('Line','Строка')} {parsed.line}. {errors[parsed.code]}</p>}
   {orphanItems&&<p role="alert">{tr('There are answers without placeholders. Review them in Manual Input before applying a bulk edit.','Есть ответы без пропусков. Проверьте их в ручном режиме перед массовым редактированием.')}</p>}
   {materialized&&!next&&(!markup||formatted)&&<p className="mb-help">{tr('The original formatting cannot be preserved safely. Use Manual Input or explicitly replace the text.','Не удаётся безопасно сохранить форматирование. Используйте ручной ввод или подтвердите замену текста.')}</p>}
   <div className="mb-dialog-actions"><button type="button" disabled={!next} aria-expanded={preview} onClick={()=>setPreview(v=>!v)}>{tr('Preview','Предпросмотр')}</button><button type="button" onClick={()=>{setBulk(false);setPreview(false);}}>{tr('Cancel','Отмена')}</button>{materialized&&!next&&(!markup||formatted)&&<button type="button" onClick={()=>{if(window.confirm(tr('Replace the entire exercise text and its formatting?','Заменить весь текст упражнения и его форматирование?')))apply(markup&&formatted?formatted:replaceInlineFormatting(block,materialized));}}>{tr('Replace entire text','Заменить весь текст')}</button>}</div>
   {preview&&next&&<section aria-label={tr('Preview','Предпросмотр')} className="mb-inline-bulk-preview"><ExercisePresentation key={draft} block={next} teacherHints/></section>}
  </section>}
 </div>;
}
