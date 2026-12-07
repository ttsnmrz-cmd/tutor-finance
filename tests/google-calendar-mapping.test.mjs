import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mappingPreview,validateMappingChoice} from '../legacy/supabase/functions/_shared/google-calendar-mapping.mjs';
const scope={teacherId:'t',connectionId:'c',calendarId:'cal'};
const now=Date.parse('2026-12-07T08:00:00Z');
const students=[{id:'one',name:'Tim',teacherId:'t'},{id:'two',name:'Tim',teacherId:'t'},{id:'other',name:'Tim',teacherId:'other'},{id:'archived',name:'Tim',teacherId:'t',archived:true}];
const event=(id,series,day,hour)=>({id,recurringEventId:series,originalStartTime:{dateTime:'2026-12-'+day+'T'+hour+':00:00+03:00'},start:{dateTime:'2026-12-'+day+'T'+hour+':00:00+03:00'},end:{dateTime:'2026-12-'+day+'T'+String(+hour+1).padStart(2,'0')+':00:00+03:00'},summary:'Tim',status:'confirmed',hangoutLink:'https://meet.google.com/abc-defg-hij'});
const events=[event('a','series-a','07','14'),event('b','series-b','09','15'),event('c','series-a','11','14')];
const bind=(googleId,studentId,extra={})=>({...scope,kind:'series',googleId,studentId,ignored:false,...extra});
const make=extra=>mappingPreview({...scope,events,students,now,...extra});
test('series grouped by identity, not same names; teacher owns selectable students',()=>{
 const p=make();assert.deepEqual(p.groups.map(g=>[g.googleId,g.count,g.state]),[['series-a',2,'unmapped'],['series-b',1,'unmapped']]);assert.deepEqual(p.students.map(s=>s.id),['one','two']);
 const choice=validateMappingChoice({preview:p,kind:'series',googleId:'series-a',studentId:'two',ignored:false});
 assert.equal(choice.studentId,'two');
 const mapped=make({bindings:[bind('series-a','one'),bind('series-b','one')]});assert.deepEqual(mapped.groups.map(g=>g.studentId),['one','one']);
 assert.equal(JSON.stringify(mapped).includes('https://meet.google.com'),false);
});
test('ignore personal event explicitly, reject foreign, archived and invented choices',()=>{
 const p=make();assert.equal(validateMappingChoice({preview:p,kind:'series',googleId:'series-a',studentId:null,ignored:true}).ignored,true);
 for(const id of ['other','archived','fake'])assert.throws(()=>validateMappingChoice({preview:p,kind:'series',googleId:'series-a',studentId:id,ignored:false}),/invalid_student/);
 assert.throws(()=>validateMappingChoice({preview:p,kind:'series',googleId:'unknown',studentId:'one',ignored:false}),/unknown_google_binding/);
 assert.equal(make({bindings:[bind('series-a',null,{ignored:true})]}).groups[0].state,'ignored');
});
test('candidates are proposals, cannot attach one local lesson to two events',()=>{
 const l={id:'123',teacherId:'t',studentId:'one',startMs:Date.parse(events[0].start.dateTime),duration:60,status:'pending',hasLiveSession:false};
 const p=make({bindings:[bind('series-a','one')],lessons:[l]});assert.deepEqual(p.groups[0].occurrences[0].candidateLessonIds,['123']);assert.equal(p.groups[0].occurrences[0].action,'review_link_or_import');
 const overlap=make({events:[events[0],{...events[0],id:'duplicate-slot',recurringEventId:'series-b'}],bindings:[bind('series-a','one'),bind('series-b','one')],lessons:[l]});
 assert.deepEqual(overlap.groups.map(g=>g.occurrences[0].action),['conflict','conflict']);
 const protectedPreview=make({bindings:[bind('series-a','one')],lessons:[{...l,hasLiveSession:true}]});assert.deepEqual(protectedPreview.groups[0].occurrences[0].candidateLessonIds,[]);
});
test('one-off event stays distinct from a series and new series requires mapping',()=>{
 const single={...events[0],id:'single',recurringEventId:undefined,originalStartTime:undefined};
 const p=make({events:[events[0],single],bindings:[bind('series-a','one')]});assert.equal(p.groups.length,2);assert.equal(p.groups.find(g=>g.kind==='event').state,'unmapped');
});
