import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('worker SQL is private, lease guarded, bounded and does not install cron',()=>{
 const s=read('legacy/supabase/drafts/20261210_google_calendar_worker.sql');
 for(const g of ["FOR UPDATE OF t SKIP LOCKED","lease_until>ts","lease_id=p_lease","m.generation IS DISTINCT FROM p_generation","t.mode='google'","t.setup='active'","t.health IN ('ready','unavailable')","interval '3 minutes'","interval '5 minutes'","least(60","FROM PUBLIC,anon,authenticated","TO service_role"])assert.ok(s.includes(g),g);
 assert.doesNotMatch(s,/cron\.schedule|UPDATE public\.lessons|INSERT INTO public\.lessons/i);
});
test('worker checks separate secret and defaults to dry run before database access',()=>{
 const s=read('legacy/supabase/functions/google-calendar-worker/index.ts');
 assert.ok(s.indexOf('X-Calendar-Worker-Secret')<s.indexOf('const db=createClient'));
 assert.ok(s.indexOf('GOOGLE_CALENDAR_WORKER_ENABLED')<s.indexOf('const db=createClient'));
 assert.ok(s.includes('GOOGLE_CALENDAR_WORKER_APPLY_ENABLED')&&s.includes('==="true"'));
 assert.ok(s.includes('AbortSignal.timeout(20000)')&&s.includes('runCalendarPilot')&&s.includes('pp_google_calendar_worker_finish'));
 assert.doesNotMatch(s,/console\.log|console\.error/);
});
