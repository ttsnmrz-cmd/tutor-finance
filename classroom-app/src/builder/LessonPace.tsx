import {useState} from 'react';
import {useLanguage} from '../i18n';
import {paceStatus,paceClock,type PacePlan} from '../planning/lessonPace';
import './lessonPace.css';
type Style='snail'|'neutral'|'off';
export function LessonPace({plan,elapsed,targetMinutes,running,scope,embedded=false}:{embedded?:boolean;plan:PacePlan;elapsed:number;targetMinutes:number;running:boolean;scope:string}){
 const language=useLanguage(),ru=language==='ru',pl=language==='pl',key='pp:lesson-pace-style:v1:'+scope;
 const [style,setStyle]=useState<Style>(()=>{try{const saved=localStorage.getItem(key);if(saved==='neutral'||saved==='off')return saved;}catch{}return 'snail';});
 function changeStyle(){const next=style==='snail'?'neutral':style==='neutral'?'off':'snail';setStyle(next);try{localStorage.setItem(key,next);}catch{}}
 const status=paceStatus(plan,elapsed,targetMinutes,running);
 const labels:Record<ReturnType<typeof paceStatus>,[string,string]>={'untimed':['Lesson progress','Прогресс урока'],'ahead':['Ahead of plan','Опережаем план'],'behind':['Behind plan','Отстаём от плана'],'on-track':['On track','По плану'],'not-started':['Timer not started','Таймер не запущен'],'paused':['Paused','Пауза'],'review':['Reviewing','Повторение'],'skipped':['Steps skipped','Есть пропущенные этапы'],'extra':['Extra activity','Дополнительная активность'],'finished':['Lesson finished','Урок завершён'],'duration-mismatch':['Duration mismatch','Длительность не совпадает']};
 const label=labels[status][ru?1:0],fmt=(n:number)=>String(Math.round(n*10)/10);
 const pos=(n:number)=>12+Math.max(0,Math.min(1,n/plan.duration))*156;
 const showClock=plan.basis==='minutes'&&status!=='duration-mismatch'&&Math.abs(targetMinutes-plan.duration)<0.001;
 const description=plan.basis==='steps'?label+' · '+plan.completed+' / '+plan.duration+(ru?' заданий · Тайминг не заполнен или не согласован':' steps · Timing missing or inconsistent'):label+' · '+(ru?'План упражнения: ':'Planned activity: ')+fmt(plan.start)+'–'+fmt(plan.end)+(ru?' мин':' min')+' · '+(ru?'Пройдено по плану: ':'Passed planned time: ')+fmt(plan.completed)+(ru?' мин':' min')+(status==='duration-mismatch'?' · '+fmt(plan.duration)+' / '+fmt(targetMinutes)+(ru?' мин':' min'):'');
 const clock=paceClock(plan,elapsed,targetMinutes);
 const estimated=clock?.kind==='estimated';
 const clockReason=plan.clockIssue==='mixed-group'?(ru?'Основные и резервные упражнения объединены.':pl?'Ćwiczenia główne i dodatkowe są połączone.':'Core and reserve activities are grouped together.'):plan.clockIssue==='incomplete-navigation'?(ru?'Не все упражнения представлены в навигации однозначно.':pl?'Nie wszystkie ćwiczenia są jednoznacznie widoczne w nawigacji.':'Exercise navigation does not represent every activity uniquely.'):(ru?'Не для всех упражнений задано время.':pl?'Nie wszystkie ćwiczenia mają określony czas.':'Some exercises have no time estimate.');
 const estimateLabel=ru?'Приблизительный темп':pl?'Przybliżone tempo':'Estimated pace';
 const estimateHelp=ru?'Время урока распределено поровну между основными упражнениями. Проверьте тайминг в Builder.':pl?'Czas lekcji podzielono równo między ćwiczenia główne. Sprawdź czasy w edytorze.':'Lesson duration is divided equally between core exercises. Check exercise timings in Builder.';
 const clockDescription=clock?(estimated?' · '+estimateLabel+' · '+clockReason+' '+estimateHelp+' · '+fmt(elapsed/60)+' / '+fmt(clock.duration)+(ru?' мин':' min'):' · '+(ru?'По времени упражнений: ':'By exercise timings: ')+fmt(elapsed/60)+' / '+fmt(clock.duration)+(ru?' мин':' min')+(Math.abs(clock.duration-targetMinutes)>0.001?' · '+(ru?'Бюджет урока: ':'Lesson budget: ')+fmt(targetMinutes)+(ru?' мин (не совпадает)':' min (mismatch)'):'')):'';
 const modeLabel=style==='snail'?(ru?'Улитка: переключить на обычный маркер':'Snail: switch to neutral marker'):style==='neutral'?(ru?'Обычный маркер: скрыть индикатор':'Neutral marker: hide pace indicator'):(ru?'Темп скрыт: показать улитку':'Pace hidden: show snail');
 let boundary=0;
 if(embedded)return <div className="pp-pace-overlay" data-pace-state={status} data-pace-style="snail">
 <><span className={"pp-pace-track-marker"+(plan.currentIndex===plan.stepWeights.length-1?" pp-pace-final-step":"")} style={{left:(100*(plan.currentIndex+.5)/plan.stepWeights.length)+'%'}} role="img" aria-label={description+clockDescription} title={description+clockDescription}><svg viewBox="0 0 26 22" width="26" height="22" aria-hidden="true">{<g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="9" r="7"/><path d="M9 12a3 3 0 1 1 3-3c0 1.5-2 2-2 0M2 18h18q5 0 3-5l-1-3m0 3 3-4M3 18q-2-2 0-5"/></g>}</svg></span>
 {clock&&<span className="pp-pace-track-clock" data-clock-kind={clock.kind} style={{left:clock.percent+'%'}} role="img" aria-label={clockDescription.trim().replace(/^· /,'')} title={clockDescription.trim().replace(/^· /,'')}/> }
 <span className={'pp-pace-track-trophy'+(plan.state==='finished'?' earned':'')} style={{left:100*(plan.stepWeights.length-.5)/plan.stepWeights.length+'%'}} title={label} aria-hidden="true"><svg viewBox="0 0 18 20" width="17" height="19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 2h10v6a5 5 0 0 1-10 0zM4 4H1v2q0 3 4 4M14 4h3v2q0 3-4 4M9 13v4M5 18h8"/></svg></span></>
 </div>;
 return <div className="pp-lesson-pace" data-pace-state={status} data-pace-style={style}>
 {style!=='off'&&<div className="pp-pace-display" role="img" aria-label={description} title={description}><svg viewBox="0 0 180 30" aria-hidden="true">
 {plan.segments.map((m,i)=>{const a=boundary;boundary+=m;return <rect key={i} x={pos(a)} y="23" width={Math.max(1,pos(boundary)-pos(a)-1.5)} height="4" rx="1.5" className="pp-pace-track"/>;})}
 <rect x={12} y="23" width={Math.max(0,pos(plan.completed)-12)} height="4" rx="2" className="pp-pace-fill"/>
 {showClock&&<line x1={pos(elapsed/60)} x2={pos(elapsed/60)} y1="18" y2="30" className="pp-pace-clock"/>}
 <g transform={'translate('+Math.min(151,Math.max(12,pos(plan.completed)))+' 0)'} className="pp-pace-marker">{style==='snail'?<g transform="translate(-11 2)" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="7" cy="10" r="6"/><path d="M7 13a3 3 0 1 1 3-3c0 1.5-2 2-2 0M1 17h17q5 0 3-5l-1-3m0 3 4-4M2 17q-2-2 0-5"/></g>:<circle cx="0" cy="15" r="3.5" fill="currentColor"/>}</g>
 <g transform="translate(163 1)" className={plan.state==='finished'?'pp-pace-trophy earned':'pp-pace-trophy'} fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 1h10v6a5 5 0 0 1-10 0zM2 3H0v2q0 3 3 4M12 3h2v2q0 3-3 4M7 12v4M3 16h8"/></g>
 </svg><span className="pp-pace-label">{label}{plan.basis==='steps'&&plan.state!=='finished'?' · '+plan.completed+'/'+plan.duration:''}</span></div>}
 <button type="button" className="pp-pace-style" aria-label={modeLabel} title={modeLabel} onClick={changeStyle}><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M2 4h12M2 8h12M2 12h12"/><circle cx="5" cy="4" r="1.5" fill="currentColor"/><circle cx="11" cy="8" r="1.5" fill="currentColor"/><circle cx="7" cy="12" r="1.5" fill="currentColor"/></svg></button>
 </div>;
}
