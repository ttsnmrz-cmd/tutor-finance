import {useState,type CSSProperties} from 'react';
import {createRoot} from 'react-dom/client';
import {LessonHeader} from '../../src/builder/LessonHeader';
import {LessonVideoPanel} from '../../src/live/video/LessonVideoPanel';
import './classroom-video.fixture.css';

const loopback=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const en={preview:'Design preview · no call',live:'Local media test',teacher:'Teacher',student:'Student',trial:'Media test',mock:'Layout',notes:'Notes',finish:'Finish (fixture)',room:'Temporary Daily room',token:'Private room ticket (local only)',apply:'Use room',step:'Exercise',next:'Next',back:'Previous',theme:'Theme',delayed:'This fixture never ends the remote room.',name:'Your professional introduction',first:'Match the people and companies to the situations.',second:'Introduce a colleague in two sentences.'};
const ru={preview:'Макет · без звонка',live:'Локальный тест звонка',teacher:'Преподаватель',student:'Ученик',trial:'Тест звонка',mock:'Макет',notes:'Заметки',finish:'Завершить (макет)',room:'Временная комната Daily',token:'Пропуск закрытой комнаты (только локально)',apply:'Выбрать комнату',step:'Упражнение',next:'Дальше',back:'Назад',theme:'Тема',delayed:'Макет не завершает комнату у второго участника.',name:'Your professional introduction',first:'Match the people and companies to the situations.',second:'Introduce a colleague in two sentences.'};
const pl={preview:'Makieta · bez połączenia',live:'Lokalny test rozmowy',teacher:'Nauczyciel',student:'Uczeń',trial:'Test rozmowy',mock:'Makieta',notes:'Notatki',finish:'Zakończ (makieta)',room:'Tymczasowy pokój Daily',token:'Token prywatnego pokoju (lokalnie)',apply:'Wybierz pokój',step:'Ćwiczenie',next:'Dalej',back:'Wstecz',theme:'Motyw',delayed:'Makieta nie kończy pokoju u drugiego uczestnika.',name:'Your professional introduction',first:'Match the people and companies to the situations.',second:'Introduce a colleague in two sentences.'};
function Fixture(){
 const [lang,setLang]=useState<'ru'|'en'|'pl'>('ru'),[dark,setDark]=useState(false),[student,setStudent]=useState(false),[height,setHeight]=useState(112),[step,setStep]=useState(0),[finished,setFinished]=useState(false),[notes,setNotes]=useState(''),[layoutLive,setLive]=useState(false),[session,chooseSession]=useState<{url:string;token?:string}|null>(null);
 const l={ru,en,pl}[lang],live=loopback&&layoutLive;
 const name=student?'Alex':'Taylor',peer=student?'Taylor':'Alex';
 const panel=<LessonVideoPanel key={(live?'live':'mock')+(student?'student':'teacher')} lang={lang} ownName={name} peerName={peer} room={live?session?.url:undefined} token={live?session?.token:undefined} demo={!live} finished={finished} role={student?'student':'teacher'}/>;
 const notesEmpty={ru:'Здесь появятся заметки преподавателя.',en:'Teacher notes will appear here.',pl:'Tu pojawią się notatki nauczyciela.'}[lang];
 const cabinet={ru:['Мой словарь','Мой блокнот'],en:['My Vocabulary','My Notebook'],pl:['Mój słownik','Mój notatnik']}[lang];
 return <div className="lab149" data-role={student?'student':'teacher'} data-theme={dark?'dark':'light'} data-video-mode={live?'live':'mock'} style={{'--pp149-fixture-h':height+'px'} as CSSProperties} lang={lang}>
  <div className="lab149-options">
   <strong>{live?l.live:l.preview}</strong>
   <div><button type="button" onClick={()=>setStudent(v=>!v)} disabled={live&&Boolean(session)}>{student?l.student:l.teacher}</button>
    <button type="button" onClick={()=>setDark(v=>!v)} aria-pressed={dark}>{l.theme}</button>
    <select aria-label="RU / EN / PL" value={lang} onChange={e=>setLang(e.target.value as typeof lang)}><option value="ru">RU</option><option value="en">EN</option><option value="pl">PL</option></select>
    <select aria-label="Video height" value={height} onChange={e=>setHeight(Number(e.target.value))}>{[96,112,128].map(h=><option key={h} value={h}>{h} px</option>)}</select>
    {loopback&&<button type="button" onClick={()=>{setLive(v=>!v);chooseSession(null);setFinished(false)}}>{live?l.mock:l.trial}</button>}
   </div>
  </div>
  {live&&!session&&<form className="lab149-in" onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);chooseSession({url:String(d.get('room')||''),token:String(d.get('token')||'')||undefined});}}>
   <label>{l.room}<input required type="url" name="room" autoComplete="off"/></label>
   <label>{l.token}<input name="token" autoComplete="off" type="password"/></label>
   <button type="submit">{l.apply}</button>
  </form>}
  <LessonHeader className="lab149-header" heading={{title:l.name,titleControl:l.name,breadcrumb:<span>ProfiProfit · </span>,section:'Warm-up / Lead-in',cefr:'A2',duration:0,extra:<div className="lab149-head-right">
   {!student&&panel}
   <div className="lab149-actions"><time>24:35</time>{student?<>{cabinet.map(text=><span className="lab149-shell-label" key={text}>{text}</span>)}</>:<button type="button" disabled={finished} onClick={()=>setFinished(true)}>{l.finish}</button>}</div>
  </div>}}/>
  {live&&<p className="lab149-notice">{l.delayed}</p>}
  <div className="lab149-work">
   <article><nav aria-label={l.step} className="lab149-nav"><button type="button" disabled={step===0} onClick={()=>setStep(0)}>{l.back}</button><span>{l.step} {step+1} / 2</span><button type="button" disabled={step===1} onClick={()=>setStep(1)}>{l.next}</button></nav>
    <h2>{step===0?l.first:l.second}</h2>
    <div hidden={step!==0} className="lab149-matches">{['A bank hires your IT company.','A developer works with you.','A company provides equipment.'].map(x=><label key={x}>{x}<select defaultValue=""><option value="">…</option><option>Customer</option><option>Colleague</option><option>Supplier</option></select></label>)}</div>
    <textarea hidden={step!==1} aria-label={l.second} rows={4}/>
   </article><div className="lab149-side">{student&&!finished&&<aside className="lab149-student-call">{panel}</aside>}<aside className="lab149-notes" aria-label={l.notes}>{student?<div className="lab149-notes-read" tabIndex={0} role="region" aria-label={l.notes}>{notes.trim()?notes:<span className="lab149-notes-empty">{notesEmpty}</span>}</div>:<><h2>{l.notes}</h2><textarea aria-label={l.notes} rows={8} value={notes} onChange={e=>setNotes(e.target.value)}/></>}</aside></div>
  </div>
 </div>;
}
createRoot(document.getElementById('pp149-root')!).render(<Fixture/>);
