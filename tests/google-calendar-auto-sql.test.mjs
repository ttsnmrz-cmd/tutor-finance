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

test('automatic cancellation preserves all fields except status, and cannot charge or revive',()=>{
 const sql=fs.readFileSync(new URL('../legacy/supabase/drafts/20261208_google_calendar_auto_cancel.sql',import.meta.url),'utf8');
 for(const guard of ["m.mode<>'google'","m.setup<>'active'","m.generation IS DISTINCT FROM p_generation","m.connection_id IS DISTINCT FROM p_connection","c.access_status='blocked'","l.status IS DISTINCT FROM 'pending'","FROM PUBLIC,anon,authenticated","TO service_role"])assert.ok(sql.includes(guard),guard);
 assert.match(sql,/UPDATE public\.lessons SET status='cancelled_free'/);
 assert.ok(sql.includes("to_jsonb(updated_lesson)-'status' IS DISTINCT FROM to_jsonb(l)-'status'"));
 assert.doesNotMatch(sql,/cancelled_charge|DELETE FROM public\.lessons|SET price=/);
});
test('local deletion suppression survives lesson cascade and rejects link inserts',()=>{
 const sql=fs.readFileSync(new URL('../legacy/supabase/drafts/20261208_google_calendar_suppressions.sql',import.meta.url),'utf8');
 for(const guard of ['BEFORE DELETE ON public.lessons','BEFORE INSERT OR UPDATE ON google_calendar_private.lesson_links','PRIMARY KEY(teacher_id,google_subject,calendar_id,occurrence_key)','ENABLE ROW LEVEL SECURITY','s.occurrence_key=NEW.occurrence_key OR s.google_event_id=NEW.google_event_id'])assert.ok(sql.includes(guard),guard);
 assert.doesNotMatch(sql,/REFERENCES public\.lessons/);
});

test('receipt migration keeps automatic mutations guarded and uses actor-scoped read/ack',()=>{
 const sql=fs.readFileSync(new URL('../legacy/supabase/drafts/20261208_google_calendar_sync_receipts.sql',import.meta.url),'utf8');
 for(const guard of ['UNIQUE(teacher_id,connection_id,generation)','ENABLE ROW LEVEL SECURITY','actor uuid:=auth.uid()','r.teacher_id=actor AND r.acknowledged_at IS NULL','WHERE teacher_id=actor AND acknowledged_at IS NULL','l.id IS NULL AS "lessonDeleted"','CREATE OR REPLACE FUNCTION public.pp_google_calendar_auto_schedule','CREATE OR REPLACE FUNCTION public.pp_google_calendar_auto_cancel'])assert.ok(sql.includes(guard),guard);
 assert.equal((sql.match(/INSERT INTO google_calendar_private\.sync_receipts/g)||[]).length,2);
 assert.doesNotMatch(sql,/lesson_id bigint NOT NULL REFERENCES public\.lessons/);
});
