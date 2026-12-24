import {localizedExerciseType} from './exerciseTypeMessages';
import {useState} from 'react';
import {t,useLanguage} from '../i18n';
import type {BuilderExerciseType} from './choiceData';
import {gameTypes,TypeIcon,type ExerciseTypeOption} from './ExerciseTypeSelect';
import {exerciseGuidance,recommendedExerciseOptions} from '../planning/exerciseGuidance';
import {localized} from '../planning/methodology';
import {ExerciseTypeMiniPreview} from './ExerciseTypeMiniPreview';
export function GuidedExercisePicker({options,value,onChange,section,homework=false}:{options:ExerciseTypeOption[];value:BuilderExerciseType;onChange:(type:BuilderExerciseType)=>void;section:string;homework?:boolean}){
 const locale=useLanguage();
 const [expanded,setExpanded]=useState(false);
 const [games,setGames]=useState(()=>gameTypes.includes(value));
 const gameOptions=gameTypes.flatMap(type=>options.filter(o=>o.type===type));
 const {recommended,other}=recommendedExerciseOptions(options.filter(o=>!gameTypes.includes(o.type)),section,homework);
 const current=options.find(o=>o.type===value);
 const detail=current&&exerciseGuidance[current.type];
 const showOther=expanded||!recommended.length;
 // Keep the active choice visible even if it is not among the suggestions.
 const additional=showOther?other:other.filter(o=>o.type===value);
 const option=(o:ExerciseTypeOption)=><button type="button" key={o.type} data-type={o.type} className={value===o.type?'selected':''} aria-pressed={value===o.type} onClick={()=>onChange(o.type)}><TypeIcon type={o.type}/><span>{localizedExerciseType(o.label)}</span></button>;
 return <div className="pp-section-guide-layout pp-exercise-guide-layout">
  <div className="pp-section-choice-list pp-exercise-choice-list" role="group" aria-label={t('exercise.type')}>
   {games?<><button type="button" data-type="back" onClick={()=>setGames(false)}>← {t('games.group')}</button>{gameOptions.map(option)}</>:<>
   {recommended.length>0&&<><small>{t('methodology.recommendedForStage')}</small>{recommended.map(option)}</>}
   {additional.length>0&&<><small>{recommended.length?(t('methodology.otherTypes')):(t('methodology.allTypes'))}</small>{additional.map(option)}</>}
   {recommended.length>0&&other.length>0&&<button type="button" className="pp-show-all-sections" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?(t('methodology.hideOtherTypes')):(t('methodology.showAllTypes'))}</button>}
   {gameOptions.length>0&&<button type="button" data-type="group" aria-expanded="false" onClick={()=>setGames(true)}><TypeIcon type="group"/><span>{t('games.group')}</span><b aria-hidden="true">›</b></button>}
   </>}
  </div>
  <aside className="pp-section-guide" aria-label={t('methodology.guide')}><small>{t('methodology.guide')}</small>{current&&detail&&<><h3>{localizedExerciseType(current.label)}</h3><strong>{t('methodology.learningAim')}</strong><p>{localized(detail.aim,locale)}</p><strong>{t('methodology.when')}</strong><p>{localized(detail.when,locale)}</p><strong>{t('methodology.example')}</strong><p lang="en">{detail.example}</p><ExerciseTypeMiniPreview type={current.type} label={t('builder.preview')}/></>}</aside>
 </div>;
}
