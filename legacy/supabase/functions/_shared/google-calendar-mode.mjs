// Server-side calendar preference model. Pure transitions; no credentials or writes.
// The caller must authenticate the teacher, lock their preference row, and validate
// trusted events against the persisted OAuth connection and reconciliation result.
export function initialCalendarMode(teacherId){
 if(typeof teacherId!=='string'||!teacherId.trim())throw Error('Missing teacher');
 return {teacherId,mode:'native',setup:'not_started',connectionId:null,previewId:null,generation:0,lastSyncAt:null,health:'idle',onboardingDone:false};
}
export function transitionCalendarMode(current,event){
 if(!current||!event||current.teacherId!==event.teacherId)throw Error('Teacher mismatch');
 if(event.expectedGeneration!==current.generation)throw Error('Stale calendar generation');
 const next={...current,generation:current.generation+1};
 const connectionMatches=()=>typeof current.connectionId==='string'&&event.connectionId===current.connectionId;
 switch(event.type){
  case 'choose_native':
   if(current.connectionId||current.mode!=='native'||current.setup==='consented')throw Error('Use disconnect to leave a connection');
   return {...next,onboardingDone:true,setup:'not_started',previewId:null,health:'idle'};
  case 'begin_connect':
   if(current.mode!=='native'||current.connectionId||current.setup!=='not_started')throw Error('Disconnect or finish the pending connection first');
   return {...next,onboardingDone:true,setup:'authorizing',previewId:null,health:'idle'};
  case 'consent_cancelled':
   if(current.mode!=='native'||current.setup!=='authorizing')throw Error('No pending consent');
   return {...next,setup:'not_started',connectionId:null,previewId:null,health:'idle'};
  // Trusted server event only after validated, one-time OAuth callback and
  // encrypted grant persisted. Calendar selection is a separate step.
  case 'consent_verified':
   if(current.mode!=='native'||current.setup!=='authorizing'||current.connectionId)throw Error('Unexpected authorization');
   return {...next,setup:'consented',health:'idle'};
  // Trusted server event only after verifying selected calendar against the grant.
  case 'select_calendar':
   if(current.mode!=='native'||current.setup!=='consented'||typeof event.connectionId!=='string'||!event.connectionId.trim())throw Error('Calendar selection not eligible');
   return {...next,connectionId:event.connectionId,setup:'authorized',health:'idle'};
  // Trusted server event only after scoped reconciliation is fully computed.
  case 'preview_ready':
   if(current.mode!=='native'||!connectionMatches()||!['authorized','review_ready'].includes(current.setup)||typeof event.previewId!=='string'||!event.previewId.trim())throw Error('Preview not eligible');
   return {...next,setup:'review_ready',previewId:event.previewId};
  // This event must be emitted inside the apply transaction, never from client claims.
  case 'activate':
   if(current.mode!=='native'||current.setup!=='review_ready'||!connectionMatches()||!current.previewId||event.previewId!==current.previewId||event.reviewApplied!==true)throw Error('Explicit reconciliation required');
   return {...next,mode:'google',setup:'active',previewId:null,health:'ready'};
  case 'sync_ok':
   if(current.mode!=='google'||!connectionMatches()||current.health==='reconnect_required'||!Number.isFinite(event.at))throw Error('Sync not eligible');
   return {...next,lastSyncAt:event.at,health:'ready'};
  case 'sync_failed':
   if(current.mode!=='google'||!connectionMatches())throw Error('Sync not eligible');
   return {...next,health:current.health==='reconnect_required'||event.revoked===true?'reconnect_required':'unavailable'};
  // A local disconnect must commit before external revocation. A failed
  // revocation cannot re-enable sync. Credential deletion is an orchestration
  // responsibility, not represented by this reducer.
  case 'disconnect':
   if(event.confirmed!==true)throw Error('Disconnect confirmation required');
   return {...next,mode:'native',setup:'not_started',connectionId:null,previewId:null,health:'idle',onboardingDone:true};
  default:throw Error('Unknown calendar transition');
 }
}
// Must be checked again against the locked, current server row in the same
// transaction as any future schedule mutation; a worker snapshot alone is unsafe.
export function canApplyGoogleSync(current,ticket){
 return !!current&&!!ticket&&current.mode==='google'&&current.setup==='active'&&current.health!=='reconnect_required'&&current.teacherId===ticket.teacherId&&current.connectionId===ticket.connectionId&&current.generation===ticket.generation;
}
// Only future, linked events of the active connection are Google-managed.
// Existing local lessons, history, finance and attendance never depend on Google.
export function isGoogleManagedLesson(current,lesson,link,now=Date.now()){
 return !!current&&!!lesson&&!!link&&current.mode==='google'&&current.setup==='active'&&current.teacherId===lesson.teacherId&&current.teacherId===link.teacherId&&current.connectionId===link.connectionId&&String(lesson.id)===String(link.lessonId)&&Number.isFinite(lesson.startMs)&&lesson.startMs>now&&['pending','scheduled'].includes(lesson.status)&&lesson.hasLiveSession===false&&lesson.groupId==null;
}
