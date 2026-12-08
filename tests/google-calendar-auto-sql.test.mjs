import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const sql=fs.readFileSync(new URL('../legacy/supabase/drafts/20261208_google_calendar_auto_schedule.sql',import.meta.url),'utf8');
test('automatic RPC has separate service-only contract and locked active scope',()=>{
 assert.match(sql,/CREATE FUNCTION public\.pp_google_calendar_auto_schedule\(p_teacher uuid,p_connection uuid,p_calendar text,p_generation bigint,p_move jsonb\)/);
 for(const guard of ["m.mode<>'google'","m.setup<>'active'","m.health NOT IN ('ready','unavailable')","m.generation IS DISTINCT FROM p_generation","m.connection_id IS DISTINCT FROM p_connection","m.calendar_id IS DISTINCT FROM p_calendar","FOR UPDATE NOWAIT","pg_try_advisory_xact_lock","c.access_status='blocked'","c.access_status='paused'","FROM PUBLIC,anon,authenticated","TO service_role"])assert.ok(sql.includes(guard),guard);
});
test('only schedule columns and sync baseline can be changed',()=>{
 const assignments=[...sql.matchAll(/UPDATE public\.lessons SET (.*?) WHERE/g)].map(x=>x[1]);
 assert.equal(assignments.length,3);
 for(const set of assignments){assert.doesNotMatch(set,/\b(price|status|student_id|series_id|comment)\s*=/);assert.match(set,/^(duration|date)=/);}
 assert.ok(sql.includes("to_jsonb(updated_lesson)-ARRAY['date','time','timezone','duration']"));
 assert.match(sql,/generation=generation\+1/);
 assert.doesNotMatch(sql,/INSERT INTO public\.lessons|DELETE FROM public\.lessons|cron\.schedule/);
});
