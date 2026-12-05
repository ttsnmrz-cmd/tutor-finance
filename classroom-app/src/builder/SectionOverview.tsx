import {localizedExerciseType} from './exerciseTypeMessages';
import {useState} from 'react';
import {t,useLanguage} from '../i18n';
import type {Plan,Stage,Block} from '../planning/model';
import type {BuilderExerciseType} from './choiceData';
import type {ExerciseTypeOption} from './ExerciseTypeSelect';
import {localized} from '../planning/methodology';
import {stageMethodology} from '../planning/sectionDetails';
import {exerciseLabel} from './commands';
import '../planning/methodology.css';
import {SectionTimingEditor} from './LessonTiming';
export function SectionOverview({plan,section,scope,options,onAdd,onSelect,onTimingChange}:{plan:Plan;section:Stage;scope:string;options:ExerciseTypeOption[];onAdd:(type?:BuilderExerciseType)=>void;onSelect:(block:Block)=>void;onTimingChange?:(minutes:number)=>void}){
 const ru=useLanguage()==='ru',key='pp:section-methodology:v1:'+scope;
 const [visible,setVisible]=useState(()=>{try{return localStorage.getItem(key)!=='off';}catch{return true;}});
 function toggle(){const next=!visible;setVisible(next);try{localStorage.setItem(key,next?'on':'off');}catch{}}
 const {guide,detail}=stageMethodology(section.name,section.homework);
 const blocks=plan.blocks.filter(b=>b.stage===section.id);
 const recommended=(guide?.activities??[]).flatMap(label=>options.filter(o=>o.label===label));
 const suggestions=section.name==='Context & Exposure'&&!section.homework?[...recommended,...options.filter(o=>o.type==='gallery'&&!recommended.some(r=>r.type===o.type))]:recommended;
 const stageNumber=plan.stages.findIndex(s=>s.id===section.id)+1;
 return <div className="pp-section-overview">
  <div className="pp-section-overview-top"><small>{plan.framework!=='Custom'?plan.framework+' · ':''}{ru?'Этап':'Stage'} {stageNumber} · {ru?'Упражнений':'Exercises'}: {blocks.length}</small><div className="pp-overview-top-actions"><button type="button" className="pp-overview-toggle" aria-expanded={visible} onClick={toggle}>{visible?(ru?'Скрыть методические подсказки':'Hide methodology guide'):(ru?'Показать методические подсказки':'Show methodology guide')}</button><button type="button" className="primary pp-overview-add-top" onClick={()=>onAdd()}>+ {t('structure.addExercise')}</button></div></div>
  {onTimingChange&&<SectionTimingEditor plan={plan} section={section} onChange={onTimingChange}/>}
  {visible&&<div className="pp-overview-guide" aria-label={ru?'Методические подсказки':'Methodology guide'}>
   <section><h3>{ru?'Цель этапа':'Aim'}</h3><p>{guide?localized(guide.aim,ru):(ru?'Определите, что ученик должен уметь после этого этапа.':'Define what the learner should be able to do after this stage.')}</p></section>
   <section><h3>{ru?'Что делать преподавателю':'Teacher’s steps'}</h3>{detail?<ol>{detail.steps.map((step,i)=><li key={i}>{localized(step,ru)}</li>)}</ol>:<p>{ru?'Выберите активность по цели урока, дайте ясную инструкцию и проверьте результат.':'Choose an activity aligned with the lesson aim, give clear instructions and check the outcome.'}</p>}</section>
   {detail&&<section><h3>{ru?'Чего избегать':'What to avoid'}</h3><p>{localized(detail.avoid,ru)}</p></section>}
   {detail&&<section className="pp-overview-example"><h3>{ru?'Пример активности':'Example activity'}</h3><p>{localized(detail.activity,ru)}</p><p lang="en" className="pp-example-text">{detail.example}</p>{detail.questions&&<ul lang="en">{detail.questions.map(q=><li key={q}>{q}</li>)}</ul>}</section>}
   {suggestions.length>0&&<section><h3>{ru?'Рекомендуемые типы упражнений':'Suggested exercise types'}</h3><div className="pp-overview-exercises">{suggestions.map(o=><button type="button" key={o.type} data-recommended-type={o.type} onClick={()=>onAdd(o.type)}><span>{localizedExerciseType(o.label)}</span><span aria-hidden="true">＋</span></button>)}</div></section>}
  </div>}
  {blocks.length>0&&<section className="pp-overview-existing"><h3>{ru?'Упражнения секции':'Exercises in this section'}</h3><div className="pp-overview-exercises">{blocks.map(b=><button key={b.id} type="button" data-overview-exercise={b.id} onClick={()=>onSelect(b)}><span>{b.title.trim()||localizedExerciseType(exerciseLabel(b))}</span><span className="pp-timing-estimate">{b.minutes>0?b.minutes+(ru?' мин':' min'):''} <span aria-hidden="true">›</span></span></button>)}</div></section>}
  <div className="pp-overview-actions"><button type="button" className="primary" onClick={()=>onAdd()}>+ {t('structure.addExercise')}</button></div>
 </div>;
}
