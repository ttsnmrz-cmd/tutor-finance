import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DraftController,recoverNewImport} from '../src/builder/draftController.ts';
import {importedPlan,parseExchange,portableExchange} from '../src/exchange/model.ts';

const raw=readFileSync(new URL('../../docs/profiprofit-exchange-v1.fixture.json',import.meta.url),'utf8');
const lesson=title=>({...importedPlan(parseExchange(raw).plan),title});
function fixture(revision=0){
 const copies=new Map();
 const storage={
  setItem:(key,value)=>copies.set(key,value),getItem:key=>copies.get(key)??null,removeItem:key=>copies.delete(key)
 };
 const row={id:'lesson',teacher_id:'owner',section_id:'folder',revision,body:lesson('Original'),updated_at:'2026-12-22'};
 const writes=[];
 let saved=revision?structuredClone(row):null;
 const repo={
  recoveryKey:'owner',
  async loadMaterial(id){assert.equal(id,row.id);return saved;},
  async createDraft(title,folder,body,id){
   assert.equal(title,body.title);assert.equal(folder,row.section_id);assert.equal(id,row.id);
   if(saved)return saved;
   writes.push(['create',id]);
   return saved={...row,body,revision:1};
  },
  async savePlan(id,body,revision){
   if(!saved||saved.revision!==revision)throw Error('Conflict');
   writes.push(['update',id,revision]);
   return saved={...saved,body,revision:revision+1};
  }
 };
 return {row,repo,writes,storage,controller:new DraftController(row,repo,storage)};
}

test('repeated full imports remain local through reload, then create once and advance the same row',async()=>{
 const {controller,row,repo,writes,storage}=fixture();
 assert.equal(controller.savedBody,undefined);
 assert.ok(controller.dirty&&controller.isNew&&controller.awaitingImportSave);
 controller.importLesson(lesson('Revised'));
 controller.update({...controller.snapshot().body,title:'Final'});
 controller.dispose();
 assert.deepEqual(writes,[]);
 assert.equal(recoverNewImport({...repo,recoveryKey:'other'},row.id,'other',storage),null);
 const restored=recoverNewImport(repo,row.id,row.teacher_id,storage);
 assert.equal(restored.section_id,row.section_id);
 assert.equal(restored.body.title,'Final');
 const editor=new DraftController(restored,repo,storage);
 assert.ok(editor.awaitingImportSave);
 assert.deepEqual(await Promise.all([editor.flush(),editor.flush()]),[true,true]);
 assert.equal(editor.savedBody.title,'Final');
 assert.ok(!editor.dirty&&!editor.isNew&&!editor.awaitingImportSave);
 assert.equal(recoverNewImport(repo,row.id,row.teacher_id,storage),null);
 editor.importLesson(lesson('One more revision'));
 assert.ok(await editor.flush());
 assert.deepEqual(writes,[['create',row.id],['update',row.id,1]]);
});

test('discard after import never inserts or changes a lesson',async()=>{
 for(const revision of [0,4]){
  const {row,repo,storage,controller,writes}=fixture(revision);
  controller.importLesson(lesson('Cancel'));
  const restored=new DraftController(revision?row:recoverNewImport(repo,row.id,row.teacher_id,storage),repo,storage);
  assert.ok(restored.awaitingImportSave);
  await restored.discardUnsaved();
  assert.ok(!restored.dirty&&!restored.awaitingImportSave);
  assert.equal(storage.getItem(restored.recoveryKey),null);
  if(revision)assert.deepEqual(restored.snapshot().body,row.body);
  assert.deepEqual(writes,[]);
 }
});

test('failed first insert remains retryable, and a lost success response does not duplicate it',async()=>{
 const {controller,repo,writes,row}=fixture();
 const create=repo.createDraft;
 repo.createDraft=async()=>{throw Error('Offline');};
 assert.equal(await controller.flush(),false);
 assert.ok(controller.dirty&&controller.awaitingImportSave&&!controller.snapshot().conflict);
 repo.createDraft=async(...args)=>{await create(...args);throw Error('Lost response');};
 assert.ok(await controller.flush());
 assert.deepEqual(writes,[['create',row.id]]);
 assert.ok(!controller.dirty&&!controller.isNew);
});

test('concurrent changes are never acknowledged as this import or overwritten',async()=>{
 for(const revision of [0,4]){
  const {controller,repo,row,writes}=fixture(revision);
  controller.importLesson(lesson('Unsaved'));
  const other=lesson('Other tab');
  if(revision)await repo.savePlan(row.id,other,revision);
  else await repo.createDraft(other.title,row.section_id,other,row.id);
  assert.equal(await controller.flush(),false);
  assert.ok(controller.snapshot().conflict&&controller.awaitingImportSave&&controller.dirty);
  assert.equal(controller.snapshot().body.title,'Unsaved');
  assert.equal((await repo.loadMaterial(row.id)).body.title,'Other tab');
  assert.equal(writes.length,1);
 }
});

test('cover metadata survives lesson exchange, without exporting a private attachment or changing exercises',async()=>{
 const source=JSON.parse(raw);
 delete source.plan.lessonCover;
 const old=importedPlan(parseExchange(JSON.stringify(source)).plan);
 assert.ok(!('lessonCover' in old));
 const image={id:'morning',name:'morning.webp',alt:'Morning sky'};
 source.plan.lessonCover={intro:'  Good morning! ',goals:['Talk about your day.'],image};
 const next=importedPlan(parseExchange(JSON.stringify(source)).plan);
 assert.equal(next.lessonCover.intro,'Good morning!');
 assert.equal(next.blocks.length,old.blocks.length);
 assert.equal(next.stages.length,old.stages.length);
 assert.equal(next.duration,old.duration);
 next.lessonCoverAsset={id:image.id,name:image.name,caption:'',storagePath:'owner/private.webp'};
 const json=JSON.stringify(portableExchange({kind:'lesson',plan:next}));
 assert.ok(!json.includes('private.webp'));
 assert.ok(next.lessonCoverAsset);
 const copy=importedPlan(parseExchange(json).plan);
 assert.deepEqual(copy.lessonCover,next.lessonCover);
 assert.ok(!('lessonCoverAsset' in copy));
 const {controller}=fixture(4);
 controller.importLesson(next);
 await controller.flush();
 assert.deepEqual(controller.savedBody.lessonCoverAsset,next.lessonCoverAsset);
 controller.importLesson(copy);
 await controller.flush();
 assert.deepEqual(controller.savedBody.lessonCover,next.lessonCover);
 assert.ok(!('lessonCoverAsset' in controller.savedBody));
 controller.importLesson(old);
 await controller.flush();
 assert.ok(!('lessonCover' in controller.savedBody));
 controller.dispose();
});

test('rejects invalid or misplaced covers and private image references',()=>{
 const source=JSON.parse(raw);
 const image={id:'sky',name:'sky.png',alt:'Sky'};
 const request=source.plan.blocks.flatMap(b=>b.mediaRequests||[])[0];
 assert.ok(request);
 for(const lessonCover of [null,{},[],{teacherNote:'private'},{intro:' '},{intro:'x'.repeat(301)},
  {goals:[]},{goals:['a','b','c','d','e']},{goals:['x'.repeat(121)]},{goals:[false]},
  {image:{...image,storagePath:'private'}},{image:{...image,name:'../sky.png'}},
  {image:{...image,name:'data:image/png;base64,abc'}},{image:{...image,id:request.id}},
  {image:{...image,name:'https://example.test/sky.png'}},{image:{...image,alt:''}}]){
  source.plan.lessonCover=lessonCover;
  assert.throws(()=>parseExchange(JSON.stringify(source)),/lessonCover/);
 }
 delete source.plan.lessonCover;
 source.plan.lessonCoverAsset={storagePath:'owner/private.webp'};
 assert.throws(()=>parseExchange(JSON.stringify(source)),/lessonCoverAsset/);
 delete source.plan.lessonCoverAsset;
 source.plan.stages[0].lessonCover={intro:'Wrong location'};
 assert.throws(()=>parseExchange(JSON.stringify(source)),/lessonCover/);
 const block={...source.plan.blocks[0],lessonCover:{intro:'Oops'}};
 assert.throws(()=>parseExchange(JSON.stringify({version:1,format:source.format,kind:'exercises',blocks:[block]})),/lessonCover/);
});

test('cover design survives import and export, dropping only stale title accents on rename',()=>{
 const source=JSON.parse(raw);
 const design={phrases:['Shall we…?', 'How about…?'],goals:['Suggest a plan','Agree on a time','Meet up'],goalIcons:['chat','auto','none'],highlight:'Shine'};
 source.plan.title='Rain or Shine?';
 source.plan.lessonCover=design;
 const plan=importedPlan(parseExchange(JSON.stringify(source)).plan);
 const exported=()=>parseExchange(JSON.stringify(portableExchange({kind:'lesson',plan}))).plan.lessonCover;
 assert.deepEqual(exported(),design);
 plan.title='A rainy day';
 const {highlight,...rest}=design;
 assert.deepEqual(exported(),rest);
 assert.equal(plan.lessonCover.highlight,highlight);
 plan.lessonCover={highlight};
 assert.equal(exported(),undefined);
 for(const invalid of [{phrases:[]},{phrases:[' ']},{phrases:['x'.repeat(61)]},{phrases:['1','2','3','4']},
  {highlight:'shine'},{goalIcons:['auto']},{goals:['one'],goalIcons:['chat','star']},{goals:['one'],goalIcons:['untrusted']} ]){
  source.plan.lessonCover=invalid;
  assert.throws(()=>parseExchange(JSON.stringify(source)),/lessonCover/);
 }
});

test('cover width survives exchange and rejects invalid settings',()=>{
 const source=JSON.parse(raw);
 const image={id:'art',name:'art.png',width:42};
 source.plan.lessonCover={image};
 const parse=()=>parseExchange(JSON.stringify(source));
 const plan=importedPlan(parse().plan);
 assert.deepEqual(portableExchange({kind:'lesson',plan}).plan.lessonCover.image,image);
 for(const width of [19,46,30.5,'40',null]){
  image.width=width;
  assert.throws(parse,/image.width/);
 }
});
