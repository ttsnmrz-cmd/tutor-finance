import {localizedExerciseType} from './exerciseTypeMessages';
import {useLanguage} from '../i18n';
import type {Plan,Stage} from '../planning/model';
import {lessonTiming,sectionTiming,minutesOf} from '../planning/lessonTiming';
import {exerciseLabel} from './commands';
import './lessonTiming.css';
export function MinutesInput({value,onChange,label}:{value:number;onChange:(minutes:number)=>void;label:string}){
 const ru=useLanguage()==='ru';
 return <label className="pp-minutes-input"><span>{label}</span><input type="number" aria-label={label} min={0} step="any" inputMode="decimal" value={minutesOf(value)||''} placeholder="—" onChange={e=>{const n=e.target.value===''?0:Number(e.target.value);if(Number.isFinite(n)&&n>=0)onChange(n);}}/><span>{ru?'мин':'min'}</span></label>;
}
export function LessonTimingSummary({plan,onChange}:{plan:Plan;onChange?:(plan:Plan)=>void}){
 const ru=useLanguage()==='ru',timing=lessonTiming(plan),unit=ru?' мин':' min';
 const fmt=(n:number)=>String(Math.round(n*100)/100)+unit;
 const missing=timing.sections.some(s=>!s.planned||!s.count||s.untimed>0)||timing.unassigned>0;
 const mismatch=timing.sections.some(s=>s.mismatch);
 return <section className="pp-timing-summary" aria-label={ru?'План времени урока':'Lesson timing'}>
  <div className="pp-timing-title"><h3>{ru?'План времени урока':'Lesson timing'}</h3><span>{fmt(timing.planned)} / {fmt(timing.duration)}</span></div>
  {timing.hasTiming&&timing.planned>0&&<div className="pp-timing-bar" aria-hidden="true">{timing.sections.filter(s=>s.planned>0).map((s,i)=><span key={s.stage.id} style={{flex:s.planned,opacity:i%2?.65:1}} title={s.stage.name+': '+fmt(s.planned)}/>)}</div>}
  <p>{ru?'Время основных упражнений: ':'Core exercise time: '}{fmt(timing.estimated)}</p>
  {!timing.hasTiming?<p className="pp-timing-hint">{ru?'Время пока не запланировано. Можно заполнить его по секциям и упражнениям.':'No timing yet. Set estimates in sections and exercises if you wish.'}</p>:<div role="status" className="pp-timing-hint">{timing.budgetMismatch&&<p>{ru?'Бюджет секций отличается от длительности урока.':'Section budgets differ from lesson duration.'}</p>}{missing&&<p>{ru?'Не для всех основных этапов и упражнений указано время.':'Some core stages or exercises have no timing.'}</p>}{mismatch&&<p>{ru?'В некоторых секциях сумма упражнений отличается от бюджета секции.':'Some exercise totals differ from their section budget.'}</p>}{timing.ready&&<p>{ru?'План времени согласован.':'Timing plan is balanced.'}</p>}</div>}
  <p className="pp-timing-hint">{ru?'Домашняя работа, резерв и скрытые упражнения не входят в основной тайминг.':'Homework, reserve and hidden exercises are excluded from core timing.'}</p>
  {onChange&&<details className="pp-timing-details"><summary>{ru?'Редактировать тайминг':'Edit timing'}</summary>{plan.stages.map(stage=><details key={stage.id} className="pp-timing-stage"><summary>{stage.name} · {fmt(minutesOf(stage.minutes))}</summary><MinutesInput label={ru?'План времени секции':'Section time budget'} value={stage.minutes} onChange={minutes=>onChange({...plan,stages:plan.stages.map(s=>s.id===stage.id?{...s,minutes}:s)})}/>{plan.blocks.filter(b=>b.stage===stage.id).map(b=><MinutesInput key={b.id} label={(b.title.trim()||localizedExerciseType(exerciseLabel(b)))+(stage.homework||b.scope==='homework'?(ru?' · Домашняя работа':' · Homework'):b.scope==='reserve'?(ru?' · Резерв':' · Reserve'):b.hiddenFromStudent?(ru?' · Скрыто':' · Hidden'):'')} value={b.minutes} onChange={minutes=>onChange({...plan,blocks:plan.blocks.map(item=>item.id===b.id?{...item,minutes}:item)})}/>)}</details>)}</details>}
 </section>;
}
export function SectionTimingEditor({plan,section,onChange}:{plan:Plan;section:Stage;onChange:(minutes:number)=>void}){
 const ru=useLanguage()==='ru',t=sectionTiming(plan,section);
 return <section className="pp-timing-summary pp-stage-timing">
 <MinutesInput label={ru?'План времени секции':'Section time budget'} value={section.minutes} onChange={onChange}/>
 {t.excluded?<p className="pp-timing-hint">{ru?'Не входит в основной тайминг урока.':'Outside the core lesson timing.'}</p>:<><p>{ru?'Основные упражнения: ':'Core exercises: '}{Math.round(t.estimated*100)/100} {ru?'мин':'min'}{t.untimed>0?' · '+t.untimed+(ru?' без оценки':' untimed'):''}</p>{t.mismatch&&<p className="pp-timing-hint">{ru?'Сумма времени упражнений отличается от бюджета секции.':'Exercise estimates differ from section budget.'}</p>}{t.count>0&&!t.untimed&&t.estimated>0&&Math.abs(t.planned-t.estimated)>0.001&&<button type="button" className="pp-timing-use-total" onClick={()=>onChange(t.estimated)}>{ru?'Использовать сумму упражнений':'Use exercise total'}</button>}</>}
 </section>;
}
