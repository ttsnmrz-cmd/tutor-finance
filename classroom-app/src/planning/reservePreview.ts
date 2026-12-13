import type {Plan,Block} from './model';
import {minutesOf,isLiveTimingBlock} from './lessonTiming';

// Reserve is an authored visibility/scope decision, never a title convention.
// Homework has its own lifecycle, even if a legacy block has inconsistent scope.
export function isReserveExercise(plan:Plan,block:Block):boolean{
 return block.scope==='reserve'&&block.hiddenFromStudent===true&&block.reserveForLesson===true&&!plan.stages.some(s=>s.id===block.stage&&s.homework);
}

export type ExerciseVisibility='visible'|'hidden'|'reserve';
export function exerciseVisibility(plan:Plan,b:Block):ExerciseVisibility{
 return isReserveExercise(plan,b)?'reserve':b.hiddenFromStudent?'hidden':'visible';
}
export function setExerciseVisibility(plan:Plan,id:string,value:ExerciseVisibility):Plan{
 const b=plan.blocks.find(b=>b.id===id);if(!b)return plan;
 const homework=b.scope==='homework'||!!plan.stages.find(s=>s.id===b.stage)?.homework;
 if(value==='reserve'&&homework)return plan;
 const next:Block={...b,hiddenFromStudent:value!=='visible',reserveForLesson:value==='reserve',scope:homework?'homework':value==='reserve'?'reserve':'lesson'};
 return {...plan,blocks:plan.blocks.map(b=>b.id===id?next:b)};
}
// Explicit reserve remains private when moved to homework; it becomes ordinary Hidden there.
export function transferVisibility(b:Block,homework:boolean):Pick<Block,'scope'|'hiddenFromStudent'|'reserveForLesson'>{
 const reserve=b.scope==='reserve'&&b.hiddenFromStudent===true&&b.reserveForLesson===true;
 return {scope:homework?'homework':reserve?'reserve':'lesson',hiddenFromStudent:b.hiddenFromStudent,reserveForLesson:!homework&&reserve};
}

/** Teacher-only, in-memory timing projection. Never persist as source or snapshot. */
export function reservePreviewTiming(plan:Plan,included:ReadonlySet<string>):Plan{
 const added=plan.blocks.filter(b=>included.has(b.id)&&isReserveExercise(plan,b));
 if(!added.length)return plan;
 const ids=new Set(added.map(b=>b.id));
 const extraByStage=new Map<string,number>();
 for(const b of added)extraByStage.set(b.stage,(extraByStage.get(b.stage)??0)+minutesOf(b.minutes));
 return {...plan,duration:minutesOf(plan.duration)+added.reduce((sum,b)=>sum+minutesOf(b.minutes),0),
  blocks:plan.blocks.map(b=>ids.has(b.id)?{...b,scope:'lesson',hiddenFromStudent:false,reserveForLesson:false}:b),
  stages:plan.stages.map(s=>{
   if(!extraByStage.has(s.id))return s;
   const before=plan.blocks.some(b=>b.stage===s.id&&isLiveTimingBlock(b))?minutesOf(s.minutes):0;
   return {...s,minutes:before+(extraByStage.get(s.id)??0)};
  })
 };
}
