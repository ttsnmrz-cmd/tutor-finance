import {localizedExerciseType} from './exerciseTypeMessages';
import {useState} from 'react';
import {ui,useLanguage} from '../i18n';
import type {BuilderExerciseType} from './choiceData';
import {TypeIcon,type ExerciseTypeOption} from './ExerciseTypeSelect';
import {exerciseGuidance,recommendedExerciseOptions} from '../planning/exerciseGuidance';
import {localized} from '../planning/methodology';
export function GuidedExercisePicker({options,value,onChange,section,homework=false}:{options:ExerciseTypeOption[];value:BuilderExerciseType;onChange:(type:BuilderExerciseType)=>void;section:string;homework?:boolean}){
 const ru=useLanguage()==='ru';
 const [expanded,setExpanded]=useState(false),[hovered,setHovered]=useState<BuilderExerciseType|null>(null);
 const {recommended,other}=recommendedExerciseOptions(options,section,homework);
 const current=options.find(o=>o.type===(hovered??value));
 const detail=current&&exerciseGuidance[current.type];
 const showOther=expanded||!recommended.length;
 // Keep the active choice visible even if it is not among the suggestions.
 const additional=showOther?other:other.filter(o=>o.type===value);
 const option=(o:ExerciseTypeOption)=><button type="button" key={o.type} data-type={o.type} className={value===o.type?'selected':''} aria-pressed={value===o.type} onPointerEnter={e=>{if(e.pointerType==='mouse')setHovered(o.type);}} onFocus={()=>setHovered(o.type)} onClick={()=>{onChange(o.type);setHovered(null);}}><TypeIcon type={o.type}/><span>{localizedExerciseType(o.label)}</span></button>;
 return <div className="pp-section-guide-layout pp-exercise-guide-layout">
  <div className="pp-section-choice-list pp-exercise-choice-list" role="group" aria-label={ui('Exercise type')} onPointerLeave={e=>{if(e.pointerType==='mouse')setHovered(null);}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setHovered(null);}}>
   {recommended.length>0&&<><small>{ru?'Рекомендуемые для этого этапа':'Recommended for this stage'}</small>{recommended.map(option)}</>}
   {additional.length>0&&<><small>{recommended.length?(ru?'Другие типы':'Other exercise types'):(ru?'Все типы упражнений':'All exercise types')}</small>{additional.map(option)}</>}
   {recommended.length>0&&other.length>0&&<button type="button" className="pp-show-all-sections" aria-expanded={expanded} onClick={()=>{setExpanded(v=>!v);setHovered(null);}}>{expanded?(ru?'Свернуть остальные':'Hide other types'):(ru?'Показать все типы':'Show all exercise types')}</button>}
  </div>
  <aside className="pp-section-guide" aria-label={ru?'Методическая подсказка':'Methodology guide'}><small>{ru?'Методическая подсказка':'Methodology guide'}</small>{current&&detail&&<><h3>{localizedExerciseType(current.label)}</h3><strong>{ru?'Что тренирует':'Learning aim'}</strong><p>{localized(detail.aim,ru)}</p><strong>{ru?'Когда использовать':'When to use'}</strong><p>{localized(detail.when,ru)}</p><strong>{ru?'Пример':'Example'}</strong><p lang="en">{detail.example}</p></>}</aside>
 </div>;
}
