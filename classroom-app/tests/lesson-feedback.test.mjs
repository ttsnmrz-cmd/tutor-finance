import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js=readFileSync(new URL('../../legacy/js/lesson-feedback.js',import.meta.url),'utf8');
const sql=readFileSync(new URL('../../legacy/supabase/drafts/20261203_lesson_feedback.sql',import.meta.url),'utf8');
test('context preserves IPA and line breaks without student metadata',()=>{
 const api=runInNewContext(js+';({lessonContextMarkdown,feedbackOutcomes})',{homeworkText:en=>en,window:{ppSharedMessage:key=>key}});
 const text=api.lessonContextMarkdown({student:'Tim',title:'Animals',blocks:[{title:'Speak',id:'secret',mediaFiles:[{storagePath:'secret'}]},{scope:'reserve',title:'Read'}]},'partially_completed','panther [pænθə]\nsecond line','Review next time');
 assert.doesNotMatch(text,/Tim|secret/);
 const snapshot=JSON.parse(text.split('```json\n')[1].split('\n```')[0]);
 assert.equal(snapshot.title,'Animals');assert.equal(snapshot.blocks[1].title,'Read');
 assert.ok(text.indexOf('Review next time')<text.indexOf('```json'));
 assert.ok(text.includes('panther [pænθə]\nsecond line'));assert.ok(text.includes('Review next time'));assert.equal(api.feedbackOutcomes().length,3);
});
test('migration declares owner-only access and one feedback per lesson; notes not duplicated',()=>{
 assert.match(sql,/lesson_id bigint PRIMARY KEY/);assert.match(sql,/ENABLE ROW LEVEL SECURITY/);assert.match(sql,/REVOKE ALL ON public.lesson_feedback FROM PUBLIC, anon, authenticated/);
 assert.match(sql,/GRANT SELECT, INSERT, UPDATE ON public.lesson_feedback TO authenticated/);assert.doesNotMatch(sql,/GRANT.*TO anon/);assert.match(sql,/l.teacher_id=\(SELECT auth.uid\(\)\)/);
 assert.doesNotMatch(sql,/UPDATE public\.(lessons|payments|calendar_live_notes)/i);assert.match(js,/from\('calendar_live_notes'\)\.select/);
});
