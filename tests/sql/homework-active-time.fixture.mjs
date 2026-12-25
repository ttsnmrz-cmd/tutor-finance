// Run from the repository root with @electric-sql/pglite or PP_PGLITE_MODULE.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const {PGlite}=await import(process.env.PP_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const sql=file=>db.exec(fs.readFileSync('legacy/supabase/migrations/'+file,'utf8'));
const id=n=>'00000000-0000-4000-8000-00000000000'+n;
const insert=n=>db.exec(`insert into homework_assignments(id,student_id,teacher_id) values ('${id(n)}','${id(1)}','${id(2)}')`);
await db.exec(`
 create role anon; create role authenticated;
 create table students(id uuid primary key,teacher_id uuid,archived boolean);
 insert into students values ('${id(1)}','${id(2)}',false);
 create table homework_assignments(id uuid primary key,student_id uuid,teacher_id uuid,status text default 'assigned',
 answers jsonb,assigned_at timestamptz default now()-interval '2 days',updated_at timestamptz,submitted_at timestamptz,unassigned_at timestamptz);
 create function resolve_student_portal_token(uuid) returns uuid language sql as
 $$ select case when $1='${id(6)}' then '${id(1)}'::uuid end $$;
 create function save_secure_student_homework(uuid,uuid,jsonb,boolean) returns jsonb language sql as $$select '{}'::jsonb$$;
`);
await sql('044_homework_save_submit.sql');
await sql('20261226000100_homework_first_in_progress.sql');
await insert(3);
await sql('20261226010000_homework_active_time.sql');
await insert(4);
const base=Date.now()-3600000;
const save=(n,spans,answers=null,submit=false,token=6)=>db.query(
 'select save_secure_student_homework($1,$2,$3,$4,$5)',
 [id(token),id(n),answers&&JSON.stringify(answers),submit,JSON.stringify(spans.map(span=>span.map(t=>base+t)))]);
const get=async n=>(await db.query('select * from homework_assignments where id=$1',[id(n)])).rows[0];
await db.exec('set role anon');
await assert.rejects(save(4,[[0,6000]],null,false,7),/unavailable/);
await assert.rejects(db.query('select * from homework_private.activity'),/permission denied/);
await save(3,[[0,6000]],{old:true});
await save(4,[[0,6000]]);
await db.exec('reset role');
assert.equal((await get(3)).active_ms,null);
assert.deepEqual((await get(3)).answers,{old:true});
assert.equal((await get(4)).status,'assigned');
assert.equal((await get(4)).first_in_progress_at,null);
await save(4,[[0,6000],[3000,9000]],{a:1});
assert.equal((await get(4)).active_ms,9000);
await save(4,[[3000,9000],[12000,15000]],{a:2},true);
assert.equal((await get(4)).active_ms,12000);
assert.equal((await get(4)).status,'submitted');
await assert.rejects(save(4,[[16000,18000]]),/unavailable/);
await db.exec("update homework_assignments set status='returned'");
await save(4,[[16000,18000]]);
assert.equal((await get(4)).active_ms,14000);
assert.equal((await get(4)).status,'returned');
if(process.env.CHROME_BIN){await insert(5);await (await import('./homework-activity-browser.mjs')).checkActivityBrowser(db,id,get);}
await db.close();
console.log('Active time SQL passed');
