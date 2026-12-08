// Pure eligibility gate for a future worker. No I/O and no database mutation.
import {canApplyGoogleSync} from './google-calendar-mode.mjs';
import {manualCancellationReviews,validateManualMove,validateManualCancellation} from './google-calendar-sync.mjs';

// Call only after a complete, bounded Google read. Apply at most one candidate,
// then fetch fresh state and events again; never reuse an obsolete generation.
// The transaction must independently recheck activation and the same baseline.
export function planAutomaticCalendarStep({enabled=false,complete=false,current,ticket,context}={}){
 const blocked=reason=>({state:'blocked',reason,move:null,cancel:null,reviews:[]});
 if(enabled!==true)return blocked('disabled');
 if(complete!==true)return blocked('incomplete_google_read');
 if(!canApplyGoogleSync(current,ticket))return blocked('inactive_or_stale');
 if(!context||context.teacherId!==current.teacherId||context.connectionId!==current.connectionId||
    typeof current.calendarId!=='string'||!current.calendarId||context.calendarId!==current.calendarId||
    !Number.isFinite(context.now)||!['events','links','lessons','bindings','students'].every(k=>Array.isArray(context[k])))return blocked('invalid_context');
 const proposals=manualCancellationReviews(context);
 const reviews=proposals.filter(p=>p.action==='conflict'||(p.action==='review_cancellation'&&!p.cancelReview)||(p.action==='candidate_update'&&!p.review))
  .map(({lessonId,eventId,action,reason})=>({lessonId,eventId,action,reason}));
 const candidates=proposals.filter(p=>p.review||p.cancelReview).sort((a,b)=>(a.review||a.cancelReview).oldStartMs-(b.review||b.cancelReview).oldStartMs||a.lessonId.localeCompare(b.lessonId));
 if(!candidates.length)return {state:'idle',move:null,cancel:null,reviews};
 const candidate=candidates[0];
 if(candidate.cancelReview)return {state:'ready',generation:ticket.generation,move:null,cancel:validateManualCancellation(context,candidate.cancelReview),reviews};
 return {state:'ready',generation:ticket.generation,move:validateManualMove(context,candidate.review),cancel:null,reviews};
}
