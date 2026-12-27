import type {Plan,Stage,Block} from './model';
export const minutesOf=(value:unknown):number=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:0;
export const isLiveTimingBlock=(block:Block)=>block.scope==='lesson'&&!block.hiddenFromStudent;
export function calendarLessonStartsAt(date:unknown,time:unknown,timezone:unknown):number|null{
 const day=String(date||'').match(/^(\d{4})-(\d{2})-(\d{2})$/),clock=String(time||'').replace('.',':').match(/^(\d{1,2}):(\d{2})/);
 if(!day||!clock)return null;
 const parts=day.slice(1).map(Number),hours=Number(clock[1]),minutes=Number(clock[2]);
 if(parts[1]<1||parts[1]>12||parts[2]<1||parts[2]>31||hours>23||minutes>59)return null;
 const target=Date.UTC(parts[0],parts[1]-1,parts[2],hours,minutes);
 if(new Date(target).getUTCDate()!==parts[2])return null;
 const zone=String(timezone||'Europe/Minsk');
 let guess=target;
 try{
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  for(let i=0;i<4;i++){
   const value=Object.fromEntries(formatter.formatToParts(new Date(guess)).map(part=>[part.type,part.value]));
   const represented=Date.UTC(Number(value.year),Number(value.month)-1,Number(value.day),Number(value.hour),Number(value.minute));
   const correction=target-represented;guess+=correction;if(correction===0)break;
  }
  return guess;
 }catch{return null;}
}
export function calendarLessonDeviceCheckOpen(date:unknown,time:unknown,timezone:unknown,now=Date.now()):boolean{
 const start=calendarLessonStartsAt(date,time,timezone);
 return start!==null&&Number.isFinite(now)&&now>=start-5*60_000;
}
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
