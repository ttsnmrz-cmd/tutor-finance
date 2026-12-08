import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {createNotebookQueue} from '../src/builder/notebookQueue.ts';

const day='2026-11-29';
const entry=(content_html,revision=1)=>({entry_date:day,content_html,revision});
const read=entries=>({today:day,entries});

test('close can await the current save and edits made during it are serialized',async()=>{
 let release;
 const gate=new Promise(resolve=>{release=resolve;});
 const writes=[];
 const queue=createNotebookQueue({
  read:async()=>read([]),
  write:async row=>{writes.push(row);if(writes.length===1)await gate;return row.revision+1;},
 },()=>{});
 await queue.load();
 queue.change(day,'first');
 const running=queue.flush();
 await Promise.resolve();
 queue.change(day,'second');
 assert.equal(queue.flush(),running);
 assert.equal(queue.hasUnsaved(),true);
 release();
 assert.equal(await running,true);
 assert.deepEqual(writes,[entry('first',0),entry('second',1)]);
 assert.equal(queue.hasUnsaved(),false);
});

test('network failure keeps draft; retry reconciles a lost committed response',async()=>{
 let stored=[],offline=true;
 const queue=createNotebookQueue({
  read:async()=>read(stored),
  write:async row=>{
   if(stored.length)throw {code:'PT409'};
   if(offline){stored=[entry(row.content_html)];throw Error('response lost');}
   return 1;
  },
 },()=>{});
 await queue.load();queue.change(day,'local');
 assert.equal(await queue.flush(),false);
 assert.equal(queue.snapshot().entries[0].content_html,'local');
 assert.equal(queue.snapshot().status,'error');
 offline=false;
 assert.equal(await queue.flush(),true);
 assert.equal(queue.hasUnsaved(),false);
});

test('different remote version remains intact until explicitly resolved',async()=>{
 let remote=entry('old'),writes=0;
 const queue=createNotebookQueue({
  read:async()=>read([remote]),
  write:async row=>{writes++;if(row.revision!==remote.revision)throw {code:'PT409'};remote=entry(row.content_html,row.revision+1);return remote.revision;},
 },()=>{});
 await queue.load();queue.change(day,'local');remote=entry('remote',2);
 assert.equal(await queue.flush(),false);
 assert.deepEqual(queue.snapshot().conflict,{date:day,remote:entry('remote',2)});
 assert.equal(queue.snapshot().entries[0].content_html,'local');
 await queue.flush();
 assert.equal(writes,1);
 queue.resolve(true);
 assert.equal(await queue.flush(),true);
 assert.deepEqual(remote,entry('local',3));
 queue.change(day,'second draft');remote=entry(null,4);
 await queue.flush();queue.resolve(false);
 assert.equal(queue.snapshot().entries[0].content_html,null);
 assert.equal(queue.hasUnsaved(),false);
});

const stage=await readFile(new URL('../../legacy/supabase/drafts/20261129_secure_student_notebook.sql',import.meta.url),'utf8');
const activate=await readFile(new URL('../../legacy/supabase/drafts/20261129_enable_secure_student_notebook.sql',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('SQL keeps raw access closed and isolates verified tokens, revisions and deletions',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const a=id(1),b=id(2),teacher=id(3),tokenA=id(4),tokenB=id(5),replacement=id(6);
 await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated;
  CREATE TABLE students(id uuid PRIMARY KEY,teacher_id uuid,archived boolean DEFAULT false,timezone text DEFAULT 'UTC');
  CREATE TABLE student_portal_access(student_id uuid,teacher_id uuid,access_token uuid);
  CREATE TABLE student_notebook_entries(student_id uuid,entry_date date,content_html text NOT NULL,
   revision bigint DEFAULT 1,updated_at timestamptz DEFAULT now(),PRIMARY KEY(student_id,entry_date));
  CREATE FUNCTION get_student_notebook(uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '[]'::jsonb $$;
  CREATE FUNCTION save_student_notebook_entry(uuid,date,text,bigint) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
  GRANT EXECUTE ON FUNCTION get_student_notebook(uuid),save_student_notebook_entry(uuid,date,text,bigint) TO anon,authenticated;
  INSERT INTO students VALUES ('${a}','${teacher}'),('${b}','${teacher}');
  INSERT INTO student_portal_access VALUES ('${a}','${teacher}','${tokenA}'),('${b}','${teacher}','${tokenB}');
 `);
 await db.exec(stage);
 const value=async (sql,args=[]) => (await db.query(sql,args)).rows[0].value;
 const get=token=>value('SELECT get_secure_student_notebook($1) AS value',[token]);
 const save=(token,date,html,revision)=>value('SELECT save_secure_student_notebook_entry($1,$2,$3,$4) AS value',[token,date,html,revision]);
 await db.exec('SET ROLE anon');
 await assert.rejects(()=>get(tokenA),{code:'42501'});
 await db.exec('RESET ROLE');await db.exec(activate);
 await db.exec('SET ROLE authenticated');
 await assert.rejects(()=>db.query('SELECT * FROM student_notebook_entries'),{code:'42501'});
 await assert.rejects(()=>db.query('SELECT get_student_notebook($1)',[a]),{code:'42501'});
 await assert.rejects(()=>db.query('SELECT save_student_notebook_entry($1,current_date,$2,0)',[a,'raw']),{code:'42501'});
 await assert.rejects(()=>db.query('SELECT notebook_token_student($1)',[tokenA]),{code:'42501'});
 await db.exec('SET ROLE anon');
 await assert.rejects(()=>get(a),{code:'42501'});
 await assert.rejects(()=>get(null),{code:'42501'});
 const {today}=await get(tokenA);
 assert.equal(Number(await save(tokenA,today,'secret A',0)),1);
 assert.equal(Number(await save(tokenB,today,'secret B',0)),1);
 assert.equal((await get(tokenA)).entries[0].content_html,'secret A');
 assert.equal((await get(tokenB)).entries[0].content_html,'secret B');
 await assert.rejects(()=>save(tokenA,today,'duplicate',0),{code:'PT409'});
 await assert.rejects(()=>save(tokenA,'2000-01-01','old new entry',0),{code:'22023'});
 assert.equal(Number(await save(tokenA,today,null,1)),2);
 assert.equal((await get(tokenA)).entries[0].content_html,null);
 assert.equal(Number(await save(tokenA,today,'new after deletion',2)),3);
 await assert.rejects(()=>save(tokenA,today,'stale from another device',1),{code:'PT409'});
 await db.exec('RESET ROLE');
 await db.query('UPDATE student_portal_access SET access_token=$1 WHERE student_id=$2',[replacement,a]);
 await db.query('UPDATE students SET archived=true WHERE id=$1',[b]);
 await db.exec('SET ROLE anon');
 await assert.rejects(()=>get(tokenA),{code:'42501'});
 await assert.rejects(()=>save(tokenA,today,'no',3),{code:'42501'});
 await assert.rejects(()=>get(tokenB),{code:'42501'});
 assert.equal((await get(replacement)).entries[0].content_html,'new after deletion');
});

test('notebook recovers same-tab pending draft using its original revision',async()=>{
 let drafts=[],remote=entry('old'),writes=[];
 const recovery={read:async()=>structuredClone(drafts),write:value=>{drafts=structuredClone(value)}};
 const api={read:async()=>read([remote]),write:async row=>{writes.push(row);assert.equal(row.revision,remote.revision);remote=entry(row.content_html,row.revision+1);return remote.revision;}};
 let q=createNotebookQueue(api,()=>{},recovery);await q.load();
 q.change(day,'a');q.change(day,'abc');
 assert.equal(writes.length,0);assert.deepEqual(drafts,[{base:entry('old'),html:'abc'}]);
 q=createNotebookQueue(api,()=>{},recovery);await q.load();
 assert.equal(q.snapshot().entries[0].content_html,'abc');
 assert.equal(await q.flush(),true);assert.deepEqual(writes,[entry('abc')]);assert.deepEqual(drafts,[]);
 q.change(day,'local edit');remote=entry('other device',3);
 q=createNotebookQueue(api,()=>{},recovery);await q.load();
 assert.equal(q.snapshot().status,'conflict');assert.equal(await q.flush(),false);assert.equal(writes.length,1);
 q.resolve(false);assert.equal(q.snapshot().entries[0].content_html,'other device');assert.deepEqual(drafts,[]);
});
