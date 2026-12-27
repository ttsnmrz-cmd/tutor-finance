import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/builder/'+p,import.meta.url),'utf8');
test('drag-zone label includes stable number and answer in authoring branch only',()=>{
 const source=read('ImageLabelingExercise.tsx');
 assert.match(source,/mb-image-zone-author-label[^\n]*zones\.findIndex[^\n]*z\.answer/);
 assert.equal(source.match(/mb-image-zone-author-label/g)?.length,1);
});
test('cover dialog ignores file-input cancel and accepts pasted images without consuming text',()=>{
 const source=read('LessonCover.tsx');
 assert.match(source,/onCancel=\{e=>\{if\(e\.target!==e\.currentTarget\)return/);
 assert.match(source,/onPaste=\{e=>\{const file=.*image\//);
 assert.match(source,/alt=image\.alt\?\.trim\(\)/);
 assert.match(source,/alt\?\{alt\}:\{\}/);
 assert.doesNotMatch(source,/maxLength=\{160\} required/);
 assert.match(source,/pp-cover-editor-fields[\s\S]*pp-cover-editor-preview/);
});

import {parseExchange} from '../src/exchange/model.ts';
test('Exchange v1 accepts cover image without alt; preserves explicit alt and rejects unexpected fields',()=>{
 const fixture=JSON.parse(readFileSync(new URL('../../docs/profiprofit-exchange-v1.fixture.json',import.meta.url),'utf8'));
 fixture.plan.lessonCover={image:{id:'unique-cover-for-regression',name:'cover.webp'}};
 assert.deepEqual(parseExchange(JSON.stringify(fixture)).plan.lessonCover.image,fixture.plan.lessonCover.image);
 fixture.plan.lessonCover.image.alt='A cinema poster';
 assert.deepEqual(parseExchange(JSON.stringify(fixture)).plan.lessonCover.image,fixture.plan.lessonCover.image);
 fixture.plan.lessonCover.image.private='not allowed';
 assert.throws(()=>parseExchange(JSON.stringify(fixture)),/only id, name and alt/);
});

test('picture type explanations use compact tooltip rows, not multiline copy',()=>{
 const source=read('BuilderDropdown.tsx');
 assert.match(source,/title=\{o\.description\} aria-description=\{o\.description\}/);
 assert.doesNotMatch(source,/mb-picker-option-copy|<small>\{o\.description\}/);
});
test('cover editor overrides embedded legacy dialog defaults while keeping a narrow layout',()=>{
 const css=read('lesson-cover.css');
 assert.match(css,/dialog\.mb-dialog\.pp-cover-dialog\[open\]\{width:min\(1120px,calc\(100vw - 32px\)\)!important/);
 assert.match(css,/dialog\.mb-dialog\.pp-cover-dialog>form\{display:flex!important/);
 assert.match(css,/@media\(max-width:820px\)/);
});
