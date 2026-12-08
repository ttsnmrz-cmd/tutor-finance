import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planLinkedCalendarSync,manualMoveReviews,validateManualMove,manualCancellationReviews,validateManualCancellation} from '../legacy/supabase/functions/_shared/google-calendar-sync.mjs';
import {normalizeEvent} from '../legacy/supabase/functions/_shared/google-calendar-core.mjs';
const scope={teacherId:'t',connectionId:'c',calendarId:'cal'};
const now=Date.parse('2026-12-07T08:00:00Z');
const start=Date.parse('2026-12-14T11:00:00Z');
const date=ms=>({dateTime:new Date(ms).toISOString()});
const original={id:'a',recurringEventId:'series',originalStartTime:date(start),start:date(start),end:date(start+3600000),status:'confirmed',etag:'v1',hangoutLink:'https://meet.google.com/abc-defg-hij'};
const moved={...original,start:date(start+7200000),end:date(start+10800000),etag:'v2'};
const lesson={id:'123',teacherId:'t',studentId:'s',startMs:start,duration:60,status:'pending',hasLiveSession:false};
const link={...scope,eventId:'a',occurrenceKey:normalizeEvent(original).occurrenceKey,lessonId:'123',lastGoogleEtag:'v1',lastSyncedStartMs:start,lastSyncedDuration:60,meetUrl:original.hangoutLink};
const binding={...scope,kind:'series',googleId:'series',studentId:'s',ignored:false};
const context={...scope,now,events:[moved],lessons:[lesson],links:[link],bindings:[binding],students:[{id:'s',teacherId:'t'}]};
const plan=extra=>planLinkedCalendarSync({...context,...extra});
test('single occurrence moved, retains lesson identity; preview does not mutate or expose room',()=>{
 const snapshot=JSON.stringify(context),[p]=plan();
 assert.equal(p.action,'candidate_update');assert.equal(p.lessonId,'123');assert.equal(p.newStartMs,start+7200000);assert.equal(p.oldStartMs,start);
 assert.equal(JSON.stringify(context),snapshot);assert.equal(JSON.stringify(p).includes('meet.google.com'),false);
});
test('unchanged, Meet-only revision, and duration change',()=>{
 assert.equal(plan({events:[original]})[0].reason,'already_synced');
 const [p]=plan({events:[{...original,etag:'v2',hangoutLink:undefined}]});assert.equal(p.action,'candidate_update');assert.equal(p.meetState,'missing');assert.equal(p.meetChanged,true);
 assert.equal(plan({events:[{...original,etag:'v2',end:date(start+5400000)}]})[0].newDuration,90);
});
test('manual schedule edit or missing baseline cannot be overwritten',()=>{
 assert.equal(plan({lessons:[{...lesson,startMs:start+60000}]})[0].reason,'local_schedule_changed');
 assert.equal(plan({links:[{...link,lastSyncedStartMs:null}]})[0].reason,'missing_sync_baseline');
 assert.equal(plan({events:[{...moved,etag:'v1'}]})[0].reason,'inconsistent_google_revision');
});
test('cancellation is review, omission is never cancellation',()=>{
 assert.equal(plan({events:[{id:'a',status:'cancelled'}]})[0].action,'review_cancellation');
 assert.equal(plan({events:[]})[0].reason,'event_not_in_window');
 assert.equal(plan({events:[{...moved,id:'b',recurringEventId:'new-series'}]})[0].reason,'event_not_in_window');
});
test('live, past, completed and group lessons protected',()=>{
 for(const patch of [{hasLiveSession:true},{status:'conducted'},{startMs:now},{groupId:'g'}])assert.equal(plan({lessons:[{...lesson,...patch}]})[0].action,'protected');
});
test('local and mapped Google collisions, foreign teachers and duplicate identity',()=>{
 assert.equal(plan({lessons:[lesson,{...lesson,id:'124',startMs:start+7200000}]})[0].reason,'overlapping_lesson');
 assert.equal(plan({lessons:[lesson,{...lesson,id:'124',teacherId:'other',startMs:start+7200000}]})[0].action,'candidate_update');
 assert.equal(plan({events:[moved,{...moved,id:'b',recurringEventId:'other-series'}],bindings:[binding,{...binding,googleId:'other-series'}]})[0].reason,'overlapping_lesson');
 assert.equal(plan({events:[moved,{...moved,id:'duplicate'}]})[0].reason,'duplicate_google_event');
 assert.deepEqual(plan({links:[{...link,teacherId:'other'}]}),[]);
});

test('manual pilot rejects stale review, room or event identity changes',()=>{
 const review=manualMoveReviews(context)[0].review;
 assert.ok(review);
 assert.equal(validateManualMove(context,{...review,meetUrl:'https://evil.example'}).meetUrl,original.hangoutLink);
 for(const patch of [{etag:'v3'},{hangoutLink:undefined},{end:date(start+14400000)},{id:'different'}]){
  assert.throws(()=>validateManualMove({...context,events:[{...moved,...patch}]},review),/stale_move_review/);
 }
 assert.throws(()=>validateManualMove({...context,lessons:[{...lesson,startMs:start+60000}]},review),/stale_move_review/);
 assert.throws(()=>validateManualMove(context,{...review,newStartMs:review.newStartMs+60000}),/stale_move_review/);
 assert.throws(()=>validateManualMove({...context,events:[{id:'a',status:'cancelled'}]},review),/stale_move_review/);
 assert.throws(()=>validateManualMove({...context,links:[{...link,lastGoogleEtag:'v2',lastSyncedStartMs:review.newStartMs}],lessons:[{...lesson,startMs:review.newStartMs}]},review),/stale_move_review/);
});

test('duration-only and combined edits are reviewed explicitly, no price in write payload',()=>{
 for(const newStart of [start,start+7200000]){
  const event={...original,etag:'v2',start:date(newStart),end:date(newStart+90*60000)};
  const input={...context,events:[event],lessons:[{...lesson,price:'40.00'}]};
  const review=manualMoveReviews(input)[0].review;
  assert.ok(review);
  assert.equal(review.oldDuration,60);assert.equal(review.newDuration,90);
  assert.equal(review.newStartMs,newStart);
  const write=validateManualMove(input,{...review,price:0});
  assert.equal(write.newDuration,90);assert.equal('price' in write,false);
  assert.throws(()=>validateManualMove(input,{...review,newDuration:120}),/stale_move_review/);
  assert.throws(()=>validateManualMove({...input,lessons:[{...lesson,duration:75}]},review),/stale_move_review/);
  assert.throws(()=>validateManualMove({...input,lessons:[lesson,{...lesson,id:'124',startMs:newStart+75*60000}]},review),/stale_move_review/);
  const synced={...input,lessons:[{...lesson,startMs:newStart,duration:90}],links:[{...link,lastGoogleEtag:'v2',lastSyncedStartMs:newStart,lastSyncedDuration:90}]};
  assert.equal(manualMoveReviews(synced)[0].reason,'already_synced');
  assert.throws(()=>validateManualMove(synced,review),/stale_move_review/);
 }
 const shorter={...context,events:[{...original,etag:'v2',end:date(start+45*60000)}]};
 assert.equal(manualMoveReviews(shorter)[0].review.newDuration,45);
});

test('only explicit same-event cancellation with unchanged local baseline has a free-cancel review',()=>{
 const input={...context,events:[{id:'a',status:'cancelled'}]};
 const review=manualCancellationReviews(input)[0].cancelReview;
 assert.ok(review);assert.equal(review.googleId,'series');assert.equal(review.kind,'series');
 assert.equal(validateManualCancellation(input,{...review,status:'cancelled_charge',price:99}).status,undefined);
 for(const patch of [{events:[]},{events:[original]},{events:[{id:'different',status:'cancelled',recurringEventId:'series',originalStartTime:date(start)}]},{lessons:[{...lesson,startMs:start+60000}]},{lessons:[{...lesson,duration:90}]},{lessons:[{...lesson,status:'cancelled_free'}]},{lessons:[{...lesson,hasLiveSession:true}]},{bindings:[]},{bindings:[{...binding,studentId:'other'}]}]){
  assert.throws(()=>validateManualCancellation({...input,...patch},review),/stale_cancel_review/);
 }
 assert.throws(()=>validateManualCancellation(input,{...review,oldDuration:90}),/stale_cancel_review/);
});
