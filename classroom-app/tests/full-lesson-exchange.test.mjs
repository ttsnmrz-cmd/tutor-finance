import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendExercises,blockWarnings,importedPlan,parseExchange} from '../src/exchange/model.ts';
import {builderType} from '../src/builder/choiceData.ts';

const raw=readFileSync(new URL('../../docs/profiprofit-exchange-v1.fixture.json',import.meta.url),'utf8');

test('imports every persisted exercise shape, including both column modes',()=>{
 const {plan}=parseExchange(raw);
 assert.equal(new Set(plan.blocks.map(builderType)).size,19);
 const copy=importedPlan(plan);
 assert.equal(copy.readiness,'draft');
 assert.notEqual(copy.stages[0].id,plan.stages[0].id);
 assert.ok(copy.blocks.every(block=>copy.stages.some(stage=>stage.id===block.stage)));
 assert.ok(copy.blocks.every(block=>copy.objectives.some(objective=>objective.id===block.objectives[0])));
 assert.deepEqual(copy.blocks[0].editorFormatting,plan.blocks[0].editorFormatting);
 assert.deepEqual(copy.blocks[1].items,plan.blocks[1].items);
 const columns=copy.blocks.find(block=>block.id&&builderType(block)==='columns');
 assert.ok(columns.columns.some(column=>column.id===columns.items[0].expected));
 const inline=copy.blocks.find(block=>builderType(block)==='inline_choice');
 assert.ok(inline.content.includes(inline.items[0].inlineChoiceId));
 assert.deepEqual(parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:copy})).plan,copy);
});

test('appends exercises in order without changing existing lesson content',()=>{
 const {plan}=parseExchange(raw);
 const blocks=plan.blocks.slice(0,2);
 const value=parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'exercises',blocks}));
 const section=plan.stages.at(-1);
 const result=appendExercises(plan,section.id,value.blocks);
 assert.deepEqual(result.blocks.slice(0,plan.blocks.length),plan.blocks);
 assert.deepEqual(result.blocks.slice(-2).map(block=>block.title),blocks.map(block=>block.title));
 assert.ok(result.blocks.slice(-2).every(block=>block.stage===section.id&&block.scope==='homework'&&!blocks.some(old=>old.id===block.id)));
});

test('rejects broken JSON, versions, references and unknown exercise types',()=>{
 assert.throws(()=>parseExchange('{'),/Invalid JSON/);
 const source=JSON.parse(raw);
 assert.throws(()=>parseExchange(JSON.stringify({...source,version:2})),/format or version/);
 source.plan.blocks[0].stage='missing';
 assert.throws(()=>parseExchange(JSON.stringify(source)),/unknown section/);
 source.plan.blocks[0].type='unknown';
 assert.throws(()=>parseExchange(JSON.stringify(source)),/unknown exercise type/);
});

test('skipped media keeps the request and geometry; missing keys clear after editing',()=>{
 const {plan}=parseExchange(raw);
 const copy=importedPlan(plan);
 const media=copy.blocks.find(block=>builderType(block)==='image_gap');
 assert.match(blockWarnings(media).join(),/Mock fixture/);
 assert.equal(media.labelZones[0].answer,'breakfast');
 assert.equal(media.labelZones[0].w,20);
 const missing=copy.blocks.find(block=>builderType(block)==='typed_gap');
 delete missing.items[0].expected;
 assert.match(blockWarnings(missing).join(),/Missing answer key/);
 missing.items[0].expected='breakfast';
 assert.deepEqual(blockWarnings(missing),[]);
});

test('rejects duplicate internal identifiers, malformed media and oversized packages',()=>{
 const source=JSON.parse(raw);
 const columns=source.plan.blocks.find(block=>block.choiceMode==='columns');
 columns.columns[1].id=columns.columns[0].id;
 assert.throws(()=>parseExchange(JSON.stringify(source)),/unique/);
 columns.columns[1].id='nouns';
 const img=source.plan.blocks.find(block=>block.choiceMode==='image_gap');
 img.labelZones[0].x=95;
 assert.throws(()=>parseExchange(JSON.stringify(source)),/geometry/);
 img.labelZones[0].x=10;
 img.mediaRequests[0].source={textbook:'Example course',page:4};
 assert.throws(()=>parseExchange(JSON.stringify(source)),/textbook source/);
 assert.throws(()=>parseExchange(' '.repeat(32*1024*1024+1)),/32 MB/);
});

test('enforces gallery and media request limits from the editor',()=>{
 const source=JSON.parse(raw);
 for(const [id,max] of [['gallery',30],['media',20]]){
  const block=source.plan.blocks.find(block=>block.id===id);
  const original=block.mediaRequests[0];
  block.mediaRequests=Array.from({length:max+1},(_,index)=>({...original,id:'request-'+index}));
  assert.throws(()=>parseExchange(JSON.stringify(source)),/too many/);
  block.mediaRequests=[original];
 }
});

test('reports reversible semantic warnings for Inline Choice and sorting',()=>{
 const {plan}=parseExchange(raw);
 const inline=plan.blocks.find(block=>builderType(block)==='inline_choice');
 const original=inline.content;
 inline.content='I have breakfast.';
 assert.match(blockWarnings(inline).join(),/markers/);
 inline.content=original;
 assert.deepEqual(blockWarnings(inline),[]);
 const columns=plan.blocks.find(block=>builderType(block)==='columns');
 columns.items[0].expected='missing';
 assert.match(blockWarnings(columns).join(),/unknown column/);
 columns.items[0].expected=columns.columns[0].id;
 assert.deepEqual(blockWarnings(columns),[]);
});


test('imports inline Markdown as rich content without turning answer keys into markup',()=>{
 const source=JSON.parse(raw);
 const gap=source.plan.blocks.find(block=>block.choiceMode==='typed');
 gap.content='**Complete.** I have ____ it. __Hint__';
 const key=gap.items[0].expected;
 const copy=importedPlan(parseExchange(JSON.stringify(source)).plan);
 const result=copy.blocks.find(block=>block.choiceMode==='typed');
 assert.equal(result.content,'Complete. I have ____ it. Hint');
 assert.equal(result.editorFormatting.content.plain,result.content);
 assert.equal(result.editorFormatting.content.html,'<strong>Complete.</strong> I have ____ it. <u>Hint</u>');
 assert.equal(result.items[0].expected,key);
 assert.equal((result.content.match(/_{2,}/g)||[]).length,1);
});

test('inline formatting preserves escaping, combined styles and multiline spoilers',()=>{
 const source=JSON.parse(raw);
 const block=source.plan.blocks[0];
 delete block.editorFormatting;
 block.content='**Bold** | *Italic* | __Underline__ | ~~Strike~~ | ==Highlight== | ||Hidden\nanswer|| | ***Both*** | <script> | \\*literal\\*';
 const imported=importedPlan(parseExchange(JSON.stringify(source)).plan);
 const result=imported.blocks[0];
 assert.equal(result.content,'Bold | Italic | Underline | Strike | Highlight | Hidden\nanswer | Both | <script> | *literal*');
 assert.equal(result.editorFormatting.content.html,'<strong>Bold</strong> | <em>Italic</em> | <u>Underline</u> | <s>Strike</s> | <span style="background-color:#F3DFAB">Highlight</span> | <span data-spoiler="true">Hidden<br>answer</span> | <strong><em>Both</em></strong> | &lt;script&gt; | *literal*');
 const copy=importedPlan(parseExchange(JSON.stringify({...source,plan:imported})).plan);
 assert.deepEqual(copy.blocks[0].editorFormatting,result.editorFormatting);
});

test('Markdown import preserves explicit HTML and untouched literal gaps',()=>{
 const {plan}=parseExchange(raw);
 const base=plan.blocks[0];
 const section=plan.stages[0];
 const explicit={...base,content:'**literal**',editorFormatting:{content:{plain:'**literal**',html:'<u>**literal**</u>'}}};
 const plain={...base,content:'I ____ tea. They __ too.',editorFormatting:undefined};
 const unmatched={...base,content:'An unmatched **marker',editorFormatting:undefined};
 const result=appendExercises(plan,section.id,[explicit,plain,unmatched]).blocks.slice(-3);
 assert.deepEqual(result[0].editorFormatting,explicit.editorFormatting);
 assert.equal(result[1].content,plain.content);
 assert.equal(result[1].editorFormatting,undefined);
 assert.equal(result[2].content,unmatched.content);
 assert.equal(result[2].editorFormatting,undefined);
});

test('formatted inline choice remaps the marker in plain and rich text together',()=>{
 const {plan}=parseExchange(raw);
 const block=plan.blocks.find(block=>block.choiceMode==='inline');
 const old=block.items[0].inlineChoiceId;
 block.content='**Choose:** '+block.content;
 const result=importedPlan(plan).blocks.find(block=>block.choiceMode==='inline');
 const id=result.items[0].inlineChoiceId;
 assert.notEqual(id,old);
 assert.ok(result.content.includes('⟦choice:'+id+'⟧'));
 assert.equal(result.editorFormatting.content.plain,result.content);
 assert.ok(result.editorFormatting.content.html.includes('<strong>Choose:</strong>'));
 assert.ok(result.editorFormatting.content.html.includes('⟦choice:'+id+'⟧'));
 assert.deepEqual(result.items[0].options,block.items[0].options);
 assert.equal(result.items[0].choiceAnswerIndex,block.items[0].choiceAnswerIndex);
});
