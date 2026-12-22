import {t} from '../i18n';
import {ExchangeActionIcon} from '../ui/ExchangeActionIcon';
import {BuilderDropdown,DropdownChevron} from './BuilderDropdown';
import {TypeIcon} from './ExerciseTypeSelect';

type ImportMode='import'|'replace';
type Readiness='draft'|'ready';

export function LessonImportMenu({disabled,exercisesOnly,onChoose}:{
 disabled:boolean;exercisesOnly:boolean;onChoose:(mode:ImportMode)=>void;
}){
 const triggerClass="mb-exchange-action mb-import-action";
 const exercises=t('importAI.exercises');
 if(exercisesOnly)return <button type="button" className={triggerClass} disabled={disabled}
  aria-label={exercises} title={exercises} onClick={()=>onChoose('import')}><ExchangeActionIcon kind="import"/></button>;
 return <BuilderDropdown<ImportMode> label={t('exchange.import')} disabled={disabled} onChange={onChoose}
  triggerClass={triggerClass} menuClass="mb-import-menu" minWidth={280} options={[
   {type:'import',label:exercises,icon:<TypeIcon type="multiple_choice"/>},
   {type:'replace',label:t('exchange.replaceLesson'),icon:<TypeIcon type="text"/>}
  ]}><ExchangeActionIcon kind="import"/></BuilderDropdown>;
}

export function LessonReadiness({value,onChange}:{value:Readiness;onChange:(value:Readiness)=>void}){
 const label=t(value==='ready'?'builder.ready':'builder.draft');
 const readyIcon=<svg className="mb-exercise-type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>
 </svg>;
 return <BuilderDropdown<Readiness> label={t('materials.status')+': '+label} value={value} onChange={onChange}
  triggerClass="mb-readiness-control" menuClass="mb-readiness-menu" minWidth={165} options={[
   {type:'draft',label:t('builder.draft'),icon:<TypeIcon type="writing"/>},
   {type:'ready',label:t('builder.ready'),icon:readyIcon}
  ]}>{label}<DropdownChevron/></BuilderDropdown>;
}
