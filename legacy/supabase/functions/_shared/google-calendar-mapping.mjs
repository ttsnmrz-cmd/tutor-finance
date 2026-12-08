// Read-only mapping projection. Explicit identity, never title matching.
import {normalizeEvent,previewCalendar} from './google-calendar-core.mjs';
const identity=(kind,id)=>JSON.stringify([kind,id]);
const priceOK=v=>typeof v==='string'&&/^\d{1,12}(?:\.\d{1,8})?$/.test(v)&&Number.isFinite(Number(v));
const overlaps=(a,ad,b,bd)=>a<b+bd*60000&&b<a+ad*60000;
export function mappingPreview({teacherId,connectionId,calendarId,events,students=[],bindings=[],links=[],lessons=[],suppressions=[],now=Date.now()}){
 const scope=x=>x.teacherId===teacherId&&x.connectionId===connectionId&&x.calendarId===calendarId;
 const owned=students.filter(s=>s.teacherId===teacherId&&!s.archived);
 const suppressed=e=>suppressions.some(s=>s.eventId===e.eventId||s.occurrenceKey===e.occurrenceKey);
 const active=events.map(normalizeEvent).filter(e=>e&&e.status==='confirmed'&&e.startMs>now&&!suppressed(e));
 const groups=new Map();
 for(const ev of active){
  const k=identity(ev.bindingKind,ev.bindingId);
  let group=groups.get(k);
  if(!group){group={kind:ev.bindingKind,googleId:ev.bindingId,events:[]};groups.set(k,group);}
  group.events.push(ev);
 }
 const mappedEvents=active.filter(e=>bindings.some(b=>scope(b)&&b.kind===e.bindingKind&&b.googleId===e.bindingId&&!b.ignored&&owned.some(s=>s.id===b.studentId)));
 const visibleEvents=events.filter(raw=>{const e=normalizeEvent(raw);return !e||!suppressed(e);});
 const proposals=previewCalendar({teacherId,connectionId,calendarId,events:visibleEvents,students:owned,bindings,links,lessons,now});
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
    const action=ids.some(id=>candidateUses.get(String(id))>1)?'conflict':p.action;
    const review=state==='mapped'&&action==='review_link_or_import'&&ids.length===1&&e.etag?
     {eventId:e.eventId,lessonId:String(ids[0]),studentId:bound.studentId,etag:e.etag,startMs:e.startMs,duration:e.duration,occurrenceKey:e.occurrenceKey}:null;
    const student=state==='mapped'?owned.find(s=>s.id===bound.studentId):null;
    const missing=state==='mapped'&&action==='review_link_or_import'&&ids.length===0;
    // Conservatively block imports for any overlapping local lesson (including
    // cancelled/group/protected) or another mapped Google occurrence.
    const collision=missing&&(lessons.some(l=>l.teacherId===teacherId&&(!Number.isFinite(l.startMs)||!Number.isFinite(l.duration)||l.duration<=0||overlaps(e.startMs,e.duration,l.startMs,l.duration)))||
     mappedEvents.some(other=>other!==e&&other.eventId!==e.eventId&&overlaps(e.startMs,e.duration,other.startMs,other.duration)));
    const importReview=missing&&!collision&&e.etag&&e.startMs%60000===0&&Number.isInteger(e.duration)&&e.duration>0&&e.duration<=1440&&priceOK(student?.price)?
     {eventId:e.eventId,studentId:bound.studentId,etag:e.etag,startMs:e.startMs,duration:e.duration,occurrenceKey:e.occurrenceKey,price:student.price}:null;
    return {eventId:e.eventId,startMs:e.startMs,duration:e.duration,meetState:e.meetState,action:collision?'conflict':action,lessonId:p.lessonId??null,candidateLessonIds:ids,review,importReview};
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

/** Recompute from freshly read Google events and current DB before saving.
 * No browser-provided Meet URL or binding is trusted. All-or-nothing. */
export function validateExistingLessonLinks({context,choices}){
 if(!Array.isArray(choices)||choices.length<1||choices.length>50)throw Error('invalid_link_selection');
 const preview=mappingPreview(context),events=context.events.map(normalizeEvent).filter(Boolean);
 const result=[],usedEvents=new Set(),usedLessons=new Set();
 const fields=['eventId','lessonId','studentId','etag','startMs','duration','occurrenceKey'];
 for(const choice of choices){
  if(!choice||typeof choice.eventId!=='string'||typeof choice.lessonId!=='string'||usedEvents.has(choice.eventId)||usedLessons.has(choice.lessonId))throw Error('invalid_link_selection');
  const matches=preview.groups.flatMap(g=>g.occurrences.map(o=>({g,o}))).filter(x=>x.o.eventId===choice.eventId);
  if(matches.length!==1||!matches[0].o.review||fields.some(k=>choice[k]!==matches[0].o.review[k]))throw Error('stale_link_review');
  const {g,o}=matches[0],ev=events.find(e=>e.eventId===choice.eventId);
  if(!ev||!ev.occurrenceKey||!ev.etag)throw Error('stale_link_review');
  usedEvents.add(choice.eventId);usedLessons.add(choice.lessonId);
  result.push({...o.review,kind:g.kind,googleId:g.googleId,meetUrl:ev.meetUrl});
 }
 return result;
}

/** Fresh server-side review; no imported row is trusted from the browser. */
export function validateNewLessonImports({context,choices}){
 if(!Array.isArray(choices)||choices.length<1||choices.length>50)throw Error('invalid_import_selection');
 const preview=mappingPreview(context),events=context.events.map(normalizeEvent).filter(Boolean);
 const result=[],used=new Set();
 const fields=['eventId','studentId','etag','startMs','duration','occurrenceKey','price'];
 for(const choice of choices){
  if(!choice||typeof choice.eventId!=='string'||used.has(choice.eventId))throw Error('invalid_import_selection');
  const matches=preview.groups.flatMap(g=>g.occurrences.map(o=>({g,o}))).filter(x=>x.o.eventId===choice.eventId);
  if(matches.length!==1||!matches[0].o.importReview||fields.some(k=>choice[k]!==matches[0].o.importReview[k]))throw Error('stale_import_review');
  const {g,o}=matches[0],ev=events.find(e=>e.eventId===choice.eventId);
  if(!ev||result.some(r=>overlaps(r.startMs,r.duration,ev.startMs,ev.duration)))throw Error('stale_import_review');
  used.add(choice.eventId);
  result.push({...o.importReview,kind:g.kind,googleId:g.googleId,meetUrl:ev.meetUrl});
 }
 return result;
}
