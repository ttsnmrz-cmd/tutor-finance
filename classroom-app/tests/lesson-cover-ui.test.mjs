import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../src/builder/'+path, import.meta.url), 'utf8');
test('Lesson cover does not display CEFR or lesson duration', () => {
 const slide = read('LessonCover.tsx').split('export function CoverButton')[0];
 assert.doesNotMatch(slide, /plan\.(cefr|duration)|cover\.minutes/);
 assert.match(slide, /<h2>\{plan\.title\}<\/h2>/);
 assert.match(slide, /cover\?\.intro/);
 assert.match(slide, /<img alt=\{cover\.image\.alt\?\?''\}/);
 assert.match(slide, /cover\.goals\.map/);
});
test('Cover stays outside the sortable lesson structure', () => {
 const structure = read('MaterialStructure.tsx');
 const row = structure.indexOf('pp-cover-structure-row');
 assert.ok(row >= 0 && row < structure.indexOf('className="mb-structure-list"', row));
 assert.match(structure, /<CoverButton[^>]*structureRow\/>/);
});
test('live and preview cover share the ordinary previous and next arrows',()=>{
 const source=read('ExercisePreview.tsx'), css=read('lesson-cover.css');
 assert.doesNotMatch(source,/className="pp-cover-button"|showCover&&!builderPreview|builderPreview&&showCover/);
 assert.equal((source.match(/if\(showCover\)\{setShowCover\(false\);goIndex\(0\);return;\}/g)||[]).length,2);
 assert.ok(source.includes("showCover?0:safeIndex+1"));
 assert.equal(source.split("label={progressLabel}").length-1,2);
 assert.match(css,/#activity\[data-cover-open\]>\.mb-student-body\{display:none!important\}/);
});
test('cover editor uses the lesson layout and compact expanding inputs',()=>{
 const source=read('LessonCover.tsx'), css=read('lesson-cover.css');
 assert.match(source,/className="pp-cover-page">\s*<CoverSlide/);
 assert.match(source,/rows=\{1\}/);
 assert.match(css,/field-sizing:content/);
 assert.match(css,/resize:none!important;overflow:hidden!important/);
 assert.match(css,/ol:has\(>li:nth-child\(4\)\).*repeat\(2,minmax/);
 assert.doesNotMatch(css,/\.pp-cover-editor-preview \.pp-cover-hero/);
});
test('slide fills the page without clipping overflow and has both artwork variants',()=>{
 const css=read('lesson-cover.css');
 assert.match(css,/\.pp-cover-page>\.pp-cover\{\s*flex:1 0 auto/);
 assert.match(css,/\.pp-cover-page\{[^}]*overflow:auto/);
 for(const variant of ['day','night']){
  const name='cover-'+variant+'.webp';
  assert.ok(css.includes(name));
  assert.equal(readFileSync(new URL('../src/builder/'+name,import.meta.url)).toString('ascii',8,12),'WEBP');
 }
});
test('goals and speech bubbles use white in light mode and theme cards in dark mode',()=>{
 const css=read('lesson-cover.css');
 const surfaces='.pp-cover :is(.pp-cover-goals li,.pp-bubbles>span)';
 assert.ok(css.includes(surfaces+'{background-color:#fff}'));
 assert.ok(css.includes('[data-theme="dark"] '+surfaces+'{background-color:var(--card)}'));
 assert.match(css,/\.pp-bubbles>span::after\{[^}]*background:inherit/);
});

test('cover artwork fits available height and phrases tilt only on wide covers',()=>{
 const css=read('lesson-cover.css');
 assert.match(read('LessonCover.tsx'),/<picture><img [^>]+\/><\/picture>/);
 assert.match(css,/\.pp-cover-hero>div\{align-self:flex-start/);
 assert.match(css,/picture>img\{[^}]*max-width:100%;max-height:100%/);
 assert.match(css,/@container \(min-width:680px\)\{[^@]*rotate\(5deg\)[^@]*rotate\(-5deg\)/);
});

test('cover rounds the rendered image and preserves existing alt without an editor field',()=>{
 const css=read('lesson-cover.css'),slide=read('LessonCover.tsx');
 assert.doesNotMatch(slide,/t\('cover.alt'\)/);
 assert.match(slide,/alt=\{cover.image.alt/);
 assert.match(css,/\.pp-cover-hero img\{[^}]*border-radius:var\(--pp-panel-radius,12px\)/);
 assert.doesNotMatch(css,/picture>img\{[^}]*[;{](width|height):100%/);
});

test('tablet cover phrases use compact type and gentler angles within the slide',()=>{
 const css=read('lesson-cover.css');
 assert.match(css,/@container \(min-width:521px\) and \(max-width:1100px\)\{[^@]*font-size:clamp\(14px,1.5cqw,16px\)/);
 assert.match(css,/@container \(min-width:680px\) and \(max-width:1100px\)\{[^@]*rotate\(1.5deg\)[^@]*rotate\(-1.5deg\)/);
});

test('narrow cover keeps phrase bubbles sized to text in tall slides',()=>{
 const css=read('lesson-cover.css');
 assert.match(css,/@container \(max-width:580px\)\s*\{\s*\.pp-cover-page \.pp-bubbles\{[^}]*align-items:center;align-content:center/);
});
