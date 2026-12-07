// Read-only mapping projection. Explicit identity, never title matching.
import {normalizeEvent,previewCalendar} from './google-calendar-core.mjs';
const identity=(kind,id)=>JSON.stringify([kind,id]);
export function mappingPreview({teacherId,connectionId,calendarId,events,students=[],bindings=[],links=[],lessons=[],now=Date.now()}){
 const scope=x=>x.teacherId===teacherId&&x.connectionId===connectionId&&x.calendarId===calendarId;
 const owned=students.filter(s=>s.teacherId===teacherId&&!s.archived);
 const active=events.map(normalizeEvent).filter(e=>e&&e.status==='confirmed'&&e.startMs>now);
 const groups=new Map();
 for(const ev of active){
  const k=identity(ev.bindingKind,ev.bindingId);
  let group=groups.get(k);
  if(!group){group={kind:ev.bindingKind,googleId:ev.bindingId,events:[]};groups.set(k,group);}
  group.events.push(ev);
 }
 const proposals=previewCalendar({teacherId,connectionId,calendarId,events,students:owned,bindings,links,lessons,now});
 const candidateUses=new Map();
 for(const p of proposals)for(const id of p.candidateLessonIds||[])candidateUses.set(String(id),(candidateUses.get(String(id))||0)+1);
 const output=[...groups.values()].map(g=>{
  const rows=g.events.sort((a,b)=>a.startMs-b.startMs);
  const matches=bindings.filter(b=>scope(b)&&b.kind===g.kind&&b.googleId===g.googleId);
  const bound=matches.length===1?matches[0]:null;
  const state=matches.length>1?'conflict':!bound?'unmapped':bound.ignored?'ignored':owned.some(s=>s.id===bound.studentId)?'mapped':'conflict';
  return {kind:g.kind,googleId:g.googleId,title:rows[0].title,firstStartMs:rows[0].startMs,count:rows.length,state,studentId:state==='mapped'?bound.studentId:null,
   // Distinct start slots are sampled, not inferred as a recurrence rule.
   samples:rows.slice(0,4).map(e=>({startMs:e.startMs,duration:e.duration,meetState:e.meetState})),
   occurrences:rows.map(e=>{
    const found=proposals.filter(p=>p.eventId===e.eventId);
    const p=found.length===1?found[0]:{action:'conflict'};
    const ids=p.candidateLessonIds||[];
    return {eventId:e.eventId,startMs:e.startMs,duration:e.duration,meetState:e.meetState,action:ids.some(id=>candidateUses.get(String(id))>1)?'conflict':p.action,lessonId:p.lessonId??null,candidateLessonIds:ids};
   })};
 }).sort((a,b)=>a.firstStartMs-b.firstStartMs);
 return {groups:output,students:owned.map(s=>({id:s.id,name:s.name||''})).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id))};
}
export function validateMappingChoice({preview,kind,googleId,studentId,ignored}){
 if(!['series','event'].includes(kind)||typeof googleId!=='string'||!googleId||typeof ignored!=='boolean')throw Error('invalid_mapping');
 const group=preview.groups.find(g=>g.kind===kind&&g.googleId===googleId);
 if(!group)throw Error('unknown_google_binding');
 if(ignored){if(studentId!==null)throw Error('invalid_mapping');}
 else if(typeof studentId!=='string'||!preview.students.some(s=>s.id===studentId))throw Error('invalid_student');
 return {kind,googleId,studentId,ignored};
}
