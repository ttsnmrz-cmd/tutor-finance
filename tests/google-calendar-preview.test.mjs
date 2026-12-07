import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvent,previewCalendar,meetLink} from '../legacy/supabase/functions/_shared/google-calendar-core.mjs';
import {listCalendarWindow} from '../legacy/supabase/functions/_shared/google-calendar-reader.mjs';
const now=Date.parse('2026-12-07T08:00:00Z'),scope={teacherId:'teacher',connectionId:'connection',calendarId:'teaching-calendar'};
const at=(day,hour)=>'2026-12-'+day+'T'+hour+':00:00+03:00';
const event=(id,series,day,hour,room)=>({id,recurringEventId:series,originalStartTime:{dateTime:at(day,hour)},start:{dateTime:at(day,hour)},end:{dateTime:at(day,String(+hour+1).padStart(2,'0'))},summary:'Timofey',status:'confirmed',hangoutLink:'https://meet.google.com/'+room});
const a=event('a','series-a','07','14','abc-defg-hij'),b=event('b','series-b','09','15','xyz-abcd-efg');
const students=[{id:'tim-1',teacherId:'teacher'},{id:'tim-2',teacherId:'teacher'},{id:'other',teacherId:'other'}];
const bind=(googleId,studentId='tim-1')=>({...scope,kind:'series',googleId,studentId});
const plan=(events,extra={})=>previewCalendar({...scope,now,events,students,bindings:[bind('series-a'),bind('series-b')],...extra});
const lesson={id:123,teacherId:'teacher',studentId:'tim-1',startMs:Date.parse(a.start.dateTime),duration:60,meetUrl:normalizeEvent(a).meetUrl,status:'pending',hasLiveSession:false};
const link={...scope,eventId:a.id,occurrenceKey:normalizeEvent(a).occurrenceKey,lessonId:lesson.id};
test('two series of one student retain separate Meet links; duplicate names never select a student',()=>{
 const rows=plan([a,b]);assert.deepEqual(rows.map(x=>x.proposed.studentId),['tim-1','tim-1']);
 assert.notEqual(rows[0].proposed.meetUrl,rows[1].proposed.meetUrl);
 assert.equal(plan([a],{bindings:[]})[0].action,'unmapped');
 assert.equal(plan([a,b],{bindings:[bind('series-a'),bind('series-b','tim-2')]})[1].proposed.studentId,'tim-2');
});
test('recurring move and rename retain identity across UTC offsets and do not mutate lesson',()=>{
 const moved={...a,summary:'Renamed',originalStartTime:{dateTime:'2026-12-07T11:00:00Z'},start:{dateTime:at('08','16')},end:{dateTime:at('08','17')}};
 assert.equal(normalizeEvent(moved).occurrenceKey,normalizeEvent(a).occurrenceKey);
 const original=JSON.stringify(lesson),r=plan([moved],{links:[link],lessons:[lesson]})[0];
 assert.equal(r.action,'review_update');assert.equal(r.lessonId,123);assert.equal(r.proposed.startMs,Date.parse(moved.start.dateTime));assert.equal(JSON.stringify(lesson),original);
 assert.equal(plan([a],{links:[link],lessons:[lesson]})[0].action,'unchanged');
});
test('initial matching is a proposal only; ambiguous candidate requires review',()=>{
 const r=plan([a],{lessons:[lesson,{...lesson,id:124},{...lesson,id:125,studentId:'tim-2'}]})[0];
 assert.equal(r.action,'review_link_or_import');assert.deepEqual(r.candidateLessonIds,[123,124]);
 assert.deepEqual(plan([a],{lessons:[lesson],links:[{...link,calendarId:'another-calendar'}]})[0].candidateLessonIds,[]);
});
test('cancellation tombstone matches exact event ID; missing events never cancel; past/live/group protected',()=>{
 const cancelled={id:'a',status:'cancelled'};
 assert.equal(plan([cancelled],{links:[link],lessons:[lesson]})[0].action,'review_cancellation');
 assert.equal(plan([cancelled])[0].action,'ignore');assert.deepEqual(plan([],{links:[link],lessons:[lesson]}),[]);
 for(const row of [{...lesson,status:'conducted'},{...lesson,hasLiveSession:true},{...lesson,startMs:now-1},{...lesson,groupId:'g'}]){
  assert.equal(plan([cancelled],{links:[link],lessons:[row]})[0].action,'protected');
  assert.equal(plan([a],{links:[link],lessons:[row]})[0].action,'protected');
 }
});
test('teacher/calendar boundary and ambiguous identity fail closed',()=>{
 assert.equal(plan([a],{bindings:[{...bind('series-a'),teacherId:'other'}]})[0].action,'unmapped');
 assert.equal(plan([a],{bindings:[{...bind('series-a'),calendarId:'private'}]})[0].action,'unmapped');
 assert.equal(plan([a],{bindings:[bind('series-a','other')]})[0].action,'conflict');
 assert.equal(plan([a],{bindings:[bind('series-a'),bind('series-a','tim-2')]})[0].action,'conflict');
 assert.equal(plan([a,a])[0].action,'conflict');
 assert.equal(plan([a],{links:[link],lessons:[{...lesson,teacherId:'other'}]})[0].action,'conflict');
 assert.equal(plan([a],{links:[link],lessons:[lesson],bindings:[bind('series-a','tim-2')]})[0].action,'conflict');
});
test('all-day events, missing original identity, unsafe Meet URL and private payload are excluded',()=>{
 assert.equal(normalizeEvent({id:'day',start:{date:'2026-12-07'},end:{date:'2026-12-08'}}),null);
 assert.equal(normalizeEvent({...a,originalStartTime:null}),null);
 assert.equal(meetLink({hangoutLink:'https://meet.google.com.evil.example/abc-defg-hij'}).meetState,'invalid');
 assert.equal(meetLink({hangoutLink:'https://meet.google.com/abc-defg-hij?authuser=1'}).meetUrl,'https://meet.google.com/abc-defg-hij');
 assert.equal(JSON.stringify(normalizeEvent({...a,description:'PRIVATE',attendees:[{email:'PRIVATE'}]})).includes('PRIVATE'),false);
});
test('reader pages selected calendar using GET only and minimal fields; no token in URL',async()=>{
 const calls=[];const rows=await listCalendarWindow({accessToken:'secret-test',calendarId:'class@group.calendar.google.com',timeMin:'2026-12-07T00:00:00Z',timeMax:'2027-01-07T00:00:00Z',fetchImpl:async(url,options)=>{
  calls.push({url,options});return {ok:true,json:async()=>calls.length===1?{items:[{...a,description:'PRIVATE'}],nextPageToken:'next'}:{items:[b]}};
 }});
 assert.equal(rows.length,2);assert.equal(calls.length,2);assert.equal(JSON.stringify(rows).includes('PRIVATE'),false);
 for(const call of calls){assert.equal(call.options.method,'GET');assert.equal(call.options.redirect,'error');assert.equal(call.options.headers.Authorization,'Bearer secret-test');assert.equal(call.url.includes('secret-test'),false);assert.equal(call.url.includes('class%40group.calendar.google.com'),true);assert.equal(decodeURIComponent(call.url).includes('attendees'),false);}
 assert.equal(calls[1].url.includes('pageToken=next'),true);
});
test('reader fails closed on partial response, pagination overflow and failed authorization',async()=>{
 const args={accessToken:'test',calendarId:'calendar',timeMin:'2026-12-07T00:00:00Z',timeMax:'2027-01-07T00:00:00Z'};
 await assert.rejects(listCalendarWindow({...args,maxPages:1,fetchImpl:async()=>({ok:true,json:async()=>({items:[a],nextPageToken:'next'})})}),/page limit/);
 await assert.rejects(listCalendarWindow({...args,fetchImpl:async()=>({ok:false,status:401})}),/401/);
 await assert.rejects(listCalendarWindow({...args,timeMax:'2028-01-01T00:00:00Z',fetchImpl:async()=>{throw Error('must not fetch')}}),/window/);
});
