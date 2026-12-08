import test from 'node:test';
import assert from 'node:assert/strict';
import {runCalendarPilot} from '../legacy/supabase/functions/_shared/google-calendar-pilot.mjs';
import {normalizeEvent} from '../legacy/supabase/functions/_shared/google-calendar-core.mjs';
const now=Date.parse('2026-12-08T10:00:00Z'),start=now+86400000;
const date=ms=>({dateTime:new Date(ms).toISOString()});
const original={id:'a',status:'confirmed',etag:'v1',start:date(start),end:date(start+3600000)};
const moved={...original,etag:'v2',start:date(start+7200000),end:date(start+10800000)};
const scope={teacherId:'t',connectionId:'c',calendarId:'cal'};
const current={...scope,mode:'google',setup:'active',health:'ready',generation:17};
const context={lessons:[{id:'1',teacherId:'t',studentId:'s',startMs:start,duration:60,status:'pending',hasLiveSession:false}],links:[{...scope,eventId:'a',occurrenceKey:normalizeEvent(original).occurrenceKey,lessonId:'1',lastGoogleEtag:'v1',lastSyncedStartMs:start,lastSyncedDuration:60,meetUrl:null}],bindings:[{...scope,kind:'event',googleId:'a',studentId:'s',ignored:false}],students:[{id:'s',teacherId:'t'}]};
function fixture(patch={}){
 const calls=[];
 const options={enabled:true,apply:true,current,ticket:current,now:()=>now,readEvents:async()=>{calls.push('events');return [moved];},readContext:async()=>{calls.push('context');return context;},readCurrent:async()=>{calls.push('current');return current;},writeMove:async(m,g)=>{calls.push('move');assert.equal(g,17);assert.equal(m.lessonId,'1');return {generation:18};},writeCancel:async(c,g)=>{calls.push('cancel');assert.equal(g,17);assert.equal(c.lessonId,'1');return {generation:18};},...patch};
 return {calls,run:()=>runCalendarPilot(options)};
}
test('preview reads without applying; one explicit run commits at most one move',async()=>{
 const p=fixture({apply:false});assert.equal((await p.run()).candidate.kind,'schedule');assert.deepEqual(p.calls,['events','context','current']);
 const a=fixture();assert.equal((await a.run()).applied,1);assert.deepEqual(a.calls,['events','context','current','move']);
});
test('inactive and disabled do not read; stale generation and incomplete reads never write',async()=>{
 for(const patch of [{enabled:false},{current:{...current,mode:'native'}},{current:{...current,health:'reconnect_required'}}]){const f=fixture(patch);assert.equal((await f.run()).state,'blocked');assert.deepEqual(f.calls,[]);}
 const stale=fixture({readCurrent:async()=>({...current,generation:18})});assert.equal((await stale.run()).state,'blocked');assert.ok(!stale.calls.includes('move'));
 const fail=fixture({readEvents:async()=>{throw Error('incomplete page');}});await assert.rejects(fail.run(),/incomplete/);assert.deepEqual(fail.calls,[]);
});
test('missing is idle, tombstone is explicit free cancellation, write failure is not success',async()=>{
 const missing=fixture({readEvents:async()=>[]});assert.equal((await missing.run()).state,'idle');assert.ok(!missing.calls.includes('cancel'));
 const cancel=fixture({readEvents:async()=>[{id:'a',status:'cancelled'}]});assert.equal((await cancel.run()).candidate.kind,'cancelled_free');assert.ok(cancel.calls.includes('cancel'));
 await assert.rejects(fixture({writeMove:async()=>{throw Error('stale row');}}).run(),/stale row/);
});
