import type {Plan,Block} from './model';
import {minutesOf,isLiveTimingBlock} from './lessonTiming';

// Reserve is an authored visibility/scope decision, never a title convention.
// Homework has its own lifecycle, even if a legacy block has inconsistent scope.
export function isReserveExercise(plan:Plan,block:Block):boolean{
 return block.scope!=='homework'&&!plan.stages.some(s=>s.id===block.stage&&s.homework)&&(block.scope==='reserve'||!!block.hiddenFromStudent);
}

/** Teacher-only, in-memory timing projection. Never persist as source or snapshot. */
export function reservePreviewTiming(plan:Plan,included:ReadonlySet<string>):Plan{
 const added=plan.blocks.filter(b=>included.has(b.id)&&isReserveExercise(plan,b));
 if(!added.length)return plan;
 const ids=new Set(added.map(b=>b.id));
 const extraByStage=new Map<string,number>();
 for(const b of added)extraByStage.set(b.stage,(extraByStage.get(b.stage)??0)+minutesOf(b.minutes));
 return {...plan,duration:minutesOf(plan.duration)+added.reduce((sum,b)=>sum+minutesOf(b.minutes),0),
  blocks:plan.blocks.map(b=>ids.has(b.id)?{...b,scope:'lesson',hiddenFromStudent:false}:b),
  stages:plan.stages.map(s=>{
   if(!extraByStage.has(s.id))return s;
   const before=plan.blocks.some(b=>b.stage===s.id&&isLiveTimingBlock(b))?minutesOf(s.minutes):0;
   return {...s,minutes:before+(extraByStage.get(s.id)??0)};
  })
 };
}
