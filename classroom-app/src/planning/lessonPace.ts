import type {Plan,Block} from './model';
import {lessonTiming,minutesOf} from './lessonTiming';
export type PacePlan={basis:'minutes'|'steps';duration:number;start:number;end:number;completed:number;state:'active'|'review'|'skipped'|'extra'|'finished';segments:number[];stepWeights:number[];clockWeights?:number[];estimateWeights?:number[];clockIssue?:'missing-minutes'|'mixed-group'|'incomplete-navigation';currentIndex:number};
// Teacher-only projection for the live pace indicator. Never write these values
// into the immutable snapshot or replace any content, order or answer IDs.
export function livePaceTiming(snapshot:Plan,source:Plan|undefined):Plan{
 if(!source)return snapshot;
 const core=(plan:Plan,b:Block)=>!b.hiddenFromStudent&&b.scope!=='homework'&&b.scope!=='reserve'&&!plan.stages.some(s=>s.id===b.stage&&s.homework);
 const valid=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
 const sourceBlocks=new Map(source.blocks.map(b=>[b.id,b]));
 const blocks=snapshot.blocks.map(b=>{
  const fresh=sourceBlocks.get(b.id);
  return fresh&&core(snapshot,b)&&core(source,fresh)&&valid(fresh.minutes)&&fresh.minutes!==b.minutes?{...b,minutes:fresh.minutes}:b;
 });
 const stages=snapshot.stages.map(stage=>{
  const fresh=source.stages.find(s=>s.id===stage.id&&!s.homework);
  if(!fresh||stage.homework||!valid(fresh.minutes))return stage;
  // A new/moved/deleted source exercise must not change the snapshot's section budget.
  const before=snapshot.blocks.filter(b=>b.stage===stage.id&&core(snapshot,b)).map(b=>b.id);
  const after=new Set(source.blocks.filter(b=>b.stage===stage.id&&core(source,b)).map(b=>b.id));
  return before.length===after.size&&before.every(id=>after.has(id))&&fresh.minutes!==stage.minutes?{...stage,minutes:fresh.minutes}:stage;
 });
 return {...snapshot,blocks,stages};
}
export function buildPacePlan(plan:Plan,groups:Block[][],index:number,passed:readonly string[],finished=false,extra=false):PacePlan|null{
 if(!groups[index]?.length)return null;
 const timing=lessonTiming(plan);
 const homeworkStages=new Set(plan.stages.filter(s=>s.homework).map(s=>s.id));
 // The current plan is authoritative: navigation groups can hold older block snapshots.
 const coreMinutes=new Map(plan.blocks.filter(b=>!b.hiddenFromStudent&&!homeworkStages.has(b.stage)&&b.scope!=='homework'&&b.scope!=='reserve').map(b=>[b.id,minutesOf(b.minutes)]));
 const core=new Set(coreMinutes.keys());
 const weighted=groups.map(g=>({id:g[0]?.id,minutes:g.reduce((sum,b)=>sum+(coreMinutes.get(b.id)??0),0),mixed:g.some(b=>core.has(b.id))&&g.some(b=>!core.has(b.id))}));
 const represented=groups.flat().filter(b=>core.has(b.id));
 // The time cursor needs reliable exercise minutes, not matching section budgets.
 // Keep exact estimates separate from the explicitly approximate scheduled-duration cursor.
 const clockReady=core.size>0&&!weighted.some(r=>r.mixed)&&represented.length===core.size&&new Set(represented.map(b=>b.id)).size===core.size&&represented.every(b=>(coreMinutes.get(b.id)??0)>0);
 const seen=new Set<string>();
 const estimateWeights=groups.map(group=>group.reduce((count,b)=>{if(!core.has(b.id)||seen.has(b.id))return count;seen.add(b.id);return count+1;},0));
 const clockIssue=clockReady?undefined:weighted.some(r=>r.mixed)?'mixed-group':represented.length!==core.size||seen.size!==core.size?'incomplete-navigation':'missing-minutes';
 const balanced=clockReady&&timing.ready&&Math.abs(weighted.reduce((s,r)=>s+r.minutes,0)-timing.duration)<0.001;
 // Legacy/incomplete materials keep count-based completion; only the separate cursor is estimated.
 const rows=balanced?weighted:groups.map(g=>({id:g[0]?.id,minutes:g.some(b=>core.has(b.id))?1:0}));
 const duration=rows.reduce((s,r)=>s+r.minutes,0);
 if(!duration)return null;
 const completedSet=new Set(passed);
 let completed=0,firstPending=-1;
 for(let i=0;i<rows.length;i++){const r=rows[i];if(!r.minutes)continue;if(!completedSet.has(r.id)){firstPending=i;break;}completed+=r.minutes;}
 const start=rows.slice(0,index).reduce((sum,r)=>sum+r.minutes,0),end=start+rows[index].minutes;
 return {basis:balanced?'minutes':'steps',duration,start,end,completed:finished?duration:completed,currentIndex:index,stepWeights:rows.map(r=>r.minutes),clockWeights:clockReady?weighted.map(r=>r.minutes):undefined,estimateWeights:clockReady?undefined:estimateWeights,clockIssue,segments:balanced?timing.sections.map(s=>s.planned):rows.filter(r=>r.minutes>0).map(()=>1),state:finished?'finished':extra||!rows[index].minutes?'extra':firstPending===index?'active':firstPending<0||index<firstPending?'review':'skipped'};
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
export function paceTrackPercent(plan:PacePlan,value:number,weights=plan.clockWeights??plan.stepWeights){
 let remaining=Math.max(0,value),lastTimed=-1;
 for(let i=0;i<weights.length;i++){const weight=weights[i];if(weight<=0)continue;lastTimed=i;if(remaining<weight)return 100*(i+remaining/weight)/weights.length;remaining-=weight;}
 // The planned lesson ends before trailing reserve/homework steps, if any.
 return lastTimed<0?0:100*(lastTimed+1)/weights.length;
}

/** Keep exact authored minutes unchanged; otherwise estimate equal time per visible core exercise. */
export function paceClock(plan:PacePlan,elapsedSeconds:number,targetMinutes:number){
 const exact=plan.clockWeights?.reduce((sum,m)=>sum+m,0)??0;
 if(exact>0)return {kind:'exact' as const,percent:paceTrackPercent(plan,elapsedSeconds/60),duration:exact};
 const weights=plan.estimateWeights??plan.stepWeights,total=weights.reduce((sum,m)=>sum+m,0);
 if(!Number.isFinite(targetMinutes)||targetMinutes<=0||total<=0)return null;
 return {kind:'estimated' as const,percent:paceTrackPercent(plan,Math.max(0,elapsedSeconds/60)/targetMinutes*total,weights),duration:targetMinutes};
}

/** Calendar wall time is stored in the lesson's own timezone, not the viewer's. */
export type CalendarLessonTiming={date?:unknown;time?:unknown;timezone?:unknown;duration?:unknown;calendarLessonId?:unknown;sessionStatus?:unknown};
/** Completion is a lifecycle state, not an elapsed-time threshold. */
export function lessonTimerVisible(autoStartAllowed:boolean,liveSessionId?:string,...statuses:unknown[]){
 return autoStartAllowed&&(!liveSessionId||!statuses.some(status=>['completed','cancelled','finished'].includes(String(status??''))));
}
export function calendarLessonClock(lesson:CalendarLessonTiming|null|undefined){
 if(!lesson)return null;
 const date=String(lesson.date??'').match(/^(\d{4})-(\d{2})-(\d{2})$/),time=String(lesson.time??'').match(/^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/),minutes=Number(lesson.duration);
 if(!date||!time||!Number.isFinite(minutes)||minutes<=0)return null;
 const target=Date.UTC(Number(date[1]),Number(date[2])-1,Number(date[3]),Number(time[1]),Number(time[2]));
 try{
  const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:String(lesson.timezone||'Europe/Minsk'),year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  let start=target;
  for(let i=0;i<4;i++){
   const parts=Object.fromEntries(formatter.formatToParts(new Date(start)).map(part=>[part.type,part.value]));
   const represented=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute));
   const correction=target-represented;
   if(!correction)return {start,minutes};
   start+=correction;
  }
 }catch{}
 return null;
}
export function calendarElapsed(start:number,now:number){return Math.max(0,Math.floor((now-start)/1000));}
