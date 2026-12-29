import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {acceptsRequestedMedia,mediaRequestAccept,appendExercises,blockWarnings,importedPlan,parseExchange,reconcileMediaRequests,repairLinkedMediaRequests} from '../src/exchange/model.ts';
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


test('imports headings, nested lists and safe links using the existing editor dialect',()=>{
 const {plan}=parseExchange(raw);
 const base=plan.blocks[0];delete base.editorFormatting;
 base.content='# Heading 1\n## Heading 2\n### Heading 3\n\n- First bullet\n- **Second bullet**\n  - Nested bullet\n\n1. First step\n2. Second step\n\n[Example link](https://example.com)\n\n||First hidden line\nSecond hidden line||';
 const result=importedPlan(plan).blocks[0],html=result.editorFormatting.content.html;
 assert.ok(html.includes('<h1>Heading 1</h1>')&&html.includes('<h2>Heading 2</h2>')&&html.includes('<h3>Heading 3</h3>'));
 assert.ok(html.includes('<ul><li>First bullet</li><li><strong>Second bullet</strong><ul><li>Nested bullet</li></ul></li></ul>'));
 assert.ok(html.includes('<ol><li>First step</li><li>Second step</li></ol>'));
 assert.ok(html.includes('<a href="https://example.com">Example link</a>'));
 assert.ok(html.includes('<span data-spoiler="true">First hidden line<br>Second hidden line</span>'));
 assert.equal(result.editorFormatting.content.plain,result.content);
});

test('imports a Markdown table with inline formatting, spoilers, alignment and escaped pipes',()=>{
 const {plan}=parseExchange(raw);
 const base=plan.blocks[0];delete base.editorFormatting;
 base.content='**Read the table.**\n\n| Sound | Example | Hint |\n| --- | :---: | ---: |\n| [ʌ] | **company** | ||customer|| |\n| [ɑː] | *answer* | ==silent w== |\n| /ɪ/ | x\\|y | <script> |';
 const result=importedPlan(plan).blocks[0],html=result.editorFormatting.content.html;
 assert.ok(html.includes('<table data-table-width="85" data-table-borders="visible">'));
 assert.ok(html.includes('<th style="text-align:center">Example</th>'));
 assert.ok(html.includes('<td style="text-align:center"><strong>company</strong></td>'));
 assert.ok(html.includes('<td style="text-align:right"><span data-spoiler="true">customer</span></td>'));
 assert.ok(html.includes('<span style="background-color:#F3DFAB">silent w</span>'));
 assert.ok(html.includes('x|y')&&html.includes('&lt;script&gt;'));
 assert.ok(!html.includes('<script>'));
 const first=importedPlan(plan);
 const second=importedPlan(parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:first})).plan);
 assert.deepEqual(first.blocks[0].editorFormatting,second.blocks[0].editorFormatting);
});

test('preserves malformed tables, unclosed or protected code fences, unsafe links and unsupported images literally',()=>{
 const {plan}=parseExchange(raw);
 const base=plan.blocks[0];delete base.editorFormatting;
 const texts=[
  '| A | B |\n| --- | --- |\n| only one |',
  '~~~js\n# Not a heading\n**literal**',
  '~~~\n____\n~~~',
  '[Unsafe](javascript:alert%281%29)',
  '![Image](https://example.com/image.png)',
  '[Gap](https://example.com/____)'
 ];
 const results=appendExercises(plan,plan.stages[0].id,texts.map(content=>({...base,content}))).blocks.slice(-texts.length);
 for(let i=0;i<texts.length;i++){
  assert.equal(results[i].content,texts[i]);
  assert.equal(results[i].editorFormatting,undefined);
 }
});

test('keeps gap slots and inline choice markers inside structured content',()=>{
 const {plan}=parseExchange(raw);
 const gap=plan.blocks.find(b=>b.choiceMode==='typed');
 gap.content='## Complete\n\n| Sentence | Hint |\n| --- | --- |\n| I have ____ it. | *Verb* |';
 const inline=plan.blocks.find(b=>b.choiceMode==='inline');
 const old=inline.items[0].inlineChoiceId;
 inline.content='## Choose\n- '+inline.content;
 const copy=importedPlan(plan);
 const g=copy.blocks.find(b=>b.choiceMode==='typed'),c=copy.blocks.find(b=>b.choiceMode==='inline');
 assert.equal((g.content.match(/_{2,}/g)||[]).length,1);
 assert.equal((g.editorFormatting.content.html.match(/_{2,}/g)||[]).length,1);
 assert.deepEqual(g.items,gap.items);
 assert.notEqual(c.items[0].inlineChoiceId,old);
 assert.ok(c.editorFormatting.content.html.includes('⟦choice:'+c.items[0].inlineChoiceId+'⟧'));
 assert.equal(c.editorFormatting.content.plain,c.content);
});


test('imports formatted Instructions and private Teacher Notes independently of exercise text',()=>{
 const {plan}=parseExchange(raw),block=plan.blocks[0];
 block.instructions='**Read first.** ||Hint||';
 block.teacherNote='**PRIVATE**';
 const original=structuredClone(block);
 const copy=importedPlan(plan),result=copy.blocks[0];
 assert.equal(result.instructions,'Read first. Hint');
 assert.equal(result.editorFormatting.instructions.plain,result.instructions);
 assert.equal(result.editorFormatting.instructions.html,'<strong>Read first.</strong> <span data-spoiler="true">Hint</span>');
 assert.equal(result.content,original.content);
 assert.deepEqual(result.editorFormatting.content,original.editorFormatting.content);
 assert.equal(result.teacherNote,'PRIVATE');
 assert.equal(result.editorFormatting.teacherNote.plain,'PRIVATE');
 assert.equal(result.editorFormatting.teacherNote.html,'<strong>PRIVATE</strong>');
 const repeated=importedPlan(parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:copy})).plan);
 assert.deepEqual(repeated.blocks[0].editorFormatting,result.editorFormatting);
});

test('preserves explicit Teacher Notes HTML and keeps legacy plain notes unchanged',()=>{
 const {plan}=parseExchange(raw),base=plan.blocks[0],stage=plan.stages[0];
 const explicit={...base,teacherNote:'**literal**',editorFormatting:{...base.editorFormatting,teacherNote:{plain:'**literal**',html:'<u>**literal**</u>'}}};
 const plain={...base,teacherNote:'A private reminder.'};
 const result=appendExercises(plan,stage.id,[explicit,plain]).blocks.slice(-2);
 assert.deepEqual(result[0].editorFormatting.teacherNote,explicit.editorFormatting.teacherNote);
 assert.equal(result[1].teacherNote,plain.teacherNote);
 assert.equal(result[1].editorFormatting?.teacherNote,undefined);
});


test('formats choice labels without changing canonical answer identity, even with duplicate plain options',()=>{
 const {plan}=parseExchange(raw);
 const mc=plan.blocks.find(b=>builderType(b)==='multiple_choice');
 mc.items=[{prompt:'Choose the **correct** answers.',options:['**Same**','*Wrong*','__Same__'],choiceAnswerIndices:[0,2]}];
 const tf=plan.blocks.find(b=>builderType(b)==='true_false');
 tf.items=[{prompt:'It is **true**.',expected:'True',options:['True','False']}];
 const result=importedPlan(plan);
 const q=result.blocks.find(b=>builderType(b)==='multiple_choice').items[0];
 assert.equal(q.prompt,'Choose the correct answers.');
 assert.deepEqual(q.options,['Same','Wrong','Same']);
 assert.deepEqual(q.choiceAnswerIndices,[0,2]);
 assert.equal(q.editorFormatting.prompt.html,'Choose the <strong>correct</strong> answers.');
 assert.equal(q.editorFormatting['option:0'].html,'<strong>Same</strong>');
 assert.equal(q.editorFormatting['option:2'].html,'<u>Same</u>');
 const statement=result.blocks.find(b=>builderType(b)==='true_false').items[0];
 assert.equal(statement.prompt,'It is true.');
 assert.equal(statement.expected,'True');
 assert.equal(statement.editorFormatting.prompt.html,'It is <strong>true</strong>.');
 const round=importedPlan(parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:result})).plan);
 assert.deepEqual(round.blocks.find(b=>builderType(b)==='multiple_choice').items,[q]);
});

test('resolves old text-based choice keys before removing Markdown and never invents missing keys',()=>{
 const {plan}=parseExchange(raw);
 const mc=plan.blocks.find(b=>builderType(b)==='multiple_choice');
 mc.items=[
  {prompt:'Choose',options:['*First*','**Second**'],expected:'**Second**'},
  {prompt:'Unknown',options:['**First**','Second'],expected:'First'},
  {prompt:'Explicit',options:['**First**','Second'],choiceAnswerIndex:0,editorFormatting:{'option:0':{plain:'**First**',html:'<u>**First**</u>'}}},
  {prompt:'Literal',options:['||hidden||','[Link](https://example.com)'],choiceAnswerIndex:0}
 ];
 const items=importedPlan(plan).blocks.find(b=>builderType(b)==='multiple_choice').items;
 assert.equal(items[0].choiceAnswerIndex,1);
 assert.equal(items[0].expected,'Second');
 assert.deepEqual(items[1].choiceAnswerIndices,[]);
 assert.equal(items[2].options[0],'**First**');
 assert.deepEqual(items[2].editorFormatting,mc.items[2].editorFormatting);
 assert.deepEqual(items[3],mc.items[3]);
});


test('Matching and Ordering import keeps display formatting separate from other answer keys',()=>{
 const {plan}=parseExchange(raw),stage=plan.stages[0],base=plan.blocks[0];
 const matching={...base,type:'matching',choiceMode:undefined,items:[
  {prompt:'**airport**',expected:'*аэропорт*'},
  {prompt:'literal',expected:'**literal**',editorFormatting:{expected:{plain:'**literal**',html:'<u>**literal**</u>'}}}
 ]};
 const ordering={...base,type:'ranking',choiceMode:undefined,items:[{prompt:'**First**'},{prompt:'*Second*'},{prompt:'__Third__'}]};
 const free={...ordering,freeOrdering:true};
 const result=appendExercises(plan,stage.id,[matching,ordering,free]).blocks.slice(-3);
 assert.equal(result[0].items[0].prompt,'airport');
 assert.equal(result[0].items[0].expected,'аэропорт');
 assert.deepEqual(result[0].items[0].editorFormatting,{prompt:{plain:'airport',html:'<strong>airport</strong>'},expected:{plain:'аэропорт',html:'<em>аэропорт</em>'}});
 assert.deepEqual(result[0].items[1],matching.items[1]);
 assert.deepEqual(result[1].items.map(i=>i.prompt),['First','Second','Third']);
 assert.equal(result[1].items[2].editorFormatting.prompt.html,'<u>Third</u>');
 assert.equal(result[2].freeOrdering,true);
 const repeated=appendExercises(plan,stage.id,JSON.parse(JSON.stringify(result))).blocks.slice(-3);
 assert.deepEqual(repeated.map(b=>b.items),result.map(b=>b.items));
});


test('Inline Choice and columns retain rich labels with canonical remapped identifiers',()=>{
 const {plan}=parseExchange(raw),stage=plan.stages[0],base=plan.blocks[0];
 const inline={...base,type:'text',choiceMode:'inline',content:'We ⟦choice:a1⟧ home.',items:[{inlineChoiceId:'a1',prompt:'went',options:['*go*','**went**'],expected:'**went**'}]};
 const columns={...base,type:'text',choiceMode:'columns',columns:[{id:'a',title:'**Nouns**'},{id:'b',title:'*Verbs*'}],items:[{columnWordId:'w1',prompt:'__book__',expected:'a'},{columnWordId:'w2',prompt:'**read**',expected:'b'}]};
 const result=appendExercises(plan,stage.id,[inline,columns,{...columns,choiceMode:'free_columns'}]).blocks.slice(-3);
 const [choice,graded,free]=result;
 assert.equal(choice.content,'We ⟦choice:'+choice.items[0].inlineChoiceId+'⟧ home.');
 assert.notEqual(choice.items[0].inlineChoiceId,'a1');
 assert.deepEqual(choice.items[0].options,['go','went']);
 assert.equal(choice.items[0].choiceAnswerIndex,1);
 assert.equal(choice.items[0].expected,'went');
 assert.equal(choice.items[0].editorFormatting['option:1'].html,'<strong>went</strong>');
 for(const sorted of [graded,free]){
  assert.equal(sorted.columns[0].title,'Nouns');
  assert.equal(sorted.columns[0].editorFormatting.title.html,'<strong>Nouns</strong>');
  assert.equal(sorted.items[0].editorFormatting.prompt.html,'<u>book</u>');
  assert.equal(sorted.items[0].expected,sorted.columns[0].id);
  assert.notEqual(sorted.items[0].columnWordId,'w1');
 }
 const round=appendExercises(plan,stage.id,JSON.parse(JSON.stringify(result))).blocks.slice(-3);
 assert.deepEqual(round[0].items[0].editorFormatting,choice.items[0].editorFormatting);
 assert.deepEqual(round[1].columns[0].editorFormatting,graded.columns[0].editorFormatting);
 assert.equal(round[1].items[0].expected,round[1].columns[0].id);
});


test('Build a Word hints normalize independently of spelling keys; sentence tile formatting follows remapped tile IDs',()=>{
 const {plan}=parseExchange(raw),stage=plan.stages[0],base=plan.blocks[0];
 const letters={...base,type:'ranking',choiceMode:'letters',items:[{letterWordId:'word',expected:'cooperate',prompt:'**Work together**'}]};
 const sentence={...base,type:'ranking',choiceMode:'sentence',items:[{sentenceId:'s1',prompt:'I work together',expected:'I work together',options:['I','work together'],sentenceTiles:[{id:'t1',parts:['I']},{id:'t2',parts:['work','together'],editorFormatting:{text:{plain:'work together',html:'<strong>work together</strong>'}}}]}]};
 const [word,sent]=appendExercises(plan,stage.id,[letters,sentence]).blocks.slice(-2);
 assert.equal(word.items[0].prompt,'Work together');
 assert.equal(word.items[0].expected,'cooperate');
 assert.equal(word.items[0].editorFormatting.prompt.html,'<strong>Work together</strong>');
 assert.notEqual(word.items[0].letterWordId,'word');
 const item=sent.items[0];
 assert.equal(item.expected,sentence.items[0].expected);
 assert.deepEqual(item.options,sentence.items[0].options);
 assert.deepEqual(item.sentenceTiles[1].parts,['work','together']);
 assert.notEqual(item.sentenceTiles[1].id,'t2');
 assert.deepEqual(item.sentenceTiles[1].editorFormatting,sentence.items[0].sentenceTiles[1].editorFormatting);
 const repeat=appendExercises(plan,stage.id,JSON.parse(JSON.stringify([word,sent]))).blocks.slice(-2);
 assert.deepEqual(repeat[0].items[0].editorFormatting,word.items[0].editorFormatting);
 assert.deepEqual(repeat[1].items[0].sentenceTiles[1].editorFormatting,item.sentenceTiles[1].editorFormatting);
});


test('gap formatting preserves plain keys, placeholders, field sizes and bank display entries',()=>{
 const {plan}=parseExchange(raw),stage=plan.stages[0],{editorFormatting:readingFormat,...base}=plan.blocks[0];
 // The reading fixture has explicit HTML; these new gaps intentionally start with Markdown only.
 const gap={...base,type:'gaps',choiceMode:undefined,content:'**Yesterday**, we ____ and ____.',items:[{prompt:'went',expected:'went',editorFormatting:{bank:{plain:'went',html:'<strong>went</strong>'}}},{prompt:'stayed',expected:'stayed'}]};
 const typed={...base,type:'gaps',choiceMode:'typed',content:'*Type* ____ and ____.',items:[{prompt:'',expected:'a*b',gapSize:'short'},{prompt:'',expected:'x_y',gapSize:'long'}]};
 const result=appendExercises(plan,stage.id,[gap,typed]).blocks.slice(-2);
 assert.equal(result[0].content,'Yesterday, we ____ and ____.');
 assert.equal(result[0].editorFormatting.content.html,'<strong>Yesterday</strong>, we ____ and ____.');
 assert.deepEqual(result[0].items,gap.items);
 assert.equal(result[1].content,'Type ____ and ____.');
 assert.deepEqual(result[1].items,typed.items);
 const round=appendExercises(plan,stage.id,JSON.parse(JSON.stringify(result))).blocks.slice(-2);
 assert.deepEqual(round.map(b=>b.items),result.map(b=>b.items));
 assert.deepEqual(round.map(b=>b.editorFormatting),result.map(b=>b.editorFormatting));
});


test('image label display formatting survives Exchange without changing zone geometry or alternate keys',()=>{
 const {plan}=parseExchange(raw),stage=plan.stages[0],{editorFormatting:readingFormat,...base}=plan.blocks[0];
 const zone={id:'z1',answer:'gate',x:10,y:12,w:20,h:8,shape:'rectangle',editorFormatting:{bank:{plain:'gate',html:'<strong>gate</strong>'}}};
 const label={...base,type:'text',choiceMode:'image_labeling',content:'**Label** the picture.',items:[],labelZones:[zone],labelDistractors:['desk'],editorFormatting:{'distractor:0':{plain:'desk',html:'<em>desk</em>'}}};
 const gap={...label,choiceMode:'image_gap',imageGapMode:'drag',labelZones:[{...zone,answer:'gate|boarding gate'}]};
 const typed={...gap,imageGapMode:'type'};
 const blocks=appendExercises(plan,stage.id,[label,gap,typed]).blocks.slice(-3);
 for(let i=0;i<blocks.length;i++){
  const source=[label,gap,typed][i],actual=blocks[i];
  assert.notEqual(actual.labelZones[0].id,'z1');
  assert.deepEqual({...actual.labelZones[0],id:'z1'},source.labelZones[0]);
  assert.deepEqual(actual.labelDistractors,source.labelDistractors);
  assert.deepEqual(actual.editorFormatting['distractor:0'],source.editorFormatting['distractor:0']);
  assert.equal(actual.editorFormatting.content.html,'<strong>Label</strong> the picture.');
 }
 const envelope={format:'profiprofit-exchange',version:1,kind:'exercises',blocks};
 const parsed=parseExchange(JSON.stringify(envelope));
 const repeated=appendExercises(plan,stage.id,parsed.blocks).blocks.slice(-3);
 for(let i=0;i<blocks.length;i++){
  assert.deepEqual({...repeated[i].labelZones[0],id:blocks[i].labelZones[0].id},blocks[i].labelZones[0]);
  assert.deepEqual(repeated[i].editorFormatting,blocks[i].editorFormatting);
 }
 const invalid=structuredClone(envelope);invalid.blocks[0].labelZones[0].editorFormatting.bank.html=7;
 assert.throws(()=>parseExchange(JSON.stringify(invalid)),/editorFormatting/);
});

test('semantic Markdown extensions preserve literal code and round-trip rich formatting',()=>{
 const {plan}=parseExchange(raw),stage=plan.stages[0],{editorFormatting:readingFormat,...base}=plan.blocks[0];
 const content='> **Remember** this.\n> Next line.\n\n---\n\nUse '+String.fromCharCode(96)+'a*b'+String.fromCharCode(96)+'.\n\n~~~js\n# Not a heading\n**literal** <tag>\n~~~\n\n- [x] Read\n- [ ] Discuss';
 const block=appendExercises(plan,stage.id,[{...base,content}]).blocks.at(-1);
 const html=block.editorFormatting.content.html;
 assert.ok(html.includes('<blockquote><strong>Remember</strong> this.<br>Next line.</blockquote>'));
 assert.ok(html.includes('<hr>'));
 assert.ok(html.includes('<code>a*b</code>'));
 assert.ok(html.includes('<pre><code># Not a heading\n**literal** &lt;tag&gt;</code></pre>'));
 assert.ok(html.includes('<ul><li>☑ Read</li><li>☐ Discuss</li></ul>'));
 const round=appendExercises(plan,stage.id,JSON.parse(JSON.stringify([block]))).blocks.at(-1);
 assert.equal(round.content,block.content);
 assert.deepEqual(round.editorFormatting,block.editorFormatting);
});
test('imports standalone rectangular TSV with formatted cells, but not mixed or irregular rows',()=>{
 const {plan}=parseExchange(raw),stage=plan.stages[0],{editorFormatting:readingFormat,...base}=plan.blocks[0];
 const content='Word\tMeaning\n**gate**\t||exit||';
 const block=appendExercises(plan,stage.id,[{...base,content}]).blocks.at(-1);
 assert.equal(block.content,'Word\nMeaning\ngate\nexit');
 assert.ok(block.editorFormatting.content.html.includes('<td><strong>gate</strong></td><td><span data-spoiler="true">exit</span></td>'));
 const bad=['One\tTwo\nThree\tFour\tFive','Intro\nOne\tTwo\nThree\tFour'];
 for(const text of bad){
  const literal=appendExercises(plan,stage.id,[{...base,content:text}]).blocks.at(-1);
  assert.equal(literal.content,text);assert.equal(literal.editorFormatting,undefined);
 }
});


test('expanded formatting QA file covers all persisted exercise modes and retains the original lesson timing',()=>{
 const source=readFileSync(new URL('../../docs/profiprofit-exchange-v1.formatting-qa.fixture.json',import.meta.url),'utf8');
 const {plan}=parseExchange(source);
 assert.equal(plan.blocks.length,47);
 assert.equal(plan.duration,60);
 assert.deepEqual(plan.blocks.slice(0,27).map(b=>b.id),['instruction-only','markdown','html','md-table','html-table','tsv','matching','gap','typed','inline','mc','tf','order','columns','sentence','letters','free','vocab','gallery','label','imagegap','media','speaking','teacher','notes','end','hw']);
 const baseline=parseExchange(raw).plan;
 assert.deepEqual([...new Set(plan.blocks.map(builderType))].sort(),[...new Set(baseline.blocks.map(builderType))].sort());
 for(const stage of plan.stages)assert.equal(plan.blocks.filter(b=>b.stage===stage.id&&b.scope==='lesson').reduce((n,b)=>n+b.minutes,0),stage.minutes);
 assert.equal(plan.stages.filter(s=>!s.homework).reduce((n,s)=>n+s.minutes,0),plan.duration);
 for(const block of plan.blocks.slice(27))assert.equal(block.minutes,0);
 const packaged=plan.blocks.filter(b=>b.exchangeFiles);
 assert.equal(packaged.length,5);
 for(const block of packaged){
  assert.deepEqual(Object.keys(block.exchangeFiles).sort(),block.mediaRequests.map(r=>r.id).sort());
  for(const file of Object.values(block.exchangeFiles)){
   const bytes=Buffer.from(file.base64,'base64');
   if(file.mime==='image/png')assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
   else if(file.mime==='image/gif')assert.match(bytes.subarray(0,6).toString('ascii'),/^GIF8[79]a$/);
   else assert.fail('Unexpected packaged media type');
  }
 }
 // The UI consumes or skips packaged files before creating the imported plan.
 // Exercise the identical metadata-only path here; upload/re-export is browser-tested separately.
 const metadata=structuredClone(plan);
 metadata.blocks.forEach(b=>delete b.exchangeFiles);
 const imported=importedPlan(metadata);
 const byTitle=id=>imported.blocks.find(b=>b.title===plan.blocks.find(x=>x.id===id).title);
 assert.equal(byTitle('multi-choice').items[0].choiceAnswerIndices.join(','),'0,2');
 assert.equal(byTitle('multi-choice').items[0].options.join(','),'Same,Wrong,Same');
 assert.deepEqual(byTitle('typed-sizes').items.map(i=>i.gapSize),['short','long','multiline']);
 assert.equal(byTitle('packaged-drag').labelZones[0].answer,'rectangle|box');
 assert.equal(byTitle('packaged-label').labelZones[0].x,10);
 assert.equal(byTitle('semantic-md').editorFormatting.content.html.includes('<pre><code>'),true);
 assert.equal(byTitle('tsv').editorFormatting.content.html.includes('<table'),true);
 assert.equal(byTitle('notes').editorFormatting.teacherNote.plain,byTitle('notes').teacherNote);
 assert.equal(byTitle('teacher').hiddenFromStudent,true);
 const serialized=JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:imported});
 assert.deepEqual(parseExchange(serialized).plan,JSON.parse(serialized).plan);
});


test('teaching reference is a coherent 60-minute lesson with all required tags and only an explicit audio request',()=>{
 const source=readFileSync(new URL('../../docs/profiprofit-exchange-v1.teaching.example.json',import.meta.url),'utf8');
 const {plan}=parseExchange(source);
 assert.equal(plan.duration,60);
 assert.deepEqual(plan.stages.map(s=>s.name),['Warm-up / Lead-in','Presentation','Controlled Practice','Freer Practice / Production','Review / Consolidation','Cool-down / Wrap-up','Homework']);
 assert.equal(plan.stages.filter(s=>!s.homework).reduce((n,s)=>n+s.minutes,0),plan.duration);
 for(const stage of plan.stages)assert.equal(plan.blocks.filter(b=>b.stage===stage.id&&b.scope==='lesson').reduce((n,b)=>n+b.minutes,0),stage.minutes);
 for(const tags of [plan.grammar.split('\n'),plan.vocabulary.split('\n'),plan.topicTags]){
  assert.ok(tags.length>=2&&tags.length<=5);
  assert.ok(tags.every(tag=>tag.trim()===tag&&tag.length>0));
 }
 const imported=importedPlan(plan);
 const warnings=imported.blocks.flatMap(block=>blockWarnings(block)).filter(Boolean);
 assert.equal(warnings.length,1);
 assert.match(warnings[0],/Teacher-recorded project update/);
 const match=imported.blocks.find(b=>b.type==='matching');
 assert.equal(match.items[0].prompt,'on track');
 assert.equal(match.items[0].editorFormatting.prompt.html,'<strong>on track</strong>');
 const homework=imported.blocks.find(b=>b.scope==='homework');
 assert.equal(homework.minutes,0);
 assert.ok(homework.editorFormatting.content.html.includes('data-answer-size="multiline"'));
 const wire=JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:imported});
 assert.deepEqual(parseExchange(wire).plan,JSON.parse(wire).plan);
});

test('external Drive/direct audio and YouTube links prefer matching media requests',()=>{
 const base={...parseExchange(raw).plan.blocks.find(b=>b.id==='media'),content:'',mediaLinks:[],externalMedia:[],mediaFiles:[]};
 const audio={id:'a',target:'media',kind:'audio',name:'Track 1',caption:'Listen',source:{textbook:'Book',track:'1'}};
 const video={id:'v',target:'media',kind:'video',name:'Clip'};
 const prev={...base,mediaRequests:[audio,video]};
 const link={id:'drive',url:'https://drive.google.com/file/d/example/view',kind:'audio',caption:''};
 const next=reconcileMediaRequests(prev,{...prev,externalMedia:[link]});
 assert.deepEqual(next.mediaRequests,[video]);
 assert.equal(next.externalMedia[0].caption,'Listen');
 assert.equal(next.externalMedia[0].exchangeRequestId,'a');
 assert.deepEqual(next.externalMedia[0].exchangeSource,audio.source);
 assert.match(blockWarnings(next).join(),/Clip/);
 assert.doesNotMatch(blockWarnings(next).join(),/Track 1/);
 const done=reconcileMediaRequests(next,{...next,mediaLinks:[{id:'yt',videoId:'abcdefghijk',caption:'My caption'}]});
 assert.deepEqual(done.mediaRequests,[]);
 assert.equal(done.mediaLinks[0].caption,'My caption');
 assert.deepEqual(blockWarnings(done),[]);
 assert.deepEqual(prev.mediaRequests,[audio,video]);
 const direct=reconcileMediaRequests(prev,{...prev,externalMedia:[{...link,url:'https://example.invalid/track.mp3'}]});
 assert.deepEqual(direct.mediaRequests,[video]);
});
test('existing stale link is repaired without reupload; ambiguous requests stay visible',()=>{
 const base={...parseExchange(raw).plan.blocks.find(b=>b.id==='media'),content:'',mediaLinks:[],mediaFiles:[]};
 const request={id:'a',target:'media',kind:'audio',name:'Track 1'};
 const link={id:'drive',url:'https://drive.google.com/file/d/example/view',kind:'audio',caption:''};
 const old={...base,mediaRequests:[request],externalMedia:[link]};
 assert.deepEqual(blockWarnings(old),[]);
 assert.equal(old.mediaRequests.length,1);
 const repaired=repairLinkedMediaRequests(old);
 assert.deepEqual(repaired.mediaRequests,[]);
 assert.equal(repaired.externalMedia[0].exchangeRequestId,'a');
 assert.deepEqual(reconcileMediaRequests(old,{...old,title:'Updated'}).mediaRequests,[]);
 const multiple={...old,mediaRequests:[request,{...request,id:'b',name:'Track 2'}]};
 assert.equal(repairLinkedMediaRequests(multiple),multiple);
 const newLink={...link,id:'new'};
 const partial=reconcileMediaRequests({...multiple,externalMedia:[]},{...multiple,externalMedia:[newLink]});
 assert.equal(partial.mediaRequests.length,1);
 assert.equal(repairLinkedMediaRequests(partial),partial);
 assert.equal(reconcileMediaRequests(partial,{...partial,title:'Again'}).mediaRequests.length,1);
 const wrongKind={...old,externalMedia:[{...link,kind:'video'}]};
 assert.deepEqual(blockWarnings(wrongKind),[]);
 assert.deepEqual(reconcileMediaRequests(wrongKind,old).mediaRequests,[]);
});

test('audio replaces requested video in an already saved block and after a new upload',()=>{
 const base={...parseExchange(raw).plan.blocks.find(b=>b.id==='media'),content:'',mediaLinks:[],externalMedia:[],mediaFiles:[]};
 const video={id:'video',target:'media',kind:'video',name:'Five people',caption:'Listen'};
 const audio={id:'file-a',name:'five.mp3',mime:'audio/mpeg',kind:'audio',caption:'Keep my caption',storagePath:'teacher/file-a.mp3'};
 const pending={...base,mediaRequests:[video]};
 assert.match(blockWarnings(pending).join(),/Five people/);
 const saved={...pending,mediaFiles:[audio]};
 assert.deepEqual(blockWarnings(saved),[]);
 const repaired=repairLinkedMediaRequests(saved);
 assert.deepEqual(repaired.mediaFiles[0],{...audio,exchangeRequestId:'video',exchangeSource:undefined});
 assert.deepEqual(repaired.mediaRequests,[]);
 assert.equal(saved.mediaRequests.length,1);
 const next=reconcileMediaRequests(pending,{...saved,mediaRequests:[video,{...video,id:'other',name:'Other clip'}]});
 assert.equal(next.mediaRequests.length,1);
 assert.match(blockWarnings(next).join(),/Other clip/);
 assert.equal(acceptsRequestedMedia(video,'audio/mpeg'),true);
 assert.equal(acceptsRequestedMedia(video,'image/png'),false);
 const image={id:'image',target:'inline',kind:'image',name:'Picture'};
 assert.equal(acceptsRequestedMedia(image,'audio/mpeg'),false);
 assert.equal(mediaRequestAccept(video),'audio/*,video/*');
 assert.equal(mediaRequestAccept(image),'image/*');
 const otherKind={...pending,mediaRequests:[{...video,kind:'audio'}],mediaLinks:[{id:'clip',videoId:'abcdefghijk',caption:''}]};
 assert.deepEqual(blockWarnings(otherKind),[]);
});

 test('planned Game Bingo configuration survives Exchange import and copy',()=>{const {plan}=parseExchange(raw);const base=plan.blocks[0];const game={kind:'bingo',pairs:Array.from({length:9},(_,i)=>['word '+i,'']),size:3,mode:'words',goal:'line',listenOnly:true};const block={...base,type:'text',choiceMode:'game',game,items:[]};const value=parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'exercises',blocks:[block]}));assert.equal(builderType(value.blocks[0]),'game');assert.deepEqual(value.blocks[0].game,game);assert.deepEqual(blockWarnings(value.blocks[0]),[]);assert.deepEqual(appendExercises(plan,plan.stages[0].id,[block]).blocks.at(-1).game,game);assert.throws(()=>parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'exercises',blocks:[{...block,game:{...game,size:2}}]})),/game configuration/);});

 test('full-width typed gaps on separate lines remain in one numbered list',()=>{
 const {plan}=parseExchange(raw);const base=plan.blocks[0];
 for(const size of ['long','multiline']){
 const block={...base,id:'numbered-translation',type:'gaps',choiceMode:'typed',content:'**Translate.**\n1. First sentence.\n____\n2. Second sentence.\n____\n3. Third sentence.\n____',items:['one','two','three'].map(expected=>({prompt:expected,expected,gapSize:size}))};delete block.editorFormatting;
 const result=appendExercises(plan,plan.stages[0].id,[block]).blocks.at(-1),html=result.editorFormatting.content.html;
 assert.ok(html.includes('<ol><li>First sentence. ____</li><li>Second sentence. ____</li><li>Third sentence. ____</li></ol>'),html);
 assert.deepEqual(result.items,block.items);
 }
 });

test('Validate identifies the exercise and rejects invalid role and scope without repair',()=>{
 const block={...JSON.parse(raw).plan.blocks[0],title:'Memory: Mood & Gaming Check-In',role:'practice',scope:'lesson'};
 const file=changes=>JSON.stringify({format:'profiprofit-exchange',version:1,kind:'exercises',blocks:[block,{...block,id:'second',...changes}]});
 assert.throws(()=>parseExchange(file({role:'warm_up'}),'ru'),/Упражнение 2 · Memory: Mood & Gaming Check-In → role: warm_up недопустимо\. Для разминки используй practice\. .*presentation, practice, assessment/);
 assert.throws(()=>parseExchange(file({scope:'class'}),'en'),/Exercise 2 · Memory: Mood & Gaming Check-In → scope: class .*lesson, homework, reserve/);
 assert.throws(()=>parseExchange(file({scope:null,title:''}),'ru'),/Упражнение 2 → scope: null .*lesson, homework, reserve/);
 assert.deepEqual(parseExchange(file({})),JSON.parse(file({})));
});

test('standalone exercises use only the selected destination, including when stage is absent',()=>{
 const plan=JSON.parse(raw).plan;
 const {stage,...block}=plan.blocks[0];
 const blocks=[block,{...block,id:'another',stage:'warm_up',joinPrevious:true}];
 const text=JSON.stringify({format:'profiprofit-exchange',version:1,kind:'exercises',blocks});
 const parsed=parseExchange(text);
 for(const target of plan.stages.slice(0,2)){
  const added=appendExercises(plan,target.id,parsed.blocks).blocks.slice(-2);
  assert.deepEqual(added.map(b=>b.stage),[target.id,target.id]);
  assert.equal(added[1].joinPrevious,true);
 }
 assert.deepEqual(parsed.blocks,blocks);
 assert.throws(()=>parseExchange(text.replace('"role":"'+block.role+'"','"role":"warm_up"')),/role: warm_up/);
});

test('lesson blocks still require a stage in the plan',()=>{
 const lesson=JSON.parse(raw);
 delete lesson.plan.blocks[0].stage;
 assert.throws(()=>parseExchange(JSON.stringify(lesson)),/stage/);
 lesson.plan.blocks[0].stage='missing-section';
 assert.throws(()=>parseExchange(JSON.stringify(lesson)),/unknown section/);
});

test('picture matching preserves multiline prompts and each inline request through import',()=>{
 const text=readFileSync(new URL('../../docs/ai-kit/matching-pictures.example.json',import.meta.url),'utf8');
 const {blocks}=parseExchange(text);
 const {plan}=parseExchange(raw);
 const added=appendExercises(plan,plan.stages[0].id,blocks).blocks.at(-1);
 assert.equal(added.matchingPictures,true);
 assert.equal(builderType(added),'matching');
 assert.equal(added.items.length,3);
 for(const [i,item] of added.items.entries()){
  assert.equal(item.prompt.split('\n').length,2);
  assert.notEqual(added.mediaRequests[i].id,blocks[0].mediaRequests[i].id);
  assert.ok(item.editorFormatting.expected.html.includes(added.mediaRequests[i].id));
 }
 const invalid=JSON.parse(text);
 invalid.blocks[0].mediaRequests.pop();
 assert.throws(()=>parseExchange(JSON.stringify(invalid)),/inline picture/);
});

test('Exchange accepts static SVG media for gallery, labels, gaps and inline markers',()=>{
 const source=JSON.parse(readFileSync(new URL('../../docs/profiprofit-exchange-v1.formatting-qa.fixture.json',import.meta.url),'utf8'));
 const base64=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>').toString('base64');
 for(const block of source.plan.blocks)for(const file of Object.values(block.exchangeFiles||{})){
  if(file.mime.startsWith('image/'))Object.assign(file,{name:'map.svg',mime:'image/svg+xml',base64});
 }
 const {plan}=parseExchange(JSON.stringify(source));
 for(const id of ['inline-media','gallery-vertical','packaged-label','packaged-drag','packaged-type']){
  const files=Object.values(plan.blocks.find(b=>b.id===id).exchangeFiles);
  assert.ok(files.some(file=>file.mime==='image/svg+xml'&&file.base64===base64),id);
 }
});

test('Word Puzzle survives Lesson Exchange, copy and reopen with card keys intact',()=>{
 const raw=readFileSync(new URL('../../docs/ai-kit/word-puzzle.example.json',import.meta.url),'utf8');
 const data=parseExchange(raw);
 const plan=importedPlan(data.plan);
 assert.deepEqual(plan.blocks.map(builderType),['word_puzzle','word_puzzle']);
 assert.deepEqual(plan.blocks.flatMap(block=>blockWarnings(block)),[]);
 assert.deepEqual(plan.blocks[0].items.map(item=>item.expected),['oo','o','a','ie','ai','ie']);
 assert.equal(plan.blocks[1].items[0].expected,'scarf');
 assert.notEqual(plan.blocks[0].puzzle.cards[0],data.plan.blocks[0].puzzle.cards[0]);
 assert.deepEqual(parseExchange(JSON.stringify({...data,plan})).plan,plan);
 const [first]=plan.blocks;
 for(const mutate of [
  b=>b.puzzle.cards.splice(0,1),
  b=>b.items[0].expected='robot',
  b=>b.puzzle.cards[0].mask='robot',
  b=>b.puzzle.cards[0].image='https://example.org/robot.png',
  b=>b.type='text',
  b=>b.puzzle=null,
 ]){
  const block=structuredClone(first);
  mutate(block);
  assert.throws(()=>parseExchange(JSON.stringify({...data,plan:{...plan,blocks:[block]}})));
 }
});

test('inline marker IDs match by name, including formatted text and remapped lesson IDs',()=>{
 const source=JSON.parse(raw);
 const block=source.plan.blocks.find(b=>b.choiceMode==='inline');
 const content='A ⟦choice:recap-1⟧ B ⟦choice:context-choice-1⟧.';
 const items=['context-choice-1','recap-1'].map(inlineChoiceId=>({inlineChoiceId,prompt:'yes',expected:'yes',options:['yes','no'],choiceAnswerIndex:0}));
 Object.assign(block,{title:'Same Situation, Different Meaning',content,items,editorFormatting:{content:{plain:content,html:'<strong>'+content+'</strong>'}}});
 const read=()=>parseExchange(JSON.stringify(source)).plan;
 assert.deepEqual(blockWarnings(read().blocks.find(b=>b.choiceMode==='inline')),[]);
 const copy=importedPlan(read()).blocks.find(b=>b.choiceMode==='inline');
 assert.deepEqual(blockWarnings(copy),[]);
 assert.ok(copy.content.startsWith('A ⟦choice:'+copy.items[1].inlineChoiceId+'⟧'));
 const warning=()=>blockWarnings(read().blocks.find(b=>b.choiceMode==='inline'));
 block.editorFormatting.content.html=content.replace('context-choice-1','unknown');
 assert.match(warning().join(),/Gap 2/);
 delete block.editorFormatting;
 for(const id of ['unknown','recap-1']){
  block.content=content.replace('context-choice-1',id);
  assert.match(warning().join(),/Gap 2/);
 }
 block.content=content;
 items[0].inlineChoiceId='recap-1';
 assert.match(warning().join(),/Gap 2/);
});

test('interrupted Markdown dialogues retain list starts and typed answers after reopening',()=>{
 const {plan}=parseExchange(raw);
 const items=['was','is'].map(expected=>({prompt:expected,expected}));
 const block={...plan.blocks[0],type:'gaps',choiceMode:'typed',content:'5. A: It ____ cold.\nB: Yesterday.\n6. A: It ____ warm.\nB: Today.',items};
 delete block.editorFormatting;
 const saved=appendExercises(plan,plan.stages[0].id,[block]);
 const reopened=parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:saved})).plan;
 for(const lesson of [saved,reopened]){
  const result=lesson.blocks.at(-1),html=result.editorFormatting.content.html;
  assert.deepEqual(html.match(/<ol[^>]*>/g),['<ol start="5">','<ol start="6">']);
  assert.ok(html.includes('<li>A: It ____ cold.<br>B: Yesterday.</li>'),html);
  assert.ok(html.includes('<li>A: It ____ warm.<br>B: Today.</li>'),html);
  assert.equal(html.match(/____/g).length,2);
  assert.deepEqual(result.items,items);
 }
});

test('numbered contrast pairs keep periods and the following discussion list on reimport',()=>{
 const {plan}=parseExchange(raw);
 const block={...plan.blocks[0],type:'text',items:[],content:'3. A. It rained.\nB. It was raining.\n4. A. It stopped.\nB. It has stopped.\n**Discuss**\n1. When?\n2. Why?'};
 delete block.editorFormatting;
 const saved=appendExercises(plan,plan.stages[0].id,[block]);
 const reopened=parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:saved})).plan;
 for(const lesson of [saved,reopened]){
  const html=lesson.blocks.at(-1).editorFormatting.content.html;
  assert.ok(html.includes('<ol start="3"><li>A. It rained.<br>B. It was raining.</li></ol>'),html);
  assert.ok(html.includes('<ol start="4"><li>A. It stopped.<br>B. It has stopped.</li></ol>'),html);
  assert.ok(html.includes('<ol><li>When?</li><li>Why?</li></ol>'),html);
 }
});

test('three lettered options are not grouped as an A/B pair',()=>{
 const {plan}=parseExchange(raw);
 const block={...plan.blocks[0],type:'text',items:[],content:'1. A. Red\nB. Green\nC. Blue'};
 delete block.editorFormatting;
 const result=appendExercises(plan,plan.stages[0].id,[block]).blocks.at(-1);
 assert.equal(result.editorFormatting.content.html,'<ol><li>A. Red</li></ol><br>B. Green<br>C. Blue');
});
