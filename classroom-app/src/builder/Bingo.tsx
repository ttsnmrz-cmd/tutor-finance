import {t,useLanguage,getLanguage} from '../i18n';
import {useState,useEffect,useRef} from 'react';
import {isPicture} from './vocabularyModel';
import {VocabularySets} from './VocabularySets';
import {FillerCelebration} from './FillerCelebration';
import {canMarkBingoWord,bingoRoundComplete,MAX_MISTAKES} from './plannedGame';
export type BingoState={round:string;pool:string[][];size:number;mode:'words'|'pictures'|'translations';sources?:{id:string;name:string}[];goal:'line'|'full';teacher:string[][];student:string[][];teacherMarks:number[];studentMarks:number[];studentMistakes?:number;called?:string[];listenOnly?:boolean;finished?:boolean};
const shuffle=<T,>(a:T[])=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b;};
const defaults='one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five'.split(' ').map((w,i)=>[w,String(i+1)]);
export function newBingo(pool=defaults,size=3,mode:BingoState['mode']='words',goal:BingoState['goal']='line'):BingoState{const n=size*size;const teacher=shuffle(pool).slice(0,n);let student=shuffle(pool).slice(0,n);if(student.every((p,i)=>p[0]===teacher[i][0]))student=[...student.slice(1),student[0]];return {round:crypto.randomUUID(),pool,size,mode,goal,teacher,student,teacherMarks:[],studentMarks:[],studentMistakes:0,called:[]};}
function won(m:number[],n:number,goal:BingoState['goal']){if(goal==='full')return m.length===n*n;const lines=Array.from({length:n},(_,i)=>[Array.from({length:n},(_,j)=>i*n+j),Array.from({length:n},(_,j)=>j*n+i)]).flat();lines.push(Array.from({length:n},(_,i)=>i*(n+1)),Array.from({length:n},(_,i)=>(i+1)*(n-1)));return lines.some(l=>l.every(i=>m.includes(i)));}
export function Bingo({state:s,studentMode,showSettings=true,solo=false,readOnly=false,mistakes,onMistake,onNewRound,onChange,studentReady,onStartedChange,mirrorStudent=false,closeSettings}:{state:BingoState;studentMode:boolean;showSettings?:boolean;solo?:boolean;readOnly?:boolean;mistakes?:number;onMistake?:(index:number)=>void;onNewRound?:()=>void;onChange:(s:BingoState)=>void;studentReady?:boolean;onStartedChange?:(started:boolean)=>void;mirrorStudent?:boolean;closeSettings?:()=>void}){
useLanguage();
const lang=getLanguage();
const [options,configure]=useState(()=>({size:s.size,mode:s.mode,goal:s.goal,listenOnly:!!s.listenOnly,pool:s.pool,sources:s.sources||[]}));
const [custom,setCustom]=useState(''),[library,setLibrary]=useState(false),[error,setError]=useState('');
const labels={en:{start:'Start game',intro:'Start the game to hear the words.',retry:'Try sound again',failed:'No sound? Try again or ask your teacher to read the word.',teacherFailed:'Sound could not play. Try again or read the word aloud.'},ru:{start:'Начать игру',intro:'Начни игру, чтобы слышать слова.',retry:'Повторить попытку',failed:'Нет звука? Попробуй ещё раз или попроси учителя произнести слово.',teacherFailed:'Не удалось озвучить слово. Повторите попытку или произнесите его сами.'},pl:{start:'Rozpocznij grę',intro:'Rozpocznij grę, aby słyszeć słowa.',retry:'Spróbuj ponownie',failed:'Brak dźwięku? Spróbuj ponownie lub poproś nauczyciela o przeczytanie słowa.',teacherFailed:'Nie udało się odtworzyć słowa. Spróbuj ponownie lub przeczytaj je na głos.'}}[lang];
const called=s.called||[],last=called[called.length-1],remaining=s.pool.filter(p=>!called.includes(p[0]));
const resultCard=solo&&!studentMode?s.teacher:s.student,resultMarks=solo&&!studentMode?s.teacherMarks:s.studentMarks;
const outOfLives=mistakes!==undefined&&mistakes>=MAX_MISTAKES;
const complete=bingoRoundComplete(called,s.pool,resultCard,resultMarks,s.finished,mistakes);
const lastDraw=called.length>0&&remaining.length===0;
const resultWon=!outOfLives&&won(resultMarks,s.size,s.goal);
const ending={en:{finish:'Finish round',last:'Last word — find its card!',complete:'Round complete!',out:'No lives left!',again:'Let’s try again!',great:'Great job!',encourage:'Good effort! Keep practising.',matched:'Matched cards'},ru:{finish:'Завершить раунд',last:'Последнее слово — найди карточку!',complete:'Раунд завершён!',out:'Жизни закончились!',again:'Попробуем ещё раз!',great:'Отличная работа!',encourage:'Молодец! Продолжай тренироваться.',matched:'Отмечено карточек'},pl:{finish:'Zakończ rundę',last:'Ostatnie słowo — znajdź kartę!',complete:'Runda zakończona!',out:'Koniec żyć!',again:'Spróbujmy jeszcze raz!',great:'Świetna robota!',encourage:'Dobra próba! Ćwicz dalej.',matched:'Zaznaczone karty'}}[lang];
const liveStudent=studentMode&&!solo&&!readOnly;
const [started,setStarted]=useState(false);
const awaitingStart=liveStudent&&!started;
useEffect(()=>{if(!liveStudent||!onStartedChange)return;onStartedChange(started);return ()=>onStartedChange(false);},[liveStudent,started,onStartedChange]);
const [audioStatus,setAudioStatus]=useState<'ready'|'failed'>('ready');
const spoken=useRef(''),attempt=useRef(0),utterance=useRef<SpeechSynthesisUtterance|null>(null),audioWatchdog=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
useEffect(()=>()=>{attempt.current++;clearTimeout(audioWatchdog.current);},[]);
const key=s.round+':'+called.length;
function speak(word:string){
 const id=++attempt.current;
 clearTimeout(audioWatchdog.current);
 if(typeof speechSynthesis==='undefined'||typeof SpeechSynthesisUtterance==='undefined'){setAudioStatus('failed');return;}
 try{
  const u=new SpeechSynthesisUtterance(word);u.lang='en-GB';utterance.current=u;
  const settle=(status:'ready'|'failed')=>{if(attempt.current!==id)return;clearTimeout(audioWatchdog.current);setAudioStatus(status);};
  u.onstart=()=>settle('ready');
  u.onend=()=>settle('ready');
  u.onerror=()=>settle('failed');
  speechSynthesis.cancel();if(speechSynthesis.paused)speechSynthesis.resume();
  // Some browser engines silently fail to start speech without emitting onerror.
  audioWatchdog.current=setTimeout(()=>settle('failed'),4000);
  speechSynthesis.speak(u);
 }catch{clearTimeout(audioWatchdog.current);setAudioStatus('failed');}
}
function enableSound(){setStarted(true);setAudioStatus('ready');if(last)spoken.current=key;speak(last||'Ready');}
useEffect(()=>{
 if(!studentMode||readOnly||awaitingStart||complete||!last||spoken.current===key)return;
 spoken.current=key;speak(last);
},[key,last,studentMode,readOnly,awaitingStart,complete]);
function draw(){if(readOnly||complete||!remaining.length)return;const word=remaining[Math.floor(Math.random()*remaining.length)][0];spoken.current=s.round+':'+(called.length+1);speak(word);onChange({...s,called:[...called,word]});}
const observing=mirrorStudent&&!studentMode&&!solo;
const marks=studentMode||observing?s.studentMarks:s.teacherMarks,card=studentMode||observing?s.student:s.teacher;
function start(next=options){
 const {size,mode,goal,listenOnly,sources}=next;
 // A draw identifies a cell by its word. Keep one card per callable word.
 const pool=Array.from(new Map(next.pool.filter(p=>p[0]?.trim()).map(p=>[p[0].trim().toLowerCase(),p])).values());
 if(pool.length<size*size){setError(t('game.minWords')+' · '+size*size);return;}
 if(mode==='pictures'&&pool.some(p=>!p[1]?.trim())){setError(t('game.pictureRequired'));return;}
 if(mode==='translations'&&pool.some(p=>!p[2]?.trim())){setError(t('sets.needTranslation'));return;}
 setError('');setLibrary(false);configure(next);
 onChange({...newBingo(pool,size,mode,goal),listenOnly,sources});closeSettings?.();
}
const modes={words:t('game.words'),translations:t('sets.translations'),pictures:t('game.pictures')};
function choices<K extends 'size'|'mode'|'goal'>(key:K,label:string,values:[BingoState[K],string][]){
 return <div role="group" aria-label={label}><span>{label}</span><div className="vs-switch">
  {values.map(([value,name])=><button type="button" key={value} aria-pressed={options[key]===value}
   onClick={()=>{configure({...options,[key]:value});setError('');}}>{name}</button>)}
 </div></div>;
}
return <div className="mb-bingo" style={{display:'grid',gap:12}}>
{!studentMode&&<div hidden={!showSettings} className="mb-filler-config mb-filler-settings vs-bingo">
 <strong>{t('sets.settings')}</strong>
 {choices('size',t('game.size'),[3,4,5].map(n=>[n,n+'×'+n]))}
 {choices('mode',t('sets.board'),[['words',modes.words],['translations',modes.translations],['pictures',modes.pictures]])}
 {choices('goal',t('game.goal'),[['line',t('game.line')],['full',t('game.full')]])}
 <div className="vs-source">
  <button type="button" aria-expanded={library} onClick={()=>setLibrary(!library)}>{t('game.sets')} <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d={library?'M3 12l6-6 6 6':'M3 6l6 6 6-6'}/></svg></button>
  <div className="vs-chips">{options.sources.map(src=><span key={src.id}>{src.name}</span>)}</div>
  {library&&<VocabularySets initialIds={options.sources.map(src=>src.id)} onPlay={(set,originals)=>{
   configure({...options,pool:set.pairs,sources:originals.map(({id,name})=>({id,name}))});setLibrary(false);setError('');
  }}/>}
 </div>
 <details><summary>{t('game.custom')}</summary>
  <textarea value={custom} onChange={e=>setCustom(e.target.value)} placeholder={t('game.onePerLine')} rows={4} style={{width:'100%'}}/>
  <button type="button" className="mb-bingo-primary" onClick={()=>start({...options,pool:custom.split(/\n/).map(w=>[w.trim(),'']),mode:'words',sources:[]})}>{t('game.useWords')}</button>
 </details>
 <label className="mb-bingo-listen"><input type="checkbox" checked={options.listenOnly} onChange={e=>configure({...options,listenOnly:e.target.checked})}/> {t('game.listen')}</label>
 {error&&<p className="mb-bingo-error" role="alert">{error}</p>}
 <button type="button" className="mb-bingo-primary vs-start" disabled={library} onClick={()=>start()}>{t('sets.start')}</button>
</div>}
<section className="mb-bingo-draw" aria-label={t("game.drawLabel")}>
 <div className="mb-bingo-draw-row" data-has-actions={(!studentMode||solo)&&!readOnly||undefined}>
  {(!studentMode||solo)&&!readOnly&&<div className="mb-bingo-actions">{complete?<button className="mb-bingo-primary mb-bingo-draw-button mb-bingo-new-round" type="button" onClick={()=>onNewRound?onNewRound():start({size:s.size,mode:s.mode,goal:s.goal,listenOnly:!!s.listenOnly,pool:s.pool,sources:s.sources||[]})}>↻ {t('game.newRound')}</button>:<button className="mb-bingo-primary mb-bingo-draw-button" type="button" onClick={lastDraw?()=>onChange({...s,finished:true}):draw}>{lastDraw?ending.finish:t('game.draw')}</button>}{!complete&&onNewRound&&<button type="button" className="mb-bingo-restart" title={t('game.newRound')} aria-label={t('game.newRound')} onClick={onNewRound}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 1 2.6 6.4M3 12V5m0 7h7"/></svg></button>}</div>}
  <div data-idle={!last&&!complete&&!awaitingStart||undefined} className="mb-bingo-current" data-awaiting-start={awaitingStart||undefined} role="status">{complete?<div className="mb-bingo-round-result"><strong>{outOfLives?'💔 '+ending.out:resultWon?'🎉 BINGO!':'🏁 '+ending.complete}</strong><span>{outOfLives?ending.again:resultWon?ending.great:ending.encourage} · {ending.matched}: {resultMarks.length} / {resultCard.length}</span></div>:awaitingStart?<><button type="button" className="mb-bingo-primary mb-bingo-start" onClick={enableSound}>▶ {labels.start}</button><span className="mb-bingo-start-hint">{labels.intro}</span></>:<><strong>{last?(s.listenOnly&&studentMode?t('game.listenPrompt'):last):studentMode&&!solo?({en:'Waiting for the teacher to draw a word',ru:'Ждём, пока учитель вытянет слово',pl:'Czekamy, aż nauczyciel wylosuje słowo'}[lang]):t('game.ready')}</strong>{last&&<button type="button" aria-label={t("game.replay")} onClick={enableSound}>🔊</button>}</>}</div>
  <div className="mb-bingo-progress">
   {!studentMode&&<span className="mb-bingo-summary">
    <span>{s.size}×{s.size}</span>
    <span>{modes[s.mode]}</span>
    <span>{s.goal==='line'?t('game.line'):t('game.full')}</span>
   </span>}
   {mistakes!==undefined&&<Lives mistakes={mistakes}/> }<span className="mb-bingo-count" aria-label={t("game.drawn")}>{called.length} / {s.pool.length}</span>{!studentMode&&<span className="mb-bingo-student">{t('game.student')}: {s.studentMarks.length}/{s.size*s.size}{won(s.studentMarks,s.size,s.goal)?' · BINGO!':''}</span>}{!studentMode&&studentReady!==undefined&&!solo&&!readOnly&&<span className="mb-bingo-ready-status" data-ready={studentReady} role="status"><span className="mb-bingo-ready-dot" aria-hidden="true"/>{t(studentReady?'game.studentReady':'game.studentNotReady')}</span>}{!studentMode&&s.listenOnly&&<span>{t("game.listen")}</span>}</div>
 </div>
 {!complete&&!awaitingStart&&audioStatus==='failed'&&<div role="status" className="mb-bingo-audio-error"><span>{studentMode?labels.failed:labels.teacherFailed}</span><button type="button" onClick={enableSound}>{labels.retry}</button></div>}
 {lastDraw&&!complete&&<span className="mb-bingo-complete">{ending.last}</span>}
</section>
<div className="mb-bingo-board" data-observing={observing||undefined} data-picture-mode={s.mode==='pictures'||undefined} data-size={s.size} style={{display:'grid',gridTemplateColumns:'repeat('+s.size+',minmax(0,1fr))',gap:8}}>{card.map((p,i)=><button key={i} type="button" className="mb-bingo-cell" aria-pressed={marks.includes(i)} disabled={observing||readOnly||awaitingStart||complete} onClick={()=>{if(observing||readOnly||awaitingStart||complete)return;if(marks.includes(i))return;if(!canMarkBingoWord(called,p[0])){if(called.length)onMistake?.(i);return;}onChange({...s,[studentMode?'studentMarks':'teacherMarks']:[...marks,i]});}} style={{minHeight:s.mode==='pictures'?100:72,overflowWrap:'anywhere',borderRadius:12,border:marks.includes(i)?'2px solid #26965b':'1px solid #d9d0e5',background:marks.includes(i)?'#e6f7ec':'#f4f5f7',color:'#1f242d',fontSize:s.mode==='pictures'?44:16}}>{s.mode==='pictures'?(isPicture(p[1])?<img src={p[1]} alt="" style={{width:'100%',height:84,objectFit:'contain'}}/>:p[1]):s.mode==='translations'?p[2]:p[0]}{marks.includes(i)&&' ✓'}</button>)}</div>{(!s.listenOnly||!studentMode)&&called.length>0&&<details className="mb-bingo-history" key={s.round}><summary>{t('game.history')} ({called.length})</summary><div className="mb-bingo-history-words">{called.map(word=><span key={word}>{word}</span>)}</div></details>}<div className="mb-filler-feedback"><FillerCelebration success={resultWon}/>{!complete&&resultWon&&<strong className="mb-filler-success" role="status" style={{fontSize:30}}>🎉 BINGO! 🎊</strong>}</div></div>;
}

function Lives({mistakes}:{mistakes:number}){
 const lang=getLanguage(),label={en:'Lives',ru:'Жизни',pl:'Życia'}[lang],remaining=Math.max(0,MAX_MISTAKES-mistakes);
 return <span className="mb-bingo-lives" role="status" aria-label={label+': '+remaining+' / 5'}>{Array.from({length:5},(_,i)=><svg key={i} width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill={i<remaining?'#dc4655':'none'} stroke={i<remaining?'#dc4655':'currentColor'} strokeWidth="1.7" opacity={i<remaining?1:.45}><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/></svg>)}</span>;
}
