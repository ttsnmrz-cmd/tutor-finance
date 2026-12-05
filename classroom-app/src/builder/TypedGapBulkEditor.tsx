import {useMemo,useState} from 'react';
import type {Block} from '../planning/model';
import {getLanguage} from '../i18n';
import {formatOf} from './textFormatting';
import {preserveInlineFormatting,replaceInlineFormatting} from './inlineChoiceBulkFormatting';
import {formattedBulkBlock,hasExistingRichFormatting} from './bulkMarkdown';
import {parseTypedGaps,serializeTypedGaps,materializeTypedGaps} from './typedGapBulk';
import {ExercisePresentation} from './ExercisePreview';

export function TypedGapBulkEditor({block,onChange,manual}:{block:Block;onChange:(b:Block)=>void;manual:React.ReactNode}){
 const original=serializeTypedGaps(block);
 const [draft,setDraft]=useState(original),[bulk,setBulk]=useState(false),[preview,setPreview]=useState(false),[markdown,setMarkdown]=useState(false);
 const ru=getLanguage()==='ru',tr=(en:string,other:string)=>ru?other:en;
 const parsed=useMemo(()=>parseTypedGaps(draft,markdown),[draft,markdown]);
 const orphanItems=block.items.length>(block.content.match(/_{2,}/g)||[]).length;
 const materialized=useMemo(()=>parsed.ok&&!orphanItems?materializeTypedGaps(block,parsed):null,[block,parsed,orphanItems]);
 const formatted=useMemo(()=>markdown&&materialized?formattedBulkBlock(materialized,'gap'):null,[markdown,materialized]);
 const formattingInvalid=markdown&&!!materialized&&!formatted;
 const next=useMemo(()=>{
  if(!materialized)return null;
  const candidate=markdown?(hasExistingRichFormatting(block)?null:formatted):preserveInlineFormatting(block,materialized);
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
 },[block,materialized,markdown,formatted]);
 function apply(value:Block){onChange(value);setBulk(false);setPreview(false);}
 function open(){setDraft(original);setMarkdown(false);setPreview(false);setBulk(true);}
 function close(){
  if(draft===original){setBulk(false);return;}
  if(next){apply(next);return;}
   // An invalid draft stays visible; only the explicit Cancel action discards it.
 }
 const errors={ambiguous:tr('Use exactly ** for answers and [b]text[/b] for bold text.','Используйте ровно ** для ответов и [b]текст[/b] для жирного текста.'),unclosed:tr('Close the answer with **.','Закройте ответ двумя звёздочками.'),empty:tr('Enter an answer between ** markers.','Впишите ответ между звёздочками.'),multiline:tr('Keep each marked answer on one line.','Оставьте каждый отмеченный ответ на одной строке.'),'raw-gap':tr('Replace underscores with **answer**.','Замените подчёркивания на **ответ**.')};
 return <div className="mb-typed-gap-author">
  <div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!bulk} onClick={()=>{if(bulk)close();}}>{tr('Manual Input','Ручной ввод')}</button><button type="button" aria-pressed={bulk} onClick={()=>{if(!bulk)open();}}>{tr('Bulk Edit','Массовый ввод')}</button></div>
  {!bulk?manual:<section className="mb-inline-bulk" aria-label={tr('Bulk Edit','Массовое редактирование')}>
   <div><p style={{margin:'0 0 6px'}}>{tr('Mark every missing answer with two asterisks on each side. All other text remains visible to the student.','Выделите каждый правильный ответ двумя звёздочками с обеих сторон. Остальной текст увидит ученик.')}</p><code>{tr('I would prefer an **aisle seat** (seat near the aisle).','I would prefer an **aisle seat** (место у прохода).')}</code></div>
   <label><input type="checkbox" checked={markdown} onChange={e=>{setMarkdown(e.target.checked);setPreview(false);}}/> Markdown</label>
   {markdown&&<p className="mb-help">{tr('**answer** creates a gap; [b]text[/b] makes surrounding text bold.','**ответ** создаёт пропуск; [b]текст[/b] — жирный текст вне пропусков.')}</p>}
   <textarea rows={9} autoFocus aria-label={tr('Exercise text','Текст упражнения')} aria-invalid={!parsed.ok||formattingInvalid} value={draft} onChange={e=>{setDraft(e.target.value);setPreview(false);}}/>
   <p className="mb-help">{tr('Switch to Manual Input to apply changes.','Переключитесь на ручной ввод, чтобы применить изменения.')}</p>
   <p role="status">{tr('Gaps found','Распознано пропусков')}: {parsed.ok?parsed.answers.length:'—'}</p>
   {!parsed.ok&&<p role="alert">{tr('Line','Строка')} {parsed.line}. {errors[parsed.code]}</p>}
   {orphanItems&&<p role="alert">{tr('There are answers without placeholders. Review them in Manual Input before applying a bulk edit.','Есть ответы без пропусков. Проверьте их в ручном режиме перед массовым редактированием.')}</p>}
   {formattingInvalid&&<p role="alert">{tr('Formatting must not hide, split or add answer fields. Check your markers.','Форматирование не должно скрывать, разделять или добавлять поля ответа. Проверьте маркеры.')}</p>}
   {materialized&&!next&&!formattingInvalid&&<p className="mb-help">{tr('The original formatting cannot be preserved safely. Use Manual Input or explicitly replace the text.','Не удаётся безопасно сохранить форматирование. Используйте ручной ввод или подтвердите замену текста.')}</p>}
   <div className="mb-dialog-actions"><button type="button" disabled={!next} aria-expanded={preview} onClick={()=>setPreview(v=>!v)}>{tr('Preview','Предпросмотр')}</button><button type="button" onClick={()=>{setBulk(false);setPreview(false);}}>{tr('Cancel','Отмена')}</button>{materialized&&!next&&!formattingInvalid&&<button type="button" onClick={()=>{if(window.confirm(tr('Replace the entire exercise text and its formatting?','Заменить весь текст упражнения и его форматирование?')))apply(markdown&&formatted?formatted:replaceInlineFormatting(block,materialized));}}>{tr('Replace entire text','Заменить весь текст')}</button>}</div>
   {preview&&next&&<section aria-label={tr('Preview','Предпросмотр')} className="mb-inline-bulk-preview"><ExercisePresentation key={draft} block={next} teacherHints/></section>}
  </section>}
 </div>;
}
