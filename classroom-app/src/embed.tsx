import React from 'react';
import {InstructionTeacher} from './exchange/AIInstructions';
import {createRoot} from 'react-dom/client';
import type {SupabaseClient} from '@supabase/supabase-js';
import {setProfiProfitSupabase} from './supabase';
import {setLanguage,normalizeLanguage} from './i18n';
import {MaterialsLibraryPreview} from './materials/MaterialsLibraryPreview';
import {ExercisePreview} from './builder/ExercisePreview';
import {mountStudentNotesWidth} from './builder/NotesWidthHandle';
import type {Plan} from './planning/model';
import {isReserveOnlyStudentUpdate} from './planning/reserveStudentUpdate';
import {StudentTests} from './diagnostics/StudentTests';
import {TeacherProgress} from './diagnostics/TeacherProgress';
import {installClassroomTooltips} from './ui/classroomTooltips';
installClassroomTooltips();
type StudentLessonCleanup=(()=>void)&{updateReservePlan?:(next:Plan)=>boolean};
declare global {interface Window {mountProfiProfitMaterials?: (target:HTMLElement,userId:string,client:SupabaseClient)=>()=>void}}
window.mountProfiProfitMaterials=(target,userId,client)=>{
 setProfiProfitSupabase(client);
 target.setAttribute('data-classroom-root','');
 const syncLanguage=()=>{const preferred=localStorage.getItem('profiprofit-language');setLanguage(normalizeLanguage(preferred));};
 syncLanguage();
 window.addEventListener('profiprofit:language',syncLanguage);
 const root=createRoot(target);
 root.render(<React.StrictMode><InstructionTeacher.Provider key={userId} value={userId}><MaterialsLibraryPreview user={userId} onOld={()=>{}}/></InstructionTeacher.Provider></React.StrictMode>);
 return ()=>{window.removeEventListener('profiprofit:language',syncLanguage);root.unmount();target.removeAttribute('data-classroom-root');};
};

import {LessonVideoPanel,LessonVideoPlaceholder} from './live/video/LessonVideoPanel';

if (import.meta.env.VITE_PP149_VIDEO_ENABLED === 'true') {
 const videoWindow = window as Window & {
  mountProfiProfitStudentVideo?: (target: HTMLElement, client: SupabaseClient, options: {
   lessonId: number; studentId?: string; accessToken: string; startsAt: number; active: boolean;
  }) => () => void;
  mountProfiProfitTeacherDeviceCheck?: (target: HTMLElement, startsAt: number, teacherId?: string) => () => void;
 };
 function mountVideo(target: HTMLElement, startsAt: number, panel: React.ComponentProps<typeof LessonVideoPanel>) {
  setLanguage(normalizeLanguage(localStorage.getItem('profiprofit-language')));
  const root = createRoot(target);
  const opensAt = startsAt - 5 * 60_000;
  let timer: number | undefined;
  function render() {
   const remaining = opensAt - Date.now();
   target.hidden = remaining > 0 && panel.role !== 'student';
   if (remaining > 0) {
    if(panel.role === 'student')root.render(<LessonVideoPlaceholder/>);
    timer = window.setTimeout(render, Math.min(remaining, 2147483647));
    return;
   }
   root.render(<LessonVideoPanel {...panel}/>);
  }
  render();
  return () => {
   clearTimeout(timer);
   root.unmount();
   target.hidden = true;
  };
 }
 videoWindow.mountProfiProfitStudentVideo = (target, client, {lessonId, studentId, accessToken, startsAt, active}) => {
  const admit = active ? async () => {
   const {data, error} = await client.functions.invoke('classroom-video', {
    body: {action: 'join', lessonId, accessToken},
   });
   if (error || typeof data?.url !== 'string' || typeof data?.token !== 'string') {
    throw new Error('Video call unavailable');
   }
   return {url: data.url, token: data.token};
  } : undefined;
  return mountVideo(target, startsAt, {role: 'student', accountId:studentId, ownName: 'Student', peerName: '', admit});
 };
 videoWindow.mountProfiProfitTeacherDeviceCheck = (target, startsAt, teacherId) =>
  mountVideo(target, startsAt, {role: 'teacher', accountId:teacherId, ownName: 'Teacher', peerName: ''});
}

// Reuse the same interactive exercise renderer for the public student cabinet.
// Student data is provided by the scoped public RPC, never by teacher repository access.
(window as Window & {mountProfiProfitStudentLesson?:(target:HTMLElement,plan:Plan,client:SupabaseClient,liveSessionId?:string,lessonId?:number,snapshotId?:string,studentId?:string,readOnly?:boolean,calendarLesson?:import('./planning/lessonPace').CalendarLessonTiming,onFinished?:()=>void)=>StudentLessonCleanup}).mountProfiProfitStudentLesson=(target,plan,client,liveSessionId,lessonId,snapshotId,studentId,readOnly,calendarLesson,onFinished)=>{
 setProfiProfitSupabase(client);
 target.setAttribute('data-classroom-root','');
 target.classList.add('profiprofit-student-lesson');
 const root=createRoot(target);
 let currentPlan=plan,closed=false;
 const scope='student:'+(liveSessionId||crypto.randomUUID())+':'+(snapshotId||'legacy')+':'+(studentId||'unknown');
 const render=()=>root.render(<React.StrictMode><ExercisePreview plan={currentPlan} selected={plan.blocks?.[0]?.id||''} onBack={()=>{}} scopeKey={scope} snapshotReadOnly={!!readOnly} calendarLesson={calendarLesson} onFinished={onFinished} studentMode assetScope={'public-image:'+JSON.stringify({studentId:new URLSearchParams(location.search).get('student'),lessonId})} liveSessionId={liveSessionId}/></React.StrictMode>);
 render();
 const cleanupWidth=mountStudentNotesWidth(target);
 const cleanup:StudentLessonCleanup=()=>{closed=true;cleanupWidth();root.unmount();};
 cleanup.updateReservePlan=next=>{if(closed||readOnly||!snapshotId||!liveSessionId||!isReserveOnlyStudentUpdate(currentPlan,next))return false;currentPlan=next;render();return true;};
 return cleanup;
};

type HomeworkOptions={id:string;answers:Record<string,unknown>;readOnly:boolean;onChange:(answers:Record<string,unknown>,immediate?:boolean)=>void};
(window as Window & {mountProfiProfitHomework?:(target:HTMLElement,plan:Plan,client:SupabaseClient,options:HomeworkOptions)=>()=>void}).mountProfiProfitHomework=(target,plan,client,options)=>{
 setProfiProfitSupabase(client);
 target.setAttribute('data-classroom-root','');
 target.classList.add('profiprofit-student-lesson');
 setLanguage(normalizeLanguage(localStorage.getItem('profiprofit-language')));
 const root=createRoot(target);
 root.render(<ExercisePreview plan={plan} selected={plan.blocks?.[0]?.id||''} onBack={()=>{}} scopeKey={'homework:'+options.id} studentMode assetScope={options.id.startsWith('review:')?'':'public-image:'+JSON.stringify({studentId:new URLSearchParams(location.search).get('student'),assignmentId:options.id})} homework={options}/>);
 return ()=>root.unmount();
};

declare global {
 interface Window {
  mountProfiProfitStudentTests?: (target:HTMLElement,client:SupabaseClient,token:string,storageKey:string,resumeId:string|undefined,onClose:()=>void)=>()=>void;
  mountProfiProfitDiagnosticProgress?: (target:HTMLElement,studentId:string,client:SupabaseClient)=>()=>void;
 }
}
window.mountProfiProfitStudentTests=(target,client,token,storageKey,resumeId,onClose)=>{
 setLanguage(normalizeLanguage(document.documentElement.lang));
 const root=createRoot(target);
 root.render(<StudentTests client={client} token={token} storageKey={storageKey} resumeId={resumeId} onClose={onClose}/>);
 return ()=>root.unmount();
};
window.mountProfiProfitDiagnosticProgress=(target,studentId,client)=>{
 setLanguage(normalizeLanguage(document.documentElement.lang));
 target.setAttribute('data-classroom-root','');
 const root=createRoot(target);
 const materials=document.getElementById('classroom-materials-root');
 const nav=document.querySelector<HTMLButtonElement>('[data-native-tab="materials"]');
 const openTests=materials&&nav&&!nav.disabled&&!nav.hidden&&nav.getAttribute('aria-disabled')!=='true'?()=>{
   // A cold library consumes the request on mount. A warm one handles it immediately.
   materials.dataset.openDiagnostics='true';
   nav.click();
   materials.dispatchEvent(new Event('profiprofit:open-diagnostics'));
 }:undefined;
 const filterSlot=target.closest('#native-student-detail')?.querySelector<HTMLElement>('.pp-progress-filter-slot');
 root.render(<TeacherProgress filterSlot={filterSlot} client={client} studentId={studentId} openTests={openTests}/>);
 return ()=>{root.unmount();target.removeAttribute('data-classroom-root');};
};

import {StudentNotebook} from './builder/StudentNotebook';
(window as Window & {mountProfiProfitNotebook?:(target:HTMLElement,accessToken:string,client:SupabaseClient,onClose:()=>void,initialText?:string)=>()=>void}).mountProfiProfitNotebook=(target,accessToken,client,onClose,initialText)=>{
 setProfiProfitSupabase(client);
 setLanguage(normalizeLanguage(localStorage.getItem('profiprofit-language')));
 target.setAttribute('data-classroom-root','');
 const root=createRoot(target);
 root.render(<StudentNotebook client={client} accessToken={accessToken} onClose={onClose} initialText={initialText}/>);
 return ()=>root.unmount();
};

// Shell may keep the old header action until the matching Classroom bundle is loaded.
(window as Window&{ppNotebookInClassroomToolbar?:boolean}).ppNotebookInClassroomToolbar=true;

import {StudentVocabulary} from './builder/StudentVocabulary';
import {VocabularyV2Workspace} from './builder/VocabularyV2Workspace';
import {createReferenceLookup} from './builder/vocabularyMeaningModel';
import {localVocabularyV2Enabled} from './builder/vocabularyStagingGate';
import type {VocabularySource} from './builder/vocabularyCapture';
(window as Window&{mountProfiProfitVocabulary?:(target:HTMLElement,token:string,client:SupabaseClient,onClose:()=>void,initialWord?:string,source?:VocabularySource)=>()=>void}).mountProfiProfitVocabulary=(target,token,client,onClose,initialWord,source)=>{
 setLanguage(normalizeLanguage(localStorage.getItem('profiprofit-language')));
 target.setAttribute('data-classroom-root','');const root=createRoot(target);
 const production=location.origin==='https://profiprofit.com'&&(client as unknown as {supabaseUrl?:string}).supabaseUrl?.replace(/\/$/,'')==='https://dmasuczggcxzrxasgoov.supabase.co';
 const localV2=localVocabularyV2Enabled(import.meta.env.VITE_PP_VOCABULARY_V2_STAGING,location.origin,(client as unknown as {supabaseUrl?:string}).supabaseUrl,location.pathname);
 if(production||localV2){
  const pages=location.origin==='https://ttsnmrz-cmd.github.io';
  const english=createReferenceLookup(production?'/vocabulary-reference/en-v2-01/':pages?'/profiprofit-staging/vocabulary/en-v2-01/':'/vocabulary-reference/v2-3120bec/');
  const polish=pages?createReferenceLookup('/profiprofit-staging/vocabulary/sample/'):null;
  const lookup=(word:string,signal:AbortSignal,study?:string|null)=>
   (study==='pl'&&polish?polish:english)(word,signal);
  root.render(<VocabularyV2Workspace client={client} token={token} onClose={onClose} initialWord={initialWord} source={source} lookup={lookup}/>);}
 else root.render(<StudentVocabulary client={client} token={token} onClose={onClose} initialWord={initialWord} source={source}/>);return ()=>root.unmount();
};

import {captureVocabularyWord} from './builder/vocabularyCapture';
(window as Window&{ppCaptureVocabularyWord?:typeof captureVocabularyWord}).ppCaptureVocabularyWord=captureVocabularyWord;

import {CoverSlide} from './builder/LessonCover';
type WaitingCover=React.ComponentProps<typeof CoverSlide>['plan'];
(window as Window&{mountProfiProfitCover?:(host:HTMLElement,plan:WaitingCover,url?:string)=>()=>void}).mountProfiProfitCover=(host,plan,url)=>{
 setLanguage(normalizeLanguage(localStorage.getItem('profiprofit-language')));
 host.setAttribute('data-classroom-root','');
 const root=createRoot(host);
 root.render(<CoverSlide plan={plan} signedUrl={url}/>);
 return ()=>root.unmount();
};
