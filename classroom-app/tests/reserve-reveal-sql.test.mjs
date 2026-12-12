import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const candidate=await readFile(new URL('../../legacy/supabase/drafts/pp518_reserve_reveal_private.sql',import.meta.url),'utf8');
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const teacher=uuid(1),peer=uuid(2),student=uuid(3),otherStudent=uuid(4),session=uuid(5),snapshot=uuid(6),nextSession=uuid(7),nextSnapshot=uuid(8);
const base={duration:10,stages:[{id:'core',minutes:10},{id:'hw',homework:true,minutes:0}],blocks:[
 {id:'a',stage:'core',scope:'lesson',minutes:5},
 {id:'reserve',stage:'core',scope:'reserve',reserveForLesson:true,hiddenFromStudent:true,minutes:4,content:'PRIVATE_RESERVE',joinPrevious:true},
 {id:'hidden',stage:'core',scope:'reserve',hiddenFromStudent:true,minutes:7},
 {id:'b',stage:'core',scope:'lesson',minutes:5},
 {id:'second',stage:'core',scope:'reserve',reserveForLesson:true,hiddenFromStudent:true,minutes:3},
 {id:'hw',stage:'hw',scope:'reserve',reserveForLesson:true,hiddenFromStudent:true,minutes:5}
]};
const initial={answers:{'a:answer':'retained'},position:'b',passed:['a']};
test('PP518 private candidate: scope, timing, idempotency, legacy guard and revision compatibility',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 const one=async(s,args=[]) => (await db.query(s,args)).rows[0]?.value;
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 CREATE FUNCTION public.platform_teacher_access_mode() RETURNS text LANGUAGE sql STABLE AS $$SELECT coalesce(nullif(current_setting('pp518.mode',true),''),'active')$$;
 CREATE TABLE public.live_sessions(id uuid PRIMARY KEY,teacher_id uuid,status text,material_snapshot_id uuid);
 CREATE TABLE public.live_material_snapshots(id uuid PRIMARY KEY,session_id uuid,teacher_id uuid,body jsonb);
 CREATE TABLE public.pp467_live_revisions(snapshot_id uuid,generation integer,effective_body jsonb,PRIMARY KEY(snapshot_id,generation));
 CREATE TABLE public.live_session_participants(session_id uuid,student_id uuid);
 CREATE TABLE public.live_snapshot_progress(session_id uuid,snapshot_id uuid,student_id uuid,state jsonb,revision bigint DEFAULT 0,PRIMARY KEY(session_id,snapshot_id,student_id));
 CREATE FUNCTION public.pp_live_effective_material(p_snapshot_id uuid,p_original jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT p_original$$;
 CREATE FUNCTION public.pp467_effective_material(p_snapshot_id uuid,p_original jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
 DECLARE result jsonb; BEGIN SELECT effective_body INTO result FROM public.pp467_live_revisions WHERE snapshot_id=p_snapshot_id ORDER BY generation DESC LIMIT 1;
 IF FOUND THEN RETURN result; END IF; RETURN public.pp_live_effective_material(p_snapshot_id,p_original); END $$;
 -- Minimal revision fixture mirrors the exact two installed lookup anchors.
 CREATE FUNCTION public.pp467_save_revision_private(p_session_id uuid,p_snapshot_id uuid,p_expected_generation integer,p_source_revision integer,p_body jsonb,p_operation_id uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
 DECLARE planned jsonb:=jsonb_build_object('body',p_body); m record; next_ids jsonb;
 BEGIN
 SELECT id INTO m FROM public.live_material_snapshots WHERE id=p_snapshot_id;
 SELECT coalesce(jsonb_agg(b->>'id' ORDER BY ord),'[]'::jsonb) INTO next_ids
 FROM jsonb_array_elements(planned->'body'->'blocks') WITH ORDINALITY AS x(b,ord)
 WHERE coalesce(b->>'hiddenFromStudent','false')<>'true' AND coalesce(b->>'scope','lesson')<>'homework';
 RETURN next_ids;
 END $$;
 CREATE FUNCTION public.pp467_retired_block(p_snapshot_id uuid,p_block_id text) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
 DECLARE result jsonb; base_body jsonb;
 BEGIN
 SELECT body INTO base_body FROM public.live_material_snapshots WHERE id=p_snapshot_id;
 SELECT b INTO result FROM jsonb_array_elements(base_body->'blocks') b
 WHERE b->>'id'=p_block_id AND coalesce(b->>'hiddenFromStudent','false')<>'true'
 AND coalesce(b->>'scope','lesson')<>'homework';
 RETURN result;
 END $$;
 CREATE FUNCTION public.get_teacher_live_snapshot(p_session_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER AS $$
 SELECT jsonb_build_object('id',s.material_snapshot_id,'status',s.status,'participants','[]'::jsonb) FROM public.live_sessions s WHERE s.id=p_session_id AND s.teacher_id=auth.uid() $$;
 CREATE FUNCTION public.previous_snapshot_state(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN p_student_id='${otherStudent}'::uuid THEN '{"answers":{"a:answer":"inherited"},"position":"a","passed":[]}'::jsonb END $$;
 -- Minimal legacy writer fixture deliberately retains the exact installed guard anchor.
 CREATE FUNCTION public.save_snapshot_progress(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_revision bigint,p_state jsonb,p_access_token uuid) RETURNS bigint LANGUAGE plpgsql AS $$
 BEGIN
 IF EXISTS(SELECT 1 FROM public.pp467_live_revisions WHERE snapshot_id=p_snapshot_id) THEN NULL; END IF;
 RETURN p_revision;
 END $$;
 INSERT INTO public.live_sessions VALUES ('${session}','${teacher}','active','${snapshot}'),('${nextSession}','${teacher}','active','${nextSnapshot}');
 INSERT INTO public.live_session_participants VALUES ('${session}','${student}'),('${session}','${otherStudent}');
 `);
 for(const [sid,mid] of [[session,snapshot],[nextSession,nextSnapshot]])await db.query('INSERT INTO public.live_material_snapshots VALUES ($1,$2,$3,$4)',[mid,sid,teacher,base]);
 await db.query('INSERT INTO public.live_snapshot_progress VALUES ($1,$2,$3,$4,7)',[session,snapshot,student,initial]);
 await db.exec(candidate);
 const auth=uid=>one("SELECT set_config('request.jwt.claim.sub',$1,false) AS value",[uid]);
 const reveal=(b='reserve',sid=session,mid=snapshot)=>one('SELECT public.pp518_reveal_private($1,$2,$3) AS value',[sid,mid,b]);
 const effective=(mid=snapshot)=>one('SELECT public.pp467_effective_material(id,body) AS value FROM public.live_material_snapshots WHERE id=$1',[mid]);
 const studentView=async(mid=snapshot)=>(await effective(mid)).blocks.filter(b=>!b.hiddenFromStudent).map(b=>b.id);
 for(const role of ['anon','authenticated']){
  assert.equal(await one("SELECT has_function_privilege($1,'public.pp518_reveal_private(uuid,uuid,text)','EXECUTE') AS value",[role]),false);
  assert.equal(await one("SELECT has_function_privilege($1,'public.pp518_reveal_reserve(uuid,uuid,text)','EXECUTE') AS value",[role]),false);
  assert.equal(await one("SELECT has_table_privilege($1,'public.pp518_revealed_reserves','SELECT') AS value",[role]),false);
 }
 assert.deepEqual(await studentView(),['a','b']);
 assert.equal(await one('SELECT public.pp467_retired_block($1,$2) AS value',[snapshot,'reserve']),null);
 await auth(peer);await assert.rejects(reveal(),/Active lesson unavailable/);
 await auth('');await assert.rejects(reveal(),/Teacher account unavailable/);
 await auth(teacher);assert.equal((await one('SELECT public.get_teacher_live_snapshot($1) AS value',[session])).reserve_reveal_enabled,false);
 await db.exec('GRANT EXECUTE ON FUNCTION public.pp518_reveal_reserve(uuid,uuid,text) TO authenticated');
 assert.equal((await one('SELECT public.get_teacher_live_snapshot($1) AS value',[session])).reserve_reveal_enabled,true);
 await db.exec('REVOKE EXECUTE ON FUNCTION public.pp518_reveal_reserve(uuid,uuid,text) FROM authenticated');
 await one("SELECT set_config('pp518.mode','paused',false) AS value");await assert.rejects(reveal(),/Teacher account unavailable/);
 await one("SELECT set_config('pp518.mode','active',false) AS value");
 await assert.rejects(reveal('reserve',session,nextSnapshot),/Material changed/);
 for(const id of ['hidden','hw','a','missing'])await assert.rejects(reveal(id),/Reserve target unavailable/);
 const legacy=state=>one('SELECT public.save_snapshot_progress($1,$2,$3,7,$4,NULL) AS value',[session,snapshot,student,state]);
 for(const state of [{...initial,position:'reserve'},{...initial,passed:['reserve']},{...initial,answers:{'reserve:answer':'forged'}}])await assert.rejects(legacy(state),/Reserve target unavailable/);
 assert.equal(await legacy(initial),7);
 const first=await reveal();
 assert.equal(first.duplicate,false);assert.equal(first.body.duration,14);assert.equal(first.body.stages[0].minutes,14);
 assert.deepEqual(first.body.blocks.map(b=>b.id),base.blocks.map(b=>b.id));
 assert.equal(first.body.blocks[1].reserveRevealedForLesson,true);
 assert.deepEqual(await studentView(),['a','reserve','b']);
 assert.equal((await reveal()).duplicate,true);assert.equal((await effective()).duration,14);
 assert.equal((await one('SELECT public.pp467_retired_block($1,$2) AS value',[snapshot,'reserve'])).reserveRevealedForLesson,true);
 assert.equal(await one('SELECT public.pp467_retired_block($1,$2) AS value',[snapshot,'second']),null);
 assert.deepEqual(await one('SELECT public.pp467_save_revision_private($1,$2,0,1,$3,$4) AS value',[session,snapshot,base,uuid(10)]),['a','reserve','b']);
 assert.deepEqual(await studentView(nextSnapshot),['a','b']);
 assert.equal((await effective(nextSnapshot)).duration,10);
 assert.deepEqual(await one('SELECT body AS value FROM public.live_material_snapshots WHERE id=$1',[snapshot]),base);
 assert.equal(await one('SELECT revision AS value FROM public.live_snapshot_progress WHERE student_id=$1',[student]),7);
 assert.deepEqual(await one('SELECT state AS value FROM public.live_snapshot_progress WHERE student_id=$1',[student]),initial);
 assert.deepEqual(await one('SELECT state AS value FROM public.live_snapshot_progress WHERE student_id=$1',[otherStudent]),{answers:{'a:answer':'inherited'},position:'a',passed:[]});
 assert.equal(await legacy({...initial,position:'reserve'}),7);
 assert.equal((await reveal('second')).body.duration,17);
 const revised=structuredClone(base);revised.blocks[0].content='edited other exercise';
 await db.query('INSERT INTO public.pp467_live_revisions VALUES ($1,1,$2)',[snapshot,revised]);
 assert.equal((await effective()).duration,17);assert.equal((await effective()).blocks[0].content,'edited other exercise');
 const replaced=structuredClone(revised);replaced.blocks[1].id='new-reserve-id';
 await db.query('INSERT INTO public.pp467_live_revisions VALUES ($1,2,$2)',[snapshot,replaced]);
 assert.equal((await effective()).duration,13);assert.equal((await effective()).blocks[1].hiddenFromStudent,true);
 await assert.rejects(reveal(),/Reserve target unavailable/);
 await db.query("UPDATE public.live_sessions SET status='completed' WHERE id=$1",[session]);
 await assert.rejects(reveal('new-reserve-id'),/Active lesson unavailable/);
 assert.equal((await effective()).duration,13);
});
