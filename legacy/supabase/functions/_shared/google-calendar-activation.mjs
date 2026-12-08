// Fresh read-only activation review. No automatic import or schedule mutation.
import {mappingPreview} from './google-calendar-mapping.mjs';
import {manualCancellationReviews} from './google-calendar-sync.mjs';
export async function activationReview(context,generation){
 if(!Number.isSafeInteger(generation)||generation<0)throw Error('Invalid generation');
 const mapping=mappingPreview(context),linked=manualCancellationReviews(context);
 const rows=mapping.groups.flatMap(g=>g.occurrences.map(o=>[g.kind,g.googleId,g.state,g.studentId,o.eventId,o.startMs,o.duration,o.action,o.lessonId,o.candidateLessonIds.slice().sort(),o.review?.etag??o.importReview?.etag??null]));
 const changes=linked.map(p=>[p.lessonId,p.eventId,p.action,p.reason,p.oldStartMs??null,p.newStartMs??null,p.oldDuration??null,p.newDuration??null,p.review?.newEtag??null]);
 const order=a=>a.map(x=>JSON.stringify(x)).sort();
 const payload=JSON.stringify([context.teacherId,context.connectionId,context.calendarId,generation,order(rows),order(changes)]);
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
 const previewId=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
 return {generation,previewId,linked:linked.length,eligibleChanges:linked.filter(p=>p.review||p.cancelReview).length,unresolved:mapping.groups.reduce((n,g)=>n+g.occurrences.filter(o=>g.state!=='ignored'&&!o.lessonId).length,0),conflicts:linked.filter(p=>p.action==='conflict'||(p.action==='candidate_update'&&!p.review)||(p.action==='review_cancellation'&&!p.cancelReview)).length};
}
