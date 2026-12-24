import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {levels} from '../src/builder/vocabularyModel.ts';
import assert from 'node:assert/strict';
import {defaultFillerQuestions,resolveFillerBank} from '../src/builder/fillerQuestionDefaults.ts';
test('every selectable category, level and question game has a usable built-in bank',()=>{
 for(const category of ['General English','Kids','Business English'])for(const level of ['All',...levels])for(const game of ['would','question','dice']){
  const rows=defaultFillerQuestions(category,level,game);
  assert.ok(rows.length>=3,category+' '+level+' '+game);
  assert.equal(new Set(rows).size,rows.length);
  if(level==='C2'){
   const all=defaultFillerQuestions(category,'All',game);
   assert.ok(rows.length<all.length&&rows.every(row=>all.includes(row)),'C2 must have a distinct bank included in All');
   assert.deepEqual(resolveFillerBank(['custom | choice'],category,level,game),{list:['custom | choice'],builtIn:false});
  }
  if(game==='would')assert.ok(rows.every(q=>q.split('|').length===2&&q.split('|').every(p=>p.trim())));
 }
});
test('saved nonempty custom bank wins, absent or empty banks fall back without writing to storage',()=>{
 const custom=['my own option | another option'];
 assert.deepEqual(resolveFillerBank(custom,'General English','A1','would'),{list:custom,builtIn:false});
 for(const value of [null,undefined,[],['invalid pair']])assert.equal(resolveFillerBank(value,'General English','A1','would').builtIn,true);
 assert.ok(defaultFillerQuestions('General English','A1','would').includes('eat pizza | eat pasta'));
});

test('C2 migration preserves saved questions and still rejects unknown levels',async context=>{
 const db=new PGlite();
 context.after(()=>db.close());
 const migration=name=>readFileSync(new URL('../../legacy/supabase/migrations/'+name,import.meta.url),'utf8');
 await db.exec(`
  create role authenticated;
  create role anon;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql as $$select id from auth.users$$;
  insert into auth.users values(gen_random_uuid());
  ${migration('060_filler_questions.sql')}
  insert into public.filler_question_banks(category,level,questions) values ('Kids','C1',array['existing']);
 `);
 const add=level=>db.query("insert into public.filler_question_banks(category,level) values ('Kids',$1)",[level]);
 await assert.rejects(add('C2'),{code:'23514'});
 await db.exec(migration('20261224110000_filler_c2.sql'));
 await add('C2');
 await assert.rejects(add('C3'),{code:'23514'});
 assert.deepEqual((await db.query("select questions from public.filler_question_banks where level='C1'")).rows,[{questions:['existing']}]);
});
