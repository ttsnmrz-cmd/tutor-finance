import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

const sql=name=>readFileSync(new URL('../../legacy/supabase/drafts/'+name+'.sql',import.meta.url),'utf8');
function helper(file,name){
 const source=sql(file);
 const start=source.indexOf('CREATE FUNCTION public.'+name+'(');
 const end=source.indexOf('REVOKE ALL ON FUNCTION public.'+name+'(',start);
 assert.ok(start>=0&&end>start);
 return source.slice(start,end);
}

test('snapshot marks use existing access checks, survive Finish, isolate new sessions and resist replay',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const [owner,session,snapshot,learner,token,other,mark,line,next,nextSnapshot]=Array.from({length:10},()=>randomUUID());
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('app.actor',true),'')::uuid $$;
 CREATE FUNCTION public.platform_teacher_access_mode() RETURNS text LANGUAGE sql AS $$ SELECT coalesce(current_setting('app.mode',true),'active') $$;
 CREATE TABLE live_sessions(id uuid PRIMARY KEY,status text,teacher_id uuid,calendar_lesson_id bigint,material_snapshot_id uuid);
 CREATE TABLE live_material_snapshots(session_id uuid,id uuid,teacher_id uuid,body jsonb,PRIMARY KEY(session_id,id));
 CREATE TABLE live_session_participants(session_id uuid,student_id uuid);
 CREATE TABLE students(id uuid PRIMARY KEY,teacher_id uuid,archived boolean);
 CREATE TABLE student_portal_access(student_id uuid,teacher_id uuid,access_token uuid);
 CREATE TABLE lessons(id bigint,teacher_id uuid,student_id uuid);
 CREATE TABLE lesson_members(lesson_id bigint,student_id uuid);
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_role::text $$;
 CREATE TABLE platform_teacher_controls(teacher_id uuid,access_status text,pause_until timestamptz);
 CREATE FUNCTION check_live_realtime_rate(uuid,uuid,text) RETURNS void LANGUAGE sql AS $$ SELECT $$;
 CREATE SCHEMA realtime;
 CREATE TABLE realtime.messages(extension text);
 CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$ SELECT ''::text $$;
 CREATE TABLE broadcasts(payload jsonb);
 CREATE FUNCTION realtime.send(jsonb,text,text,boolean) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.broadcasts VALUES($1) $$;
 CREATE TABLE pp467_live_revisions(snapshot_id uuid,effective_body jsonb,generation integer);
 ${helper('pp467_live_revision_readers','pp467_effective_material')}
 ${sql('20261202_platform_live_dispatch')}
 ${helper('20261129_snapshot_progress_combined','access_snapshot_progress')}
 ${helper('20261207_pp384_gated_answer_transport','pp384_require_platform_access')}
 INSERT INTO students VALUES('${learner}','${owner}',false);
 INSERT INTO student_portal_access VALUES('${learner}','${owner}','${token}');
 INSERT INTO lessons VALUES(1,'${owner}','${learner}'),(2,'${owner}','${learner}');
 INSERT INTO live_sessions VALUES('${session}','active','${owner}',1,'${snapshot}'),('${next}','active','${owner}',2,'${nextSnapshot}');
 INSERT INTO live_material_snapshots SELECT id,material_snapshot_id,teacher_id,
 '{"blocks":[{"id":"a"},{"id":"hidden","hiddenFromStudent":true},{"id":"hw","scope":"homework"}]}' FROM live_sessions;
 INSERT INTO live_session_participants SELECT id,'${learner}' FROM live_sessions;
 ${sql('20261222_lesson_text_marks')}
 SET ROLE anon;
 SELECT platform_live_topic('${session}','${token}');
 SET ROLE authenticated; SET app.actor='${owner}';`);
 const write=async(id,tool,block='a')=>(await db.query('SELECT pp133_write_mark($1,$2,$3,$4,$5,$6,2,7) AS rev',[session,snapshot,learner,id,tool,block])).rows[0].rev;
 const read=async(access=null,after=0,s=session,m=snapshot)=>(await db.query('SELECT pp133_read_marks($1,$2,$3,$4,$5) AS marks',[s,m,learner,access,after])).rows[0].marks;
 const denied=action=>assert.rejects(action,{code:'42501'});
 await denied(()=>db.query('SELECT * FROM lesson_text_marks'));
 await assert.rejects(()=>write(mark,'text-highlight','hidden'),{code:'22023'});
 await assert.rejects(()=>write(mark,'text-highlight','hw'),{code:'22023'});
 assert.equal(await write(mark,'text-highlight'),1);
 assert.equal(await write(mark,'text-highlight'),1);
 assert.equal(await write(line,'text-underline'),2);
 await db.exec(`SET app.actor='${other}'`);
 await denied(()=>read());
 await denied(()=>write(mark,'erase'));
 await db.exec(`SET app.actor='${owner}'; SET app.mode='blocked'`);
 await denied(()=>read());
 await db.exec("SET app.mode='active'; SET app.actor=''; SET ROLE anon");
 await denied(()=>read(other));
 await denied(()=>read(token,0,next,snapshot));
 await denied(()=>write(mark,'erase'));
 assert.deepEqual((await read(token)).map(m=>m.id),[mark,line]);
 assert.deepEqual(await read(token,1),[{id:line,tool:'text-underline',blockId:'a',start:2,end:7,revision:2}]);
 await db.exec(`SET ROLE authenticated; SET app.actor='${owner}'`);
 assert.equal(await write(mark,'erase'),3);
 assert.equal(await write(mark,'erase'),3);
 assert.equal(await write(mark,'text-highlight'),3);
 assert.deepEqual(await read(null,2),[{id:mark,tool:'erase',revision:3}]);
 await db.exec("RESET ROLE; UPDATE live_sessions SET status='completed' WHERE calendar_lesson_id=1; SET ROLE authenticated");
 await denied(()=>write(line,'erase'));
 assert.deepEqual((await read()).map(m=>m.id),[line]);
 assert.deepEqual(await read(null,0,next,nextSnapshot),[]);
 await db.exec("SET app.actor=''; SET ROLE anon");
 assert.deepEqual((await read(token)).map(m=>m.id),[line]);
 await db.exec('RESET ROLE');
 const hints=(await db.query('SELECT event,payload FROM platform_live_events ORDER BY (payload->>$$markRevision$$)::int')).rows;
 assert.equal(hints.length,3);
 assert.deepEqual(hints[2],{event:'pointer-sync',payload:{type:'annotations',snapshot,markRevision:3,role:'teacher',participant:null,studentId:null}});
 const broadcasts=(await db.query('SELECT payload FROM broadcasts')).rows;
 assert.equal(broadcasts.length,3);
 for(const {payload} of broadcasts)assert.deepEqual(Object.keys(payload),['event_id']);
 await db.exec("DELETE FROM student_portal_access; SET ROLE anon");
 await denied(()=>read(token));
});
