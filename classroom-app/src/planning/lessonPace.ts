import type {Plan,Block} from './model';
import {lessonTiming,isLiveTimingBlock,minutesOf} from './lessonTiming';
export type PacePlan={duration:number;start:number;end:number;completed:number;state:'active'|'review'|'skipped'|'extra'|'finished';segments:number[]};
export function buildPacePlan(plan:Plan,groups:Block[][],index:number,passed:readonly string[],finished=false,extra=false):PacePlan|null{
 const timing=lessonTiming(plan);
 if(!timing.ready||!groups[index]?.length)return null;
 const core=new Set(timing.sections.flatMap(s=>plan.blocks.filter(b=>b.stage===s.stage.id&&isLiveTimingBlock(b)).map(b=>b.id)));
 const rows=groups.map(g=>({id:g[0]?.id,minutes:g.reduce((sum,b)=>sum+(core.has(b.id)?minutesOf(b.minutes):0),0),mixed:g.some(b=>core.has(b.id))&&g.some(b=>!core.has(b.id))}));
 if(rows.some(r=>r.mixed)||Math.abs(rows.reduce((s,r)=>s+r.minutes,0)-timing.duration)>0.001||new Set(groups.flat().filter(b=>core.has(b.id)).map(b=>b.id)).size!==core.size)return null;
 const completedSet=new Set(passed);
 let completed=0,firstPending=-1;
 for(let i=0;i<rows.length;i++){const r=rows[i];if(!r.minutes)continue;if(!completedSet.has(r.id)){firstPending=i;break;}completed+=r.minutes;}
 const start=rows.slice(0,index).reduce((sum,r)=>sum+r.minutes,0),end=start+rows[index].minutes;
 return {duration:timing.duration,start,end,completed:finished?timing.duration:completed,segments:timing.sections.map(s=>s.planned),state:finished?'finished':extra||!rows[index].minutes?'extra':firstPending===index?'active':firstPending<0||index<firstPending?'review':'skipped'};
}
export function paceStatus(plan:PacePlan,elapsedSeconds:number,targetMinutes:number,running:boolean){
 if(Math.abs(targetMinutes-plan.duration)>0.001)return 'duration-mismatch';
 if(plan.state!=='active')return plan.state;
 if(!running)return elapsedSeconds>0?'paused':'not-started';
 const elapsed=elapsedSeconds/60;
 if(elapsed<plan.start-1)return 'ahead';
 if(elapsed>plan.end+1)return 'behind';
 return 'on-track';
}
