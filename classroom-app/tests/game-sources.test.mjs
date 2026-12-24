import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {eligibleWords,resolveSets} from '../src/builder/gameSources.ts';
import {defaultGame,linkedBingo,gameConfig} from '../src/builder/plannedGame.ts';

const links=['a','b'].map(id=>({id,name:id,count:2}));
const sets=[{id:'a',name:'A',pairs:[['red','','rouge'],['ball','⚽']]},
 {id:'b',name:'B',pairs:[[' RED ','🔴'],['a b','']]}];

test('resolve in selection order, count by mode, keep the mounted round independent',()=>{
 const selection=resolveSets(links,sets);
 assert.equal(eligibleWords(selection.pool,'words').pairs.length,3);
 assert.equal(eligibleWords(selection.pool,'pictures').pairs.length,2);
 assert.equal(eligibleWords(selection.pool,'translations').pairs.length,1);
 assert.equal(eligibleWords(selection.pool,'memory').pairs.length,2);
 assert.equal(eligibleWords(selection.pool,'code').pairs.length,2);
 const game={...defaultGame(),...linkedBingo(selection),mode:'pictures'};
 assert.deepEqual(gameConfig({game}).pairs,[['RED','🔴'],['ball','⚽']]);
 assert.equal(gameConfig({game:{...game,mode:'words'}}).pairs.length,3);
 assert.equal(resolveSets(links.slice(1),sets).pool.length,2);
 assert.equal(resolveSets(links,sets.slice(1)).sources[0].missing,true);
 assert.equal(sets[0].pairs[0][1],'');
});

test('only new live snapshots follow owned active links, even outside the Builder',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create table vocabulary_sets(id text,teacher_id text,pairs jsonb,deleted_at timestamptz,purged_at timestamptz);
   create table live_material_snapshots(id serial,teacher_id text,body jsonb);
   insert into vocabulary_sets values ('other','t2','[["private","x"]]',null,null),('trash','t','[["trash","x"]]',now(),null);`);
  await db.exec(await readFile(new URL('../../legacy/supabase/migrations/20261224120000_bingo_set_snapshot.sql',import.meta.url),'utf8'));
  for(const s of sets)await db.query("insert into vocabulary_sets values ($1,'t',$2,null,null)",[s.id,JSON.stringify(s.pairs)]);
  const legacy={choiceMode:'game',game:{...defaultGame(),pairs:[['old','']]}};
  const linked={choiceMode:'game',game:{...defaultGame(),mode:'pictures',sources:[...links,{id:'other'},{id:'trash'}]}};
  const capture=()=>db.query("insert into live_material_snapshots(teacher_id,body) values ('t',$1)",[JSON.stringify({blocks:[linked,legacy]})]);
  await capture();
  await db.exec(`update vocabulary_sets set pairs='[["green","G"]]' where id='b'`);
  await capture();
  const {rows}=await db.query('select body from live_material_snapshots order by id');
  assert.deepEqual(rows[0].body.blocks[0].game.pairs,[['RED','🔴'],['ball','⚽']]);
  assert.deepEqual(rows[1].body.blocks[0].game.pairs,[['ball','⚽'],['green','G']]);
  assert.equal(rows[1].body.blocks[0].game.sources,undefined);
  assert.deepEqual(rows[1].body.blocks[1],legacy);
 }finally{await db.close();}
});
