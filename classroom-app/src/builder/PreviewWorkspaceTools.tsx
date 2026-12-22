import {guardedClassroomChannel} from '../live/guardedChannel';
import {confirmAction} from '../ui/appDialog';
import {pronounceBritish} from './pronounceBritish';
import {supabase} from '../supabase';
import {useContext,useEffect,useRef,useState} from 'react';
import {LiveAnswerContext} from './liveAnswers';
import type {VocabularySource} from './vocabularyCapture';
import {createPortal} from 'react-dom';
import {ui,t} from '../i18n';
import {LessonPace} from './LessonPace';
import {calendarLessonClock,calendarElapsed,lessonTimerVisible,type CalendarLessonTiming,type PacePlan} from '../planning/lessonPace';
import {mountTextMarker,supportsTextHighlight} from '../blocks/pointer-engine.js';
import {RichTextField} from './RichTextField';
import {sanitizeHtml} from './textFormatting';
import {createLiveNoteSaver,liveNoteDraftKey,readLiveNoteDraft,sameLiveNote,registerLiveNoteGuard,type LiveNote,type LiveNoteSaver,type LiveNoteDraft} from './liveNoteSaving';
import {SelectionPopup} from './SelectionPopup';
import {appendNotebookSelection} from './notebookQuickSave';

type NotebookBridge=Window&{ppOpenStudentNotebook?:(text?:string)=>boolean;ppOpenStudentVocabulary?:(word?:string,source?:VocabularySource)=>boolean;ppAddStudentVocabulary?:(text:string,source?:VocabularySource)=>Promise<boolean>};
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
export function StudentVocabularyButton({showLabel=false}:{showLabel?:boolean}={}){const label=t('portal.vocabulary');return <button type="button" className="mb-preview-vocabulary-button" title={label} aria-label={label} onClick={()=>{(window as NotebookBridge).ppOpenStudentVocabulary?.();}}><VocabularyIcon/>{showLabel&&<span>{label}</span>}</button>;}
export type PreviewMarker=ReturnType<typeof mountTextMarker>;
type MarkerRef={current:PreviewMarker|null};
export function PreviewSelectionActions({studentMode=false,marker}:{studentMode?:boolean;marker?:MarkerRef}){
 const [selection,setSelection]=useState<{range:Range;text:string}|null>(null);
 const vocabularySource=useContext(LiveAnswerContext)?.vocabularySource;
 const quickState=useQuickNotebookState();
 useEffect(()=>{let frame=0;const update=()=>{const s=getSelection();if(!s?.rangeCount||s.isCollapsed){setSelection(null);return;}const range=s.getRangeAt(0);const root=(range.commonAncestorContainer instanceof Element?range.commonAncestorContainer:range.commonAncestorContainer.parentElement)?.closest('.mb-student-body,#activity,.mb-student-card');const text=s.toString().replace(/\s+/g,' ').trim();if(!root||!text||text.length>300){setSelection(null);return;}setSelection(old=>old&&old.text===text&&old.range.compareBoundaryPoints(Range.START_TO_START,range)===0&&old.range.compareBoundaryPoints(Range.END_TO_END,range)===0?old:{range:range.cloneRange(),text});};const schedule=(event:Event)=>{if(event instanceof KeyboardEvent&&event.key==="Escape")return;if(event.target instanceof Element&&event.target.closest('.mb-selection-popup'))return;cancelAnimationFrame(frame);frame=0;if(event.type==='selectionchange'){update();return;}frame=requestAnimationFrame(update);};const events=['mouseup','touchend','keyup','selectionchange','pointerup'];events.forEach(event=>document.addEventListener(event,schedule,true));return()=>{cancelAnimationFrame(frame);events.forEach(event=>document.removeEventListener(event,schedule,true));};},[studentMode]);
 if(!selection)return null;
 const dismiss=()=>{getSelection()?.removeAllRanges();setSelection(null);};
 const speak=()=>pronounceBritish(selection.text);
 const notes=()=>{
  window.dispatchEvent(new CustomEvent('classroom:append-live-note',{detail:{text:selection.text}}));
  dismiss();
 };
 const mark=(action:'highlightRange'|'underlineRange'|'eraseRange')=>{
  if(marker?.current?.[action](selection.range))dismiss();
 };
 const tools=[
  ['highlightRange',t('format.highlight'),'m8 15 8-11 5 4-8 11zM6 14l6 5-5 3H2z'],
  ['underlineRange',t('format.underline'),'M6 4v7a6 6 0 0 0 12 0V4M4 21h16'],
  ['eraseRange',t('live.eraseMark'),'M3 14 14 3l7 7-11 11H8l-5-5zM7 10l7 7M10 21h11']
 ] as const;
 return <SelectionPopup anchor={selection.range} onDismiss={()=>setSelection(null)}>
  {!studentMode&&marker&&supportsTextHighlight()&&<div className="mb-preview-selection-actions mb-mark-actions">
   {tools.map(([action,label,path])=><button type="button" key={action} aria-label={label} title={label} onClick={()=>mark(action)}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
   </button>)}
  </div>}
  <div className={"mb-preview-selection-actions"+(studentMode?" mb-student-selection-actions":"")}><button type="button" aria-label={t('live.pronounce')} title={t('live.pronounce')} onClick={speak}><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg></button>{studentMode&&notebookAvailable()&&typeof (window as NotebookBridge).ppOpenStudentVocabulary==='function'&&<button type="button" className="mb-add-to-vocabulary" aria-label={t('vocabulary.addWord')} title={t('vocabulary.addWord')} onClick={()=>{if((window as NotebookBridge).ppOpenStudentVocabulary?.(selection.text,vocabularySource)){getSelection()?.removeAllRanges();setSelection(null);}}}><VocabularyIcon/></button>}{studentMode&&notebookAvailable()&&<button type="button" className="mb-add-to-notebook" aria-label={document.documentElement.lang==='ru'?'Добавить в блокнот':'Add to My Notebook'} title={document.documentElement.lang==='ru'?'Добавить в блокнот':'Add to My Notebook'} disabled={quickState.status==='saving'||quickState.status==='error'} onClick={()=>{if(quickAddToNotebook(selection.text)){getSelection()?.removeAllRanges();setSelection(null);}}}><NotebookIcon/></button>}{!studentMode&&<button type="button" className="mb-add-to-live-notes" aria-label={t('live.sendToNotes')} title={t('live.sendToNotes')} onClick={notes}><NotebookIcon/><span>{t('live.toNotes')}</span></button>}</div></SelectionPopup>;
}

/** Adapter around the existing Pointer engine and LiveWorkspace manual timer algorithm. */
export function PreviewControls({marker,activeId,scopeKey,onNotes,studentMode=false,liveSessionId,followEnabled=false,studentAway=false,studentPositionKnown=true,onToggleFollow,onBringHere,onFillers,fillersOpen=false,onBuilder,builderButtonTarget,durationMinutes=60,autoStartAllowed=true,lessonNavigationEnabled=true,pacePlan,paceScope='',paceTarget,calendarLesson,compactLessonHeader=false,timerTarget}:{marker?:MarkerRef;compactLessonHeader?:boolean;timerTarget?:HTMLElement|null;calendarLesson?:CalendarLessonTiming;paceTarget?:HTMLDivElement|null;pacePlan?:PacePlan|null;paceScope?:string;autoStartAllowed?:boolean;lessonNavigationEnabled?:boolean;durationMinutes?:number;onBuilder?:()=>void;builderButtonTarget?:HTMLElement|null;activeId:string;scopeKey:string;onNotes:()=>void;studentMode?:boolean;liveSessionId?:string;followEnabled?:boolean;studentAway?:boolean;studentPositionKnown?:boolean;onToggleFollow?:()=>void;onBringHere?:()=>void;onFillers?:()=>void;fillersOpen?:boolean}){
 const localMarker=useRef<PreviewMarker|null>(null);
 const engine=marker??localMarker,activity=useRef(activeId);
 const timer=useRef({seconds:0,started:0}),[manualElapsed,setElapsed]=useState(0),[manualRunning,setRunning]=useState(false),[clockNow,setClockNow]=useState(()=>Date.now());
 const timerKey=liveSessionId?'pp-live-lesson-timer:'+liveSessionId:scopeKey+':timer';
 const [calendarDuration,setCalendarDuration]=useState<{session:string;minutes:number;lesson:CalendarLessonTiming}|null>(null);
 const [teacherSessionStatus,setTeacherSessionStatus]=useState<{session:string;status:unknown}|null>(null);
 const [completedStudentSession,setCompletedStudentSession]=useState<string|null>(null);
 useEffect(()=>{
  if(!studentMode||!liveSessionId)return;
  const receive=(event:Event)=>{
   const detail=(event as CustomEvent).detail;
   if(!detail||!['completed','cancelled','finished'].includes(String(detail.status)))return;
   if(detail.sessionId===liveSessionId||(calendarLesson?.calendarLessonId!=null&&String(detail.calendarLessonId)===String(calendarLesson.calendarLessonId)))setCompletedStudentSession(liveSessionId);
  };
  window.addEventListener('classroom:lesson-timer-status',receive);
  return()=>window.removeEventListener('classroom:lesson-timer-status',receive);
 },[studentMode,liveSessionId,calendarLesson?.calendarLessonId]);
 useEffect(()=>{
  if(studentMode||!liveSessionId)return;
  let active=true;
  async function loadDuration(){
   try{
    const {data:session,error}=await supabase.from('live_sessions').select('calendar_lesson_id,status').eq('id',liveSessionId).maybeSingle();
    if(error||!session)return;
    if(active)setTeacherSessionStatus({session:liveSessionId!,status:session.status});
    if(!session.calendar_lesson_id)return;
    const {data:lesson,error:lessonError}=await supabase.from('lessons').select('date,time,timezone,duration').eq('id',session.calendar_lesson_id).maybeSingle();
    const minutes=Number(lesson?.duration);
    if(active&&!lessonError&&Number.isFinite(minutes)&&minutes>0)setCalendarDuration({session:liveSessionId!,minutes,lesson:lesson!});
   }catch{/* Preview and unavailable calendar data use the material duration. */}
  }
  void loadDuration();return()=>{active=false;};
 },[studentMode,liveSessionId]);
 const teacherCalendar=calendarDuration?.session===liveSessionId?calendarDuration:null;
 const showTimer=lessonTimerVisible(autoStartAllowed,liveSessionId,calendarLesson?.sessionStatus,teacherSessionStatus?.session===liveSessionId?teacherSessionStatus?.status:undefined,completedStudentSession===liveSessionId?'completed':undefined);
 const calendar=liveSessionId&&showTimer?calendarLessonClock(studentMode?calendarLesson:calendarLesson??teacherCalendar?.lesson):null;
 const calendarStart=calendar?.start;
 useEffect(()=>{if(calendarStart===undefined)return;const tick=()=>setClockNow(Date.now());tick();const id=setInterval(tick,500);return()=>clearInterval(id);},[calendarStart]);
 const elapsed=calendar?calendarElapsed(calendar.start,clockNow):manualElapsed;
 const running=showTimer&&(calendar?clockNow>=calendar.start:manualRunning);
 const targetMinutes=calendar?.minutes??teacherCalendar?.minutes??(Number(durationMinutes)>0&&Number.isFinite(Number(durationMinutes))?Number(durationMinutes):60);
 const remaining=targetMinutes*60-elapsed;
 const timerPhase=remaining<=0?'expired':remaining<=300?'warning':'normal';

 const [markerActive,setMarkerActive]=useState(false);
 const markerRef=useRef(false);
 function markerMode(value:boolean){markerRef.current=value;setMarkerActive(value);}
 function markSelection(){const selection=getSelection();if(!selection?.rangeCount||selection.isCollapsed)return false;if(!engine.current?.highlightRange(selection.getRangeAt(0)))return false;selection.removeAllRanges();markerMode(false);return true;}
 useEffect(()=>{const mark=(event:Event)=>{if(!markerRef.current)return;const root=document.getElementById('activity');if(event.target instanceof Node&&root?.contains(event.target))markSelection();};const cancel=(event:KeyboardEvent)=>{if(event.key==='Escape')markerMode(false);else if(event.key==='Shift')mark(event);};document.addEventListener('pointerup',mark);document.addEventListener('keyup',cancel);return()=>{document.removeEventListener('pointerup',mark);document.removeEventListener('keyup',cancel);};},[]);
 useEffect(()=>{
  const api=mountTextMarker() as ReturnType<typeof mountTextMarker>&{destroy:()=>void};
  engine.current=api;api.setRole(studentMode?'student':'teacher');api.setActivity(activity.current);
  const sender=crypto.randomUUID(),role=studentMode?'student':'teacher';
  const parts=scopeKey.split(':'),snapshot=studentMode?(parts[0]==='student'&&parts[2]!=='legacy'?parts[2]:null):(parts[0]==='live-snapshot'?parts[1]:null),participant=studentMode?parts[3]:parts[2];
  const channel=liveSessionId?guardedClassroomChannel(liveSessionId,'pointer-sync',studentMode):null;
  let connected=false;
  const publish=(type:string,data:Record<string,unknown>)=>{if(connected&&channel)void channel.send({type:'broadcast',event:'pointer-sync',payload:{...data,type,sender,role,snapshot,participant}});};
  const receive=({payload}:{payload:any})=>{
   if(!payload||payload.sender===sender||typeof payload.sender!=='string'||payload.activity!==activity.current)return;
   if(snapshot&&payload.snapshot!==snapshot)return;
   if(payload.role!==(studentMode?'teacher':'student'))return;
   if(!studentMode&&snapshot&&payload.participant!==participant)return;
   if(studentMode&&payload.type==='annotations')api.setRemoteShapes(payload.sender,Array.isArray(payload.shapes)?payload.shapes:[]);
  };
  channel?.on('broadcast',{event:'pointer-sync'},receive).subscribe(status=>{connected=status==='SUBSCRIBED';});
  const annotations=(e:Event)=>{
   const data=(e as CustomEvent).detail;if(!data?.payload||data.payload.activity!==activity.current)return;
   if(!studentMode&&data.type==='annotations'&&data.payload.temporaryDelta===true&&Array.isArray(data.payload.shapes)&&data.payload.shapes.length===1&&data.payload.shapes[0]?.tool==='text-highlight')publish(data.type,data.payload);
  };
  window.addEventListener('classroom:annotation',annotations);
  return()=>{connected=false;window.removeEventListener('classroom:annotation',annotations);if(channel)channel.close();api.destroy();engine.current=null;};
 },[liveSessionId,studentMode,scopeKey]);
 useEffect(()=>{activity.current=activeId;markerMode(false);engine.current?.setActivity(activeId);},[activeId]);
 useEffect(()=>{
  if(studentMode||calendarStart!==undefined)return;
  timer.current={seconds:0,started:0};
  try{
   const saved=JSON.parse(localStorage.getItem(timerKey)||(liveSessionId?localStorage.getItem(scopeKey+':timer'):null)||'null');
   if(saved&&Number.isFinite(saved.seconds)&&Number.isFinite(saved.started))timer.current=saved;
   else if(liveSessionId&&showTimer&&localStorage.getItem('pp-lesson-timer-autostart')!=='0')timer.current.started=Date.now();
   if(liveSessionId){
    if(!showTimer&&timer.current.started){timer.current.seconds+=Math.max(0,Math.floor((Date.now()-timer.current.started)/1000));timer.current.started=0;}
    localStorage.setItem(timerKey,JSON.stringify(timer.current));
   }
  }catch{}
  if(!showTimer){setRunning(false);return;}
  const tick=()=>{const t=timer.current;setElapsed(t.seconds+(t.started?Math.max(0,Math.floor((Date.now()-t.started)/1000)):0));setRunning(!!t.started);};
  tick();const id=setInterval(tick,500);return()=>clearInterval(id);
 },[timerKey,studentMode,autoStartAllowed,calendarStart,showTimer]);
 function resetTimer(){timer.current={seconds:0,started:0};setElapsed(0);setRunning(false);try{if(liveSessionId)localStorage.setItem(timerKey,JSON.stringify(timer.current));else localStorage.removeItem(timerKey);}catch{}}
 function toggleTimer(){const t=timer.current;if(t.started){t.seconds+=Math.floor((Date.now()-t.started)/1000);t.started=0;}else t.started=Date.now();setElapsed(t.seconds);setRunning(!!t.started);try{localStorage.setItem(timerKey,JSON.stringify(t));}catch{}}
 const pointerTarget=studentMode?document.querySelector<HTMLElement>('#student-live-material[data-compact-student-live] [data-pp-live-pointer]'):null;
 const actionsTarget=studentMode?document.querySelector<HTMLElement>('#student-live-material[data-compact-student-live] [data-pp-live-actions]'):null;
 const pointerControls=studentMode?null:<div id="pointerToolbar" className="mb-preview-pointer pp-temporary-annotation-tools" data-marker-active={markerActive?'true':undefined}>{!studentMode&&<button type="button" className="mb-annotation-toggle" id="temporaryMarkerToggle" aria-label={t('format.highlight')} title={t('format.highlight')+' · 12 s'} aria-pressed={markerActive} disabled={!autoStartAllowed||!supportsTextHighlight()} onMouseDown={e=>e.preventDefault()} onClick={()=>{if(markerRef.current){markerMode(false);return;}if(!markSelection())markerMode(true);}}><svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m8 15 8-11 5 4-8 11zM6 14l6 5-5 3H2z"/></svg></button>}</div>;
 const scheduledTimer=calendar&&<div className="mb-preview-timer pp-calendar-timer" data-timer-phase={timerPhase} data-timer-running={running?'true':'false'} title={document.documentElement.lang==='ru'?'Время от начала урока по расписанию · '+targetMinutes+' мин':'Time since scheduled lesson start · '+targetMinutes+' min'}><output aria-label={t('settings.timer')}>{String(Math.floor(elapsed/60)).padStart(2,'0')}:{String(elapsed%60).padStart(2,'0')}</output></div>;
 const teacherTimer=scheduledTimer||<div className="mb-preview-timer" data-timer-phase={timerPhase} data-timer-running={running?'true':'false'} title={document.documentElement.lang==='ru'?'Длительность урока: '+targetMinutes+' мин':'Lesson duration: '+targetMinutes+' min'}>{compactLessonHeader&&(!liveSessionId||!running)?<button type="button" className="pp-lesson-time-button" onClick={toggleTimer} aria-label={ui(running?'Pause':'Start')+' · '+t('settings.timer')} title={ui(running?'Pause':'Start')}><output>{String(Math.floor(elapsed/60)).padStart(2,'0')}:{String(elapsed%60).padStart(2,'0')}</output></button>:<output aria-label={t('settings.timer')}>{String(Math.floor(elapsed/60)).padStart(2,'0')}:{String(elapsed%60).padStart(2,'0')}</output>}{!compactLessonHeader&&<><button type="button" onClick={toggleTimer}>{ui(running?'Pause':'Start')}</button><button type="button" onClick={resetTimer} title={t('common.reset')} aria-label={t('common.reset')}>↻</button></>}</div>;
 const studentActions=<>{studentMode&&scheduledTimer}{studentMode&&notebookAvailable()&&typeof (window as NotebookBridge).ppOpenStudentVocabulary==='function'&&<StudentVocabularyButton showLabel={!!actionsTarget}/>} {studentMode&&notebookAvailable()&&<QuickNotebookButton/>}</>;
 return <>{pointerTarget&&createPortal(pointerControls,pointerTarget)}{actionsTarget&&createPortal(studentActions,actionsTarget)}<div className="mb-preview-controls" hidden={!!pointerTarget&&!!actionsTarget}>{!actionsTarget&&studentActions}{!pointerTarget&&pointerControls}{!studentMode&&lessonNavigationEnabled&&(studentAway?<button type="button" className="mb-bring-here" disabled={!liveSessionId} title={liveSessionId?(document.documentElement.lang==='ru'?'Ученик на другом упражнении. Вернуть сюда?':'Student is on another exercise. Bring them here?'):t('live.followRequiresSession')} aria-label={document.documentElement.lang==='ru'?'Ученик на другом упражнении — вернуть сюда':'Student is on another exercise — bring here'} onClick={onBringHere}>↪ {t('live.bringHere')}</button>:<button className={followEnabled&&studentPositionKnown?'is-following':''} data-lesson-follow="true" disabled={!liveSessionId} aria-pressed={followEnabled} title={liveSessionId?ui(followEnabled?'Student follows your exercise':'Follow me'):t('live.followRequiresSession')} onClick={onToggleFollow}>◉ {followEnabled&&!studentPositionKnown?(document.documentElement.lang==='ru'?'Ожидаем ученика…':'Waiting for student…'):ui(followEnabled?'Following':'Follow me')}</button>)}{!studentMode&&autoStartAllowed&&!lessonNavigationEnabled&&<button type="button" className="mb-mobile-follow-unavailable" data-lesson-follow="true" disabled aria-label={t('live.followMe')} title={t('live.followMe')}>◉ {t('live.followMe')}</button>}{!studentMode&&<button type="button" className={fillersOpen?'mb-fillers-toggle active':'mb-fillers-toggle'} aria-pressed={fillersOpen} aria-label={t('live.fillers')} title={t('live.fillers')} onClick={onFillers}>{compactLessonHeader?<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r=".8"/><circle cx="16" cy="8" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="8" cy="16" r=".8"/><circle cx="16" cy="16" r=".8"/></svg>:<>🎲 {t('live.fillers')}</>}</button>}{!studentMode&&showTimer&&(timerTarget?createPortal(teacherTimer,timerTarget):teacherTimer)}{!studentMode&&onBuilder&&(()=>{const button=<button type="button" className={'mb-preview-back'+(builderButtonTarget===undefined?'':' mb-header-mode-switch')} onClick={onBuilder}>✎ {t('builder.back')}</button>;return builderButtonTarget===undefined?button:builderButtonTarget?createPortal(button,builderButtonTarget):null;})()}{!studentMode&&pacePlan&&paceTarget&&createPortal(<LessonPace key={paceScope} scope={paceScope} plan={pacePlan} elapsed={elapsed} targetMinutes={targetMinutes} running={running} embedded/>,paceTarget)}{!studentMode&&<button className="mb-notes-mobile-toggle" onClick={onNotes}><NotebookIcon/>{t('live.notes')}</button>}</div></>;
}
export function PreviewNotes({scopeKey,open,onClose,liveSessionId,readOnly=false}:{liveSessionId?:string;scopeKey:string;open:boolean;onClose:()=>void;readOnly?:boolean}){
 const key=liveSessionId?liveNoteDraftKey(liveSessionId):scopeKey+':notes';
 const [note,setNote]=useState<LiveNote>(()=>{try{const saved=liveSessionId?readLiveNoteDraft(key)?.note:JSON.parse(localStorage.getItem(key)||'null');if(saved&&typeof saved.plain==='string'&&typeof saved.html==='string')return {plain:saved.plain,html:sanitizeHtml(saved.html)};}catch{}return {plain:'',html:''};}),[error,setError]=useState(false),[toolbarHost,setToolbarHost]=useState<HTMLDivElement|null>(null);
 const [syncStatus,setSyncStatus]=useState('Loading…'),[ready,setReady]=useState(!liveSessionId),[conflict,setConflict]=useState<LiveNoteDraft|null>(null),[loadAttempt,setLoadAttempt]=useState(0);
 const saver=useRef<LiveNoteSaver|null>(null),aside=useRef<HTMLElement>(null),latest=useRef(note),remote=useRef<LiveNote|null>(null);
 const locked=useRef(readOnly);locked.current=readOnly;
 const ru=document.documentElement.lang==='ru';
 function show(next:LiveNote){latest.current=next;setNote(next);}
 function makeSaver(base:LiveNote,initial:LiveNote){
  if(!liveSessionId||locked.current)return;
  saver.current?.dispose();
  saver.current=createLiveNoteSaver(key,base,initial,async next=>{
   if(locked.current)throw Error('Lesson closed');
   const {error}=await supabase.rpc('save_calendar_session_notes',{p_session_id:liveSessionId,p_plain:next.plain,p_html:next.html});
   if(error)throw error;
  },(state,localOK)=>{
   setError(!localOK);
   setSyncStatus(state==='saved'?'Saved':state==='pending'?'Pending save':state==='saving'?'Saving…':'Could not save');
  });
 }
 useEffect(()=>{
  if(!liveSessionId)return;
  let active=true;setReady(false);setSyncStatus('Loading…');
  void (async()=>{
   try{
    const {data,error}=await supabase.rpc('get_teacher_calendar_session_notes',{p_session_id:liveSessionId});
    if(!active)return;
    if(error)throw error;
    const base={plain:data?.plain||'',html:sanitizeHtml(data?.html||'')};remote.current=base;
    const draft=readLiveNoteDraft(key);
    if(draft&&!sameLiveNote(draft.note,base)){
     const safe={plain:draft.note.plain,html:sanitizeHtml(draft.note.html)};
     show(safe);
     if(locked.current||!sameLiveNote(draft.base,base)){setConflict({base:draft.base,note:safe});setSyncStatus('Could not save');return;}
     makeSaver(base,safe);
    }else{
     show(base);
     if(!locked.current)makeSaver(base,base);
     else {if(draft&&sameLiveNote(draft.note,base)){try{localStorage.removeItem(key);}catch{setError(true);}}setSyncStatus('Saved');}
    }
    setConflict(null);setReady(true);
   }catch{if(active)setSyncStatus('Could not load');}
  })();
  return()=>{active=false;saver.current?.dispose();saver.current=null;};
 },[liveSessionId,key,loadAttempt]);
 useEffect(()=>{
  if(!liveSessionId||!aside.current)return;
  const flush=()=>locked.current?Promise.resolve(true):saver.current?saver.current.flush(true):Promise.resolve(!readLiveNoteDraft(key));
  const unregister=registerLiveNoteGuard(aside.current,flush);
  const warn=(e:BeforeUnloadEvent)=>{if(saver.current?.dirty()||readLiveNoteDraft(key)){e.preventDefault();e.returnValue='';}};
  const hidden=()=>{if(document.visibilityState==='hidden'&&!locked.current)void saver.current?.flush();};
  window.addEventListener('beforeunload',warn);document.addEventListener('visibilitychange',hidden);
  return()=>{unregister();window.removeEventListener('beforeunload',warn);document.removeEventListener('visibilitychange',hidden);};
 },[liveSessionId,key]);
 function save(plain:string,html:string,immediate=false){
  if(readOnly||liveSessionId&&(!ready||!saver.current))return;
  const next={plain,html:sanitizeHtml(html)};
  if(sameLiveNote(next,latest.current))return;
  show(next);
  if(liveSessionId){saver.current!.update(next);if(immediate)void saver.current!.flush();return;}
  try{localStorage.setItem(key,JSON.stringify(next));setError(false);}catch{setError(true);}
 }
 useEffect(()=>{
  const append=(e:Event)=>{const text=(e as CustomEvent).detail?.text?.trim();if(!text||readOnly||liveSessionId&&!ready)return;const previous=latest.current;const separator=previous.plain.trim()?'\n':'';const plain=previous.plain+separator+text;const html=previous.html+'<div>'+text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</div>';save(plain,html,true);};
  window.addEventListener('classroom:append-live-note',append);return()=>window.removeEventListener('classroom:append-live-note',append);
 },[liveSessionId,key,ready,readOnly]);
 async function recover(useDraft:boolean){
  if(!remote.current||!conflict)return;
  if(!await confirmAction(ru?(useDraft?'Заменить серверные заметки локальным черновиком?':'Удалить локальный черновик и открыть серверные заметки?'):(useDraft?'Replace saved notes with the local draft?':'Discard local draft and open saved notes?')))return;
  const base=remote.current,next=useDraft?conflict.note:base;
  if(useDraft&&locked.current)return;
  if(!useDraft){try{localStorage.removeItem(key);}catch{setError(true);return;}}
  show(next);setConflict(null);setReady(true);
  if(!locked.current){makeSaver(base,next);if(useDraft)void saver.current?.flush(true);}else setSyncStatus('Saved');
 }
 return <aside ref={aside} className="mb-preview-notes" data-open={open} data-live-note-guard={liveSessionId?'':undefined} data-live-note-unsaved={liveSessionId&&!readOnly&&(syncStatus==='Pending save'||syncStatus==='Saving…'||syncStatus==='Could not save'||!!conflict)?'':undefined} onInput={e=>{const type=(e.nativeEvent as InputEvent).inputType;if((type==='insertParagraph'||type==='insertLineBreak')&&!((e.nativeEvent as InputEvent).isComposing))void saver.current?.flush();}} onKeyUp={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.target instanceof Element&&e.target.closest('.mb-rich-input'))void saver.current?.flush();}} aria-label={t('live.notes')}><div className="mb-preview-notes-heading"><h2><NotebookIcon/>{document.documentElement.lang==='ru'?'Заметки':'Notes'}</h2><div ref={setToolbarHost} className="mb-notes-format-host"/><button className="mb-notes-mobile-close" aria-label={t('live.closeNotes')} onClick={()=>{void saver.current?.flush();onClose();}}>×</button></div><div style={{display:"contents"}} inert={readOnly||!ready||undefined}><RichTextField toolbarRender={format=>toolbarHost?createPortal(<div className="mb-notes-format" role="toolbar" aria-label={t('format.toolbar')} onMouseDown={e=>e.preventDefault()}><button type="button" disabled={readOnly||!ready} aria-label={t('format.bold')} title={t('format.bold')} onClick={()=>format('bold')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 12h6a4 4 0 0 0 0-8H7v16h7a4 4 0 0 0 0-8H7"/></svg></button><button type="button" disabled={readOnly||!ready} aria-label={t('format.underline')} title={t('format.underline')} onClick={()=>format('underline')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 4v8a6 6 0 0 0 12 0V4M4 21h16"/></svg></button><button type="button" disabled={readOnly||!ready} aria-label={t('format.bulletedList')} title={t('format.bulletedList')} onClick={()=>format('insertUnorderedList')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg></button><button type="button" disabled={readOnly||!ready} aria-label="IPA" title="IPA" onClick={()=>format('insertIpa')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4H5v16h4M15 4h4v16h-4"/></svg></button></div>,toolbarHost):null} label={t('live.notes')} hideLabel value={note.plain} html={note.html} onChange={save}/></div><span role="status">{liveSessionId?(syncStatus==='Pending save'?(ru?'Черновик · Enter для сохранения':'Draft · Enter to save'):ui(syncStatus)):ui(error?'Could not save':'Saved locally')}</span>{error&&liveSessionId&&<span role="alert">{ru?'Локальное сохранение недоступно. Не закрывайте страницу.':'Local recovery unavailable. Keep this page open.'}</span>}{liveSessionId&&syncStatus==='Could not load'&&<button type="button" onClick={()=>setLoadAttempt(n=>n+1)}>{ru?'Повторить загрузку':'Retry loading'}</button>}{liveSessionId&&syncStatus==='Could not save'&&!conflict&&ready&&!readOnly&&<button type="button" onClick={()=>void saver.current?.flush(true)}>{ru?'Повторить сохранение':'Retry saving'}</button>}{readOnly&&!conflict&&syncStatus!=='Saved'&&<button type="button" onClick={()=>void navigator.clipboard.writeText(latest.current.plain).catch(()=>{})}>{ru?'Копировать черновик':'Copy draft'}</button>}{conflict&&<div role="alert"><p>{ru?'Есть несохранённый черновик. Серверные заметки изменились или урок закрыт.':'An unsaved draft exists. Saved notes changed or the lesson is closed.'}</p><button type="button" onClick={()=>void navigator.clipboard.writeText(conflict.note.plain).catch(()=>{})}>{ru?'Копировать черновик':'Copy draft'}</button>{!readOnly&&<button type="button" onClick={()=>void recover(true)}>{ru?'Сохранить черновик вместо серверных заметок':'Replace saved notes with draft'}</button>}<button type="button" onClick={()=>void recover(false)}>{ru?'Открыть серверные заметки':'Open saved notes'}</button></div>}</aside>;
}
