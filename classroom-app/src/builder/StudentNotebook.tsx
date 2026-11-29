import {useEffect,useReducer,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {RichTextField} from './RichTextField';
import {editableText,sanitizeHtml} from './textFormatting';
import {getLanguage,ui} from '../i18n';
import {createNotebookQueue,type NotebookData} from './notebookQueue';

function plain(html:string){
 const el=document.createElement('div');
 el.innerHTML=sanitizeHtml(html);
 return editableText(el);
}

export function StudentNotebook({client,accessToken,onClose}:{client:SupabaseClient;accessToken:string;onClose:()=>void}){
 const ru=getLanguage()==='ru';
 const tr=(en:string,translated:string)=>ru?translated:en;
 const [search,setSearch]=useState(''),[today,setToday]=useState('');
 const [loading,setLoading]=useState(true),[loadingError,setLoadingError]=useState(false);
 const [notice,setNotice]=useState(''),[closing,setClosing]=useState(false);
 const [editing,setEditing]=useState<string|null>(null);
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
 async function load(){
  setLoading(true);setLoadingError(false);
  try{
   const day=await queue.load();
   if(mounted.current){setToday(day);setEditing(day);}
  }catch{if(mounted.current)setLoadingError(true);}
  finally{if(mounted.current)setLoading(false);}
 }
 useEffect(()=>{
  mounted.current=true;void load();
  const warn=(event:BeforeUnloadEvent)=>{if(queue.hasUnsaved()){event.preventDefault();event.returnValue='';}};
  window.addEventListener('beforeunload',warn);
  return()=>{mounted.current=false;if(timer.current)clearTimeout(timer.current);window.removeEventListener('beforeunload',warn);};
 },[queue]);
 function change(date:string,html:string|null){
  queue.change(date,html===null?null:sanitizeHtml(html));
  if(timer.current)clearTimeout(timer.current);
  timer.current=setTimeout(()=>void queue.flush(),650);
 }
 async function close(){
  if(closingRef.current)return;
  closingRef.current=true;setClosing(true);
  if(timer.current)clearTimeout(timer.current);
  if(!queue.hasUnsaved()||await queue.flush()&&!queue.hasUnsaved()){onClose();return;}
  closingRef.current=false;setClosing(false);
 }
 async function copy(html:string){
  try{
   try{await navigator.clipboard.write([new ClipboardItem({
    'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain(html)],{type:'text/plain'}),
   })]);}catch{await navigator.clipboard.writeText(plain(html));}
   setNotice(tr('Copied.','Скопировано.'));
  }catch{setNotice(tr('Copy unavailable. Select the text to copy it.','Копирование недоступно. Выделите и скопируйте текст вручную.'));}
 }
 const {status,entries,conflict}=queue.snapshot();
 const visible=entries.filter(entry=>entry.content_html!==null);
 const rows=visible.some(entry=>entry.entry_date===today)?visible:[{entry_date:today,content_html:'',revision:0},...visible];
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
  ['hiliteColor','▰','Highlight','Маркер'],['insertUnorderedList','•','Bulleted list','Маркированный список'],
  ['insertOrderedList','1.','Numbered list','Нумерованный список'],
  ['pronounce','🔊','Read selection aloud','Озвучить выделенное'],['insertBritishIpa','[ ]','Insert British IPA','Вставить британскую транскрипцию'],
 ];
 return <section className="mb-builder mb-student-notebook" aria-label={ui('My Notebook')}>
  <header className="mb-notebook-row"><h2>{ui('My Notebook')}</h2><button data-notebook-close type="button" disabled={closing} onClick={()=>void close()}>{ui('Close')}</button></header>
  <div role="status" aria-live="polite">
   {loading?tr('Loading…','Загрузка…'):loadingError?tr('Could not load the notebook.','Не удалось загрузить блокнот.'):labels[status]}
   {loadingError&&<button type="button" onClick={()=>void load()}>{ui('Retry')}</button>}
   {status==='error'&&<button type="button" onClick={()=>void queue.flush()}>{ui('Retry')}</button>}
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
  {notice&&<p role="status">{notice}</p>}
  {!!today&&<div inert={closing||undefined}>
   <input type="search" aria-label={tr('Search text or date','Поиск по тексту или дате')} placeholder={tr('Search text or date','Поиск по тексту или дате')} value={search} onChange={e=>setSearch(e.target.value)}/>
   {!results.length&&<p>{tr('No matching entries.','Записи не найдены.')}</p>}
   {results.map(entry=>{
    const {entry_date:date}=entry,html=entry.content_html||'';
    const open=editing===date;
    return <article key={date}>
     <div className="mb-notebook-row">
      <time dateTime={date}>{date===today?ui('Today')+' · ':''}{dateLabel(date)}</time>
      <button type="button" aria-pressed={open} onClick={()=>setEditing(open?null:date)}>{ui('Edit')}</button>
      {!!html&&<button type="button" onClick={()=>void copy(html)}>{ui('Copy')}</button>}
      {(!!html||entry.revision>0)&&<button type="button" onClick={()=>{if(confirm(tr('Delete this notebook entry?','Удалить эту запись блокнота?'))){change(date,null);setEditing(null);}}}>{tr('Delete','Удалить')}</button>}
     </div>
     {open?<RichTextField label={ui('My Notebook')} hideLabel value={plain(html)} html={html}
      onChange={(_,next)=>{if(html||plain(next).trim())change(date,next);}}
      toolbarRender={format=><div className="mb-notes-format" onMouseDown={e=>e.preventDefault()}>
       {tools.map(([cmd,label,en,translated])=><button key={cmd} type="button" title={tr(en,translated)} aria-label={tr(en,translated)} onClick={()=>format(cmd,cmd==='hiliteColor'?'#F3DFAB':undefined)}>{label}</button>)}
      </div>}/>:<div className="mb-notebook-entry" dangerouslySetInnerHTML={{__html:html}}/>}
    </article>;
   })}
  </div>}
 </section>;
}
