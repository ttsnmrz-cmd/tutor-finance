import {confirmAction} from '../ui/appDialog';
import {pronounceBritish} from './pronounceBritish';
import {formatIpa,lookupIpa} from './lookupIpa';
import {supabase} from '../supabase';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ui} from '../i18n';
import {mountPointer} from '../blocks/pointer-engine.js';
import {compactAnnotationTools} from '../blocks/compactAnnotationTools';
import {RichTextField} from './RichTextField';
import {sanitizeHtml} from './textFormatting';
import {SelectionPopup} from './SelectionPopup';
import {appendNotebookSelection} from './notebookQuickSave';
import {createDurableProgressJournal} from './durableProgressJournal';
import {createLiveNotesSync,type LiveNote} from './liveNotesSync';

type NotebookBridge=Window&{ppOpenStudentNotebook?:(text?:string)=>boolean;ppOpenStudentVocabulary?:()=>boolean;ppAddStudentVocabulary?:(text:string)=>Promise<boolean>};
function notebookAvailable(){return new URLSearchParams(location.search).has('token')&&typeof (window as NotebookBridge).ppOpenStudentNotebook==='function';}
function openNotebook(){return (window as NotebookBridge).ppOpenStudentNotebook?.()===true;}
type QuickState={status:'idle'|'saving'|'saved'|'error';text?:string};
const idleQuick:QuickState={status:'idle'};
const quickStates=new Map<string,QuickState>();
const quickTimers=new Map<string,ReturnType<typeof setTimeout>>();
const quickToken=()=>new URLSearchParams(location.search).get('token')||'';
function updateQuick(token:string,state:QuickState){quickStates.set(token,state);window.dispatchEvent(new Event('classroom:notebook-quick-state'));}
function useQuickNotebookState(){
 const token=quickToken();
 const [state,setState]=useState(()=>quickStates.get(token)||idleQuick);
 useEffect(()=>{const update=()=>setState(quickStates.get(token)||idleQuick);window.addEventListener('classroom:notebook-quick-state',update);update();return()=>window.removeEventListener('classroom:notebook-quick-state',update);},[token]);
 return state;
}
export function quickAddToNotebook(text:string){
 const token=quickToken(),state=quickStates.get(token);
 if(!token||state?.status==='saving'||state?.status==='error'||document.getElementById('pp-notebook-dialog'))return false;
 clearTimeout(quickTimers.get(token));
 updateQuick(token,{status:'saving'});
 const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
 window.addEventListener('beforeunload',warn);
 void appendNotebookSelection(supabase,token,text).then(()=>{
  updateQuick(token,{status:'saved'});
  quickTimers.set(token,setTimeout(()=>{if(quickStates.get(token)?.status==='saved')updateQuick(token,idleQuick);quickTimers.delete(token);},2000));
 },()=>updateQuick(token,{status:'error',text})).finally(()=>window.removeEventListener('beforeunload',warn));
 return true;
}
export function QuickNotebookButton(){
 const state=useQuickNotebookState(),ru=document.documentElement.lang==='ru',status=state.status;
 const error=status==='error'?(ru?'Не удалось подтвердить сохранение. Проверьте блокнот.':'Could not confirm saving. Check your notebook.'):'';
 return <><button type="button" className="mb-preview-notebook-button" data-quick-save={status} disabled={status==='saving'} onClick={()=>openNotebook()} title={error||undefined}><NotebookIcon/> {ru?'Мой блокнот':'My Notebook'}</button>
 <span className={status==='error'?'mb-notebook-quick-error':'mb-notebook-sr'} role="status">{status==='saved'?(ru?'Добавлено в блокнот':'Added to My Notebook'):status==='saving'?(ru?'Сохранение…':'Saving…'):status==='error'?<>{error} <span className="mb-notebook-quick-unsaved">{state.text}</span> <button type="button" onClick={()=>{void navigator.clipboard.writeText(state.text||'').catch(()=>{});}}>{ru?'Копировать':'Copy'}</button> <button type="button" onClick={async()=>{if(await confirmAction(ru?'Закрыть сообщение? Проверьте, сохранён ли текст.':'Dismiss? Check that the text was saved.'))updateQuick(quickToken(),idleQuick);}}>{ru?'Закрыть':'Dismiss'}</button></>:null}</span></>;
}
function NotebookIcon(){return <svg className="mb-notebook-icon pp-lesson-notes-icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="3" width="15" height="18" rx="2"/><path d="M9 3v18M3 7h4M3 12h4M3 17h4M12 8h5M12 12h5M12 16h3"/></svg>;}
function VocabularyIcon(){return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/></svg>;}
export function StudentVocabularyButton({showLabel=false}:{showLabel?:boolean}={}){const label=document.documentElement.lang==='ru'?'Мой словарь':'My Vocabulary';return <button type="button" className="mb-preview-vocabulary-button" title={label} aria-label={label} onClick={()=>{(window as NotebookBridge).ppOpenStudentVocabulary?.();}}><VocabularyIcon/>{showLabel&&<span>{label}</span>}</button>;}
export function PreviewSelectionActions({studentMode=false}:{studentMode?:boolean}){
 const [selection,setSelection]=useState<{range:Range;text:string}|null>(null);
 const quickState=useQuickNotebookState();
 useEffect(()=>{let frame=0;const update=()=>{const s=getSelection();if(!s?.rangeCount||s.isCollapsed){setSelection(null);return;}const range=s.getRangeAt(0);const root=(range.commonAncestorContainer instanceof Element?range.commonAncestorContainer:range.commonAncestorContainer.parentElement)?.closest('.mb-student-body,#activity,.mb-student-card');const text=s.toString().replace(/\s+/g,' ').trim();if(!root||!text||text.length>300){setSelection(null);return;}setSelection(old=>old&&old.text===text&&old.range.compareBoundaryPoints(Range.START_TO_START,range)===0&&old.range.compareBoundaryPoints(Range.END_TO_END,range)===0?old:{range:range.cloneRange(),text});};const schedule=(event:Event)=>{if(event.target instanceof Element&&event.target.closest('.mb-selection-popup'))return;cancelAnimationFrame(frame);frame=0;if(event.type==='selectionchange'){update();return;}frame=requestAnimationFrame(update);};const events=['mouseup','touchend','keyup','selectionchange','pointerup'];events.forEach(event=>document.addEventListener(event,schedule,true));return()=>{cancelAnimationFrame(frame);events.forEach(event=>document.removeEventListener(event,schedule,true));};},[studentMode]);
 if(!selection)return null;
 const selectedWord=()=>selection.text.replace(/\s*\[[^\]]*\]\s*/g,' ').trim().split(/\s+/)[0]?.replace(/^[^\p{L}'’-]+|[^\p{L}'’-]+$/gu,'')||selection.text;
 const speak=()=>{const word=studentMode?selection.text:selectedWord();pronounceBritish(word);};
 const notes=async()=>{let text=selection.text;const existing=text.match(/(?:\/\s*\[|\[|\/)([^\n\[\]/]+)(?:\]\s*\/|\]|\/)/);if(existing){text=text.replace(existing[0],formatIpa(existing[1]));}else{const word=selectedWord();if(word){const ipa=await lookupIpa(word);if(ipa)text=word+' '+ipa;}}window.dispatchEvent(new CustomEvent('classroom:append-live-note',{detail:{text}}));setSelection(null);};
 return <SelectionPopup anchor={selection.range} onDismiss={()=>setSelection(null)}><div className={"mb-preview-selection-actions"+(studentMode?" mb-student-selection-actions":"")}><button type="button" aria-label={ui('Pronounce')} title={ui('Pronounce')} onClick={speak}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg></button>{studentMode&&notebookAvailable()&&typeof (window as NotebookBridge).ppAddStudentVocabulary==='function'&&<button type="button" className="mb-add-to-vocabulary" aria-label={document.documentElement.lang==='ru'?'В словарь':'Add to vocabulary'} title={document.documentElement.lang==='ru'?'В словарь':'Add to vocabulary'} onClick={()=>{const text=selection.text;getSelection()?.removeAllRanges();setSelection(null);void (window as NotebookBridge).ppAddStudentVocabulary?.(text);}}><VocabularyIcon/></button>}{studentMode&&notebookAvailable()&&<button type="button" className="mb-add-to-notebook" aria-label={document.documentElement.lang==='ru'?'Добавить в блокнот':'Add to My Notebook'} title={document.documentElement.lang==='ru'?'Добавить в блокнот':'Add to My Notebook'} disabled={quickState.status==='saving'||quickState.status==='error'} onClick={()=>{if(quickAddToNotebook(selection.text)){getSelection()?.removeAllRanges();setSelection(null);}}}><NotebookIcon/></button>}{!studentMode&&<button type="button" className="mb-add-to-live-notes" aria-label={ui('Send to Live Notes')} title={ui('Send to Live Notes')} onClick={notes}><NotebookIcon/><span>→ Notes</span></button>}</div></SelectionPopup>;
}

/** Adapter around the existing Pointer engine and LiveWorkspace manual timer algorithm. */
export function PreviewControls({activeId,scopeKey,onNotes,studentMode=false,liveSessionId,followEnabled=false,studentAway=false,studentPositionKnown=true,onToggleFollow,onBringHere,onFillers,fillersOpen=false,onBuilder,durationMinutes=60,autoStartAllowed=true}:{autoStartAllowed?:boolean;durationMinutes?:number;onBuilder?:()=>void;activeId:string;scopeKey:string;onNotes:()=>void;studentMode?:boolean;liveSessionId?:string;followEnabled?:boolean;studentAway?:boolean;studentPositionKnown?:boolean;onToggleFollow?:()=>void;onBringHere?:()=>void;onFillers?:()=>void;fillersOpen?:boolean}){
 const engine=useRef<(ReturnType<typeof mountPointer>&{destroy:()=>void})|null>(null),activity=useRef(activeId),drawings=useRef(new Map<string,unknown[]>());
 const timer=useRef({seconds:0,started:0}),[elapsed,setElapsed]=useState(0),[running,setRunning]=useState(false);
 const timerKey=liveSessionId?'pp-live-lesson-timer:'+liveSessionId:scopeKey+':timer';
 const [calendarDuration,setCalendarDuration]=useState<{session:string;minutes:number}|null>(null);
 useEffect(()=>{
  if(studentMode||!liveSessionId)return;
  let active=true;
  async function loadDuration(){
   try{
    const {data:session,error}=await supabase.from('live_sessions').select('calendar_lesson_id').eq('id',liveSessionId).maybeSingle();
    if(error||!session?.calendar_lesson_id)return;
    const {data:lesson,error:lessonError}=await supabase.from('lessons').select('duration').eq('id',session.calendar_lesson_id).maybeSingle();
    const minutes=Number(lesson?.duration);
    if(active&&!lessonError&&Number.isFinite(minutes)&&minutes>0)setCalendarDuration({session:liveSessionId!,minutes});
   }catch{/* Preview and unavailable calendar data use the material duration. */}
  }
  void loadDuration();return()=>{active=false;};
 },[studentMode,liveSessionId]);
 const targetMinutes=calendarDuration&&calendarDuration.session===liveSessionId?calendarDuration.minutes:Number(durationMinutes)>0&&Number.isFinite(Number(durationMinutes))?Number(durationMinutes):60;
 const remaining=targetMinutes*60-elapsed;
 const timerPhase=remaining<=0?'expired':remaining<=300?'warning':'normal';

 const requestAnnotations=useRef<()=>void>(()=>{});
 useEffect(()=>{
  const api=mountPointer({clip:true,bidirectional:true,fixedWidth:true}) as ReturnType<typeof mountPointer>&{destroy:()=>void};
  engine.current=api;api.setRole(studentMode?'student':'teacher');api.setActivity(activity.current,drawings.current.get(activity.current)||[]);
  const compact=compactAnnotationTools(),sender=crypto.randomUUID(),role=studentMode?'student':'teacher';
  const parts=scopeKey.split(':'),snapshot=studentMode?(parts[0]==='student'&&parts[2]!=='legacy'?parts[2]:null):(parts[0]==='live-snapshot'?parts[1]:null),participant=studentMode?parts[3]:parts[2];
  const channel=liveSessionId?supabase.channel('classroom-pointer:'+liveSessionId,{config:{broadcast:{self:false,ack:true}}}):null;
  let connected=false;
  let pointerSequence=0,pointerBusy=false;
  let latestPointer:Record<string,unknown>|null=null;
  const receivedPointerSequence=new Map<string,number>();
  const send=(type:string,data:Record<string,unknown>)=>channel!.send({type:'broadcast',event:'pointer-sync',payload:{...data,type,sender,role,snapshot,participant}});
  async function flushPointer(){
   if(pointerBusy||!connected||!channel||!latestPointer)return;
   pointerBusy=true;
   const packet=latestPointer;
   latestPointer=null;
   try{await send('pointer',packet);}catch{/* The next position supersedes this packet. */}
   finally{pointerBusy=false;void flushPointer();}
  }
  const publish=(type:string,data:Record<string,unknown>)=>{
   if(!connected||!channel)return;
   if(type==='pointer'){
    latestPointer={...data,sequence:++pointerSequence};
    void flushPointer();
   }else void send(type,data);
  };
  const request=()=>publish('request-annotations',{activity:activity.current});
  requestAnnotations.current=request;
  if(channel)channel.on('broadcast',{event:'pointer-sync'},({payload})=>{
   if(!payload||payload.sender===sender||typeof payload.sender!=='string'||payload.activity!==activity.current)return;
   if(snapshot&&payload.snapshot!==snapshot)return;
   if(payload.role!==(studentMode?'teacher':'student'))return;
   if(!studentMode&&snapshot&&payload.participant!==participant)return;
   if(payload.type==='request-annotations'){publish('annotations',{activity:activity.current,shapes:drawings.current.get(activity.current)||[]});return;}
   if(payload.type==='pointer'){
    if(Number.isSafeInteger(payload.sequence)){
     const previous=receivedPointerSequence.get(payload.sender)||0;
     if(payload.sequence<=previous)return;
     receivedPointerSequence.set(payload.sender,payload.sequence);
    }
    api.remotePointer(payload,payload.sender);
   }
   else if(payload.type==='annotations'||payload.type==='annotations-preview')api.setRemoteShapes(payload.sender,Array.isArray(payload.shapes)?payload.shapes:[]);
  }).subscribe(status=>{connected=status==='SUBSCRIBED';if(!connected)latestPointer=null;if(connected){request();publish('annotations',{activity:activity.current,shapes:drawings.current.get(activity.current)||[]});}});
  const annotations=(e:Event)=>{
   const data=(e as CustomEvent).detail;if(!data?.payload||data.payload.activity!==activity.current)return;
   if(data.type==='annotations')drawings.current.set(activity.current,data.payload.shapes);
   if(['pointer','annotations','annotations-preview'].includes(data.type))publish(data.type,data.payload);
  };
  window.addEventListener('classroom:annotation',annotations);
  return()=>{connected=false;requestAnnotations.current=()=>{};window.removeEventListener('classroom:annotation',annotations);if(channel)void supabase.removeChannel(channel);compact();api.destroy();engine.current=null;};
 },[liveSessionId,studentMode,scopeKey]);
 useEffect(()=>{activity.current=activeId;engine.current?.setActivity(activeId,drawings.current.get(activeId)||[]);requestAnnotations.current();},[activeId]);
 useEffect(()=>{
  if(studentMode)return;
  timer.current={seconds:0,started:0};
  try{
   const saved=JSON.parse(localStorage.getItem(timerKey)||(liveSessionId?localStorage.getItem(scopeKey+':timer'):null)||'null');
   if(saved&&Number.isFinite(saved.seconds)&&Number.isFinite(saved.started))timer.current=saved;
   else if(liveSessionId&&autoStartAllowed&&localStorage.getItem('pp-lesson-timer-autostart')!=='0')timer.current.started=Date.now();
   if(liveSessionId){
    if(!autoStartAllowed&&timer.current.started){timer.current.seconds+=Math.max(0,Math.floor((Date.now()-timer.current.started)/1000));timer.current.started=0;}
    localStorage.setItem(timerKey,JSON.stringify(timer.current));
   }
  }catch{}
  const tick=()=>{const t=timer.current;setElapsed(t.seconds+(t.started?Math.max(0,Math.floor((Date.now()-t.started)/1000)):0));setRunning(!!t.started);};
  tick();const id=setInterval(tick,500);return()=>clearInterval(id);
 },[timerKey,studentMode,autoStartAllowed]);
 function resetTimer(){timer.current={seconds:0,started:0};setElapsed(0);setRunning(false);try{if(liveSessionId)localStorage.setItem(timerKey,JSON.stringify(timer.current));else localStorage.removeItem(timerKey);}catch{}}
 function toggleTimer(){const t=timer.current;if(t.started){t.seconds+=Math.floor((Date.now()-t.started)/1000);t.started=0;}else t.started=Date.now();setElapsed(t.seconds);setRunning(!!t.started);try{localStorage.setItem(timerKey,JSON.stringify(t));}catch{}}
 const pointerTarget=studentMode?document.querySelector<HTMLElement>('#student-live-material[data-compact-student-live] [data-pp-live-pointer]'):null;
 const actionsTarget=studentMode?document.querySelector<HTMLElement>('#student-live-material[data-compact-student-live] [data-pp-live-actions]'):null;
 const pointerControls=<div id="pointerToolbar" className="mb-preview-pointer"><button id="pointerToggle" aria-label={ui('Pointer')} aria-pressed="false">↖ {ui('Pointer')}</button><div id="pointerTools" hidden><button id="drawToggle" aria-pressed="false">{ui('Draw')}</button><button id="clearMarks">{ui('Clear')}</button><button id="pointerDone">{ui('Done')}</button></div></div>;
 const studentActions=<>{studentMode&&notebookAvailable()&&typeof (window as NotebookBridge).ppOpenStudentVocabulary==='function'&&<StudentVocabularyButton showLabel={!!actionsTarget}/>} {studentMode&&notebookAvailable()&&<QuickNotebookButton/>}</>;
 return <>{pointerTarget&&createPortal(pointerControls,pointerTarget)}{actionsTarget&&createPortal(studentActions,actionsTarget)}<div className="mb-preview-controls" hidden={!!pointerTarget&&!!actionsTarget}>{!actionsTarget&&studentActions}{!pointerTarget&&pointerControls}{!studentMode&&(studentAway?<button type="button" className="mb-bring-here" disabled={!liveSessionId} title={liveSessionId?(document.documentElement.lang==='ru'?'Ученик на другом упражнении. Вернуть сюда?':'Student is on another exercise. Bring them here?'):ui('Start a live lesson to use Follow me')} aria-label={document.documentElement.lang==='ru'?'Ученик на другом упражнении — вернуть сюда':'Student is on another exercise — bring here'} onClick={onBringHere}>↪ {ui('Bring here')}</button>:<button className={followEnabled&&studentPositionKnown?'is-following':''} disabled={!liveSessionId} aria-pressed={followEnabled} title={liveSessionId?ui(followEnabled?'Student follows your exercise':'Follow me'):ui('Start a live lesson to use Follow me')} onClick={onToggleFollow}>◉ {followEnabled&&!studentPositionKnown?(document.documentElement.lang==='ru'?'Ожидаем ученика…':'Waiting for student…'):ui(followEnabled?'Following':'Follow me')}</button>)}{!studentMode&&<button type="button" className={fillersOpen?'mb-fillers-toggle active':'mb-fillers-toggle'} aria-pressed={fillersOpen} onClick={onFillers}>🎲 {ui('Fillers')}</button>}{!studentMode&&<div className="mb-preview-timer" data-timer-phase={timerPhase} data-timer-running={running?'true':'false'} title={document.documentElement.lang==='ru'?'Длительность урока: '+targetMinutes+' мин':'Lesson duration: '+targetMinutes+' min'}><output aria-label={ui('Lesson timer')}>{String(Math.floor(elapsed/60)).padStart(2,'0')}:{String(elapsed%60).padStart(2,'0')}</output><button type="button" onClick={toggleTimer}>{ui(running?'Pause':'Start')}</button><button type="button" onClick={resetTimer} title={ui('Reset')} aria-label={ui('Reset')}>↻</button></div> }{!studentMode&&onBuilder&&<button type="button" className="mb-preview-back" onClick={onBuilder}>✎ {ui('Builder')}</button>}{!studentMode&&<button className="mb-notes-mobile-toggle" onClick={onNotes}><NotebookIcon/>{ui('Live Notes')}</button>}</div>{createPortal(<><svg id="annotationLayer" className="mb-preview-annotation" aria-hidden="true" style={{position:"fixed",inset:0,width:"100vw",height:"100dvh",zIndex:100011}}/><div id="teacherPointer" className="mb-preview-pointer-dot" style={{position:"fixed",zIndex:100012,pointerEvents:'none'}} hidden/></>,document.body)}</>;
}
export function PreviewNotes({scopeKey,open,onClose,liveSessionId,readOnly=false,paused=false,flushRef}:{liveSessionId?:string;scopeKey:string;open:boolean;onClose:()=>void;readOnly?:boolean;paused?:boolean;flushRef?:{current:(()=>Promise<boolean>)|null}}){
 const [note,setNote]=useState<LiveNote>(()=>{if(!liveSessionId)try{const saved=JSON.parse(localStorage.getItem(scopeKey+':notes')||'null');if(saved&&typeof saved.plain==='string'&&typeof saved.html==='string')return {plain:saved.plain,html:sanitizeHtml(saved.html)};}catch{}return {plain:'',html:''};}),[error,setError]=useState(false),[toolbarHost,setToolbarHost]=useState<HTMLDivElement|null>(null);
 const [syncStatus,setSyncStatus]=useState('Loading…');
 const noteRef=useRef(note);
 const clientRef=useRef<ReturnType<typeof createLiveNotesSync>|null>(null);
 const ru=document.documentElement.lang==='ru';
 const editable=!readOnly&&!paused&&(!liveSessionId||!['Loading…','Could not load','Recovery needed'].includes(syncStatus));
 function publish(next:LiveNote){noteRef.current=next;setNote(next);}
 useEffect(()=>{
  if(!liveSessionId)return;
  let journal:ReturnType<typeof createDurableProgressJournal>|undefined;
  try{journal=createDurableProgressJournal(localStorage);}catch{}
  const client=createLiveNotesSync({
   key:'pp-live-notes-pending:'+liveSessionId,journal,readOnly,onStatus:setSyncStatus,onNote:publish,
   read:async()=>{const {data,error}=await supabase.rpc('get_teacher_calendar_session_notes',{p_session_id:liveSessionId});if(error)throw error;return {plain:data?.plain||'',html:sanitizeHtml(data?.html||'')};},
   write:async next=>{const {error}=await supabase.rpc('save_calendar_session_notes',{p_session_id:liveSessionId,p_plain:next.plain,p_html:next.html});if(error)throw error;}
  });
  clientRef.current=client;
  if(flushRef)flushRef.current=()=>client.finish();
  void client.load();
  const retry=()=>{if(client.hasPending())void client.retry();};
  const timer=window.setInterval(retry,5000);
  const warn=(e:BeforeUnloadEvent)=>{if(!readOnly&&client.hasPending()){e.preventDefault();e.returnValue='';}};
  window.addEventListener('online',retry);
  window.addEventListener('beforeunload',warn);
  return()=>{client.dispose();clientRef.current=null;if(flushRef)flushRef.current=null;window.clearInterval(timer);window.removeEventListener('online',retry);window.removeEventListener('beforeunload',warn);};
 },[liveSessionId,readOnly,flushRef]);
 function save(plain:string,html:string){
  if(!editable)return;
  const next={plain,html:sanitizeHtml(html)};
  if(liveSessionId){clientRef.current?.enqueue(next);return;}
  publish(next);try{localStorage.setItem(scopeKey+':notes',JSON.stringify(next));setError(false);}catch{setError(true);}
 }
 useEffect(()=>{
  if(!editable)return;
  const append=(e:Event)=>{const text=(e as CustomEvent).detail?.text?.trim();if(!text)return;const previous=noteRef.current;const separator=previous.plain.trim()?'\n':'';const plain=previous.plain+separator+text;const html=previous.html+'<div>'+text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</div>';save(plain,html);};
  window.addEventListener('classroom:append-live-note',append);
  return()=>window.removeEventListener('classroom:append-live-note',append);
 },[editable,liveSessionId,scopeKey]);
 function downloadRecovery(){
  const drafts=clientRef.current?.exportDrafts();if(!drafts?.length)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:'profiprofit-live-notes-draft-v1',sessionId:liveSessionId,drafts},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='lesson-notes-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <aside className="mb-preview-notes" data-open={open} data-live-notes-unsaved={!readOnly&&liveSessionId&&["Saving…","Could not save","Recovery needed"].includes(syncStatus)?"true":undefined} aria-label={ui('Live Notes')}><div className="mb-preview-notes-heading"><h2><NotebookIcon/>{document.documentElement.lang==='ru'?'Заметки':'Notes'}</h2><div ref={setToolbarHost} className="mb-notes-format-host"/><button className="mb-notes-mobile-close" aria-label={ui('Close notes')} onClick={onClose}>×</button></div>{editable?<RichTextField toolbarRender={format=>toolbarHost?createPortal(<div className="mb-notes-format" role="toolbar" aria-label={ui('Text formatting')} onMouseDown={e=>e.preventDefault()}><button type="button" aria-label={ui('Bold')} title={ui('Bold')} onClick={()=>format('bold')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 12h6a4 4 0 0 0 0-8H7v16h7a4 4 0 0 0 0-8H7"/></svg></button><button type="button" aria-label={ui('Underline')} title={ui('Underline')} onClick={()=>format('underline')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 4v8a6 6 0 0 0 12 0V4M4 21h16"/></svg></button><button type="button" aria-label={ui('Bulleted list')} title={ui('Bulleted list')} onClick={()=>format('insertUnorderedList')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg></button><button type="button" aria-label="IPA" title="IPA" onClick={()=>format('insertIpa')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4H5v16h4M15 4h4v16h-4"/></svg></button></div>,toolbarHost):null} label={ui('Live Notes')} hideLabel value={note.plain} html={note.html} onChange={save}/>:<div className="mb-rich-field"><div className="mb-rich-input" role="textbox" aria-readonly="true" aria-label={ui('Live Notes')} style={{whiteSpace:'pre-wrap'}}>{note.html?<div dangerouslySetInnerHTML={{__html:sanitizeHtml(note.html)}}/>:note.plain}</div></div>}{liveSessionId&&syncStatus==='Recovery needed'?<span role="alert">{ru?'Есть несохранённые заметки. Резервная копия сохранена в браузере.':'There are unsaved notes. A backup is retained in this browser.'} <button type="button" onClick={downloadRecovery}>{ru?'Скачать копию':'Download backup'}</button></span>:liveSessionId&&syncStatus==='Could not load'?<span role="alert">{ru?'Не удалось загрузить заметки.':'Could not load notes.'} <button type="button" onClick={()=>void clientRef.current?.load()}>{ru?'Повторить':'Retry'}</button></span>:<span role="status">{ui(liveSessionId?syncStatus:error?'Could not save':'Saved locally')}</span>}</aside>;
}
