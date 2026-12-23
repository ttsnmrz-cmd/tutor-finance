import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {SubmitConfirmation} from './SubmitConfirmation';
import {t,useLanguage} from '../i18n';
import type {DiagnosticTest} from './model';
import type {AudioIndex} from './audioIndex';
import {TeacherRecording} from './DiagnosticAudio';
import {DiagnosticExerciseView} from './DiagnosticExerciseView';
import {DiagnosticNavigation} from './DiagnosticNavigation';

// Mount only the presentation. Closing the dialog discards this entire answer set.
export function StudentPreview({test,initialIndex,audio,onReturn,onList}:{
 test:DiagnosticTest;initialIndex:number;audio?:AudioIndex;onReturn:()=>void;onList:()=>void;
}){
 const language=useLanguage();
 const dialog=useRef<HTMLDialogElement>(null);
 const body=useRef<HTMLDivElement>(null);
 const [index,setIndex]=useState(initialIndex);
 const [confirm,setConfirm]=useState(false);
 const [flagMissing,setFlagMissing]=useState(false);
 const [notice,setNotice]=useState(false);
 const [answers,setAnswers]=useState<Record<string,string>>({});
 const valueFor=({id}:{id:string})=>Object.hasOwn(answers,id)?answers[id]:'';
 const {id,number,prompt,sentences,units}=test.exercises[index];
 const file=audio&&Object.hasOwn(audio,id)?audio[id]:undefined;
 const exercise={id,number,prompt,sentences:sentences?.map(({number,prompt})=>({number,prompt})),
  units:units.map(({id,number,kind,prompt,options,key})=>({id,number,kind,prompt,options,
   choiceCount:kind==='choice'||kind==='inline-choice'?key?.accepted.length:undefined}))};
 useLayoutEffect(()=>{
  const el=dialog.current!;
  el.showModal();
  return ()=>el.close();
 },[]);
 useLayoutEffect(()=>{if(body.current)body.current.scrollTop=0;},[index]);
 const navigation=(bottom=false)=><DiagnosticNavigation exercises={test.exercises} activeIndex={index}
  flagMissing={flagMissing} bottom={bottom} valueFor={valueFor} navigate={next=>setIndex(test.exercises.findIndex(e=>e.id===next))}/>;
 return createPortal(<dialog ref={dialog} id="pp-student-tests-dialog" className="app-card pp-diagnostic-trial"
   aria-labelledby="pp-student-tests-title" onCancel={event=>{event.preventDefault();onReturn();}}>
  <section className="pp-student-tests" data-view="exercise">
   <header className="pp-tests-heading">
    <div className="pp-tests-row pp-tests-heading-actions">
     <button type="button" className="pp-student-return" onClick={onList}>‹ {t('diagnostic.studentBack')}</button>
     <button type="button" className="pp-student-return pp-tests-close" aria-label={t('guide.closeLabel')} onClick={onList}>×</button>
    </div>
    <h2 id="pp-student-tests-title">{test.title}</h2>
    <div className="pp-tests-row pp-tests-meta" role="status">
     {notice?{en:'This is a preview. Answers were not sent.',ru:'Это предпросмотр. Ответы не отправлены.',pl:'To jest podgląd. Odpowiedzi nie zostały wysłane.'}[language]:{en:'Preview · Answers are not saved',ru:'Предпросмотр · Ответы не сохраняются',pl:'Podgląd · Odpowiedzi nie są zapisywane'}[language]}
    </div>
    {navigation()}
   </header>
   <div className="pp-tests-body" ref={body}>
    <DiagnosticExerciseView key={id} flagMissing={flagMissing} exercise={exercise}
     audio={file&&<TeacherRecording path={file.path}/>} valueFor={valueFor}
     onChange={(unit,answer)=>setAnswers(previous=>({...previous,[unit]:answer}))}/>
    {navigation(true)}
   </div>
   <footer className="pp-tests-row pp-tests-footer">
     <button type="button" className="pp-student-return" onClick={onReturn}>
      ‹ {{en:'Exit preview',ru:'Выйти из просмотра',pl:'Zamknij podgląd'}[language]}
     </button>
     <button type="button" className="pp-student-join" onClick={()=>{setNotice(false);setFlagMissing(true);setConfirm(true);}}>{t('diagnostic.studentSubmit')}</button>
   </footer>
   {confirm&&<SubmitConfirmation exercises={test.exercises} valueFor={valueFor}
    onCancel={()=>setConfirm(false)} onConfirm={()=>{setConfirm(false);setNotice(true);}}/>}
  </section>
 </dialog>,document.body);
}
