import {useEffect,useReducer,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {RichTextField,ToolIcon} from './RichTextField';
import {editableText,sanitizeHtml} from './textFormatting';
import {getLanguage} from '../i18n';
import {createNotebookQueue,type NotebookData} from './notebookQueue';

function plain(html:string){
 const el=document.createElement('div');
 el.innerHTML=sanitizeHtml(html);
 return editableText(el);
}

export function StudentNotebook({client,accessToken,onClose,initialText}:{client:SupabaseClient;accessToken:string;onClose:()=>void;initialText?:string}){
 const ru=getLanguage()==='ru';
 const tr=(en:string,translated:string)=>ru?translated:en;
 const [searchOpen,setSearchOpen]=useState(false);
 const searchRef=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(searchOpen)searchRef.current?.focus();},[searchOpen]);
 const [search,setSearch]=useState(''),[today,setToday]=useState('');
 const [loading,setLoading]=useState(true),[loadingError,setLoadingError]=useState(false);
 const [copiedDate,setCopiedDate]=useState('');
 const copyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [notice,setNotice]=useState(''),[closing,setClosing]=useState(false);
 const [editing,setEditing]=useState<string|null>(null);
 const activeEntry=useRef<HTMLElement>(null);
 useEffect(()=>{if(editing)activeEntry.current?.scrollIntoView({block:'nearest'});},[editing]);
 const [,render]=useReducer(value=>value+1,0);
 const [queue]=useState(()=>createNotebookQueue({
  async read(){
   const {data,error}=await client.rpc('get_secure_student_notebook',{p_access_token:accessToken});
   if(error)throw error;
   const value=data as NotebookData;
   if(typeof value?.today!=='string'||!Array.isArray(value.entries))throw Error('Invalid notebook response');
   return {...value,entries:value.entries.map(entry=>({...entry,content_html:entry.content_html===null?null:sanitizeHtml(entry.content_html)}))};
  },
  async write(entry){
   const {data,error}=await client.rpc('save_secure_student_notebook_entry',{
    p_access_token:accessToken,p_entry_date:entry.entry_date,
    p_content_html:entry.content_html,p_expected_revision:entry.revision,
   });
   if(error)throw error;
   const revision=Number(data);
   if(!Number.isSafeInteger(revision)||revision<=0)throw Error('Invalid notebook revision');
   return revision;
  },
 },render));
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const mounted=useRef(false);
 const closingRef=useRef(false);
 const pendingSelection=useRef(typeof initialText==='string'?initialText.trim().slice(0,300):'');
 async function load(){
  setLoading(true);setLoadingError(false);
  try{
   const day=await queue.load();
   if(mounted.current){setToday(day);setEditing(null);
    if(pendingSelection.current){const paragraph=document.createElement('div');paragraph.textContent=pendingSelection.current;const previous=queue.snapshot().entries.find(entry=>entry.entry_date===day)?.content_html||'';change(day,previous+paragraph.outerHTML);pendingSelection.current='';setEditing(day);setSearch('');}
   }
  }catch{if(mounted.current)setLoadingError(true);}
  finally{if(mounted.current)setLoading(false);}
 }
 useEffect(()=>{
  mounted.current=true;void load();
  const warn=(event:BeforeUnloadEvent)=>{if(queue.hasUnsaved()||pendingSelection.current){event.preventDefault();event.returnValue='';}};
  window.addEventListener('beforeunload',warn);
  return()=>{mounted.current=false;if(timer.current)clearTimeout(timer.current);if(copyTimer.current)clearTimeout(copyTimer.current);window.removeEventListener('beforeunload',warn);};
 },[queue]);
 function change(date:string,html:string|null){
  queue.change(date,html===null?null:sanitizeHtml(html));
  if(timer.current)clearTimeout(timer.current);
  timer.current=setTimeout(()=>void queue.flush(),650);
 }
 async function close(){
  if(closingRef.current)return;
  if(pendingSelection.current&&!confirm(tr('Close without adding the selected text?','Закрыть, не добавив выделенный текст?')))return;
  closingRef.current=true;setClosing(true);
  if(timer.current)clearTimeout(timer.current);
  if(!queue.hasUnsaved()||await queue.flush()&&!queue.hasUnsaved()){onClose();return;}
  closingRef.current=false;setClosing(false);
 }
 async function copy(html:string,date:string){
  try{
   try{await navigator.clipboard.write([new ClipboardItem({
    'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain(html)],{type:'text/plain'}),
   })]);}catch{await navigator.clipboard.writeText(plain(html));}
   setNotice('');setCopiedDate(date);
   if(copyTimer.current)clearTimeout(copyTimer.current);
   copyTimer.current=setTimeout(()=>setCopiedDate(''),1500);
  }catch{setNotice(tr('Copy unavailable. Select the text to copy it.','Копирование недоступно. Выделите и скопируйте текст вручную.'));}
 }
 const {status,entries,conflict}=queue.snapshot();
 const visible=entries.filter(entry=>entry.content_html!==null);
 const rows=editing===today&&!visible.some(entry=>entry.entry_date===today)?[{entry_date:today,content_html:'',revision:0},...visible]:visible;
 const query=search.trim().toLocaleLowerCase();
 const dateLabel=(date:string)=>new Intl.DateTimeFormat(ru?'ru-RU':'en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
 const results=today?rows.filter(entry=>entry.entry_date===editing||!query||
  plain(entry.content_html||'').toLocaleLowerCase().includes(query)||
  entry.entry_date.includes(query)||dateLabel(entry.entry_date).toLocaleLowerCase().includes(query)):[];
 const labels={
  saved:tr('Saved','Сохранено'),unsaved:tr('Unsaved changes','Есть несохранённые изменения'),
  saving:tr('Saving…','Сохранение…'),error:tr('Could not save. Your changes are still here.','Не удалось сохранить. Ваши изменения сохранены в открытом блокноте.'),
  conflict:tr('This entry changed on another device.','Эта запись изменилась на другом устройстве.'),
 };
 const tools=[
  ['bold','B','Bold','Полужирный'],['italic','I','Italic','Курсив'],['underline','U','Underline','Подчёркивание'],
  ['hiliteColor','highlight','Highlight','Маркер'],['insertUnorderedList','bullets','Bulleted list','Маркированный список'],
  ['insertOrderedList','numbers','Numbered list','Нумерованный список'],
  ['pronounce','speak','Read selection aloud','Озвучить выделенное'],['insertBritishIpa','ipa','Insert British IPA','Вставить британскую транскрипцию'],
 ];
 return <section className="mb-builder mb-student-notebook" aria-label={tr('My Notebook','Мой блокнот')}>
  <header className="mb-notebook-row mb-notebook-header"><h2><ToolIcon name="notebook"/>{tr('My Notebook','Мой блокнот')}</h2>
   <button type="button" aria-expanded={searchOpen} title={tr('Search','Поиск')} aria-label={tr('Search','Поиск')} onClick={()=>{if(searchOpen)setSearch('');setSearchOpen(!searchOpen);}}><ToolIcon name="search"/></button>
   <button data-notebook-close type="button" disabled={closing} title={tr('Close','Закрыть')} aria-label={tr('Close','Закрыть')} onClick={()=>void close()}><ToolIcon name="close"/></button>
  </header>
  <div role="status" aria-live="polite" className={!loading&&!loadingError&&status!=='error'&&status!=='conflict'?'mb-notebook-sr':undefined}>
   {loading?tr('Loading…','Загрузка…'):loadingError?tr('Could not load the notebook.','Не удалось загрузить блокнот.'):labels[status]}
   {loadingError&&<button type="button" onClick={()=>void load()}>{tr('Retry','Повторить')}</button>}
   {status==='error'&&<button type="button" onClick={()=>void queue.flush()}>{tr('Retry','Повторить')}</button>}
  </div>
  {conflict&&<div role="alert" className="mb-notebook-conflict">
   <strong>{dateLabel(conflict.date)}</strong>
   <p>{tr('Your changes are still here. Copy them before using the saved version if you want to keep both.','Ваши изменения здесь. Скопируйте их перед загрузкой сохранённой версии, если хотите оставить оба варианта.')}</p>
   <details><summary>{tr('View saved version','Посмотреть сохранённую версию')}</summary>
    <div className="mb-notebook-entry">{conflict.remote.content_html===null?tr('The saved entry was deleted.','Сохранённая запись удалена.'):plain(conflict.remote.content_html)}</div>
   </details>
   <div className="mb-notebook-row">
    <button type="button" onClick={()=>{if(confirm(tr('Replace the saved entry with your changes?','Заменить сохранённую запись вашими изменениями?'))){queue.resolve(true);void queue.flush();}}}>{tr('Save my changes','Сохранить мои изменения')}</button>
    <button type="button" onClick={()=>{if(confirm(tr('Use the saved version and discard your changes to this entry?','Загрузить сохранённую версию и отменить ваши изменения в этой записи?'))){queue.resolve(false);void queue.flush();}}}>{tr('Use saved version','Загрузить сохранённую версию')}</button>
   </div>
  </div>}
  {loadingError&&pendingSelection.current&&<p>{pendingSelection.current}</p>}
  {notice&&<p role="status">{notice}</p>}
  {!!today&&<div inert={closing||undefined}>
   {searchOpen&&<div className="mb-notebook-row mb-notebook-search"><input ref={searchRef} type="search" aria-label={tr('Search text or date','Поиск по тексту или дате')} placeholder={tr('Search text or date','Поиск по тексту или дате')} value={search} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();event.preventDefault();setSearch('');setSearchOpen(false);}}} onChange={event=>setSearch(event.target.value)}/>
    {!!search&&<button type="button" title={tr('Clear search','Очистить поиск')} aria-label={tr('Clear search','Очистить поиск')} onClick={()=>{setSearch('');searchRef.current?.focus();}}><ToolIcon name="close"/></button>}
   </div>}
   {!results.length&&<p>{query?tr('No matching entries.','Записи не найдены.'):tr('No entries yet.','Пока нет записей.')}</p>}
   {results.map(entry=>{
    const {entry_date:date}=entry,html=entry.content_html||'';
    const open=editing===date;
    return <article key={date} ref={open?activeEntry:undefined}>
     <div className="mb-notebook-row">
      <time dateTime={date}>{date===today?tr('Today','Сегодня')+' · ':''}{dateLabel(date)}</time>
      <button type="button" aria-pressed={open} title={open?tr('Done','Готово'):tr('Edit','Редактировать')} aria-label={open?tr('Done','Готово'):tr('Edit','Редактировать')} onClick={()=>setEditing(open?null:date)}><ToolIcon name={open?'check':'edit'}/></button>
      {!!html&&<button type="button" title={copiedDate===date?tr('Copied','Скопировано'):tr('Copy','Копировать')} aria-label={copiedDate===date?tr('Copied','Скопировано'):tr('Copy','Копировать')} onClick={()=>void copy(html,date)}><ToolIcon name={copiedDate===date?'check':'copy'}/></button>}
      {(!!html||entry.revision>0)&&<button type="button" title={tr('Delete','Удалить')} aria-label={tr('Delete','Удалить')} onClick={()=>{if(confirm(tr('Delete this notebook entry?','Удалить эту запись блокнота?'))){change(date,null);setEditing(null);}}} ><ToolIcon name="delete"/></button>}
     </div>
     {open?<RichTextField label={tr('My Notebook','Мой блокнот')} hideLabel value={plain(html)} html={html}
      onChange={(_,next)=>{if(html||plain(next).trim())change(date,next);}}
      toolbarRender={format=><div className="mb-format-toolbar mb-notebook-tools" onMouseDown={e=>e.preventDefault()}>
       {tools.map(([cmd,label,en,translated])=><button key={cmd} type="button" title={tr(en,translated)} aria-label={tr(en,translated)} onClick={()=>format(cmd,cmd==='hiliteColor'?'#F3DFAB':undefined)}>{label.length===1||label==='U'?label:<ToolIcon name={label}/>}</button>)}
      </div>}/>:<div className="mb-notebook-entry mb-notebook-summary">{plain(html)}</div>}
    </article>;
   })}
   <button type="button" className="primary mb-notebook-new" disabled={editing===today||loading||loadingError} onClick={()=>{setSearch('');setEditing(today);}}>{visible.some(entry=>entry.entry_date===today)?tr('+ Today’s entry','+ Запись за сегодня'):tr('+ New entry','+ Новая запись')}</button>
  </div>}
 </section>;
}
