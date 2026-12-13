import {localizedExerciseType} from './exerciseTypeMessages';
import {t,useLanguage} from '../i18n';
import type {Plan,Stage} from '../planning/model';
import {lessonTiming,sectionTiming,minutesOf} from '../planning/lessonTiming';
import {exerciseLabel} from './commands';
import './lessonTiming.css';
export function MinutesInput({value,onChange,label}:{value:number;onChange:(minutes:number)=>void;label:string}){
 useLanguage();
 return <label className="pp-minutes-input"><span>{label}</span><input type="number" aria-label={label} min={0} step="any" inputMode="decimal" value={minutesOf(value)||''} placeholder="—" onChange={e=>{const n=e.target.value===''?0:Number(e.target.value);if(Number.isFinite(n)&&n>=0)onChange(n);}}/><span>{t('calendar.minutes')}</span></label>;
}
export function LessonTimingSummary({plan,onChange}:{plan:Plan;onChange?:(plan:Plan)=>void}){
 useLanguage();
 const timing=lessonTiming(plan),unit=(' '+t('calendar.minutes'));
 const fmt=(n:number)=>String(Math.round(n*100)/100)+unit;
 const sectionMissing=(s:ReturnType<typeof sectionTiming>)=>!s.planned||!s.count||s.untimed>0;
 const missing=timing.sections.some(sectionMissing)||timing.unassigned>0;
 const sectionById=new Map(timing.sections.map(s=>[s.stage.id,s]));
 const warningFor=(stage:Stage)=>{const s=sectionById.get(stage.id);if(!s)return '';return [sectionMissing(s)?t('methodology.missingTiming'):'',s.mismatch?t('methodology.exerciseMismatch')+' ('+fmt(s.estimated)+' / '+fmt(s.planned)+')':''].filter(Boolean).join(' ');};
 const mismatch=timing.sections.some(s=>s.mismatch);
 return <section className="pp-timing-summary" aria-label={t('methodology.timing')}>
  <div className="pp-timing-title"><h3>{t('methodology.timing')}</h3><span>{fmt(timing.planned)} / {fmt(timing.duration)}</span></div>
  {timing.hasTiming&&timing.planned>0&&<div className="pp-timing-bar" aria-hidden="true">{timing.sections.filter(s=>s.planned>0).map((s,i)=><span key={s.stage.id} style={{flex:s.planned,opacity:i%2?.65:1}} title={s.stage.name+': '+fmt(s.planned)}/>)}</div>}
  <p>{t('methodology.coreTime')}{fmt(timing.estimated)}</p>
  {!timing.hasTiming?<p className="pp-timing-hint">{t('methodology.noTiming')}</p>:<div role="status" className="pp-timing-hint">{timing.budgetMismatch&&<p>{t('methodology.budgetMismatch')}</p>}{missing&&<p>{t('methodology.missingTiming')}</p>}{mismatch&&<p>{t('methodology.exerciseMismatch')}</p>}{timing.ready&&<p>{t('methodology.balanced')}</p>}</div>}
  <p className="pp-timing-hint">{t('methodology.timingExcluded')}</p>
  {onChange&&<details className="pp-timing-details"><summary>{t('methodology.editTiming')}</summary>{plan.stages.map(stage=><details key={stage.id} className="pp-timing-stage"><summary>{stage.name} · {fmt(minutesOf(stage.minutes))}{warningFor(stage)&&<span className="pp-timing-stage-warning" role="img" title={warningFor(stage)} aria-label={warningFor(stage)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.3 4.1 2.8 18a1.8 1.8 0 0 0 1.6 2.7h15.2a1.8 1.8 0 0 0 1.6-2.7L13.7 4.1a1.9 1.9 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></svg></span>}</summary><MinutesInput label={t('methodology.sectionBudget')} value={stage.minutes} onChange={minutes=>onChange({...plan,stages:plan.stages.map(s=>s.id===stage.id?{...s,minutes}:s)})}/>{plan.blocks.filter(b=>b.stage===stage.id).map(b=><MinutesInput key={b.id} label={(b.title.trim()||localizedExerciseType(exerciseLabel(b)))+(stage.homework||b.scope==='homework'?(t('methodology.homeworkSuffix')):b.scope==='reserve'?(t('methodology.reserveSuffix')):b.hiddenFromStudent?(t('methodology.hiddenSuffix')):'')} value={b.minutes} onChange={minutes=>onChange({...plan,blocks:plan.blocks.map(item=>item.id===b.id?{...item,minutes}:item)})}/>)}</details>)}</details>}
 </section>;
}
export function SectionTimingEditor({plan,section,onChange}:{plan:Plan;section:Stage;onChange:(minutes:number)=>void}){
 useLanguage();
 const timing=sectionTiming(plan,section);
 return <section className="pp-timing-summary pp-stage-timing">
 <MinutesInput label={t('methodology.sectionBudget')} value={section.minutes} onChange={onChange}/>
 {timing.excluded?<p className="pp-timing-hint">{t('methodology.outsideTiming')}</p>:<><p>{t('methodology.coreExercises')}{Math.round(timing.estimated*100)/100} {t('calendar.minutes')}{timing.untimed>0?' · '+timing.untimed+(t('methodology.untimed')):''}</p>{timing.mismatch&&<p className="pp-timing-hint">{t('methodology.sectionMismatch')}</p>}{timing.count>0&&!timing.untimed&&timing.estimated>0&&Math.abs(timing.planned-timing.estimated)>0.001&&<button type="button" className="pp-timing-use-total" onClick={()=>onChange(timing.estimated)}>{t('methodology.useTotal')}</button>}</>}
 </section>;
}
