import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {branchRows,catalogIndex} from '../src/diagnostics/catalog.ts';

const material={id:'mixed',language:'pl',catalogId:'B1',title:'Mixed',
 topics:['past','gender','read'].map(id=>({id,title:id,rule:id})),
 exercises:[{id:'one',number:'1',prompt:'Text',topicIds:['read'],
  sentences:[{prompt:'____ ____',topicIds:['past']}],units:[{topicIds:['past','gender']},{}]},
  {id:'two',number:'2',prompt:'Article',topicIds:['read'],units:[{}]}]};
test('catalog inherits tags, honors override and deduplicates without reclassifying',()=>{
 const original=structuredClone(material);
 const {rows,tags}=catalogIndex([material,{...material,id:'peer',catalogId:'B2'},{...material,language:'en'}],'pl');
 const [past,gender,read]=tags.keys();
 const link=tag=>({tags:[tag],exercises:[]});
 assert.equal(rows.length,4);
 for(const tag of [past,gender])assert.deepEqual(branchRows(rows,[link(tag)]),[rows[0]]);
 assert.deepEqual(branchRows(rows,[link(past),link(gender),{tags:[],exercises:[rows[0].id]}]),[rows[0]]);
 assert.deepEqual(branchRows(rows,[link(read)]),[rows[1]]);
 assert.deepEqual(material,original);
});

test('catalog stores teacher-owned navigation only and rejects stale edits',async context=>{
 const db=new PGlite();context.after(()=>db.close());
 const user='11111111-1111-4111-8111-111111111111',peer='22222222-2222-4222-8222-222222222222';
 await db.exec(`
 create role authenticated;create role anon;
 create schema auth;create schema diagnostic_private;
 create table auth.users(id uuid primary key);
 insert into auth.users values('${user}'),('${peer}');
 create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
 create function public.platform_teacher_access_mode() returns text language sql as $$select current_setting('test.mode')$$;
 create table diagnostic_private.materials(teacher_id uuid,id uuid,package jsonb,deleted_at timestamptz,updated_at timestamptz);
 set test.uid='${user}';set test.mode='active';`);
 const pkg={test:{...material,exercises:material.exercises.map(e=>({...e,units:e.units.map(u=>({...u,key:{accepted:['hidden']}}))}))}};
 await db.query('insert into diagnostic_private.materials values ($1,$2,$3,null,now()),($1,$1,$3,now(),now())',[user,peer,pkg]);
 await db.exec(readFileSync(new URL('../../legacy/supabase/migrations/20261223180000_diagnostic_catalog.sql',import.meta.url),'utf8'));
 const call=async(n=null)=>(await db.query('select public.diagnostic_catalog($1) as data',[n])).rows[0].data;
 const data=await call();
 assert.equal(data.materials.length,1);
 assert.ok(!JSON.stringify(data).includes('hidden'));
 const topic=await call({id:user,title:'Past',language:'pl',aspect:'grammar',parent:null,tags:[],exercises:[],revision:0});
 const rule=await call({...topic,id:peer,parent:user,title:'Gender',tags:['existing'],revision:0});
 assert.deepEqual(await call({...rule,title:'New'}),{...rule,title:'New',revision:2});
 await assert.rejects(call(rule),{code:'PT409'});
 await db.exec("set test.mode='paused'");
 await assert.rejects(call(topic),{code:'42501'});
 await db.exec(`set test.uid='${peer}';set test.mode='active'`);
 assert.deepEqual(await call(),{nodes:[],materials:[],editable:true});
 await assert.rejects(call({...rule,revision:0}),{code:'22023'});
 assert.deepEqual((await db.query('select package from diagnostic_private.materials limit 1')).rows[0].package,pkg);
});

import {catalogTree,emptyLayout,insertAt} from '../src/diagnostics/catalogTree.ts';

test('recursive folders keep original links, deduplicate results and isolate custom tests',()=>{
 const {rows}=catalogIndex([material],'pl');
 const node={language:'pl',aspect:'grammar',parent:null,tags:[],exercises:[rows[0].id]};
 const catalog={materials:[material,{...material,id:'copy',catalogId:'selection:copy'}],
  nodes:[{...node,id:'a'},{...node,id:'b',parent:'a'}]};
 const tree=catalogTree(catalog,'pl',emptyLayout);
 assert.equal(tree.items('grammar').length,1);
 assert.equal(tree.items('exercises').length,2);
 assert.equal(tree.items('custom')[0].id,'copy');
 const order=insertAt(rows.map(r=>r.id),rows[1].id,rows[0].id);
 const layout={...emptyLayout,parents:{b:'reading',a:'b',reading:'a',[rows[0].id]:'writing'},order:{exercises:order}};
 const restored=catalogTree(catalog,'pl',JSON.parse(JSON.stringify(layout)));
 assert.deepEqual(restored.items('exercises').map(r=>r.id),order);
 assert.equal(restored.items('grammar').length,0);
 assert.equal(restored.items('writing').length,1);
 assert.equal(restored.root('a'),'exercises');
 assert.deepEqual(catalog.nodes[0].exercises,[rows[0].id]);
});

test('trash hides folder contents and individual exercises without editing their source links',()=>{
 const {rows}=catalogIndex([material],'pl');
 const node={id:'topic',aspect:'grammar',language:'pl',exercises:[rows[0].id],tags:[]};
 const catalog={materials:[material],nodes:[node]};
 const layout={...emptyLayout,folders:{folder:'Exam'},parents:{mixed:'folder'}};
 const hidden=keys=>catalogTree({...catalog,hidden:keys},'pl',layout);
 assert.equal(hidden([rows[0].id]).items('tests').length,1);
 assert.equal(hidden([rows[0].id]).items('exercises').length,1);
 assert.equal(hidden(['topic',rows[0].id]).folders.has('topic'),false);
 assert.equal(hidden(['folder','mixed']).items('exercises').length,0);
 assert.equal(hidden([]).items('folder')[0].id,'mixed');
 assert.equal(hidden([]).items('topic')[0].id,rows[0].id);
});
