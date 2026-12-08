import test from 'node:test';
import assert from 'node:assert/strict';
import {planAutomaticCalendarStep as step} from '../legacy/supabase/functions/_shared/google-calendar-auto.mjs';
import {normalizeEvent} from '../legacy/supabase/functions/_shared/google-calendar-core.mjs';
const scope={teacherId:'t',connectionId:'c',calendarId:'cal'};
const now=Date.parse('2026-12-08T10:00:00Z'),start=now+86400000;
const date=ms=>({dateTime:new Date(ms).toISOString()});
const original={id:'a',status:'confirmed',etag:'v1',start:date(start),end:date(start+3600000)};
const moved={...original,etag:'v2',start:date(start+7200000),end:date(start+12600000)};
const lesson={id:'1',teacherId:'t',studentId:'s',startMs:start,duration:60,status:'pending',hasLiveSession:false,price:40};
const link={...scope,eventId:'a',occurrenceKey:normalizeEvent(original).occurrenceKey,lessonId:'1',lastGoogleEtag:'v1',lastSyncedStartMs:start,lastSyncedDuration:60,meetUrl:null};
const binding={...scope,kind:'event',googleId:'a',studentId:'s',ignored:false};
const context={...scope,now,events:[moved],lessons:[lesson],links:[link],bindings:[binding],students:[{id:'s',teacherId:'t'}]};
const current={...scope,mode:'google',setup:'active',health:'ready',generation:17};
const ticket={...scope,generation:17};
const input={enabled:true,complete:true,current,ticket,context};
test('explicitly enabled and activated fresh scope yields one verified schedule-only write',()=>{
 const snapshot=JSON.stringify(input),p=step(input);
 assert.equal(p.state,'ready');assert.equal(p.generation,17);assert.equal(p.move.lessonId,'1');assert.equal(p.move.newStartMs,start+7200000);assert.equal(p.move.newDuration,90);assert.equal('price' in p.move,false);assert.equal('status' in p.move,false);assert.equal(JSON.stringify(input),snapshot);
});
test('disabled, incomplete, unactivated, disconnected, revoked and stale workers cannot write',()=>{
 for(const patch of [{enabled:false},{complete:false},{current:{...current,mode:'native'}},{current:{...current,setup:'authorized'}},{current:{...current,health:'reconnect_required'}},{current:{...current,connectionId:null}},{ticket:{...ticket,generation:16}},{ticket:{...ticket,teacherId:'other'}},{context:{...context,calendarId:'other'}}]){
  const p=step({...input,...patch});assert.equal(p.state,'blocked');assert.equal(p.move,null);
 }
});
test('Meet change requires review, missing event is not cancellation',()=>{
 for(const events of [[{...moved,hangoutLink:'https://meet.google.com/abc-defg-hij'}],[]]){
  const p=step({...input,context:{...context,events}});assert.equal(p.state,'idle');assert.equal(p.move,null);assert.equal(p.reviews.length,events.length?1:0);
 }
});
test('local edits, collisions and protected lessons cannot be applied',()=>{
 for(const lessons of [[{...lesson,startMs:start+60000}],[{...lesson,hasLiveSession:true}],[{...lesson,status:'conducted'}],[lesson,{...lesson,id:'2',startMs:start+7200000}]]){
  assert.equal(step({...input,context:{...context,lessons}}).move,null);
 }
});
test('already applied revision remains idle',()=>{
 const next={...context,lessons:[{...lesson,startMs:start+7200000,duration:90}],links:[{...link,lastGoogleEtag:'v2',lastSyncedStartMs:start+7200000,lastSyncedDuration:90}]};
 assert.equal(step({...input,context:next}).state,'idle');
});

test('explicit tombstone plans free cancellation without a charge decision; teacher overrides survive future sync',()=>{
 const cancelled={...context,events:[{id:'a',status:'cancelled'}]};
 const p=step({...input,context:cancelled});
 assert.equal(p.state,'ready');assert.equal(p.move,null);assert.equal(p.cancel.lessonId,'1');assert.equal('status' in p.cancel,false);assert.equal('price' in p.cancel,false);
 for(const status of ['cancelled_free','cancelled_charge','conducted']){
  const next=step({...input,context:{...cancelled,lessons:[{...lesson,status}]}});
  assert.equal(next.state,'idle');assert.equal(next.cancel,null);assert.equal(next.move,null);
 }
 for(const lessons of [[{...lesson,startMs:start+60000}],[{...lesson,hasLiveSession:true}],[{...lesson,startMs:now}]]){
  assert.equal(step({...input,context:{...cancelled,lessons}}).cancel,null);
 }
});
