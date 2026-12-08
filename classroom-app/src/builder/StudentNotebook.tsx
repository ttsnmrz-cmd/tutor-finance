import {useEffect,useReducer,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {RichTextField,ToolIcon} from './RichTextField';
import {editableText,sanitizeHtml} from './textFormatting';
import {useLanguage,t} from '../i18n';
import {createNotebookQueue,NOTEBOOK_SAVE_DELAY,type NotebookData,type NotebookDraft} from './notebookQueue';

function plain(html:string){
 const el=document.createElement('div');
 el.innerHTML=sanitizeHtml(html);
 return editableText(el);
}

export function StudentNotebook({client,accessToken,onClose,initialText}:{client:SupabaseClient;accessToken:string;onClose:()=>void;initialText?:string}){
 const ru=useLanguage()==='ru';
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
 const [queue]=useState(()=>{
  let recoveryKey:string|undefined;
  const recovery={
   async read():Promise<NotebookDraft[]>{
    try{
     // Never use the bearer token itself as a browser storage key.
     const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(accessToken));
     recoveryKey='pp-notebook-draft:'+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
     const drafts:unknown=JSON.parse(sessionStorage.getItem(recoveryKey)||'[]');
     if(!Array.isArray(drafts))return [];
     const html=(x:unknown)=>x===null||typeof x==='string';
     return drafts.filter(d=>d?.base&&typeof d.base.entry_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d.base.entry_date)&&Number.isSafeInteger(d.base.revision)&&d.base.revision>=0&&html(d.base.content_html)&&html(d.html)).map(d=>({base:{...d.base,content_html:d.base.content_html===null?null:sanitizeHtml(d.base.content_html)},html:d.html===null?null:sanitizeHtml(d.html)}));
    }catch{return [];}
   },
   write(drafts:NotebookDraft[]){if(!recoveryKey)return;if(drafts.length)sessionStorage.setItem(recoveryKey,JSON.stringify(drafts));else sessionStorage.removeItem(recoveryKey);}
  };
  return createNotebookQueue({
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
 },render,recovery);
 });
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const mounted=useRef(false);
 const closingRef=useRef(false);
 const pendingSelection=useRef(typeof initialText==='string'?initialText.trim().slice(0,300):'');
 async function load(){
  setLoading(true);setLoadingError(false);
  try{
   const day=await queue.load();
   if(mounted.current){setToday(day);setEditing(null);
    if(queue.hasUnsaved()&&queue.snapshot().status!=='conflict')scheduleSave();
    if(pendingSelection.current){const paragraph=document.createElement('div');paragraph.textContent=pendingSelection.current;const previous=queue.snapshot().entries.find(entry=>entry.entry_date===day)?.content_html||'';change(day,previous+paragraph.outerHTML);void queue.flush();pendingSelection.current='';setEditing(day);setSearch('');}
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
 function scheduleSave(){if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>{timer.current=null;if(queue.hasUnsaved())void queue.flush();},NOTEBOOK_SAVE_DELAY);}
 function flushNow(){if(timer.current)clearTimeout(timer.current);timer.current=null;if(queue.hasUnsaved())void queue.flush();}
 function change(date:string,html:string|null){
  queue.change(date,html===null?null:sanitizeHtml(html));
  if(queue.hasUnsaved())scheduleSave();
 }
 async function close(){
  if(closingRef.current)return;
  if(pendingSelection.current&&!confirm(t('notebook.closeSelection')))return;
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
  }catch{setNotice(t('notebook.copyUnavailable'));}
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
  saved:t('common.saved'),unsaved:t('common.unsavedChanges'),
  saving:t('payments.saving'),error:t('notebook.saveFailed'),
  conflict:t('notebook.conflict'),
 };
 const tools=[
  ['bold','B','Bold','Полужирный'],['italic','I','Italic','Курсив'],['underline','U','Underline','Подчёркивание'],
  ['hiliteColor','highlight','Highlight','Маркер'],['insertUnorderedList','bullets','Bulleted list','Маркированный список'],
  ['insertOrderedList','numbers','Numbered list','Нумерованный список'],
  ['pronounce','speak','Read selection aloud','Озвучить выделенное'],['insertBritishIpa','ipa','Insert British IPA','Вставить британскую транскрипцию'],
 ];
 return <section className="mb-builder mb-student-notebook" aria-label={t('portal.notebook')}>
  <header className="mb-notebook-row mb-notebook-header"><h2><ToolIcon name="notebook"/>{t('portal.notebook')}</h2>
   <button type="button" aria-expanded={searchOpen} title={t('common.search')} aria-label={t('common.search')} onClick={()=>{if(searchOpen)setSearch('');setSearchOpen(!searchOpen);}}><ToolIcon name="search"/></button>
   <button data-notebook-close type="button" disabled={closing} title={t('guide.closeLabel')} aria-label={t('guide.closeLabel')} onClick={()=>void close()}><ToolIcon name="close"/></button>
  </header>
  <div role="status" aria-live="polite" className={!loading&&!loadingError&&status!=='error'&&status!=='conflict'?'mb-notebook-sr':undefined}>
   {loading?t('common.loading'):loadingError?t('notebook.loadFailed'):labels[status]}
   {loadingError&&<button type="button" onClick={()=>void load()}>{t('common.retry')}</button>}
   {status==='error'&&<button type="button" onClick={()=>void queue.flush()}>{t('common.retry')}</button>}
  </div>
  {conflict&&<div role="alert" className="mb-notebook-conflict">
   <strong>{dateLabel(conflict.date)}</strong>
   <p>{t('notebook.keepBothHint')}</p>
   <details><summary>{t('notebook.viewSaved')}</summary>
    <div className="mb-notebook-entry">{conflict.remote.content_html===null?t('notebook.entryDeleted'):plain(conflict.remote.content_html)}</div>
   </details>
   <div className="mb-notebook-row">
    <button type="button" onClick={()=>{if(confirm(t('notebook.replaceConfirm'))){queue.resolve(true);void queue.flush();}}}>{t('notebook.saveMine')}</button>
    <button type="button" onClick={()=>{if(confirm(t('notebook.discardConfirm'))){queue.resolve(false);void queue.flush();}}}>{t('notebook.useSaved')}</button>
   </div>
  </div>}
  {loadingError&&pendingSelection.current&&<p>{pendingSelection.current}</p>}
  {notice&&<p role="status">{notice}</p>}
  {!!today&&<div inert={closing||undefined}>
   {searchOpen&&<div className="mb-notebook-row mb-notebook-search"><input ref={searchRef} type="search" aria-label={t('notebook.searchHint')} placeholder={t('notebook.searchHint')} value={search} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();event.preventDefault();setSearch('');setSearchOpen(false);}}} onChange={event=>setSearch(event.target.value)}/>
    {!!search&&<button type="button" title={t('common.clearSearch')} aria-label={t('common.clearSearch')} onClick={()=>{setSearch('');searchRef.current?.focus();}}><ToolIcon name="close"/></button>}
   </div>}
   {!results.length&&<p>{query?t('notebook.noMatching'):t('notebook.empty')}</p>}
   {results.map(entry=>{
    const {entry_date:date}=entry,html=entry.content_html||'';
    const open=editing===date;
    return <article key={date} ref={open?activeEntry:undefined}>
     <div className="mb-notebook-row">
      <time dateTime={date}>{date===today?t('calendar.today')+' · ':''}{dateLabel(date)}</time>
      <button type="button" aria-pressed={open} title={open?t('common.done'):t('common.edit')} aria-label={open?t('common.done'):t('common.edit')} onClick={()=>{if(editing)flushNow();setEditing(open?null:date);}}><ToolIcon name={open?'check':'edit'}/></button>
      {!!html&&<button type="button" title={copiedDate===date?t('common.copied'):t('common.copy')} aria-label={copiedDate===date?t('common.copied'):t('common.copy')} onClick={()=>void copy(html,date)}><ToolIcon name={copiedDate===date?'check':'copy'}/></button>}
      {(!!html||entry.revision>0)&&<button type="button" title={t('common.delete')} aria-label={t('common.delete')} onClick={()=>{if(confirm(t('notebook.deleteConfirm'))){change(date,null);flushNow();setEditing(null);}}} ><ToolIcon name="delete"/></button>}
     </div>
     {open?<RichTextField label={t('portal.notebook')} hideLabel value={plain(html)} html={html}
      onChange={(_,next)=>{if(html||plain(next).trim())change(date,next);}}
      toolbarRender={format=><div className="mb-format-toolbar mb-notebook-tools" onMouseDown={e=>e.preventDefault()}>
       {tools.map(([cmd,label,en,translated])=><button key={cmd} type="button" title={tr(en,translated)} aria-label={tr(en,translated)} onClick={()=>format(cmd,cmd==='hiliteColor'?'#F3DFAB':undefined)}>{label.length===1||label==='U'?label:<ToolIcon name={label}/>}</button>)}
      </div>}/>:<div className="mb-notebook-entry mb-notebook-summary">{plain(html)}</div>}
    </article>;
   })}
   <button type="button" className="primary mb-notebook-new" disabled={editing===today||loading||loadingError} onClick={()=>{if(editing)flushNow();setSearch('');setEditing(today);}}>{visible.some(entry=>entry.entry_date===today)?t('notebook.todayEntry'):t('notebook.newEntry')}</button>
  </div>}
 </section>;
}
