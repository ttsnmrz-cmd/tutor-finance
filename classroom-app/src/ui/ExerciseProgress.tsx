import type {Ref} from 'react';
import './exercise-progress.css';

type Step = {id:string; label:string; state?:'current'|'passed'|'missing'; reserve?:boolean};

export function ExerciseProgress({className,label,steps,onSelect,disabled=false,teacher,trackRef}:{
 className:string;label:string;steps:Step[];onSelect:(index:number)=>void;disabled?:boolean;
 teacher?:boolean;trackRef?:Ref<HTMLDivElement>;
}){
 return <div ref={trackRef} className={'pp-exercise-progress '+className} role="group" aria-label={label}
  data-teacher-progress={teacher||undefined}>
  {steps.map((step,index)=><button type="button" className={step.state??''} key={step.id} disabled={disabled}
   data-preview-reserve={step.reserve?'true':undefined} aria-current={step.state==='current'?'step':undefined}
   title={step.label} aria-label={step.label} onClick={()=>onSelect(index)}/>)}
 </div>;
}
