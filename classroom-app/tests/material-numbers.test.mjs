import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
try{
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
 CREATE TABLE public.teaching_lesson_plans(id uuid PRIMARY KEY,teacher_id uuid NOT NULL REFERENCES auth.users(id),section_id uuid,body jsonb,updated_at timestamptz,created_at timestamptz);
 INSERT INTO auth.users VALUES('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
 INSERT INTO public.teaching_lesson_plans VALUES
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',null,'{"title":"First"}','2026-11-29','2026-11-20'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',null,'{"title":"Second"}','2026-11-21','2026-11-21'),
 ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002',null,'{"title":"Other"}','2026-11-22','2026-11-22');`);
 const migration=readFileSync('../legacy/supabase/migrations/20261129_teacher_material_numbers.sql','utf8');await db.exec(migration);
 const get=async id=>(await db.query('SELECT number FROM public.teacher_material_numbers WHERE material_id=$1',[id])).rows[0]?.number;
 const a='10000000-0000-0000-0000-000000000001',b='10000000-0000-0000-0000-000000000002',c='10000000-0000-0000-0000-000000000003',d='10000000-0000-0000-0000-000000000004',teacher='00000000-0000-0000-0000-000000000001',folder='20000000-0000-0000-0000-000000000001';
 assert.equal(await get(a),1);assert.equal(await get(b),2);assert.equal(await get(c),1);
 await db.query("UPDATE public.teaching_lesson_plans SET body='{\"title\":\"Edited\"}',updated_at=now() WHERE id=$1",[a]);assert.equal(await get(a),1);
 await db.query('DELETE FROM public.teaching_lesson_plans WHERE id=$1',[b]);
 await db.query("INSERT INTO public.teaching_lesson_plans(id,teacher_id,body,updated_at) VALUES($1,$2,'{}',now())",[d,teacher]);assert.equal(await get(d),3);
 await db.query('UPDATE public.teaching_lesson_plans SET section_id=$1 WHERE id=$2',[folder,d]);assert.equal(await get(d),1);
 await db.query('UPDATE public.teaching_lesson_plans SET section_id=null WHERE id=$1',[d]);assert.equal(await get(d),4);
 await db.exec("SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);");
 assert.equal((await db.query('SELECT count(*)::int AS n FROM public.teacher_material_numbers')).rows[0].n,2);
 await assert.rejects(db.exec('UPDATE public.teacher_material_numbers SET number=99'));
 await db.exec('RESET ROLE; SET ROLE anon;');await assert.rejects(db.exec('SELECT * FROM public.teacher_material_numbers'));await db.exec('RESET ROLE;');
 console.log('PASS SQL numbers: creation order, edits, deletion, next number, move, RLS and write denial');
}finally{await db.close();}
