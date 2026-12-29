// Disposable PostgreSQL. Run from repository root with node legacy/supabase/tests/pp150_cover_design.mjs
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {PGlite}=createRequire(new URL('../../../classroom-app/package.json',import.meta.url))('@electric-sql/pglite');
const db=new PGlite();
const sql=name=>readFileSync(new URL('../drafts/'+name,import.meta.url),'utf8');
const teacher='00000000-0000-4000-8000-000000000001';
const image='00000000-0000-4000-8000-000000000002';
const asset={id:image,storagePath:teacher+'/'+image+'.jpg'};
const project=async lessonCover=>(await db.query('SELECT public.pp150_cover($1::jsonb,$2::uuid) AS result',
 [JSON.stringify({title:'Rain or Shine?',lessonCover,lessonCoverAsset:asset,teacherNote:'PRIVATE'}),teacher])).rows[0].result;
try{
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
 await db.exec(sql('20261227_pp150_lesson_cover.sql').split('-- Internal reader')[0]+'COMMIT;');
 const original={intro:'Start',goals:['A','B'],image:{id:image,name:'Photo',alt:'London'}};
 const old=await project(original);
 const migration=sql('20261229_pp150_cover_design.sql');
 await db.exec(migration);
 await db.exec(sql('20261229_pp150_cover_width.sql'));
 const sized=width=>project({...original,image:{...original.image,width}});
 assert.deepEqual((await sized(40)).cover.lessonCover.image,{alt:'London',width:40});
 for(const width of ['40',0,19,46,22.3,null,{}])assert.deepEqual(await sized(width),old);
 assert.deepEqual(await project(original),old);
 const extra={phrases:['Shall we…?','How about…?'],highlight:'Shine',goalIcons:['chat','none']};
 const current=await project({...original,...extra,notes:'PRIVATE'});
 assert.deepEqual(current,{...old,cover:{...old.cover,lessonCover:{...old.cover.lessonCover,...extra}}});
 const bad={notes:'PRIVATE'};
 for(const goalIcons of [['chat'],['chat','bad'],['none',bad],bad,[null,'eye']]){
  assert.deepEqual(await project({...original,goalIcons,phrases:[bad,'x'.repeat(61),' ','PRIVATE'],highlight:'PRIVATE'}),old);
 }
 assert.deepEqual((await project({goals:['A',bad],goalIcons:['chat','eye'],phrases:['a','b','c','d'],highlight:bad})).cover.lessonCover,
  {goals:['A'],phrases:['a','b','c']});
 for(const role of ['anon','authenticated','service_role']){
  assert.equal((await db.query("SELECT has_function_privilege($1::name,'public.pp150_cover(jsonb,uuid)','EXECUTE') AS allowed",[role])).rows[0].allowed,false);
 }
 console.log('PASS pp150 cover design projection');
}finally{await db.close();}
