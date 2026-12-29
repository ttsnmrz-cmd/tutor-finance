import {ExerciseProgress} from '../ui/ExerciseProgress';
import {NavigationArrow} from '../builder/ExercisePreview';
import {t} from '../i18n';

export function DiagnosticNavigation<U>({exercises,activeIndex,valueFor,navigate,disabled=false,flagMissing=false,bottom=false,teacher=false}:{
 exercises:{id:string;number:string;units:U[]}[];activeIndex:number;valueFor?:(unit:U)=>string;
 navigate:(id:string)=>void;disabled?:boolean;flagMissing?:boolean;bottom?:boolean;teacher?:boolean;
}){
 if(exercises.length<(teacher?1:2))return null;
 return <nav className={"pp-tests-step-nav"+(teacher?" pp-diagnostic-teacher-nav":"")+(bottom?" pp-tests-step-nav-bottom":"")} aria-label={t('diagnostic.exercises')}>
    <NavigationArrow direction="previous" disabled={activeIndex<=0||disabled} onClick={()=>navigate(exercises[activeIndex-1].id)}/>
    <ExerciseProgress className="pp-tests-step-track" label={(activeIndex+1)+' / '+exercises.length} disabled={disabled}
     steps={exercises.map((group,index)=>({id:group.id,label:t('diagnostic.exercise')+' '+group.number,
      state:index===activeIndex?'current':valueFor&&group.units.length>0&&group.units.every(unit=>valueFor(unit).trim())?'passed':flagMissing?'missing':undefined}))}
     onSelect={index=>navigate(exercises[index].id)}/>
    <span className="pp-tests-step-count" aria-hidden="true">{activeIndex+1}/{exercises.length}</span>
    <NavigationArrow direction="next" disabled={activeIndex>=exercises.length-1||disabled} onClick={()=>navigate(exercises[activeIndex+1].id)}/>
   </nav>;
}
