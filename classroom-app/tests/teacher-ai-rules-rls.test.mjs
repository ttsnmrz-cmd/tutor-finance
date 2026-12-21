import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const migration=readFileSync(new URL('../../legacy/supabase/migrations/20261221180635_teacher_ai_rules.sql',import.meta.url),'utf8');

test('only the owner can read or write, paused is read-only, empty is a stored value',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const a='00000000-0000-0000-0000-000000000001';
 const b='00000000-0000-0000-0000-000000000002';
 await db.exec(`
   CREATE ROLE anon; CREATE ROLE authenticated;
   CREATE SCHEMA auth;
   CREATE TABLE auth.users(id uuid PRIMARY KEY);
   INSERT INTO auth.users VALUES ('${a}'), ('${b}');
   CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
     AS $$SELECT nullif(current_setting('fixture.uid',true),'')::uuid$$;
   CREATE FUNCTION public.platform_teacher_access_mode() RETURNS text LANGUAGE sql STABLE
     AS $$SELECT current_setting('fixture.access',true)$$;
 `);
 await db.exec(migration);
 await db.exec(`SET ROLE authenticated; SET fixture.uid = '${a}'; SET fixture.access = 'active';`);
 const write=(id,value,conflict='DO UPDATE SET rules=EXCLUDED.rules')=>
  db.query(`INSERT INTO public.teacher_ai_rules VALUES ($1,$2) ON CONFLICT (teacher_id) ${conflict}`,[id,value]);
 await write(a,'First device','DO NOTHING');
 await write(a,'Second device','DO NOTHING');
 assert.deepEqual((await db.query('SELECT rules FROM teacher_ai_rules')).rows,[{rules:'First device'}]);
 await write(a,'');
 await write(a,'Old copy','DO NOTHING');
 assert.deepEqual((await db.query('SELECT rules FROM teacher_ai_rules')).rows,[{rules:''}]);
 await assert.rejects(db.query('UPDATE teacher_ai_rules SET teacher_id = $1',[b]),/row-level security/);
 await db.exec(`SET fixture.uid = '${b}';`);
 assert.deepEqual((await db.query('SELECT rules FROM teacher_ai_rules')).rows,[]);
 await assert.rejects(write(a,'Cross-account overwrite'),/row-level security/);
 await write(b,'B rules');
 await db.exec(`SET fixture.access = 'paused';`);
 assert.deepEqual((await db.query('SELECT rules FROM teacher_ai_rules')).rows,[{rules:'B rules'}]);
 await assert.rejects(write(b,'Paused overwrite'),/row-level security/);
 await db.exec(`SET fixture.access = 'blocked';`);
 assert.deepEqual((await db.query('SELECT rules FROM teacher_ai_rules')).rows,[]);
 await db.exec(`SET ROLE anon;`);
 await assert.rejects(db.query('SELECT rules FROM teacher_ai_rules'),/permission denied/);
 await db.exec(`RESET ROLE;`);
 await db.query('DELETE FROM auth.users WHERE id=$1',[a]);
 assert.deepEqual((await db.query('SELECT rules FROM teacher_ai_rules')).rows,[{rules:'B rules'}]);
});
