import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const repoFile = path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const fixture = name=>JSON.parse(readFileSync(new URL(`./fixtures/diagnostics/${name}.json`,import.meta.url),'utf8'));
const uuid = n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

test('diagnostic RPCs use snapshot grading, scoped access, and durable isolated attempts',async context=>{
  const db = new PGlite();
  context.after(()=>db.close());
  const [teacher,peer,student,other,token,otherToken,packId,requestId] = Array.from({length:8},(_,i)=>uuid(i+1));
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table public.students(id uuid primary key,teacher_id uuid references auth.users(id),archived boolean default false);
    create table public.student_portal_access(student_id uuid references public.students(id) on delete cascade,teacher_id uuid,access_token uuid unique);
    create function public.platform_teacher_access_mode() returns text language sql stable as $$
      select coalesce(nullif(current_setting('diagnostic.test_mode',true),''),'active')
    $$;
    insert into auth.users values ('${teacher}'),('${peer}');
    insert into public.students values ('${student}','${teacher}'),('${other}','${peer}');
    insert into public.student_portal_access values ('${student}','${teacher}','${token}'),('${other}','${peer}','${otherToken}');
  `);
  const notebook = repoFile('legacy/supabase/drafts/20261129_secure_student_notebook.sql');
  await db.exec(notebook.slice(notebook.indexOf('CREATE FUNCTION public.notebook_token_student'),notebook.indexOf('CREATE FUNCTION public.get_secure_student_notebook')));
  await db.exec(repoFile('legacy/supabase/migrations/20261215201542_diagnostic_tests.sql'));
  await db.exec(repoFile('legacy/supabase/migrations/20261216095823_diagnostic_exercise_context.sql'));
  await db.exec(repoFile('legacy/supabase/migrations/20261216105554_diagnostic_sentence_review.sql'));
  await db.exec(repoFile('legacy/supabase/migrations/20261219221626_diagnostic_multiple_correct_choices.sql'));
  await db.exec(repoFile('legacy/supabase/migrations/20261219223615_diagnostic_optional_description.sql'));

  const counters={calls:0,requestBytes:0,responseBytes:0};
  const actor = async(role,id='')=>{
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    if(role) await db.exec('set role '+role);
  };
  const rpc = async(kind,args)=>{
    counters.calls++;
    counters.requestBytes+=Buffer.byteLength(JSON.stringify(kind==='teacher'?
      {p_action:args[0],p_id:args[1],p_student_id:args[2],p_payload:args[3]}:
      {p_action:args[0],p_access_token:args[1],p_id:args[2],p_payload:args[3]}));
    const sql = kind==='teacher'?
      'select public.diagnostic_teacher($1,$2,$3,$4) value':'select public.diagnostic_student($1,$2,$3,$4) value';
    const value=(await db.query(sql,args)).rows[0].value;
    counters.responseBytes+=Buffer.byteLength(JSON.stringify(value));
    return value;
  };
  const teacherRpc=(action,id=null,studentId=null,payload=null)=>rpc('teacher',[action,id,studentId,payload]);
  const studentRpc=(action,id=null,payload=null,bearer=token)=>rpc('student',[action,bearer,id,payload]);
  const denied=error=>error.code==='42501';
  const conflict=error=>error.code==='PT409';
  const packageV1=fixture('polish');
  const created={revision:0,package:packageV1};

  await actor('authenticated',teacher);
  const saved=await teacherRpc('save',packId,null,created);
  assert.equal(saved.revision,1);
  assert.equal((await teacherRpc('save',packId,null,created)).revision,1);
  const assigned=await teacherRpc('assign',packId,student,{requestId,revision:1});

  await actor('authenticated',peer);
  assert.deepEqual(await teacherRpc('list'),[]);
  await assert.rejects(teacherRpc('get',packId),denied);
  await assert.rejects(teacherRpc('history',null,student),denied);
  await assert.rejects(db.query('select package from diagnostic_private.materials'),denied);
  await actor('anon');
  assert.equal(await studentRpc('has_assignments',null,null,otherToken),false);
  assert.equal(await studentRpc('has_assignments'),true);
  await assert.rejects(teacherRpc('list'),denied);
  assert.deepEqual(await studentRpc('list',null,null,otherToken),[]);
  await assert.rejects(studentRpc('open',assigned.id,null,otherToken),denied);
  const opened=await studentRpc('open',assigned.id);
  assert.equal(opened.status,'in_progress');
  assert.deepEqual(opened.answers,{});
  assert.doesNotMatch(JSON.stringify(opened),/accepted|provenance|topicIds|Spójniki przyczynowe|private|"p1"|"p2"/);
  const [first,second]=opened.exercises[0].units.map(unit=>unit.id);
  const answers={[first]:' Z\u0301RO\u0301DŁO  ',[second]:'PONIEWAŻ！'};
  const stored=await studentRpc('save',assigned.id,{revision:0,answers});
  assert.equal(stored.revision,1);
  assert.deepEqual((await studentRpc('open',assigned.id)).answers,answers);
  assert.equal((await studentRpc('save',assigned.id,{revision:0,answers})).revision,1);
  await assert.rejects(studentRpc('save',assigned.id,{revision:0,answers:{}}),conflict);

  await actor('authenticated',teacher);
  const packageV2=structuredClone(packageV1);
  packageV2.test.exercises[0].units[0].key.accepted=['zmiana'];
  assert.equal((await teacherRpc('save',packId,null,{revision:1,package:packageV2})).revision,2);
  await assert.rejects(teacherRpc('save',packId,null,{revision:1,package:packageV1}),conflict);
  await assert.rejects(teacherRpc('assign',packId,student,{requestId:uuid(20),revision:1}),conflict);
  assert.equal((await teacherRpc('assign',packId,student,{requestId,revision:1})).id,assigned.id);
  await db.query("select set_config('diagnostic.test_mode','paused',false)");
  await assert.rejects(teacherRpc('save',packId,null,{revision:2,package:packageV2}),denied);
  await db.query("select set_config('diagnostic.test_mode','blocked',false)");
  await assert.rejects(teacherRpc('get',packId),denied);
  await db.query("select set_config('diagnostic.test_mode','active',false)");

  await actor('anon');
  const submitted=await studentRpc('submit',assigned.id,{revision:1,answers});
  assert.deepEqual(submitted.stats,{correct:2,total:2});
  assert.deepEqual(submitted.reviewTopics,[]);
  assert.deepEqual(await studentRpc('submit',assigned.id,{revision:0,answers:{}}),submitted);
  assert.equal((await studentRpc('open',assigned.id)).answers,undefined);
  await assert.rejects(studentRpc('save',assigned.id,{revision:2,answers:{}}),conflict);
  const repeat=await studentRpc('retry',assigned.id);
  assert.notEqual(repeat.id,assigned.id);
  assert.deepEqual(await studentRpc('retry',assigned.id),repeat);
  assert.equal((await studentRpc('open',repeat.id)).attemptNumber,2);

  await actor('authenticated',teacher);
  const result=await teacherRpc('result',assigned.id,student);
  assert.equal(result.units[0].id,'p1');
  assert.deepEqual(result.units[0].accepted,['źródło']);
  const material=uuid(21);
  await teacherRpc('save',material,null,{revision:0,package:fixture('english')});
  const english=await teacherRpc('assign',material,student,{requestId:uuid(22),revision:1});
  const mathsMaterial=uuid(23);
  await teacherRpc('save',mathsMaterial,null,{revision:0,package:fixture('maths')});
  const maths=await teacherRpc('assign',mathsMaterial,student,{requestId:uuid(24),revision:1});
  await actor('anon');
  const englishUnits=(await studentRpc('open',english.id)).exercises[0].units;
  assert.notEqual(englishUnits[0].options[1].id,'walked');
  const englishSubmission=await studentRpc('submit',english.id,{revision:0,answers:{
    [englishUnits[0].id]:englishUnits[0].options[1].id,[englishUnits[1].id]:englishUnits[1].options[1].id,
  }});
  assert.deepEqual(englishSubmission.stats,{correct:1,total:3});
  const mathsUnits=(await studentRpc('open',maths.id)).exercises[0].units;
  const mathsSubmission=await studentRpc('submit',maths.id,{revision:0,answers:{[mathsUnits[0].id]:'3/6',[mathsUnits[1].id]:'Same scaling.'}});
  assert.equal(mathsSubmission.status,'submitted');
  assert.equal(mathsSubmission.stats,undefined);
  assert.equal(mathsSubmission.reviewTopics,undefined);
  await actor('authenticated',teacher);
  const reviewed=await teacherRpc('review',maths.id,student,{m2:'correct'});
  assert.equal(reviewed.status,'completed');
  assert.deepEqual(await teacherRpc('review',maths.id,student,{m2:'correct'}),reviewed);
  const history=await teacherRpc('history',null,student);
  assert.ok(history.every(row=>!Object.hasOwn(row,'exercises')));
  const englishResult=await teacherRpc('result',english.id,student);
  assert.deepEqual(englishResult.exercises,[{ref:1,prompt:fixture('english').test.exercises[0].prompt}]);
  assert.deepEqual(englishResult.units.map(unit=>unit.exerciseRef),[1,1,1]);
  const topics=history.find(row=>row.id===english.id).topics;
  assert.equal(topics.find(row=>row.id==='past').total,3);
  assert.equal(topics.find(row=>row.id==='past').unanswered,1);
  assert.equal(topics.find(row=>row.id==='questions').incorrect,1);
  assert.equal(history.find(row=>row.id===maths.id).topics.find(row=>row.id==='area').total,0);

  const long=fixture('polish-acceptance'),longMaterial=uuid(40);
  const bad=structuredClone(long);
  bad.test.exercises[0].sentences[0].prompt+=' __';
  await assert.rejects(teacherRpc('save',longMaterial,null,{revision:0,package:bad}),error=>error.code==='22023');
  await teacherRpc('save',longMaterial,null,{revision:0,package:long});
  const assignment=await teacherRpc('assign',longMaterial,student,{requestId:uuid(41),revision:1});
  await actor('anon');
  const publicLong=await studentRpc('open',assignment.id);
  assert.equal(publicLong.exercises.length,3);
  assert.equal(publicLong.exercises[2].sentences[0].number,'III.1');
  assert.doesNotMatch(JSON.stringify(publicLong),/topicIds|reviewTopics|accepted|Czas przeszły/);
  const wrong={'I.2':'czytał','II.1':'na','II.2':'mały','III.1b':'uczyla się'};
  const skipped=new Set(['I.4','II.3']);
  const responses=Object.fromEntries(publicLong.exercises.flatMap((group,i)=>group.units.flatMap((unit,j)=>
    skipped.has(unit.number)?[]:[[unit.id,wrong[unit.number]??long.test.exercises[i].units[j].key.accepted[0]]])));
  const completed=await studentRpc('submit',assignment.id,{revision:0,answers:responses});
  assert.deepEqual(completed.stats,{correct:20,total:26});
  const expected=['Czas przeszły','Przyimki kierunku do i na','Zgodność rodzaju przymiotnika','Polskie znaki diakrytyczne'];
  assert.deepEqual(completed.reviewTopics,expected);
  assert.deepEqual((await studentRpc('open',assignment.id)).reviewTopics,expected);
  const list=await studentRpc('list');
  assert.equal(list.find(item=>item.id===assignment.id).status,'completed');
  assert.doesNotMatch(JSON.stringify(list),/reviewTopics|accepted/);
  await actor('authenticated',teacher);
  const longResult=await teacherRpc('result',assignment.id,student);
  assert.deepEqual(longResult.stats,{correct:20,incorrect:4,unanswered:2,manual:0,total:26});
  assert.deepEqual(longResult.topics.map(({id,incorrect,correct,total})=>[id,incorrect,correct+incorrect,total]),[
    ['past',2,18,19],['destination',1,3,3],['agreement',1,2,2],['instrumental',0,1,2],['diacritics',1,1,1],
  ]);
  assert.deepEqual(longResult.units.find(item=>item.number==='III.1b').topicIds,['past','diacritics']);

  await actor(null);
  const {rows:[size]}=await db.query(`select
    (select coalesce(sum(pg_column_size(t)),0) from diagnostic_private.materials t) materials,
    (select coalesce(sum(pg_column_size(t)),0) from diagnostic_private.assignments t) assignments,
    (select coalesce(sum(pg_column_size(t)),0) from diagnostic_private.attempts t) attempts`);
  context.diagnostic(JSON.stringify({...counters,rowBytes:size}));
  // Apply the diagnostic portion of trash and exercise the real RPCs against
  // disposable Storage metadata. No remote bucket or privileged key required.
  await db.exec(`
    alter table diagnostic_private.materials add column deleted_at timestamptz, add column purged_at timestamptz;
    create role service_role;
    create schema storage;
    create table storage.buckets(id text primary key,public boolean);
    insert into storage.buckets values ('classroom-media',false);
    create table storage.objects(bucket_id text,name text,metadata jsonb,created_at timestamptz default now(),owner_id text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select,delete on storage.objects to authenticated;
    create policy owner on storage.objects to authenticated using (split_part(name,'/',1)=auth.uid()::text);
    create policy pp_no_anonymous_classroom_direct_read on storage.objects as restrictive for select to anon
      using(bucket_id<>'classroom-media');
  `);
  const trash=repoFile('legacy/supabase/migrations/20261222234000_material_trash.sql');
  const start=trash.indexOf("do $$\ndeclare def text:=pg_get_functiondef('public.diagnostic_teacher");
  assert.ok(start>0);
  await db.exec(trash.slice(start,trash.indexOf('end $$;',start)+7));
  await db.exec(repoFile('legacy/supabase/migrations/20261223135000_diagnostic_audio.sql'));
  const [a,b,foreign,big]=[teacher,teacher,peer,teacher].map((owner,i)=>owner+'/'+uuid(201+i)+'.mp3');
  for(const name of [a,b,foreign,big])await db.query("insert into storage.objects values ('classroom-media',$1,$2)",[name,{mimetype:'audio/mpeg',size:name===big?26214401:1234}]);
  const audioId=uuid(220), ex=packageV1.test.exercises[0].id;
  const attach=(path,revision=0)=>teacherRpc('save',audioId,null,{...created,revision,audio:{[ex]:{path,name:'private.mp3'}}});
  await actor('authenticated',teacher);
  assert.deepEqual((await teacherRpc('audio_list')).map(x=>x.path).sort(),[a,b]);
  await assert.rejects(attach(foreign),denied);
  await assert.rejects(attach(big),denied);
  assert.equal((await attach(a)).revision,1);
  assert.equal((await teacherRpc('get',audioId)).audio[ex].path,a);
  const audioAttempt=await teacherRpc('assign',audioId,student,{revision:1,requestId:uuid(221)});
  assert.equal((await attach(b,1)).revision,2);
  await assert.rejects(attach(a,1),conflict);
  assert.equal((await teacherRpc('save',audioId,null,{...created,revision:2,audio:{}})).revision,3);
  assert.equal((await db.query('delete from storage.objects where name=$1',[a])).affectedRows,0);
  assert.equal((await db.query('delete from storage.objects where name=$1',[b])).affectedRows,1);
  await actor(null);
  await db.query('update diagnostic_private.materials set deleted_at=now(),purged_at=now() where id=$1',[audioId]);
  await actor('anon');
  const view=await studentRpc('open',audioAttempt.id);
  assert.equal(view.exercises[0].audio,true);
  assert.doesNotMatch(JSON.stringify(view),/private.mp3|path|signedUrl|storagePath/);
  const ref=view.exercises[0].id;
  const sign=(bearer=token,page=ref)=>db.query('select public.diagnostic_audio_path($1,$2,$3) as path',[bearer,audioAttempt.id,page]);
  await assert.rejects(sign(),denied);
  await actor('service_role');
  assert.equal((await sign()).rows[0].path,a);
  await assert.rejects(sign(otherToken),denied);
  await assert.rejects(sign(token,'wrong'),denied);
  await actor(null);
  await db.query('update public.students set archived=true where id=$1',[student]);
  await assert.rejects(sign(),denied);
  await db.query('update public.students set archived=false where id=$1',[student]);
  await db.query('delete from public.student_portal_access where student_id=$1',[student]);
  await assert.rejects(sign(),denied);
  await db.query('delete from public.students where id=$1',[student]);
  assert.equal((await db.query('select count(*)::int as count from diagnostic_private.attempts')).rows[0].count,0);
});
