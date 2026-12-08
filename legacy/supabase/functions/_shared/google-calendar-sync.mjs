// Dry-run only. Nothing here mutates lessons, Google or sync state.
import {normalizeEvent,previewCalendar} from './google-calendar-core.mjs';
const minute=60000;
const overlaps=(a,ad,b,bd)=>a<b+bd*minute&&b<a+ad*minute;
const validSlot=(s,d)=>Number.isSafeInteger(s)&&s%minute===0&&Number.isInteger(d)&&d>0&&d<=1440;
export function planLinkedCalendarSync(context){
 const {teacherId,connectionId,calendarId,events,links=[],lessons=[],bindings=[],now=Date.now()}=context;
 const scoped=x=>x.teacherId===teacherId&&x.connectionId===connectionId&&x.calendarId===calendarId;
 const local=lessons.filter(l=>l.teacherId===teacherId);
 const linked=links.filter(scoped);
 const normalized=events.map(normalizeEvent).filter(Boolean);
 const base=previewCalendar({...context,now});
 const rows=[];
 for(const link of linked){
  const lesson=local.find(l=>String(l.id)===String(link.lessonId));
  const result={lessonId:String(link.lessonId),eventId:link.eventId};
  const add=(action,reason,extra={})=>rows.push({...result,action,reason,...extra});
  // Historical/live/group/non-pending lessons are never candidates for writes.
  if(!lesson||!Number.isFinite(lesson.startMs)||lesson.startMs<=now||lesson.status!=='pending'||lesson.hasLiveSession!==false||lesson.groupId!=null){
   add('protected','historical_live_or_invalid');continue;
  }
  const matches=normalized.filter(e=>e.eventId===link.eventId||(e.occurrenceKey&&e.occurrenceKey===link.occurrenceKey));
  if(!matches.length){add('no_change','event_not_in_window');continue;}
  if(matches.length!==1){add('conflict','duplicate_google_event');continue;}
  const ev=matches[0];
  const p=base.filter(x=>x.eventId===ev.eventId);
  if(p.length!==1||p[0].action==='conflict'){add('conflict',p[0]?.reason||'ambiguous_event');continue;}
  if(p[0].action==='review_cancellation'){add('review_cancellation','explicit_cancellation');continue;}
  if(!['review_update','unchanged'].includes(p[0].action)){add('no_change',p[0].reason||p[0].action);continue;}
  if(!validSlot(link.lastSyncedStartMs,link.lastSyncedDuration)||!link.lastGoogleEtag){
   add('conflict','missing_sync_baseline');continue;
  }
  if(lesson.startMs!==link.lastSyncedStartMs||lesson.duration!==link.lastSyncedDuration){
   add('conflict','local_schedule_changed');continue;
  }
  if(!ev.etag||!validSlot(ev.startMs,ev.duration)||ev.startMs<=now||ev.startMs>now+60*86400000){
   add('conflict','invalid_google_revision_or_time');continue;
  }
  const moved=ev.startMs!==lesson.startMs||ev.duration!==lesson.duration;
  const meetChanged=(link.meetUrl??null)!==ev.meetUrl;
  if((moved||meetChanged||ev.eventId!==link.eventId)&&ev.etag===link.lastGoogleEtag){
   add('conflict','inconsistent_google_revision');continue;
  }
  if(moved){
   // Conservative: do not auto-swap simultaneous lessons or overwrite any
   // overlapping local row, even if it is cancelled or also being moved.
   const localCollision=local.some(l=>String(l.id)!==String(lesson.id)&&
    (!Number.isFinite(l.startMs)||!Number.isFinite(l.duration)||l.duration<=0||overlaps(ev.startMs,ev.duration,l.startMs,l.duration)));
   const googleCollision=normalized.some(other=>other!==ev&&other.status==='confirmed'&&
    bindings.some(b=>scoped(b)&&!b.ignored&&b.kind===other.bindingKind&&b.googleId===other.bindingId)&&
    overlaps(ev.startMs,ev.duration,other.startMs,other.duration));
   if(localCollision||googleCollision){add('conflict','overlapping_lesson');continue;}
  }
  if(!moved&&!meetChanged&&ev.eventId===link.eventId&&ev.etag===link.lastGoogleEtag){
   add('no_change','already_synced');continue;
  }
  add('candidate_update','verified_baseline',{oldStartMs:lesson.startMs,oldDuration:lesson.duration,newStartMs:ev.startMs,newDuration:ev.duration,meetState:ev.meetState,meetChanged});
 }
 return rows;
}

// Pilot: one existing lesson's start and/or duration may change.
// Meet and event ID changes require a separate reviewed slice.
export function manualMoveReviews(context){
 const proposals=planLinkedCalendarSync(context);
 const scope=x=>x.teacherId===context.teacherId&&x.connectionId===context.connectionId&&x.calendarId===context.calendarId;
 const events=context.events.map(normalizeEvent).filter(Boolean);
 return proposals.map(p=>{
  if(p.action!=='candidate_update'||(p.oldStartMs===p.newStartMs&&p.oldDuration===p.newDuration)||p.meetChanged)return p;
  const link=context.links.find(l=>scope(l)&&String(l.lessonId)===p.lessonId);
  const event=events.find(e=>e.eventId===link?.eventId&&e.occurrenceKey===link.occurrenceKey);
  const lesson=context.lessons.find(l=>l.teacherId===context.teacherId&&String(l.id)===p.lessonId);
  if(!event||!lesson||!link||event.etag===link.lastGoogleEtag)return p;
  return {...p,review:{lessonId:p.lessonId,eventId:link.eventId,occurrenceKey:link.occurrenceKey,
   studentId:lesson.studentId,oldEtag:link.lastGoogleEtag,newEtag:event.etag,
   oldStartMs:p.oldStartMs,newStartMs:p.newStartMs,oldDuration:p.oldDuration,newDuration:p.newDuration}};
 });
}
export function validateManualMove(context,choice){
 const fields=['lessonId','eventId','occurrenceKey','studentId','oldEtag','newEtag','oldStartMs','newStartMs','oldDuration','newDuration'];
 if(!choice||typeof choice.lessonId!=='string')throw Error('stale_move_review');
 const matches=manualMoveReviews(context).filter(p=>p.lessonId===choice.lessonId&&p.review);
 if(matches.length!==1||fields.some(k=>choice[k]!==matches[0].review[k]))throw Error('stale_move_review');
 const review=matches[0].review;
 const event=context.events.map(normalizeEvent).find(e=>e&&e.eventId===review.eventId&&e.occurrenceKey===review.occurrenceKey);
 return {...review,kind:event.bindingKind,googleId:event.bindingId,meetUrl:event.meetUrl};
}

/** A cancellation tombstone may contain only an ID, never a fee decision.
 * Review the original bound identity and unchanged local baseline. */
export function manualCancellationReviews(context){
 const scope=x=>x.teacherId===context.teacherId&&x.connectionId===context.connectionId&&x.calendarId===context.calendarId;
 const events=context.events.map(normalizeEvent).filter(Boolean);
 return manualMoveReviews(context).map(p=>{
  if(p.action!=='review_cancellation')return p;
  const link=context.links.find(l=>scope(l)&&String(l.lessonId)===p.lessonId);
  const lesson=context.lessons.find(l=>l.teacherId===context.teacherId&&String(l.id)===p.lessonId);
  if(!link||!lesson||!link.lastGoogleEtag||!validSlot(link.lastSyncedStartMs,link.lastSyncedDuration)||
     lesson.startMs!==link.lastSyncedStartMs||lesson.duration!==link.lastSyncedDuration)return {...p,action:'conflict',reason:'local_schedule_changed'};
  const matches=events.filter(e=>e.eventId===link.eventId||(e.occurrenceKey&&e.occurrenceKey===link.occurrenceKey));
  if(matches.length!==1||matches[0].status!=='cancelled'||matches[0].eventId!==link.eventId||
     (matches[0].occurrenceKey&&matches[0].occurrenceKey!==link.occurrenceKey))return {...p,action:'conflict',reason:'cancellation_identity_changed'};
  let identity;
  try{identity=JSON.parse(link.occurrenceKey);}catch{return {...p,action:'conflict',reason:'invalid_link_identity'};}
  const kind=identity?.[0]==='instance'?'series':identity?.[0]==='event'?'event':null;
  const googleId=identity?.[1];
  if(!kind||typeof googleId!=='string'||(kind==='event'&&googleId!==link.eventId))return {...p,action:'conflict',reason:'invalid_link_identity'};
  const bindings=context.bindings.filter(b=>scope(b)&&b.kind===kind&&b.googleId===googleId&&!b.ignored&&b.studentId===lesson.studentId);
  if(bindings.length!==1)return {...p,action:'conflict',reason:'binding_missing'};
  return {...p,cancelReview:{lessonId:p.lessonId,eventId:link.eventId,occurrenceKey:link.occurrenceKey,
   studentId:lesson.studentId,oldEtag:link.lastGoogleEtag,oldStartMs:link.lastSyncedStartMs,
   oldDuration:link.lastSyncedDuration,kind,googleId}};
 });
}
export function validateManualCancellation(context,choice){
 const fields=['lessonId','eventId','occurrenceKey','studentId','oldEtag','oldStartMs','oldDuration','kind','googleId'];
 if(!choice||typeof choice.lessonId!=='string')throw Error('stale_cancel_review');
 const matches=manualCancellationReviews(context).filter(p=>p.lessonId===choice.lessonId&&p.cancelReview);
 if(matches.length!==1||fields.some(k=>choice[k]!==matches[0].cancelReview[k]))throw Error('stale_cancel_review');
 return matches[0].cancelReview;
}
