import test from 'node:test';
import assert from 'node:assert/strict';
import {currentEvent,homeworkMessage} from '../legacy/supabase/functions/notify-homework/message.mjs';
const date='2026-12-11T12:00:00Z';
test('each notification is scoped to the current assignment transition',()=>{
 for(const event of ['assigned','submitted','reviewed','returned']){
 const e={event_type:event,event_at:date};
 const h={status:event,assigned_at:date,submitted_at:date,reviewed_at:date};
 assert.equal(currentEvent(e,h),true);
 assert.equal(currentEvent(e,{...h,unassigned_at:date}),false);
 assert.equal(currentEvent(e,{...h,assigned_at:'2026-12-10',submitted_at:'2026-12-10',reviewed_at:'2026-12-10'}),false);
 }
 assert.equal(currentEvent({event_type:'submitted',event_at:date},{status:'reviewed',submitted_at:date}),false);
 assert.equal(currentEvent({event_type:'assigned',event_at:date},{status:'in_progress',assigned_at:date}),true);
});
test('messages include appropriate status and never include a student access token or feedback',()=>{
 for(const event of ['assigned','submitted','reviewed','returned']){
 const message=homeworkMessage(event,'Test material','Test student');
 assert.match(message,/Test material/);assert.doesNotMatch(message,/token=|student=/);
 assert.equal(message.includes('Test student'),event==='submitted');
 }
 assert.throws(()=>homeworkMessage('in_progress','a','b'));
});
