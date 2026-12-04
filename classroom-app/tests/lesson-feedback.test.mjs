import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js=readFileSync(new URL('../../legacy/js/lesson-feedback.js',import.meta.url),'utf8');
const sql=readFileSync(new URL('../../legacy/supabase/drafts/20261203_lesson_feedback.sql',import.meta.url),'utf8');
test('copy preserves line breaks, IPA, metadata and private feedback',()=>{
 const api=runInNewContext(js+';({lessonFeedbackPlain,feedbackOutcomes})',{homeworkText:en=>en});
 const text=api.lessonFeedbackPlain({student:'Tim',date:'2026-12-02',time:'19:00',title:'Animals',outcome:'Partially completed',notes:'panther [pænθə]\nsecond line',feedback:'Review next time'});
 assert.match(text,/Student: Tim\nDate: 2026-12-02 19:00\nLesson: Animals/);
 assert.ok(text.includes('panther [pænθə]\nsecond line'));assert.ok(text.includes('Review next time'));assert.equal(api.feedbackOutcomes().length,3);
});
test('migration declares owner-only access and one feedback per lesson; notes not duplicated',()=>{
 assert.match(sql,/lesson_id bigint PRIMARY KEY/);assert.match(sql,/ENABLE ROW LEVEL SECURITY/);assert.match(sql,/REVOKE ALL ON public.lesson_feedback FROM PUBLIC, anon, authenticated/);
 assert.match(sql,/GRANT SELECT, INSERT, UPDATE ON public.lesson_feedback TO authenticated/);assert.doesNotMatch(sql,/GRANT.*TO anon/);assert.match(sql,/l.teacher_id=\(SELECT auth.uid\(\)\)/);
 assert.doesNotMatch(sql,/UPDATE public\.(lessons|payments|calendar_live_notes)/i);assert.match(js,/from\('calendar_live_notes'\)\.select/);
});
