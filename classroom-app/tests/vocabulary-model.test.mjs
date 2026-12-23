import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {combine,properties,byLevel,bulkPairs} from '../src/builder/vocabularyModel.ts';

test('merge only exact duplicates without mutating legacy or classified sets',()=>{
 const a={id:'a',name:'A',pairs:[['key','🔑'],['hotel','🏨','отель']]};
 const b={id:'b',name:'B',pairs:[['key','🔑',''],['key','🔑','ключ'],['hotel','🏨','отель']],properties:{levels:['B1','A2']}};
 const copy=structuredClone([a,b]);
 const merged=combine([a,b]);
 assert.equal(merged.pairs.length,3);
 merged.pairs[0][0]='changed';
 assert.deepEqual([a,b],copy);
 assert.equal(properties(a).translation,'');
 assert.equal(byLevel(b),2);
 assert.deepEqual(bulkPairs('hotel | отель\nkey\tключ',a.pairs),[['hotel','🏨','отель'],['key','🔑','ключ']]);
});

test('set migration retains pair data and RLS and dates only content edits',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const sql=readFileSync(new URL('../../legacy/supabase/migrations/20261224100000_vocabulary_properties.sql',import.meta.url),'utf8');
 await db.exec(`create table public.vocabulary_sets(name text,pairs jsonb,deleted_at timestamptz);
 alter table public.vocabulary_sets enable row level security;
 insert into public.vocabulary_sets(name,pairs) values('A','[["dog","🐕"],["cat","🐈"]]');`);
 await db.exec(sql);await db.exec(sql);
 const row=async()=> (await db.query('select * from public.vocabulary_sets')).rows[0];
 assert.deepEqual((await row()).pairs,[['dog','🐕'],['cat','🐈']]);
 assert.equal((await row()).updated_at,null);
 await db.exec(`update public.vocabulary_sets set properties='{"levels":["A1","A2"]}'`);
 const updated=(await row()).updated_at;
 assert.ok(updated);
 await db.exec('update public.vocabulary_sets set deleted_at=now()');
 assert.deepEqual((await row()).updated_at,updated);
 assert.equal((await db.query("select relrowsecurity from pg_class where relname='vocabulary_sets'")).rows[0].relrowsecurity,true);
});
