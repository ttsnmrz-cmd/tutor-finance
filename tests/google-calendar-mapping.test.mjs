import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mappingPreview,validateMappingChoice,validateExistingLessonLinks,validateNewLessonImports} from '../legacy/supabase/functions/_shared/google-calendar-mapping.mjs';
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

test('confirmed links revalidate exact candidate and Google revision; use only server Meet URL',()=>{
 const google={...events[0],etag:'revision-1'};
 const lesson={id:'123',teacherId:'t',studentId:'one',startMs:Date.parse(google.start.dateTime),duration:60,status:'pending',hasLiveSession:false};
 const context={...scope,now,students,events:[google],bindings:[bind('series-a','one')],lessons:[lesson]};
 const choice=mappingPreview(context).groups[0].occurrences[0].review;
 assert.ok(choice);
 const approved=validateExistingLessonLinks({context,choices:[{...choice,meetUrl:'https://evil.example'}]});
 assert.equal(approved[0].meetUrl,'https://meet.google.com/abc-defg-hij');
 assert.equal(approved[0].googleId,'series-a');
 assert.throws(()=>validateExistingLessonLinks({context:{...context,events:[{...google,etag:'changed'}]},choices:[choice]}),/stale_link_review/);
 for(const l of [{...lesson,status:'conducted'},{...lesson,hasLiveSession:true},{...lesson,studentId:'two'},{...lesson,startMs:lesson.startMs+60000}]){
  assert.throws(()=>validateExistingLessonLinks({context:{...context,lessons:[l]},choices:[choice]}),/stale_link_review/);
 }
 assert.throws(()=>validateExistingLessonLinks({context,choices:[choice,choice]}),/invalid_link_selection/);
 assert.throws(()=>validateExistingLessonLinks({context:{...context,lessons:[lesson,{...lesson,id:'456'}]},choices:[choice]}),/stale_link_review/);
 assert.throws(()=>validateExistingLessonLinks({context:{...context,links:[{...scope,eventId:google.id,occurrenceKey:choice.occurrenceKey,lessonId:'123'}]},choices:[choice]}),/stale_link_review/);
 assert.throws(()=>validateExistingLessonLinks({context:{...context,events:[{...google,etag:null}]},choices:[choice]}),/stale_link_review/);
});

test('new lesson import requires explicit review, stable price and event revision',()=>{
 const google={...events[0],etag:'r1'};
 const context={...scope,now,students:students.map(s=>({...s,price:'40.00'})),events:[google],bindings:[bind('series-a','one')],lessons:[]};
 const review=mappingPreview(context).groups[0].occurrences[0].importReview;
 assert.ok(review);assert.equal(review.price,'40.00');
 assert.equal(validateNewLessonImports({context,choices:[{...review,meetUrl:'https://evil.example'}]})[0].meetUrl,'https://meet.google.com/abc-defg-hij');
 assert.throws(()=>validateNewLessonImports({context:{...context,students:context.students.map(s=>({...s,price:'50.00'}))},choices:[review]}),/stale_import_review/);
 assert.throws(()=>validateNewLessonImports({context:{...context,events:[{...google,etag:'r2'}]},choices:[review]}),/stale_import_review/);
 assert.throws(()=>validateNewLessonImports({context,choices:[review,review]}),/invalid_import_selection/);
 const l={id:'123',teacherId:'t',studentId:'two',startMs:review.startMs+1800000,duration:60,status:'pending',hasLiveSession:false};
 assert.equal(mappingPreview({...context,lessons:[l]}).groups[0].occurrences[0].importReview,null);
 assert.throws(()=>validateNewLessonImports({context:{...context,lessons:[l]},choices:[review]}),/stale_import_review/);
 assert.equal(mappingPreview({...context,events:[google,{...google,id:'b',recurringEventId:'series-b'}],bindings:[bind('series-a','one'),bind('series-b','two')]}).groups[0].occurrences[0].importReview,null);
 assert.equal(mappingPreview({...context,links:[{...scope,eventId:google.id,occurrenceKey:review.occurrenceKey,lessonId:'123'}],lessons:[{...l,studentId:'one',startMs:review.startMs}]}).groups[0].occurrences[0].importReview,null);
});

test('locally deleted occurrence is excluded from all import/link reviews, other series occurrences remain',()=>{
 const google={...events[0],etag:'r1'},other={...events[2],etag:'r2'};
 const context={...scope,now,students:students.map(s=>({...s,price:'40.00'})),events:[google,other],bindings:[bind('series-a','one')],lessons:[]};
 const review=mappingPreview(context).groups[0].occurrences[0].importReview;
 assert.ok(review);
 const suppressed={...context,suppressions:[{eventId:google.id,occurrenceKey:review.occurrenceKey}]};
 const rows=mappingPreview(suppressed).groups[0].occurrences;
 assert.equal(rows.length,1);assert.equal(rows[0].eventId,other.id);assert.ok(rows[0].importReview);
 assert.throws(()=>validateNewLessonImports({context:suppressed,choices:[review]}),/stale_import_review/);
 const restored={...suppressed,events:[{...google,id:'restored-id'},other]};
 assert.equal(mappingPreview(restored).groups[0].occurrences.length,1);
 const local={id:'123',teacherId:'t',studentId:'one',startMs:review.startMs,duration:60,status:'pending',hasLiveSession:false};
 const link=mappingPreview({...context,lessons:[local]}).groups[0].occurrences[0].review;
 assert.ok(link);
 assert.throws(()=>validateExistingLessonLinks({context:{...suppressed,lessons:[local]},choices:[link]}),/stale_link_review/);
});
