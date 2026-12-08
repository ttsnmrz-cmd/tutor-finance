import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {activationReview} from '../legacy/supabase/functions/_shared/google-calendar-activation.mjs';
const scope={teacherId:'t',connectionId:'c',calendarId:'cal'};
const now=Date.parse('2026-12-08T10:00:00Z');
const event={id:'a',status:'confirmed',etag:'v1',start:{dateTime:'2026-12-10T12:00:00Z'},end:{dateTime:'2026-12-10T13:00:00Z'}};
const context={...scope,now,events:[event],links:[],lessons:[],students:[],bindings:[]};
test('activation review is deterministic and scope/generation/change sensitive',async()=>{
 const p=await activationReview(context,1);
 assert.equal(p.unresolved,1);assert.equal(p.linked,0);assert.match(p.previewId,/^[a-f0-9]{64}$/);
 assert.equal((await activationReview(context,1)).previewId,p.previewId);
 for(const c of [{...context,teacherId:'other'},{...context,connectionId:'other'},{...context,calendarId:'other'},{...context,events:[]},{...context,events:[{...event,start:{dateTime:'2026-12-10T11:00:00Z'}}]}])assert.notEqual((await activationReview(c,1)).previewId,p.previewId);
 assert.notEqual((await activationReview(context,2)).previewId,p.previewId);
});
test('activation SQL is service-only and cannot mutate lessons or payments',()=>{
 const sql=fs.readFileSync(new URL('../legacy/supabase/drafts/20261208_google_calendar_activation.sql',import.meta.url),'utf8');
 for(const guard of ["m.mode<>'native'","m.setup<>'authorized'","m.generation IS DISTINCT FROM p_generation","m.connection_id IS DISTINCT FROM p_connection","FOR UPDATE NOWAIT","FROM PUBLIC,anon,authenticated","TO service_role"])assert.ok(sql.includes(guard),guard);
 assert.doesNotMatch(sql,/(INSERT INTO|UPDATE|DELETE FROM) public\.(lessons|payments)/);
});
