import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const sql=await readFile(new URL('../../legacy/supabase/drafts/pp467_live_revision_core.sql',import.meta.url),'utf8');
test('#467 core: source order, stable unchanged exercises, scoped reset, no ID reuse',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
 await db.exec(sql);
 const base={title:'Lesson',stages:[{id:'one',homework:false},{id:'two',homework:false}],blocks:[
 {id:'a',stage:'one',minutes:5,content:'First',items:[{expected:'one'}]},
 {id:'ab',stage:'one',minutes:5,content:'Second',items:[{expected:'two'}]},
 {id:'c',stage:'two',minutes:5,content:'Third',items:[]}
 ]};
 const plan=async(current,source,identity={})=>(await db.query('SELECT public.pp467_plan_revision($1::jsonb,$2::jsonb,$3::jsonb) value',[current,source,identity])).rows[0].value;
 const clear=async(state,retired,next)=>(await db.query('SELECT public.pp467_reconcile_progress($1::jsonb,$2::jsonb,$3::jsonb) value',[state,retired,next])).rows[0].value;
 const noChange=await plan(base,base);
 assert.deepEqual(noChange.body,base);assert.deepEqual(noChange.retired,[]);
 const edited=structuredClone(base);
 edited.blocks[0].items[0].expected='corrected';
 edited.blocks[1].stage='two';edited.blocks[1].minutes=10;
 edited.blocks.splice(1,0,{id:'new',stage:'one',minutes:3,content:'Added',items:[]});
 edited.blocks.pop();
 const result=await plan(base,edited);
 assert.deepEqual(result.retired,['a','c']);
 assert.equal(result.identity.ab,'ab');
 assert.notEqual(result.identity.a,'a');assert.notEqual(result.identity.new,'new');
 assert.deepEqual(result.body.blocks.map(b=>b.id),['a','new','ab'].map(id=>result.identity[id]));
 assert.deepEqual(result.body.blocks.map(b=>b.content),edited.blocks.map(b=>b.content));
 assert.equal(edited.blocks[0].id,'a'); // source unchanged
 const state={answers:{'a:answers':{0:'old'},'a:checked':true,'a:check-feedback':{version:1,dirty:{answers:{0:true}}},'ab:answers':{0:'keep'},'ab:check-feedback':{version:1,dirty:{}},'c:answers':{},'outside:answers':{0:'keep'}},passed:['a','ab','c'],position:'ab',other:{notes:'unchanged'}};
 const progress=await clear(state,result.retired,result.body.blocks.map(b=>b.id));
 assert.deepEqual(progress,{...state,answers:{'ab:answers':{0:'keep'},'ab:check-feedback':{version:1,dirty:{}},'outside:answers':{0:'keep'}},passed:['ab']});
 const retry=await plan(result.body,edited,result.identity);
 assert.deepEqual(retry,result.body?{body:result.body,identity:result.identity,retired:[]}:null);
 const reordered=structuredClone(edited);reordered.blocks.reverse();
 const moved=await plan(result.body,reordered,result.identity);
 assert.deepEqual(moved.retired,[]);assert.deepEqual(moved.body.blocks.map(b=>b.id),result.body.blocks.map(b=>b.id).reverse());
 const restored=structuredClone(edited);restored.blocks[0].items[0].expected='one';
 const again=await plan(result.body,restored,result.identity);
 assert.notEqual(again.identity.a,'a');assert.notEqual(again.identity.a,result.identity.a);
 await assert.rejects(()=>plan(base,{...base,blocks:[base.blocks[0],base.blocks[0]]}),{code:'22023'});
 await assert.rejects(()=>plan(base,{...base,blocks:[{...base.blocks[0],stage:'absent'}]}),{code:'22023'});
 await db.exec('SET ROLE authenticated');
 await assert.rejects(()=>plan(base,base),{code:'42501'});
 await db.exec('RESET ROLE');
});
