import type {Plan,Block} from './model';
import {lessonTiming,minutesOf} from './lessonTiming';
export type PacePlan={basis:'minutes'|'steps';duration:number;start:number;end:number;completed:number;state:'active'|'review'|'skipped'|'extra'|'finished';segments:number[];stepWeights:number[];currentIndex:number};
export function buildPacePlan(plan:Plan,groups:Block[][],index:number,passed:readonly string[],finished=false,extra=false):PacePlan|null{
 if(!groups[index]?.length)return null;
 const timing=lessonTiming(plan);
 const homeworkStages=new Set(plan.stages.filter(s=>s.homework).map(s=>s.id));
 const core=new Set(plan.blocks.filter(b=>!b.hiddenFromStudent&&!homeworkStages.has(b.stage)&&b.scope!=='homework'&&b.scope!=='reserve').map(b=>b.id));
 const weighted=groups.map(g=>({id:g[0]?.id,minutes:g.reduce((sum,b)=>sum+(core.has(b.id)?minutesOf(b.minutes):0),0),mixed:g.some(b=>core.has(b.id))&&g.some(b=>!core.has(b.id))}));
 const balanced=timing.ready&&!weighted.some(r=>r.mixed)&&Math.abs(weighted.reduce((s,r)=>s+r.minutes,0)-timing.duration)<0.001&&new Set(groups.flat().filter(b=>core.has(b.id)).map(b=>b.id)).size===core.size;
 // Legacy/incomplete materials get count-based progress, never a fabricated time estimate.
 const rows=balanced?weighted:groups.map(g=>({id:g[0]?.id,minutes:g.some(b=>core.has(b.id))?1:0}));
 const duration=rows.reduce((s,r)=>s+r.minutes,0);
 if(!duration)return null;
 const completedSet=new Set(passed);
 let completed=0,firstPending=-1;
 for(let i=0;i<rows.length;i++){const r=rows[i];if(!r.minutes)continue;if(!completedSet.has(r.id)){firstPending=i;break;}completed+=r.minutes;}
 const start=rows.slice(0,index).reduce((sum,r)=>sum+r.minutes,0),end=start+rows[index].minutes;
 return {basis:balanced?'minutes':'steps',duration,start,end,completed:finished?duration:completed,currentIndex:index,stepWeights:rows.map(r=>r.minutes),segments:balanced?timing.sections.map(s=>s.planned):rows.filter(r=>r.minutes>0).map(()=>1),state:finished?'finished':extra||!rows[index].minutes?'extra':firstPending===index?'active':firstPending<0||index<firstPending?'review':'skipped'};
}
export function paceStatus(plan:PacePlan,elapsedSeconds:number,targetMinutes:number,running:boolean){
 if(plan.state==='finished')return 'finished';
 if(plan.basis==='steps')return 'untimed';
 if(Math.abs(targetMinutes-plan.duration)>0.001)return 'duration-mismatch';
 if(plan.state!=='active')return plan.state;
 if(!running)return elapsedSeconds>0?'paused':'not-started';
 const elapsed=elapsedSeconds/60;
 if(elapsed<plan.start-1)return 'ahead';
 if(elapsed>plan.end+1)return 'behind';
 return 'on-track';
}

// Map planned time to the existing equal-width navigation segments, not a second track.
export function paceTrackPercent(plan:PacePlan,value:number){
 if(value>=plan.duration)return 100;
 let remaining=Math.max(0,value);
 for(let i=0;i<plan.stepWeights.length;i++){const weight=plan.stepWeights[i];if(weight>0&&remaining<weight)return 100*(i+remaining/weight)/plan.stepWeights.length;remaining-=weight;}
 return 100;
}
