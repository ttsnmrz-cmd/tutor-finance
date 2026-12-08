// One explicitly requested pilot cycle. No cron, no retry loop, no imports.
import {planAutomaticCalendarStep} from './google-calendar-auto.mjs';
export async function runCalendarPilot({enabled,apply=false,current,ticket,readEvents,readContext,readCurrent,writeMove,writeCancel,now=()=>Date.now()}){
 const blocked=reason=>({state:'blocked',reason,applied:0,reviews:[]});
 if(enabled!==true)return blocked('disabled');
 if(current?.mode!=='google'||current?.setup!=='active'||!['ready','unavailable'].includes(current.health)||!current.connectionId||!current.calendarId||!ticket||current.teacherId!==ticket.teacherId||current.connectionId!==ticket.connectionId||current.generation!==ticket.generation)return blocked('inactive_or_stale');
 // Both reads must complete successfully. Never interpret a failed read as an empty calendar.
 const events=await readEvents();
 const context=await readContext();
 const latest=await readCurrent();
 if(latest?.calendarId!==current.calendarId)return blocked('inactive_or_stale');
 const plan=planAutomaticCalendarStep({enabled,complete:true,current:latest,ticket,context:{...context,teacherId:current.teacherId,connectionId:current.connectionId,calendarId:current.calendarId,events,now:now()}});
 const result={state:plan.state,reason:plan.reason??null,applied:0,reviews:plan.reviews,candidate:plan.move?{kind:'schedule',lessonId:plan.move.lessonId,oldStartMs:plan.move.oldStartMs,newStartMs:plan.move.newStartMs,oldDuration:plan.move.oldDuration,newDuration:plan.move.newDuration}:plan.cancel?{kind:'cancelled_free',lessonId:plan.cancel.lessonId,oldStartMs:plan.cancel.oldStartMs,oldDuration:plan.cancel.oldDuration}:null};
 if(apply!==true||plan.state!=='ready')return result;
 // Mutation RPC independently checks generation, ownership, local baseline,
 // access, overlap, live session and finance invariants under database locks.
 const committed=plan.move?await writeMove(plan.move,plan.generation):await writeCancel(plan.cancel,plan.generation);
 return {...result,state:'applied',applied:1,generation:committed.generation};
}
