import {useEffect,useState,type CSSProperties} from 'react';
import {createRoot} from 'react-dom/client';
import {LessonHeader} from '../../src/builder/LessonHeader';
import {LessonVideoPanel} from '../../src/live/video/LessonVideoPanel';
import {setLanguage,t} from '../../src/i18n';
import './classroom-video.fixture.css';
import {installClassroomTooltips} from '../../src/ui/classroomTooltips';

import {action,live,useSession} from './videoSession';
const copy={
 ru:['Имитация звонка','Начать урок','Завершить урок','Ожидаем начала урока','Урок завершён','Повторить завершение','Нет соединения. Обновите страницу.'],
 en:['Simulated call','Start lesson','Finish lesson','Waiting for lesson','Lesson finished','Retry Finish','Disconnected. Reload the page.'],
 pl:['Symulacja rozmowy','Rozpocznij lekcję','Zakończ lekcję','Oczekiwanie na lekcję','Lekcja zakończona','Ponów zakończenie','Brak połączenia. Odśwież stronę.'],
};
const en={preview:'Design preview · no call',teacher:'Teacher',student:'Student',notes:'Notes',finish:'Finish (fixture)',step:'Exercise',next:'Next',back:'Previous',theme:'Theme',name:'Your professional introduction',first:'Match the people and companies to the situations.',second:'Introduce a colleague in two sentences.'};
const ru={preview:'Макет · без звонка',teacher:'Преподаватель',student:'Ученик',notes:'Заметки',finish:'Завершить (макет)',step:'Упражнение',next:'Дальше',back:'Назад',theme:'Тема',name:'Your professional introduction',first:'Match the people and companies to the situations.',second:'Introduce a colleague in two sentences.'};
const pl={preview:'Makieta · bez połączenia',teacher:'Nauczyciel',student:'Uczeń',notes:'Notatki',finish:'Zakończ (makieta)',step:'Ćwiczenie',next:'Dalej',back:'Wstecz',theme:'Motyw',name:'Your professional introduction',first:'Match the people and companies to the situations.',second:'Introduce a colleague in two sentences.'};
function TimeLeft({expires,now}:{expires:number;now:number}){
 const [seconds,setSeconds]=useState(0);
 useEffect(()=>{
  if(!expires)return;
  const deadline=performance.now()+expires-now;
  const update=()=>setSeconds(Math.max(0,Math.ceil((deadline-performance.now())/1000)));
  update();
  const timer=setInterval(update,1000);
  return()=>clearInterval(timer);
 },[expires,now]);
 if(!expires)return null;
 return <time>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</time>;
}
function Fixture(){
 const [lang,setLang]=useState<'ru'|'en'|'pl'>('ru'),[dark,setDark]=useState(false),[mockStudent,setStudent]=useState(()=>new URLSearchParams(location.search).get('role')==='student'),[height,setHeight]=useState(112),[step,setStep]=useState(0),[mockFinished,setFinished]=useState(false),[notes,setNotes]=useState('');
 const {session,open}=useSession();
 useEffect(()=>setLanguage(lang),[lang]);
 useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';},[dark]);
 useEffect(()=>installClassroomTooltips(),[]);
 const [retry,setRetry]=useState(false);
 const l={ru,en,pl}[lang],c=copy[lang];
 if(live&&!session)return <p role="status">{c[6]}</p>;
 const student=session?session.role==='student':mockStudent;
 const finished=session?session.phase==='finished':mockFinished;
 const started=session?.phase==='active';
 async function confirmAction(){
  if(!live){setFinished(true);return;}
  const finish=started||finished;
  if(!window.confirm(c[finish?2:1]+'?'))return;
  try{await action(finish?'finish':'start');setRetry(false);}
  catch{setRetry(true);}
 }
 const panel=(!live||open)&&<LessonVideoPanel accountId="fixture" key={student?'student':'teacher'}
  ownName={student?'Student':'Teacher'} displayOwnName={session?.name} peerName={session?.peer||(student?'Teacher':'Student')}
  admit={started?()=>action('join'):undefined} demo={!live} finished={finished} role={student?'student':'teacher'}/>;
 const provider=session?.provider==='daily'?t('video.providerDaily'):t('video.providerMock');
 const notesEmpty=t('video.emptyNotes');
 const cabinet={ru:['Мой словарь','Мой блокнот'],en:['My Vocabulary','My Notebook'],pl:['Mój słownik','Mój notatnik']}[lang];
 return <div className="lab149" data-role={student?'student':'teacher'} data-theme={dark?'dark':'light'} data-video-mode={live?'live':'mock'} style={{'--pp149-fixture-h':height+'px'} as CSSProperties} lang={lang}>
  <div className="lab149-options">
   <strong>{live?provider:l.preview}</strong>
   <div><button type="button" onClick={()=>setStudent(v=>!v)} disabled={live}>{student?l.student:l.teacher}</button>
    <button type="button" onClick={()=>setDark(v=>!v)} aria-pressed={dark}>{l.theme}</button>
    <select aria-label="RU / EN / PL" value={lang} onChange={e=>setLang(e.target.value as typeof lang)}><option value="ru">RU</option><option value="en">EN</option><option value="pl">PL</option></select>
    <select aria-label="Video height" value={height} onChange={e=>setHeight(Number(e.target.value))}>{[96,112,128].map(h=><option key={h} value={h}>{h} px</option>)}</select>
   </div>
  </div>
  <LessonHeader className="lab149-header" heading={{title:l.name,titleControl:l.name,breadcrumb:<span>ProfiProfit · </span>,section:'Warm-up / Lead-in',cefr:'A2',duration:0,extra:<div className="lab149-head-right">
   {!student&&panel}
   <div className="lab149-actions">{session&&!finished&&<TimeLeft expires={session.expires} now={session.now}/>}{student?<>{cabinet.map(text=><span className="lab149-shell-label" key={text}>{text}</span>)}</>:<button type="button" disabled={finished&&!retry} onClick={()=>void confirmAction()}>{live?(finished&&retry?c[5]:c[started||finished?2:1]):l.finish}</button>}</div>
  </div>}}/>
  {retry&&<p role="alert">{c[6]}</p>}
  <div className="lab149-work">
   {live&&!started?<article><h2>{l.name}</h2><p>{c[finished?4:3]}</p></article>:<article><nav aria-label={l.step} className="lab149-nav"><button type="button" disabled={step===0} onClick={()=>setStep(0)}>{l.back}</button><span>{l.step} {step+1} / 2</span><button type="button" disabled={step===1} onClick={()=>setStep(1)}>{l.next}</button></nav>
    <h2>{step===0?l.first:l.second}</h2>
    <div hidden={step!==0} className="lab149-matches">{['A bank hires your IT company.','A developer works with you.','A company provides equipment.'].map(x=><label key={x}>{x}<select defaultValue=""><option value="">…</option><option>Customer</option><option>Colleague</option><option>Supplier</option></select></label>)}</div>
    <textarea hidden={step!==1} aria-label={l.second} rows={4}/>
   </article>}<div className="lab149-side">{student&&!finished&&<aside className="lab149-student-call pp149-student-call">{panel}</aside>}{(!live||started)&&<aside className="lab149-notes" aria-label={l.notes}>{student?<div className="lab149-notes-read" tabIndex={0} role="region" aria-label={l.notes}>{notes.trim()?notes:<span className="lab149-notes-empty">{notesEmpty}</span>}</div>:<><h2>{l.notes}</h2><textarea aria-label={l.notes} rows={8} value={notes} onChange={e=>setNotes(e.target.value)}/></>}</aside>}</div>
  </div>
 </div>;
}
createRoot(document.getElementById('pp149-root')!).render(<Fixture/>);
