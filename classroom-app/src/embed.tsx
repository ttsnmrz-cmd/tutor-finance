import React from 'react';
import {createRoot} from 'react-dom/client';
import type {SupabaseClient} from '@supabase/supabase-js';
import {setProfiProfitSupabase} from './supabase';
import {setLanguage} from './i18n';
import {MaterialsLibraryPreview} from './materials/MaterialsLibraryPreview';
import {ExercisePreview} from './builder/ExercisePreview';
import type {Plan} from './planning/model';
declare global {interface Window {mountProfiProfitMaterials?: (target:HTMLElement,userId:string,client:SupabaseClient)=>()=>void}}
window.mountProfiProfitMaterials=(target,userId,client)=>{
 setProfiProfitSupabase(client);
 target.setAttribute('data-classroom-root','');
 const syncLanguage=()=>{const preferred=localStorage.getItem('profiprofit-language');setLanguage(preferred==='en'?'en':'ru');};
 syncLanguage();
 window.addEventListener('profiprofit:language',syncLanguage);
 const root=createRoot(target);
 root.render(<React.StrictMode><MaterialsLibraryPreview user={userId} onOld={()=>{}}/></React.StrictMode>);
 return ()=>{window.removeEventListener('profiprofit:language',syncLanguage);root.unmount();target.removeAttribute('data-classroom-root');};
};

// Reuse the same interactive exercise renderer for the public student cabinet.
// Student data is provided by the scoped public RPC, never by teacher repository access.
(window as Window & {mountProfiProfitStudentLesson?:(target:HTMLElement,plan:Plan,client:SupabaseClient,liveSessionId?:string,lessonId?:number,snapshotId?:string,studentId?:string,readOnly?:boolean)=>()=>void}).mountProfiProfitStudentLesson=(target,plan,client,liveSessionId,lessonId,snapshotId,studentId,readOnly)=>{
 setProfiProfitSupabase(client);
 target.setAttribute('data-classroom-root','');
 target.classList.add('profiprofit-student-lesson');
 const root=createRoot(target);
 root.render(<React.StrictMode><ExercisePreview plan={plan} selected={plan.blocks?.[0]?.id||''} onBack={()=>{}} scopeKey={'student:'+(liveSessionId||crypto.randomUUID())+':'+(snapshotId||'legacy')+':'+(studentId||'unknown')} snapshotReadOnly={!!readOnly} studentMode assetScope={'public-image:'+JSON.stringify({studentId:new URLSearchParams(location.search).get('student'),lessonId})} liveSessionId={liveSessionId}/></React.StrictMode>);
 return ()=>root.unmount();
};

type HomeworkOptions={id:string;answers:Record<string,unknown>;readOnly:boolean;onChange:(answers:Record<string,unknown>)=>void};
(window as Window & {mountProfiProfitHomework?:(target:HTMLElement,plan:Plan,client:SupabaseClient,options:HomeworkOptions)=>()=>void}).mountProfiProfitHomework=(target,plan,client,options)=>{
 setProfiProfitSupabase(client);
 target.setAttribute('data-classroom-root','');
 target.classList.add('profiprofit-student-lesson');
 setLanguage(localStorage.getItem('profiprofit-language')==='en'?'en':'ru');
 const root=createRoot(target);
 root.render(<ExercisePreview plan={plan} selected={plan.blocks?.[0]?.id||''} onBack={()=>{}} scopeKey={'homework:'+options.id} studentMode assetScope={options.id.startsWith('review:')?'':'public-image:'+JSON.stringify({studentId:new URLSearchParams(location.search).get('student'),assignmentId:options.id})} homework={options}/>);
 return ()=>root.unmount();
};

import {StudentNotebook} from './builder/StudentNotebook';
(window as Window & {mountProfiProfitNotebook?:(target:HTMLElement,accessToken:string,client:SupabaseClient,onClose:()=>void,initialText?:string)=>()=>void}).mountProfiProfitNotebook=(target,accessToken,client,onClose,initialText)=>{
 setProfiProfitSupabase(client);
 setLanguage(localStorage.getItem('profiprofit-language')==='en'?'en':'ru');
 target.setAttribute('data-classroom-root','');
 const root=createRoot(target);
 root.render(<StudentNotebook client={client} accessToken={accessToken} onClose={onClose} initialText={initialText}/>);
 return ()=>root.unmount();
};

// Shell may keep the old header action until the matching Classroom bundle is loaded.
(window as Window&{ppNotebookInClassroomToolbar?:boolean}).ppNotebookInClassroomToolbar=true;

import {StudentVocabulary} from './builder/StudentVocabulary';
(window as Window&{mountProfiProfitVocabulary?:(target:HTMLElement,token:string,client:SupabaseClient,onClose:()=>void)=>()=>void}).mountProfiProfitVocabulary=(target,token,client,onClose)=>{
 setLanguage(localStorage.getItem('profiprofit-language')==='en'?'en':'ru');
 target.setAttribute('data-classroom-root','');const root=createRoot(target);
 root.render(<StudentVocabulary client={client} token={token} onClose={onClose}/>);return ()=>root.unmount();
};

import {captureVocabularyWord} from './builder/vocabularyCapture';
(window as Window&{ppCaptureVocabularyWord?:typeof captureVocabularyWord}).ppCaptureVocabularyWord=captureVocabularyWord;

import {TeacherProfile} from './profile/TeacherProfile';
(window as Window&{mountProfiProfitTeacherProfile?:(target:HTMLElement,client:SupabaseClient,identity:{user?:string;token?:string},onClose:()=>void)=>()=>void}).mountProfiProfitTeacherProfile=(target,client,identity,onClose)=>{
 setLanguage(localStorage.getItem('profiprofit-language')==='en'?'en':'ru');
 target.setAttribute('data-classroom-root','');const root=createRoot(target);
 root.render(<TeacherProfile client={client} {...identity} onClose={onClose}/>);return ()=>root.unmount();
};
