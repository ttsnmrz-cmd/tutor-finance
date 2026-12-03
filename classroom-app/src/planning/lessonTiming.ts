import type {Plan,Stage,Block} from './model';
export const minutesOf=(value:unknown):number=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:0;
export const isLiveTimingBlock=(block:Block)=>block.scope==='lesson'&&!block.hiddenFromStudent;
export function sectionTiming(plan:Plan,stage:Stage){
 const blocks=plan.blocks.filter(b=>b.stage===stage.id&&!stage.homework&&isLiveTimingBlock(b));
 const planned=minutesOf(stage.minutes),estimated=blocks.reduce((sum,b)=>sum+minutesOf(b.minutes),0);
 const untimed=blocks.filter(b=>minutesOf(b.minutes)===0).length;
 return {stage,planned,estimated,untimed,count:blocks.length,excluded:stage.homework||(!blocks.length&&plan.blocks.some(b=>b.stage===stage.id)),mismatch:planned>0&&Math.abs(planned-estimated)>0.001};
}
export function lessonTiming(plan:Plan){
 const sections=plan.stages.map(s=>sectionTiming(plan,s)).filter(s=>!s.excluded);
 const duration=minutesOf(plan.duration),planned=sections.reduce((sum,s)=>sum+s.planned,0),estimated=sections.reduce((sum,s)=>sum+s.estimated,0);
 const unassigned=plan.blocks.filter(b=>isLiveTimingBlock(b)&&!plan.stages.some(s=>s.id===b.stage)).length;
 const untimed=sections.reduce((sum,s)=>sum+s.untimed,0);
 const hasTiming=planned>0||estimated>0;
 return {duration,planned,estimated,sections,untimed,unassigned,hasTiming,budgetMismatch:hasTiming&&duration>0&&Math.abs(planned-duration)>0.001,ready:duration>0&&sections.length>0&&unassigned===0&&untimed===0&&sections.every(s=>s.count>0&&s.planned>0&&!s.mismatch)&&Math.abs(planned-duration)<0.001};
}
