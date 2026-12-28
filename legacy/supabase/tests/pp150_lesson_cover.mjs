// Disposable PostgreSQL WASM database. Run with @electric-sql/pglite installed
// outside the repository: node pp150_lesson_cover.mjs /path/to/pglite/dist/index.js
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.argv[2]||'@electric-sql/pglite');
const db=new PGlite();
const sql=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const uuid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const [teacher,student,token,other,wrong,session,plan,file]=Array.from({length:8},(_,i)=>uuid(i+1));
const body={title:'Travel',cefr:'A2',duration:30,teacherNote:'PRIVATE',blocks:[{items:[{answer:'KEY'}]}],
 lessonCover:{intro:'Welcome',goals:['Order a ticket',{teacherNote:'PRIVATE'}],image:{id:file,name:'PRIVATE',alt:'Train'},teacherNote:'PRIVATE'},
 lessonCoverAsset:{id:file,storagePath:teacher+'/'+file+'.jpg'}};
const setup=`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '${teacher}'::uuid $$;
CREATE FUNCTION public.platform_live_enabled(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE TABLE students(id uuid PRIMARY KEY, teacher_id uuid, archived boolean DEFAULT false);
CREATE TABLE student_portal_access(student_id uuid, teacher_id uuid, access_token uuid);
CREATE TABLE lessons(id bigint PRIMARY KEY, teacher_id uuid, student_id uuid, group_id uuid, status text, date date, time text, timezone text, duration int);
CREATE TABLE lesson_members(lesson_id bigint,student_id uuid);
CREATE TABLE live_sessions(id uuid PRIMARY KEY,teacher_id uuid,calendar_lesson_id bigint,status text,started_at timestamptz,ended_at timestamptz,updated_at timestamptz,material_plan_id uuid,material_version_id uuid);
CREATE TABLE teaching_lesson_plans(id uuid PRIMARY KEY,teacher_id uuid,revision integer,body jsonb,deleted_at timestamptz,purged_at timestamptz);
CREATE TABLE teaching_lesson_versions(id uuid PRIMARY KEY,teacher_id uuid,plan_id uuid,body jsonb);
CREATE TABLE live_session_participants(session_id uuid,student_id uuid,PRIMARY KEY(session_id,student_id));
CREATE TABLE calendar_live_notes(teacher_id uuid,lesson_id bigint,title text,plain text,html text,updated_at timestamptz,PRIMARY KEY(teacher_id,lesson_id));
INSERT INTO students(id,teacher_id) VALUES ('${student}','${teacher}'),('${other}','${teacher}');
INSERT INTO student_portal_access VALUES ('${student}','${teacher}','${token}'),('${other}','${teacher}','${wrong}');
INSERT INTO lessons VALUES (1,'${teacher}','${student}',NULL,'pending');
INSERT INTO teaching_lesson_plans VALUES ('${plan}','${teacher}',1,'${JSON.stringify(body)}');
INSERT INTO calendar_live_notes VALUES ('${teacher}',1,'Notes','PRIVATE','PRIVATE',now());
`;
await db.exec(setup);
await db.exec(sql('migrations/026_live_session_start_and_student_status.sql'));
await db.exec(sql('migrations/028_public_live_notes.sql'));
const snapshot=sql('drafts/20261129_snapshot_progress_combined.sql');
await db.exec(snapshot);
await db.exec(sql('drafts/20261212_pp529_snapshot_deadline_guard.sql'));
await db.exec(sql('migrations/046_auto_complete_lessons.sql').split('SELECT cron.schedule')[0]+'COMMIT;');
// The portal wrappers are installed separately. Match their delegate contract.
for(const [name,calendar] of [['student_lesson_material',true],['calendar_notes',true],['student_live_status',false]]){
 await db.exec(`CREATE FUNCTION public.get_secure_${name}(p_access_token uuid${calendar?',p_calendar_lesson_id bigint':''})
 RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$
 SELECT public.get_public_${name}(student_id${calendar?',p_calendar_lesson_id':''})
 FROM public.student_portal_access WHERE access_token=p_access_token $$;`);
}
await db.exec(sql('drafts/20261203_conditional_classroom_reads.sql'));
await db.exec(sql('drafts/20261211_pp416_student_live_resources.sql'));
await db.exec(`CREATE FUNCTION public.open_calendar_live_session(bigint,uuid,uuid) RETURNS uuid LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO public.live_sessions(id,teacher_id,calendar_lesson_id,status) VALUES ('${session}',auth.uid(),$1,'ready');
 INSERT INTO public.live_session_participants VALUES ('${session}','${student}');
 RETURN '${session}';
END $$;`);
await db.exec(sql('drafts/20261227_pp150_lesson_cover.sql'));
await db.exec(sql('drafts/pp149_classroom_video.sql'));
// The disposable DB substitutes only delivery. The actual trigger and SQL
// admission run against the same Start/Finish functions as the cover tests.
await db.exec(`
 CREATE SCHEMA vault; CREATE SCHEMA net; CREATE SCHEMA cron;
 CREATE TABLE vault.decrypted_secrets(name text,decrypted_secret text);
 INSERT INTO vault.decrypted_secrets VALUES
  ('pp149_video_endpoint','https://syntheticstagingdbxx.supabase.co/functions/v1/classroom-video'),
  ('pp149_video_cleanup_secret','synthetic');
 CREATE TABLE net.deliveries(body jsonb);
 CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int)
 RETURNS void LANGUAGE sql AS $$ INSERT INTO net.deliveries VALUES(body) $$;
 CREATE FUNCTION cron.schedule(text,text,text) RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
`);
await db.exec(sql('drafts/pp149_classroom_video_cleanup.sql'));
const read=async q=>(await db.query('SELECT '+q+' AS value')).rows[0].value;
const roomName='pp149-'+'a'.repeat(32);
const otherRoom='pp149-'+'b'.repeat(32);
const roomUrl='https://synthetic.daily.co/'+roomName;
const video=async (action,{owner=teacher,portal=null,name=roomName,url=null}={})=>
 (await db.query('SELECT pp149_video_access(1,$1,$2,$3,$4,$5) AS value',[owner,portal,action,name,url])).rows[0].value;
const studentVideo={owner:null,portal:token};
const wait=(id=token)=>read(`get_secure_student_lesson_cover('${id}',1)`);
const full=()=>read(`get_secure_student_lesson_material('${token}',1)`);
const progress=()=>read(`access_snapshot_progress('${session}',(select material_snapshot_id from live_sessions),'${student}','${token}',false)`);
const status=()=>read(`get_secure_student_live_status('${token}')->0->>'status'`);
const start=()=>read(`start_calendar_live_session('${session}')`);
const path=()=>read(`pp150_cover_image_path('${token}',1)`);
assert.deepEqual(await wait(),{status:'ready',cover:null});
assert.equal(await wait(wrong),null);
const prepare=()=>read(`prepare_calendar_live_session(1,'${plan}',NULL)`);
assert.equal(await prepare(),session);
assert.deepEqual(await wait(),{status:'ready',cover:{title:'Travel',cefr:'A2',duration:30,lessonCover:{intro:'Welcome',goals:['Order a ticket'],image:{alt:'Train'}}}});
assert.equal(await wait(wrong),null);
assert.equal(await status(),'ready');
assert.equal(await video('claim'),null);
assert.equal(await video('claim',studentVideo),null);
const version=()=>read(`get_secure_student_live_status('${token}')->0->>'cover_version'`);
assert.ok(await version());
await db.exec(`UPDATE lessons SET group_id='${teacher}'`);
assert.equal(await wait(),null);
await db.exec(`INSERT INTO lesson_members VALUES(1,'${student}')`);
assert.equal((await wait()).status,'ready');
await db.exec(`UPDATE lessons SET group_id=NULL; DELETE FROM lesson_members`);
assert.equal(await path(),body.lessonCoverAsset.storagePath);
const noAlt=structuredClone(body);delete noAlt.lessonCover.image.alt;
const projected=await read(`pp150_cover('${JSON.stringify(noAlt).replaceAll("'","''")}'::jsonb,'${teacher}'::uuid)`);
assert.equal(projected.path,body.lessonCoverAsset.storagePath);
assert.deepEqual(projected.cover.lessonCover.image,{});

assert.equal(await full(),null);
assert.equal(await progress(),false);
for(const [name,id] of [['secure',token],['public',student]]){
 const payload=await read(`get_${name}_student_live_resources('${id}',1,NULL,NULL)`);
 assert.equal(payload.material.data??null,null);assert.equal(payload.notes.data??null,null);
}
await db.exec('SET ROLE anon;');
assert.ok((await wait()).cover);
await assert.rejects(path,/permission denied/);
await assert.rejects(video('claim',studentVideo),/permission denied/);
await db.exec('RESET ROLE;');
await db.exec(`UPDATE live_material_snapshots SET body=jsonb_set(body,'{lessonCoverAsset,id}','"bad"')`);
assert.equal(await path(),null);
await db.exec(`UPDATE live_material_snapshots SET body=body-'lessonCover'`);
assert.deepEqual((await wait()).cover,{title:'Travel',cefr:'A2',duration:30});
const snapshotId=()=>read('(SELECT material_snapshot_id FROM live_sessions)');
const before=await snapshotId();
await db.exec(`UPDATE teaching_lesson_plans SET revision=2,body=jsonb_set(body,'{lessonCover,intro}','"Revised"')`);
await prepare();
const prepared=await snapshotId();
assert.notEqual(before,prepared);
assert.equal((await wait()).cover.lessonCover.intro,'Revised');
await db.exec("UPDATE lessons SET status='cancelled_free'");
await assert.rejects(prepare,/Lesson unavailable/);
await assert.rejects(start,/Lesson unavailable/);
assert.equal((await wait()).status,'closed');
await db.exec("UPDATE lessons SET status='pending'");
await db.exec("UPDATE teaching_lesson_plans SET revision=3,body=body-'lessonCover'");
await start();
assert.equal(await snapshotId(),prepared);
assert.equal((await full()).plan.lessonCover.intro,'Revised');
await assert.rejects(prepare,/not waiting/);
assert.equal((await wait()).status,'active');
assert.equal(await status(),'active');
assert.equal(await version(),null);
assert.equal((await full()).plan.blocks[0].items[0].answer,'KEY');
assert.equal(await progress(),true);
assert.equal(await read(`get_secure_student_lesson_material('${wrong}',1)`),null);
// Simulate the calendar and Classroom jobs separately on the same saved lesson.
const save=(revision,answer)=>read(`save_snapshot_progress('${session}','${prepared}','${student}',${revision},
 '{"answers":{"demo":"${answer}"},"position":"demo","passed":[]}'::jsonb,'${token}')`);
const resume=()=>read(`get_snapshot_progress('${session}','${prepared}','${student}','${token}')`);
const elapsed=minutes=>db.exec(`UPDATE lessons SET duration=30, timezone='UTC',
 date=((now() AT TIME ZONE 'UTC')-interval '${minutes} minutes')::date,
 time=to_char((now() AT TIME ZONE 'UTC')-interval '${minutes} minutes','HH24:MI')`);
const autoFinish=()=>read("finish_due_snapshot_sessions(now()-interval '1 day')");
await elapsed(-8);
assert.equal(await video('claim'),null);
await elapsed(0);
assert.equal(await video('claim',{owner:other}),null);
assert.equal(await video('claim',{owner:null,portal:wrong}),null);
assert.equal(await video('claim',{owner:null,portal:student}),null);
await db.exec(`UPDATE lessons SET group_id='${teacher}'`);
assert.equal(await video('claim'),null);
await db.exec('UPDATE lessons SET group_id=NULL');
await db.exec('SET ROLE service_role;');
const claim=await video('claim');
assert.equal(claim.claimed,true);
assert.equal(claim.name,roomName);
assert.ok(claim.exp> Date.now()/1000+590 && claim.exp <= Date.now()/1000+600);
const pupilClaim=await video('claim',{...studentVideo,name:otherRoom});
assert.equal(pupilClaim.claimed,false);
assert.equal(pupilClaim.name,roomName);
assert.notEqual(pupilClaim.userId,claim.userId);
assert.equal(await video('verify'),null);
assert.equal(await video('publish',{name:otherRoom,url:roomUrl}),null);
assert.equal((await video('publish',{url:roomUrl})).url,roomUrl);
assert.equal((await video('verify',studentVideo)).userId,pupilClaim.userId);
assert.equal(await video('finish'),null);
await db.exec('RESET ROLE;');
await db.exec('BEGIN; UPDATE pp149_video.rooms SET expires_at=now()-interval \'1 second\'');
assert.equal(await video('claim'),null);
assert.equal(await read('(SELECT name FROM pp149_video_due())'),roomName);
await db.exec('ROLLBACK');
assert.equal(await save(0,'first'),1);
await elapsed(31);
await read('auto_complete_past_lessons()');
assert.equal(await read('(select status from lessons)'),'conducted');
await autoFinish();
assert.equal(await status(),'active');
assert.equal((await wait()).status,'active');
assert.equal((await full()).snapshot_id,prepared);
assert.equal((await resume()).state.answers.demo,'first');
assert.equal(await save(1,'overtime'),2);
assert.equal((await resume()).state.answers.demo,'overtime');
await elapsed(44);
await autoFinish();
assert.equal(await status(),'active');
for(const mode of ['manual','automatic']){
 await db.exec('BEGIN');
 if(mode==='manual'){
  await read(`acknowledge_snapshot_finish('${session}','${prepared}','${student}',2,'${token}')`);
  await read(`finish_calendar_live_session('${session}','${prepared}','{"${student}":2}'::jsonb)`);
 }else{
  await elapsed(45);
  await autoFinish();
 }
 assert.equal(await status(),'completed',mode);
 assert.equal(await video('claim'),null,mode);
 assert.equal(await video('verify',studentVideo),null,mode);
 assert.equal(await video('finish',studentVideo),null);
 assert.deepEqual(await video('finish'),{name:roomName,users:[claim.userId,pupilClaim.userId]});
 assert.equal(await read('(SELECT name FROM pp149_video_due())'),roomName);
 assert.equal(await read("(SELECT body->>'name' FROM net.deliveries)"),roomName);
 await read(`pp149_video_mark_closed('${roomName}')`);
 assert.deepEqual(await video('finish'),{closed:true});
 assert.equal(await read('(SELECT count(*)::int FROM pp149_video_due())'),0);
 assert.equal((await wait()).status,'closed');
 const history=await full();
 assert.equal(history.status,'completed');
 assert.equal(history.snapshot_id,prepared);
 assert.equal((await resume()).state.answers.demo,'overtime');
 await db.exec('SAVEPOINT closed');
 await assert.rejects(save(2,'late'),/Progress unavailable/);
 await db.exec('ROLLBACK TO closed');
 await assert.rejects(start,/completed/);
 await db.exec('ROLLBACK');
 console.log('PASS',mode,'finish, read-only history');
}
await db.close();
console.log('PASS #150 waiting, access control, overtime and reconnect');
console.log('PASS #149 video admission, immutable room, token race guard and both Finish paths');
