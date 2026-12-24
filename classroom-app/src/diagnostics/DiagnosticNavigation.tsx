import {NavigationArrow} from '../builder/ExercisePreview';
import {t} from '../i18n';

export function DiagnosticNavigation<U>({exercises,activeIndex,valueFor,navigate,disabled=false,flagMissing=false,bottom=false}:{
 exercises:{id:string;number:string;units:U[]}[];activeIndex:number;valueFor:(unit:U)=>string;
 navigate:(id:string)=>void;disabled?:boolean;flagMissing?:boolean;bottom?:boolean;
}){
 if(exercises.length<2)return null;
 return <nav className={"pp-tests-step-nav"+(bottom?" pp-tests-step-nav-bottom":"")} aria-label={t('diagnostic.exercises')}>
    <NavigationArrow direction="previous" disabled={activeIndex<=0||disabled} onClick={()=>navigate(exercises[activeIndex-1].id)}/>
    <div className="pp-tests-step-track" role="group" aria-label={(activeIndex+1)+' / '+exercises.length}>
     {exercises.map((group,index)=><button type="button" key={group.id} className={index===activeIndex?'current':group.units.length>0&&group.units.every(unit=>valueFor(unit).trim())?'passed':flagMissing?'missing':''} aria-current={index===activeIndex?'step':undefined} aria-label={t('diagnostic.exercise')+' '+group.number} title={t('diagnostic.exercise')+' '+group.number} disabled={disabled} onClick={()=>navigate(group.id)}/>)}
    </div>
    <span className="pp-tests-step-count" aria-hidden="true">{activeIndex+1}/{exercises.length}</span>
    <NavigationArrow direction="next" disabled={activeIndex>=exercises.length-1||disabled} onClick={()=>navigate(exercises[activeIndex+1].id)}/>
   </nav>;
}
