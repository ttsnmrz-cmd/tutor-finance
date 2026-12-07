import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialCalendarMode,transitionCalendarMode,canApplyGoogleSync,isGoogleManagedLesson} from '../legacy/supabase/functions/_shared/google-calendar-mode.mjs';
const init=()=>initialCalendarMode('teacher');
const send=(s,type,extra={})=>transitionCalendarMode(s,{teacherId:s.teacherId,expectedGeneration:s.generation,type,...extra});
const consent=s=>send(send(s,'begin_connect'),'consent_verified');
const connect=s=>send(consent(s),'select_calendar',{connectionId:'c'});
const preview=s=>send(s,'preview_ready',{connectionId:'c',previewId:'p'});
const activate=s=>send(preview(s),'activate',{connectionId:'c',previewId:'p',reviewApplied:true});
test('existing and new teachers start native; skip requires no Google identity',()=>{
 const s=init();assert.equal(s.mode,'native');assert.equal(s.connectionId,null);
 const chosen=send(s,'choose_native');assert.equal(chosen.mode,'native');assert.equal(chosen.onboardingDone,true);
 assert.equal(s.onboardingDone,false);
});
test('cancelled consent leaves the native calendar usable',()=>{
 const s=send(send(init(),'begin_connect'),'consent_cancelled');assert.equal(s.mode,'native');assert.equal(s.connectionId,null);
 assert.equal(send(s,'begin_connect').setup,'authorizing');
});
test('late opt-in and OAuth alone cannot activate sync; explicit reviewed preview required',()=>{
 const s=connect(send(init(),'choose_native'));
 assert.equal(s.mode,'native');assert.equal(s.setup,'authorized');
 assert.equal(canApplyGoogleSync(s,s),false);
 assert.throws(()=>send(s,'activate',{connectionId:'c',previewId:'p',reviewApplied:true}),/reconciliation/);
 const p=preview(s);assert.throws(()=>send(p,'activate',{connectionId:'c',previewId:'old',reviewApplied:true}),/reconciliation/);
 assert.throws(()=>send(p,'activate',{connectionId:'c',previewId:'p'}),/reconciliation/);
 const a=activate(s);assert.equal(a.mode,'google');assert.equal(canApplyGoogleSync(a,a),true);
});
test('disconnect stops sync immediately and stale queued work cannot write after reconnect',()=>{
 const a=activate(connect(init()));const ticket={...a};
 assert.throws(()=>send(a,'disconnect'),/confirmation/);
 const n=send(a,'disconnect',{confirmed:true});assert.equal(n.mode,'native');assert.equal(n.connectionId,null);assert.equal(canApplyGoogleSync(n,ticket),false);
 const b=activate(connect(n));assert.equal(canApplyGoogleSync(b,ticket),false);assert.equal(canApplyGoogleSync(b,b),true);
 assert.throws(()=>send(b,'sync_ok',{connectionId:'c',at:10,expectedGeneration:ticket.generation}),/Stale/);
});
test('provider outage preserves mode and last successful sync; revocation blocks sync',()=>{
 const a=activate(connect(init())),ok=send(a,'sync_ok',{connectionId:'c',at:123});
 const error=send(ok,'sync_failed',{connectionId:'c'});assert.equal(error.mode,'google');assert.equal(error.lastSyncAt,123);assert.equal(error.health,'unavailable');
 const revoked=send(error,'sync_failed',{connectionId:'c',revoked:true});assert.equal(revoked.health,'reconnect_required');assert.equal(canApplyGoogleSync(revoked,revoked),false);
 assert.throws(()=>send(revoked,'sync_ok',{connectionId:'c',at:456}),/eligible/);
 assert.equal(send(revoked,'sync_failed',{connectionId:'c'}).health,'reconnect_required');
});
test('teachers isolated; only linked future individual lessons become Google-managed',()=>{
 const a=activate(connect(init())),l={id:1,teacherId:'teacher',startMs:100,duration:60,status:'pending',hasLiveSession:false},link={teacherId:'teacher',connectionId:'c',lessonId:1};
 assert.equal(isGoogleManagedLesson(a,l,link,0),true);
 assert.equal(isGoogleManagedLesson(a,l,null,0),false);
 assert.equal(isGoogleManagedLesson(a,l,{...link,teacherId:'other'},0),false);
 assert.equal(isGoogleManagedLesson(a,{...l,status:'conducted'},link,0),false);
 assert.equal(isGoogleManagedLesson(a,{...l,hasLiveSession:true},link,0),false);
 assert.equal(isGoogleManagedLesson(a,l,link,100),false);
 assert.equal(isGoogleManagedLesson(send(a,'disconnect',{confirmed:true}),l,link,0),false);
 assert.throws(()=>send(a,'disconnect',{confirmed:true,teacherId:'other'}),/Teacher mismatch/);
 assert.equal(canApplyGoogleSync(a,{...a,teacherId:'other'}),false);
});

import {listTeachingCalendars} from '../legacy/supabase/functions/_shared/google-calendar-list.mjs';
test('calendar selection lists readable calendars only, never events or private fields',async()=>{
 const calls=[];const rows=await listTeachingCalendars({accessToken:'token-test',fetchImpl:async(url,opts)=>{
  calls.push({url,opts});return {ok:true,json:async()=>calls.length===1?{items:[{id:'one',summary:'Work',summaryOverride:'Teaching',accessRole:'owner',description:'PRIVATE'},{id:'free',accessRole:'freeBusyReader'}],nextPageToken:'next'}:{items:[{id:'two',summary:'Other',accessRole:'reader'},{id:'deleted',accessRole:'owner',deleted:true}]}};
 }});
 assert.deepEqual(rows.map(x=>[x.id,x.title]),[['one','Teaching'],['two','Other']]);
 assert.equal(JSON.stringify(rows).includes('PRIVATE'),false);
 for(const {url,opts} of calls){assert.equal(url.includes('/calendarList?'),true);assert.equal(url.includes('token-test'),false);assert.equal(opts.method,'GET');assert.equal(opts.headers.Authorization,'Bearer token-test');}
});
test('calendar list never returns partial pages after failure',async()=>{
 let calls=0;await assert.rejects(listTeachingCalendars({accessToken:'test',fetchImpl:async()=>++calls===1?{ok:true,json:async()=>({items:[{id:'one',accessRole:'owner'}],nextPageToken:'next'})}:{ok:false,status:403}}),/403/);
});

test('consent alone does not select a calendar or enable sync',()=>{
 const s=consent(init());assert.equal(s.mode,'native');assert.equal(s.setup,'consented');assert.equal(s.connectionId,null);assert.equal(canApplyGoogleSync(s,s),false);
 assert.throws(()=>send(s,'begin_connect'),/Disconnect/);
 assert.throws(()=>send(s,'choose_native'),/disconnect/);
 assert.throws(()=>send(s,'preview_ready',{connectionId:'c',previewId:'p'}),/eligible/);
 assert.throws(()=>send(s,'select_calendar',{connectionId:''}),/eligible/);
 assert.equal(send(s,'select_calendar',{connectionId:'c'}).setup,'authorized');
 assert.equal(send(s,'disconnect',{confirmed:true}).setup,'not_started');
});
