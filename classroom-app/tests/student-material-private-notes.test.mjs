import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const teacher=uuid(1),student=uuid(2),other=uuid(3),token=uuid(4),otherToken=uuid(5),plan=uuid(6),session=uuid(7),snapshot=uuid(8),assignment=uuid(9);
const fixture={
 title:'Synthetic lesson',teacherNotes:'PRIVATE_PLAN_PLURAL',privateNotes:'PRIVATE_PLAN',
 blocks:[
  {id:'matching',type:'matching',teacherNote:'PRIVATE_PLAIN',mediaRequests:[{id:'note-asset',target:'inline',name:'PRIVATE_NOTE_MEDIA_REQUEST',source:{textbook:'PRIVATE_NOTE_SOURCE'}}],inlineMediaSources:{'note-asset':{caption:'PRIVATE_NOTE_MEDIA_SOURCE'}},exchangeFiles:{'note-asset':{base64:'PRIVATE_PORTABLE_BYTES'}},editorFormatting:{teacherNote:{plain:'PRIVATE_RICH',html:'<strong>PRIVATE_RICH</strong>'},instructions:{plain:'Match',html:'<strong>Match</strong>'},content:{plain:'Read',html:'<em>Read</em>'}},typeConversionBackups:[{block:{teacherNote:'PRIVATE_BACKUP',content:'PRIVATE_ARCHIVED_CONTENT'}}],items:[{prompt:'Hello',expected:'Привет',editorFormatting:{prompt:{plain:'Hello',html:'<strong>Hello</strong>'},teacherNote:{plain:'PRIVATE_ITEM_RICH',html:'PRIVATE_ITEM_RICH'}}}]},
  {id:'hidden',type:'text',hiddenFromStudent:true,content:'PRIVATE_HIDDEN',items:[]},
  {id:'tf',type:'true_false',items:[{prompt:'True?',expected:'True'}]},
  {id:'media',type:'video',mediaFiles:[{id:'visible-audio',kind:'audio',storagePath:'teacher/visible.wav',caption:'Public caption'}],editorFormatting:{content:{plain:'Listen',html:'<strong>Listen</strong>'}},mediaRequests:[{id:'unfinished',target:'media',name:'PRIVATE_AUTHORING_REQUEST'}],items:[]},
 ]
};
const homeworkReader=String.raw`
CREATE FUNCTION public.get_public_student_homework_material(p_student_id uuid, p_assignment_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 SELECT jsonb_build_object(
    'id', h.id,
    'title', h.title,
    'status', h.status,
    'due_date', h.due_date,
    'instructions', h.instructions,
    'answers', h.answers,
    'teacher_feedback', h.teacher_feedback,
    'plan', jsonb_set(
        h.material_snapshot - 'teacherNote' - 'privateNotes',
        '{blocks}',
        coalesce((
            SELECT jsonb_agg(
                (
                    b - 'teacherNote' - 'privateNotes'
                      - 'expected' - 'answer' - 'correctAnswer'
                )
                || CASE
                    WHEN jsonb_typeof(b->'items') = 'array'
                    THEN jsonb_build_object(
                        'items',
                        coalesce((
                            SELECT jsonb_agg(
                                CASE
                                    WHEN b->>'type' = 'matching'
                                    THEN i - 'answer' - 'correctAnswer'
                                           - 'teacherNote' - 'privateNotes'
                                    ELSE i - 'expected' - 'answer'
                                           - 'correctAnswer'
                                           - 'teacherNote' - 'privateNotes'
                                END
                                ORDER BY io
                            )
                            FROM jsonb_array_elements(b->'items')
                            WITH ORDINALITY AS y(i, io)
                        ), '[]'::jsonb)
                    )
                    ELSE '{}'::jsonb
                END
                ORDER BY bo
            )
            FROM jsonb_array_elements(h.material_snapshot->'blocks')
            WITH ORDINALITY AS x(b, bo)
            WHERE coalesce(b->>'hiddenFromStudent', 'false') <> 'true'
        ), '[]'::jsonb)
    )
 )
 FROM public.homework_assignments h
 JOIN public.students s
    ON s.id = h.student_id
    AND s.teacher_id = h.teacher_id
 WHERE s.id = p_student_id
    AND NOT s.archived
    AND h.unassigned_at IS NULL
    AND h.id = p_assignment_id;
$function$;
`;
const lessonReader=String.raw`
CREATE FUNCTION public.get_public_student_lesson_material(p_student_id uuid, p_calendar_lesson_id bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 SELECT jsonb_build_object('session_id',s.id,'status',s.status,'snapshot_id',m.id,
 'title',coalesce(src.body->>'title','Lesson'),
 'plan',jsonb_set(src.body-'teacherNote'-'privateNotes','{blocks}',coalesce((
 SELECT jsonb_agg((b-'teacherNote'-'privateNotes') || jsonb_build_object('items',coalesce((
 SELECT jsonb_agg(i-'privateNotes'-'teacherNote' ORDER BY item_order) FROM jsonb_array_elements(coalesce(b->'items','[]'::jsonb)) WITH ORDINALITY AS item(i,item_order)
 ),'[]'::jsonb)) ORDER BY block_order)
 FROM jsonb_array_elements(coalesce(src.body->'blocks','[]'::jsonb)) WITH ORDINALITY AS block(b,block_order)
 WHERE coalesce((b->>'hiddenFromStudent')::boolean,false)=false
 ),'[]'::jsonb)))
 FROM public.live_sessions s
 JOIN public.lessons l ON l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
 JOIN public.students st ON st.id=p_student_id AND st.teacher_id=s.teacher_id
 LEFT JOIN public.live_material_snapshots m ON m.id=s.material_snapshot_id AND m.session_id=s.id AND m.teacher_id=s.teacher_id
 LEFT JOIN public.teaching_lesson_plans p ON p.id=s.material_plan_id AND p.teacher_id=s.teacher_id
 LEFT JOIN public.teaching_lesson_versions v ON v.id=s.material_version_id AND v.plan_id=p.id AND v.teacher_id=s.teacher_id
 CROSS JOIN LATERAL (SELECT CASE WHEN s.material_snapshot_id IS NOT NULL THEN m.body ELSE coalesce(v.body,p.body) END AS body) src
 WHERE st.id=p_student_id AND NOT st.archived AND l.id=p_calendar_lesson_id AND (s.status='active' OR (m.id IS NOT NULL AND s.started_at IS NOT NULL)) AND src.body IS NOT NULL
 AND (m.id IS NULL OR EXISTS(SELECT 1 FROM public.live_session_participants lp WHERE lp.session_id=s.id AND lp.student_id=st.id))
 AND (l.student_id=st.id OR EXISTS(SELECT 1 FROM public.lesson_members lm WHERE lm.lesson_id=l.id AND lm.student_id=st.id));
$function$;
`;
const readSql=name=>readFile(new URL('../../legacy/supabase/drafts/'+name,import.meta.url),'utf8');

test('private note projection protects legacy, snapshot, secure and homework practice readers without changing grading or storage',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const value=async(sql,args=[])=>(await db.query(sql,args)).rows[0]?.value;
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE TABLE students(id uuid PRIMARY KEY,teacher_id uuid,archived boolean DEFAULT false);
 CREATE TABLE lessons(id bigint PRIMARY KEY,teacher_id uuid,student_id uuid);
 CREATE TABLE lesson_members(lesson_id bigint,student_id uuid);
 CREATE TABLE live_sessions(id uuid PRIMARY KEY,calendar_lesson_id bigint,teacher_id uuid,status text,material_snapshot_id uuid,material_plan_id uuid,material_version_id uuid,started_at timestamptz);
 CREATE TABLE live_session_participants(session_id uuid,student_id uuid);
 CREATE TABLE live_material_snapshots(id uuid,session_id uuid,teacher_id uuid,body jsonb);
 CREATE TABLE teaching_lesson_plans(id uuid,teacher_id uuid,body jsonb);
 CREATE TABLE teaching_lesson_versions(id uuid,plan_id uuid,teacher_id uuid,body jsonb);
 CREATE TABLE homework_assignments(id uuid,student_id uuid,teacher_id uuid,title text,status text,due_date date,instructions text,answers jsonb,teacher_feedback text,material_snapshot jsonb,unassigned_at timestamptz);
 CREATE TABLE student_portal_access(student_id uuid,access_token uuid);
 CREATE FUNCTION public.resolve_student_portal_token(p_access_token uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT student_id FROM public.student_portal_access WHERE access_token=p_access_token $$;
 CREATE FUNCTION public.notebook_token_student(p_access_token uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT public.resolve_student_portal_token(p_access_token) $$;
 INSERT INTO students VALUES ('${student}','${teacher}',false),('${other}','${teacher}',false);
 INSERT INTO lessons VALUES (1,'${teacher}','${student}');
 INSERT INTO live_sessions VALUES ('${session}',1,'${teacher}','active',NULL,'${plan}',NULL,now());
 INSERT INTO live_session_participants VALUES ('${session}','${student}');
 INSERT INTO student_portal_access VALUES ('${student}','${token}'),('${other}','${otherToken}');
 `);
 await db.query('INSERT INTO teaching_lesson_plans VALUES ($1,$2,$3)',[plan,teacher,fixture]);
 await db.query('INSERT INTO live_material_snapshots VALUES ($1,$2,$3,$4)',[snapshot,session,teacher,fixture]);
 await db.query("INSERT INTO homework_assignments VALUES ($1,$2,$3,'Homework','in_progress',NULL,'Public instruction',$4,'Public feedback',$5,NULL)",[assignment,student,teacher,{typed:'answer'},fixture]);
 await db.exec(lessonReader+homeworkReader);
 await db.exec(`
 CREATE FUNCTION public.get_secure_student_lesson_material(p_access_token uuid,p_calendar_lesson_id bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT public.get_public_student_lesson_material(public.resolve_student_portal_token(p_access_token),p_calendar_lesson_id) $$;
 CREATE FUNCTION public.get_secure_student_homework_material(p_access_token uuid,p_assignment_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT public.get_public_student_homework_material(public.resolve_student_portal_token(p_access_token),p_assignment_id) $$;
 `);
 await db.exec(await readSql('20261201_homework_grading.sql'));
 const conditional=await readSql('20261203_conditional_classroom_reads.sql');
 await db.exec(conditional.split('CREATE OR REPLACE FUNCTION public.get_public_calendar_notes(')[0]);
 const live=()=>value('SELECT get_secure_student_lesson_material($1,1) AS value',[token]);
 const hw=()=>value('SELECT get_secure_student_homework_material($1,$2) AS value',[token,assignment]);
 const versioned=version=>value('SELECT get_secure_student_lesson_material($1,1,$2) AS value',[token,version]);
 const migration=await readSql('20261204_student_material_private_notes.sql');
 await db.exec('SET ROLE anon');
 const before=await live(),beforeHw=await hw(),beforeVersion=(await versioned(null)).version;
 assert.match(JSON.stringify(before.plan),/PRIVATE_RICH/);
 assert.match(JSON.stringify(beforeHw.plan),/PRIVATE_BACKUP/);
 await db.exec('RESET ROLE');
 await db.exec(migration);
 // The clean-subtree fast path must be equivalent to full recursive filtering.
 const privateKeys=new Set(['teacherNote','teacherNotes','privateNotes','typeConversionBackups','mediaRequests','inlineMediaSources','exchangeFiles']);
 const reference=x=>Array.isArray(x)?x.map(reference):x!==null&&typeof x==='object'?Object.fromEntries(Object.entries(x).filter(([k])=>!privateKeys.has(k)).map(([k,v])=>[k,reference(v)])):x;
 const probes=[
  null,true,0,'teacherNote','"teacherNote": a literal string',
  [],{},['privateNotes',null,{'teacherNote':'secret','teacherNoteExtra':'keep'}],
  {teacherNotes:null,privateNotes:false,typeConversionBackups:[],teacherNote:0},
  {clean:{text:'"teacherNote": quoted key',teacherNoteExtra:'keep'},nested:[{a:[{privateNotes:'secret'}]}]},
  JSON.parse('{"teacher\u004eote":"secret","safe":{"private\u004eotes":"secret","x":1}}'),
  {'"teacherNote"':'keep', 'teacherNote:':'keep','TeacherNote':'keep',content:'\\\"privateNotes\\\": text'},
  fixture
 ];
 for(const probe of probes)assert.deepEqual(
  await value('SELECT public.pp_strip_private_material_notes($1::jsonb) AS value',[JSON.stringify(probe)]),
  reference(probe)
 );
 await db.exec('SET ROLE anon');
 const verify=payload=>{
  assert.ok(payload);
  assert.doesNotMatch(JSON.stringify(payload.plan),/PRIVATE_/);
  assert.deepEqual(payload.plan.blocks.map(b=>b.id),['matching','tf','media']);
  assert.deepEqual(payload.plan.blocks[2].mediaFiles,fixture.blocks[3].mediaFiles);
  assert.deepEqual(payload.plan.blocks[2].editorFormatting,fixture.blocks[3].editorFormatting);
  assert.deepEqual(payload.plan.blocks[0].editorFormatting,{instructions:fixture.blocks[0].editorFormatting.instructions,content:fixture.blocks[0].editorFormatting.content});
  assert.equal(payload.plan.blocks[0].items[0].editorFormatting.prompt.html,'<strong>Hello</strong>');
  assert.equal(payload.plan.blocks[0].items[0].expected,'Привет');
 };
 const liveAfter=await live();verify(liveAfter);
 assert.equal(liveAfter.plan.blocks[1].items[0].expected,'True');
 const afterVersion=await versioned(beforeVersion);
 assert.equal(afterVersion.changed,true);verify(afterVersion.data);
 const unchanged=await versioned(afterVersion.version);
 assert.equal(unchanged.changed,false);assert.equal(unchanged.data,undefined);
 const hwAfter=await hw();verify(hwAfter);
 assert.equal(hwAfter.plan.blocks[1].items[0].expected,undefined);
 assert.deepEqual(hwAfter.answers,beforeHw.answers);
 assert.equal(hwAfter.teacher_feedback,beforeHw.teacher_feedback);
 const practice=await value('SELECT get_secure_student_homework_practice_material($1,$2) AS value',[token,assignment]);verify(practice);
 assert.equal(practice.plan.blocks[1].items[0].expected,undefined);
 assert.deepEqual(await value('SELECT check_secure_student_homework($1,$2,$3,$4) AS value',[token,assignment,'tf',{'0':'True'}]),{'0':'correct'});
 assert.equal(await value('SELECT get_secure_student_lesson_material($1,1) AS value',[otherToken]),null);
 assert.equal(await value('SELECT get_secure_student_homework_material($1,$2) AS value',[otherToken,assignment]),null);
 await assert.rejects(()=>db.query("SELECT public.pp_strip_private_material_notes('{}'::jsonb)"),{code:'42501'});
 await db.exec('RESET ROLE');
 await db.query('UPDATE live_sessions SET material_snapshot_id=$1,status=$2',[snapshot,'completed']);
 await db.exec('SET ROLE anon');verify(await live());await db.exec('RESET ROLE');
 assert.deepEqual(await value('SELECT body AS value FROM live_material_snapshots WHERE id=$1',[snapshot]),fixture);
 assert.deepEqual(await value('SELECT material_snapshot AS value FROM homework_assignments WHERE id=$1',[assignment]),fixture);

 await t.test('grades typed gaps in an existing assigned snapshot without exposing keys or losing answers',async()=>{
  const keys=['Do','does',"doesn't",'Does','do',"don't"];
  const questions={
   id:'questions',type:'gaps',choiceMode:'typed',title:'Questions — Complete the dialogue',
   content:'____ you like tea? What ____ Mia drink? She ____ like tea. ____ she drink coffee? What ____ you drink? I ____ drink coffee.',
   items:keys.map((expected,index)=>({expected,prompt:'Question '+(index+1),gapSize:'short',editorFormatting:{expected:{plain:expected,html:expected}}}))
  };
  const control={id:'control',type:'gaps',choiceMode:'typed',content:'We meet ____ school. We go ____ class.',items:[{prompt:'at',expected:'at'},{prompt:'to'}]};
  const assigned={...fixture,blocks:[questions,control]};
  const savedAnswers={'questions:answers':{'0':'Do','1':'does','2':'doesn’t','3':'Does','4':'do','5':''}};
  await db.query('UPDATE homework_assignments SET material_snapshot=$1,answers=$2 WHERE id=$3',[assigned,savedAnswers,assignment]);
  // The teacher can edit a key after assigning. The grader must retain the assigned one.
  await db.query('UPDATE teaching_lesson_plans SET body=$1 WHERE id=$2',[
   {...assigned,blocks:[{...questions,items:[{...questions.items[0],expected:'changed'},...questions.items.slice(1)]},control]},plan
  ]);
  const grade=(answers,block='questions',access=token)=>value('SELECT check_secure_student_homework($1,$2,$3,$4) AS value',[access,assignment,block,answers]);
  await assert.rejects(grade(savedAnswers['questions:answers']),/Unsupported homework exercise/);
  const patch=await readSql('20261218_homework_typed_gap_grading.sql');
  await db.exec(patch);
  await db.exec(patch);
  await db.exec('SET ROLE anon');
  const projection=await value('SELECT get_secure_student_homework_practice_material($1,$2) AS value',[token,assignment]);
  assert.deepEqual(projection.answers,savedAnswers);
  assert.deepEqual(projection.plan.blocks.map(b=>b.items),[keys.map(()=>({gapSize:'short'})),[{},{}]]);
  const correct={'0':'correct','1':'correct','2':'correct','3':'correct','4':'correct','5':'empty'};
  assert.deepEqual(await grade(savedAnswers['questions:answers']),correct);
  assert.deepEqual(await grade({...savedAnswers['questions:answers'],'0':' do. ','2':"doesn't",'5':'wrong'}),{...correct,'5':'incorrect'});
  assert.deepEqual(await grade({'0':'at','1':'to'},'control'),{'0':'correct','1':'correct'});
  assert.deepEqual(await grade(savedAnswers['questions:answers']),correct);
  await assert.rejects(grade({},'questions',otherToken),{code:'42501'});
  await db.exec('RESET ROLE');
  assert.deepEqual(await value('SELECT material_snapshot AS value FROM homework_assignments WHERE id=$1',[assignment]),assigned);
  assert.deepEqual(await value('SELECT answers AS value FROM homework_assignments WHERE id=$1',[assignment]),savedAnswers);
 });
});

test('live additions keep immutable revisions, stable progress, conditional privacy and group isolation',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const value=async(sql,args=[])=>(await db.query(sql,args)).rows[0]?.value;
 const outsider=uuid(10),foreignTeacher=uuid(11),foreignToken=uuid(12);
 const stage={id:'s',name:'Practice',homework:false};
 const original={...fixture,stages:[stage],blocks:fixture.blocks.map(b=>({...b,stage:'s',scope:'lesson'}))};
 const video={id:'drive',stage:'s',scope:'lesson',type:'video',title:'Drive video',items:[],externalMedia:[{kind:'video',url:'https://drive.google.com/file/d/example/view'}],teacherNotes:'PRIVATE_NEW_NOTE',joinPrevious:true};
 const newSection={id:'new',name:'More practice',homework:false};
 const newText={id:'text',stage:'new',scope:'lesson',type:'text',content:'New text',items:[]};
 const source={...original,title:'Changed original title',stages:[{...stage,name:'Renamed'},newSection,{id:'hw',homework:true}],blocks:[
  {...original.blocks[0],items:[{prompt:'Changed original answer',expected:'Different'}]},
  ...original.blocks.slice(1),video,newText,{...newText,id:'hidden-new',hiddenFromStudent:true},
  {...newText,id:'homework-new',stage:'hw',scope:'homework'}
 ]};
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE FUNCTION public.platform_teacher_access_mode() RETURNS text LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('fixture.access',true),''),'active') $$;
 CREATE TABLE students(id uuid PRIMARY KEY,teacher_id uuid,archived boolean DEFAULT false);
 CREATE TABLE lessons(id bigint PRIMARY KEY,teacher_id uuid,student_id uuid);
 CREATE TABLE lesson_members(lesson_id bigint,student_id uuid);
 CREATE TABLE live_sessions(id uuid PRIMARY KEY,calendar_lesson_id bigint,teacher_id uuid,status text,material_plan_id uuid,material_version_id uuid,started_at timestamptz,ended_at timestamptz,updated_at timestamptz);
 CREATE TABLE live_session_participants(session_id uuid,student_id uuid,PRIMARY KEY(session_id,student_id));
 CREATE TABLE teaching_lesson_plans(id uuid PRIMARY KEY,teacher_id uuid,revision integer,body jsonb);
 CREATE TABLE teaching_lesson_versions(id uuid PRIMARY KEY,plan_id uuid,teacher_id uuid,body jsonb);
 CREATE TABLE homework_assignments(id uuid,student_id uuid,teacher_id uuid,title text,status text,due_date date,instructions text,answers jsonb,teacher_feedback text,material_snapshot jsonb,unassigned_at timestamptz);
 CREATE TABLE student_portal_access(student_id uuid,teacher_id uuid,access_token uuid);
 INSERT INTO students VALUES ('${student}','${teacher}',false),('${other}','${teacher}',false),('${outsider}','${foreignTeacher}',false);
 INSERT INTO lessons VALUES (1,'${teacher}','${student}');
 INSERT INTO lesson_members VALUES (1,'${other}');
 INSERT INTO live_sessions (id,calendar_lesson_id,teacher_id,status,material_plan_id,started_at) VALUES ('${session}',1,'${teacher}','active','${plan}',now());
 INSERT INTO live_session_participants VALUES ('${session}','${student}'),('${session}','${other}');
 INSERT INTO student_portal_access VALUES ('${student}','${teacher}','${token}'),('${other}','${teacher}','${otherToken}'),('${outsider}','${foreignTeacher}','${foreignToken}');
 `);
 await db.query('INSERT INTO teaching_lesson_plans VALUES ($1,$2,1,$3)',[plan,teacher,original]);
 await db.exec(await readSql('20261129_snapshot_progress_combined.sql'));
 await db.exec(homeworkReader);
 await db.exec(`
 CREATE FUNCTION public.get_secure_student_lesson_material(p_access_token uuid,p_calendar_lesson_id bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.get_public_student_lesson_material(student_id,p_calendar_lesson_id) FROM public.student_portal_access WHERE access_token=p_access_token
 $$;
 `);
 const privacy=await readSql('20261204_student_material_private_notes.sql');
 await db.exec(privacy);
 const conditional=await readSql('20261203_conditional_classroom_reads.sql');
 await db.exec(conditional.split('CREATE OR REPLACE FUNCTION public.get_public_calendar_notes(')[0]);
 await db.exec(await readSql('20261206_live_append_exercises.sql'));
 const role=async(name,subject='')=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[subject]);await db.exec('SET ROLE '+name);};
 const teacherRead=()=>value('SELECT get_teacher_live_snapshot($1) AS value',[session]);
 const read=(key=token,version=null)=>value('SELECT get_secure_student_lesson_material($1,1,$2) AS value',[key,version]);
 await role('authenticated',teacher);
 await db.query('SELECT start_calendar_live_session($1)',[session]);
 const first=await teacherRead(),id=first.id;
 const append=(rev,sourceRev=2)=>value('SELECT apply_live_added_exercises($1,$2,$3,$4) AS value',[session,id,rev,sourceRev]);
 const generation=()=>value('SELECT get_live_append_revision($1,$2) AS value',[session,id]);
 const progress=(who,key)=>value('SELECT get_snapshot_progress($1,$2,$3,$4) AS value',[session,id,who,key]);
 const save=(who,key,rev,state)=>value('SELECT save_snapshot_progress($1,$2,$3,$4,$5,$6) AS value',[session,id,who,rev,state,key]);
 assert.equal(await generation(),0);
 await db.exec('RESET ROLE');
 await db.query('UPDATE teaching_lesson_plans SET body=$1,revision=2 WHERE id=$2',[source,plan]);
 const answer={answers:{'matching:pairs':{'a':'b'}},position:'matching',passed:['matching']};
 const peerAnswer={answers:{'tf:answer':true},position:'tf',passed:[]};
 await role('anon');
 const before=await read();
 assert.equal(before.data.snapshot_id,id);
 assert.equal(Number(await save(student,token,0,answer)),1);
 assert.equal(Number(await save(other,otherToken,0,peerAnswer)),1);
 await assert.rejects(()=>append(0),{code:'42501'});
 await assert.rejects(generation,{code:'42501'});
 await assert.rejects(()=>db.query('SELECT * FROM live_material_append_revisions'),{code:'42501'});
 await role('authenticated',foreignTeacher);
 await assert.rejects(()=>append(0),{code:'42501'});
 await role('authenticated',teacher);
 await db.query("SELECT set_config('fixture.access','paused',false)");
 await assert.rejects(()=>append(0),{code:'42501'});
 await db.query("SELECT set_config('fixture.access','blocked',false)");
 await assert.rejects(generation,{code:'42501'});
 await db.query("SELECT set_config('fixture.access','active',false)");
 await assert.rejects(()=>append(0,1),{code:'PT409'});
 assert.deepEqual(await append(0),{revision:1,added:2});
 assert.equal(await generation(),1);
 assert.deepEqual(await append(1),{revision:1,added:0});
 await assert.rejects(()=>append(0),{code:'PT409'});
 const current=await teacherRead();
 assert.equal(current.id,id);assert.deepEqual(current.body.blocks.slice(0,original.blocks.length),original.blocks);
 assert.deepEqual(current.body.stages,[stage,newSection]);
 assert.equal(current.body.title,original.title);
 assert.deepEqual(current.body.blocks.at(-2),{...video,joinPrevious:false});
 assert.equal(current.body.blocks.at(-1).id,'text');
 await role('anon');
 const updated=await read(token,before.version);
 assert.equal(updated.changed,true);assert.equal(updated.data.snapshot_id,id);
 assert.deepEqual(updated.data.plan.blocks.map(b=>b.id),['matching','tf','media','drive','text']);
 assert.deepEqual(updated.data.plan.blocks.find(b=>b.id==='drive').externalMedia,video.externalMedia);
 assert.doesNotMatch(JSON.stringify(updated.data.plan),/PRIVATE_/);
 assert.equal((await read(token,updated.version)).changed,false);
 assert.equal((await read(foreignToken)).data??null,null);
 assert.deepEqual(await progress(student,token),{state:answer,revision:1});
 assert.deepEqual(await progress(other,otherToken),{state:peerAnswer,revision:1});
 // A client still using the original snapshot ID and progress revision can save.
 const late={...answer,answers:{...answer.answers,'matching:checked':true},position:'tf'};
 assert.equal(Number(await save(student,token,1,late)),2);
 assert.deepEqual(await progress(student,token),{state:late,revision:2});
 await assert.rejects(()=>save(student,token,1,answer),{code:'PT409'});
 await db.exec('RESET ROLE');
 assert.deepEqual(await value('SELECT body AS value FROM live_material_snapshots WHERE id=$1',[id]),original);
 const revisionOne=await value("SELECT jsonb_build_object('blocks',added_blocks,'stages',added_stages) AS value FROM live_material_append_revisions WHERE snapshot_id=$1 AND revision=1",[id]);
 assert.deepEqual(revisionOne,{blocks:[{...video,joinPrevious:false},newText],stages:[newSection]});
 await db.query('UPDATE teaching_lesson_plans SET body=$1,revision=3 WHERE id=$2',[{...source,blocks:[...source.blocks,{...video,id:'another-video'}]},plan]);
 await role('authenticated',teacher);
 assert.deepEqual(await append(1,3),{revision:2,added:1});
 await db.exec('RESET ROLE');
 assert.deepEqual(await value("SELECT jsonb_build_object('blocks',added_blocks,'stages',added_stages) AS value FROM live_material_append_revisions WHERE snapshot_id=$1 AND revision=1",[id]),revisionOne);
 await db.query("UPDATE live_sessions SET status='completed' WHERE id=$1",[session]);
 await role('authenticated',teacher);
 await assert.rejects(()=>append(2,3),{code:'42501'});
 assert.equal((await teacherRead()).body.blocks.at(-1).id,'another-video');
 await role('anon');
 assert.equal((await read()).data.status,'completed');
 assert.equal((await read()).data.plan.blocks.at(-1).id,'another-video');
 assert.deepEqual(await progress(student,token),{state:late,revision:2});
 await assert.rejects(()=>save(student,token,2,answer),{code:'42501'});
 // Historical matching must compare effective material, not only the base snapshot.
 await role('authenticated',teacher);
 const finalBody=(await teacherRead()).body;
 await db.exec('RESET ROLE');
 const nextSession=uuid(13),nextBase=uuid(14),nextExact=uuid(15);
 await db.query("UPDATE live_sessions SET started_at='2026-12-05' WHERE id=$1",[session]);
 await db.query('INSERT INTO lessons VALUES(2,$1,$2)',[teacher,student]);
 await db.query("INSERT INTO live_sessions(id,calendar_lesson_id,teacher_id,status,started_at) VALUES($1,2,$2,'active','2026-12-06')",[nextSession,teacher]);
 await db.query('INSERT INTO live_session_participants VALUES($1,$2)',[nextSession,student]);
 await db.query('INSERT INTO live_material_snapshots(id,session_id,teacher_id,source_plan_id,source_revision,body) VALUES($1,$2,$3,$4,1,$5),($6,$2,$3,$4,3,$7)',[nextBase,nextSession,teacher,plan,original,nextExact,finalBody]);
 await role('anon');
 const inherited=next=>value('SELECT get_snapshot_progress($1,$2,$3,$4) AS value',[nextSession,next,student,token]);
 assert.deepEqual(await inherited(nextBase),{state:{answers:{},position:null,passed:[]},revision:0});
 assert.deepEqual(await inherited(nextExact),{state:late,revision:0});
 await db.exec('RESET ROLE');
 await db.query('UPDATE students SET archived=true WHERE id=$1',[student]);
 await role('anon');
 assert.equal((await read()).data??null,null);
 await assert.rejects(()=>progress(student,token),{code:'42501'});
});

for(const withAppend of [false,true])test('#467 revised material reaches both readers with privacy and conditional versions; append='+withAppend,async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const value=async(sql,args=[])=>(await db.query(sql,args)).rows[0]?.value;
 const role=async(name,subject='')=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[subject]);await db.exec('SET ROLE '+name);};
 const original={schemaVersion:1,title:'Lesson',objectives:[],stages:[{id:'s',name:'Practice',homework:false}],blocks:[
 {id:'a',stage:'s',type:'gaps',choiceMode:'typed',scope:'lesson',content:'Old typo',items:[{expected:'one'}],teacherNote:'PRIVATE_ORIGINAL'},
 {id:'b',stage:'s',type:'gaps',choiceMode:'typed',scope:'lesson',content:'Keep',items:[{expected:'two'}]}
 ]};
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE FUNCTION public.platform_teacher_access_mode() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'active'::text $$;
 CREATE TABLE students(id uuid PRIMARY KEY,teacher_id uuid,archived boolean DEFAULT false);
 CREATE TABLE lessons(id bigint PRIMARY KEY,teacher_id uuid,student_id uuid);
 CREATE TABLE lesson_members(lesson_id bigint,student_id uuid);
 CREATE TABLE live_sessions(id uuid PRIMARY KEY,calendar_lesson_id bigint,teacher_id uuid,status text,material_plan_id uuid,material_version_id uuid,started_at timestamptz,ended_at timestamptz,updated_at timestamptz);
 CREATE TABLE live_session_participants(session_id uuid,student_id uuid,PRIMARY KEY(session_id,student_id));
 CREATE TABLE teaching_lesson_plans(id uuid PRIMARY KEY,teacher_id uuid,revision integer,body jsonb,updated_at timestamptz);
 CREATE TABLE teaching_lesson_versions(id uuid PRIMARY KEY,plan_id uuid,teacher_id uuid,body jsonb);
 CREATE TABLE homework_assignments(id uuid,student_id uuid,teacher_id uuid,title text,status text,due_date date,instructions text,answers jsonb,teacher_feedback text,material_snapshot jsonb,unassigned_at timestamptz);
 CREATE TABLE student_portal_access(student_id uuid,teacher_id uuid,access_token uuid);
 INSERT INTO students VALUES ('${student}','${teacher}',false),('${other}','${teacher}',false);
 INSERT INTO lessons VALUES (1,'${teacher}','${student}');
 INSERT INTO live_sessions (id,calendar_lesson_id,teacher_id,status,material_plan_id,started_at) VALUES ('${session}',1,'${teacher}','active','${plan}',now());
 INSERT INTO live_session_participants VALUES ('${session}','${student}');
 INSERT INTO student_portal_access VALUES ('${student}','${teacher}','${token}'),('${other}','${teacher}','${otherToken}');
 `);
 await db.query('INSERT INTO teaching_lesson_plans VALUES ($1,$2,1,$3,now())',[plan,teacher,original]);
 await db.exec(await readSql('20261129_snapshot_progress_combined.sql'));
 await db.exec(homeworkReader);
 await db.exec(`
 CREATE FUNCTION public.get_secure_student_lesson_material(p_access_token uuid,p_calendar_lesson_id bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT public.get_public_student_lesson_material(student_id,p_calendar_lesson_id) FROM public.student_portal_access WHERE access_token=p_access_token $$;
 `);
 await db.exec(await readSql('20261204_student_material_private_notes.sql'));
 await db.exec((await readSql('20261203_conditional_classroom_reads.sql')).split('CREATE OR REPLACE FUNCTION public.get_public_calendar_notes(')[0]);
 if(withAppend)await db.exec(await readSql('20261206_live_append_exercises.sql'));
 await db.exec(await readSql('20261207_pp384_private_answer_operations.sql'));
 await db.exec(await readFile(new URL('../../legacy/supabase/migrations/20261204_snapshot_progress_completion_status.sql',import.meta.url),'utf8'));
 await db.exec(await readSql('20261207_pp384_gated_answer_transport.sql'));
 await db.exec(await readSql('pp467_live_revision_core.sql'));
 await db.exec(await readSql('pp467_live_revision_transaction.sql'));
 const teacherRead=()=>value('SELECT get_teacher_live_snapshot($1) AS value',[session]);
 const read=(key=token,version=null)=>value('SELECT get_secure_student_lesson_material($1,1,$2) AS value',[key,version]);
 await role('authenticated',teacher);
 await db.query('SELECT start_calendar_live_session($1)',[session]);
 const id=(await teacherRead()).id;
 let source=structuredClone(original),rev=1;
 if(withAppend){
  source.blocks.push({id:'extra',stage:'s',scope:'lesson',type:'text',content:'Appended',items:[]});
  rev++;
  await db.exec('RESET ROLE');await db.query('UPDATE teaching_lesson_plans SET body=$1,revision=$2',[source,rev]);
  await role('authenticated',teacher);
  assert.deepEqual(await value('SELECT apply_live_added_exercises($1,$2,0,$3) AS value',[session,id,rev]),{revision:1,added:1});
 }
 const beforeTeacher=await teacherRead();
 await role('anon');
 const before=await read();
 const answer={answers:{'a:answers':{'0':'discard'},'b:answers':{'0':'keep'}},position:'b',passed:['a','b']};
 await db.query('SELECT save_snapshot_progress($1,$2,$3,0,$4,$5)',[session,id,student,answer,token]);
 await db.exec('RESET ROLE');
 // Reproduce Windows-imported PostgreSQL function bodies (CRLF preserved in prosrc).
 // Check exact matching still works without weakening owner/security/source checks.
 for(const sig of ['public.get_teacher_live_snapshot(uuid)','public.get_public_student_lesson_material(uuid,bigint)','public.previous_snapshot_state(uuid,uuid,uuid)','public.pp384_effective_material(uuid,jsonb)','public.pp384_send_transport(uuid,uuid,uuid,uuid,uuid,bigint,uuid,uuid,bigint,jsonb,uuid)','public.pp384_apply_answer_op_internal(uuid,uuid,uuid,uuid,uuid,jsonb,boolean)','public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid)',...(withAppend?['public.apply_live_added_exercises(uuid,uuid,integer,integer)']:[])]){
  const definition=await value('SELECT pg_get_functiondef($1::regprocedure) AS value',[sig]);
  await db.exec(definition.replace(/\r?\n/g,'\r\n'));
  assert.ok(await value('SELECT strpos(prosrc,chr(13))>0 AS value FROM pg_proc WHERE oid=$1::regprocedure',[sig]),'fixture must retain CRLF: '+sig);
 }
 await db.exec(await readSql('pp467_live_revision_readers.sql'));
 await db.exec(await readSql('pp467_live_revision_transport.sql'));
 await db.exec(await readSql('pp467_live_revision_api.sql'));
 await db.exec(await readSql('20261219_pp416_transport.sql'));
 assert.equal(await value("SELECT has_function_privilege('anon','public.pp416_ack_metadata(uuid,uuid,uuid,uuid,uuid)','EXECUTE') AS value"),false);
 await db.query('SELECT pp384_enable_scope($1,$2,$3)',[session,id,student]);
 const writer=uuid(21),op1=uuid(22),op2=uuid(23),op3=uuid(24),op4=uuid(25);
 const send=(seq,prev,op,base,block,valueText,permit=null)=>value('SELECT pp384_send_transport($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS value',[session,id,student,token,writer,seq,prev,op,base,{block,kind:'set',field:'answers',item:'0',value:valueText},permit]);
 const initial=await value('SELECT pp384_read_transport($1,$2,$3,$4,$5) AS value',[session,id,student,token,writer]);
 const compact=revision=>value('SELECT pp384_read_transport($1,$2,$3,$4,$5,$6) AS value',[session,id,student,token,writer,revision]);
 const unchanged=await compact(initial.revision);
 assert.equal(unchanged.unchanged,true);
 assert.equal(unchanged.permit,initial.permit);
 assert.ok(!('state' in unchanged));
 const accepted=await send(1,null,op1,initial.revision,'a','saved before revision',initial.permit);
 assert.ok(accepted.permit);
 assert.deepEqual((await compact(initial.revision)).state,accepted.state);
 assert.equal(accepted.outcome,'accepted');
 await role('authenticated',teacher);
 assert.deepEqual(await teacherRead(),beforeTeacher);
 await role('anon');
 assert.equal((await read(token,before.version)).changed,false);
 await db.exec('RESET ROLE');
 await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[teacher]);
 const edited=structuredClone(source);
 edited.blocks[0].content='Corrected';edited.blocks[0].teacherNote='PRIVATE_REVISED';
 edited.blocks.splice(1,0,{id:'new',stage:'s',type:'text',scope:'lesson',content:'New',items:[]});
 edited.blocks.push({id:'hidden',stage:'s',scope:'lesson',type:'text',content:'PRIVATE_HIDDEN',items:[],hiddenFromStudent:true});
 await role('authenticated',other);
 await assert.rejects(()=>db.query('SELECT get_live_revision_context($1,$2)',[session,id]),{code:'42501'});
 await assert.rejects(()=>db.query('SELECT save_live_material_revision($1,$2,0,$3,$4,$5)',[session,id,rev,edited,uuid(20)]),{code:'42501'});
 await role('anon');
 await assert.rejects(()=>db.query('SELECT save_live_material_revision($1,$2,0,$3,$4,$5)',[session,id,rev,edited,uuid(20)]),{code:'42501'});
 await role('authenticated',teacher);
 const context=await value('SELECT get_live_revision_context($1,$2) AS value',[session,id]);
 assert.deepEqual(context,{generation:0,sourceRevision:rev,identity:{}});
 const result=await value('SELECT save_live_material_revision($1,$2,0,$3,$4,$5) AS value',[session,id,rev,edited,uuid(20)]);
 assert.equal(result.generation,1);assert.deepEqual(result.source.body,edited);
 assert.equal(result.snapshot.id,id);
 assert.equal((await value('SELECT save_live_material_revision($1,$2,0,$3,$4,$5) AS value',[session,id,rev,edited,uuid(20)])).duplicate,true);
 await db.exec('RESET ROLE');
 const shared=await value('SELECT public.pp384_effective_material($1,body) AS value FROM live_material_snapshots WHERE id=$1',[id]);
 await role('authenticated',teacher);
 const updated=await teacherRead();
 assert.equal(updated.id,id);
 assert.deepEqual(updated.body,shared);
 assert.deepEqual(updated.body.blocks.map(b=>b.content),edited.blocks.map(b=>b.content));
 assert.notEqual(updated.body.blocks[0].id,'a');assert.equal(updated.body.blocks[2].id,'b');
 if(withAppend)await assert.rejects(()=>db.query('SELECT apply_live_added_exercises($1,$2,1,$3)',[session,id,rev+1]),{code:'PT409'});
 await role('anon');
 const next=await read(token,before.version);
 assert.equal(next.changed,true);assert.equal(next.data.snapshot_id,id);
 assert.deepEqual(next.data.plan.blocks.map(b=>b.content),edited.blocks.filter(b=>!b.hiddenFromStudent).map(b=>b.content));
 assert.doesNotMatch(JSON.stringify(next.data.plan),/PRIVATE_/);
 assert.equal((await read(token,next.version)).changed,false);
 assert.equal((await read(otherToken)).data??null,null);
 assert.deepEqual(await value('SELECT get_snapshot_progress($1,$2,$3,$4) AS value',[session,id,student,token]),{revision:3,state:{answers:{'b:answers':{'0':'keep'}},position:'b',passed:['b']}});
 await assert.rejects(()=>db.query("SELECT public.pp467_effective_material($1,'{}')",[id]),{code:'42501'});
 await db.exec('RESET ROLE');
 // The old answer may have committed before the revision or arrive later.
 // Both must drain safely; the subsequent independent pending answer survives.
 const duplicate=await send(1,null,op1,initial.revision,'a','saved before revision');
 assert.equal(duplicate.duplicate,true);assert.equal(duplicate.state.answers['a:answers'],undefined);
 const stale=await send(2,op1,op2,accepted.revision,'a','late old edit',accepted.permit);
 assert.equal(stale.outcome,'superseded');assert.equal(stale.revision,3);
 const staleRetry=await send(2,op1,op2,accepted.revision,'a','late old edit');
 assert.equal(staleRetry.duplicate,true);assert.equal(staleRetry.outcome,'superseded');
 const independent=await send(3,op2,op3,accepted.revision,'b','late independent edit');
 assert.equal(independent.outcome,'accepted');assert.deepEqual(independent.state.answers,{'b:answers':{'0':'late independent edit'}});
 await assert.rejects(()=>send(4,op3,op4,independent.revision,'unknown','invalid'),{code:'22023'});
 assert.deepEqual(await value('SELECT body AS value FROM live_material_snapshots WHERE id=$1',[id]),original);
});
