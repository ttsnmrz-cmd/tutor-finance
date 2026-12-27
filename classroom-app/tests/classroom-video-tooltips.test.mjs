import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const code=stripTypeScriptTypes(read('../src/ui/classroomTooltips.ts').replace(/^import .*;\n/,'').replace(/export function /g,'function '))+'\nmodule.exports={installClassroomTooltips,classroomTooltipPosition};';
const css=read('../src/ui/classroom-tooltips.css');
function fixture(role,theme,viewportWidth){
 const events=new Map(),windowEvents=new Map(),nodes=[];
 class Element{
  constructor(rect,attributes={}){this.rect=rect;this.attrs=new Map(Object.entries(attributes));this.style={};this.dataset={};this.isConnected=true;this.textContent='';}
  closest(selector){if(this.kind!=='button')return null;if(selector.split(',').includes('.mb-mark-actions'))return this.kind==='button'&&this.isGap&&selector.includes('.mb-preview-gap')?this:null;return this;}
  matches(selector){return selector.split(',').includes(this.isGap?'.mb-preview-gap':this.selector||'.pp149-panel [data-pp-control-tooltip]');}
  getBoundingClientRect(){return this.rect;}
  getAttribute(k){return this.attrs.get(k)??null;}
  setAttribute(k,v){this.attrs.set(k,v);}
  hasAttribute(k){return this.attrs.has(k);}
  removeAttribute(k){this.attrs.delete(k);}
  remove(){this.isConnected=false;const i=nodes.indexOf(this);if(i>=0)nodes.splice(i,1);}
  get offsetWidth(){return Math.min(Number.parseInt(this.style.maxWidth)||220,Math.max(46,this.textContent.length*6+16));}
  get offsetHeight(){return 8+17*Math.ceil((this.textContent.length*6+16)/this.offsetWidth);}
 }
 const document={documentElement:{dataset:{theme}},body:{append(el){nodes.push(el);}},createElement(){return new Element({});},addEventListener(k,v){events.set(k,v);},removeEventListener(k){events.delete(k);}};
 const window={addEventListener(k,v){windowEvents.set(k,v);},removeEventListener(k){windowEvents.delete(k);}};
 const module={exports:{}};
 vm.runInNewContext(code,{exports:module.exports,module,Element,document,window,innerWidth:viewportWidth,innerHeight:600,MutationObserver:class{observe(){}disconnect(){}}});
 const dispose=module.exports.installClassroomTooltips();
 const makeButton=(y,label)=>{const left=viewportWidth-55;let b=new Element({left,right:left+36,top:y,bottom:y+34,height:34},{'aria-label':label});b.kind='button';b.dataset.ppControlTooltip=label;b.dataset.videoRole=role;return b;};
 return {events,nodes,makeButton,dispose,position:module.exports.classroomTooltipPosition};
}
for(const role of ['teacher','student'])for(const theme of ['light','dark']){
 test(`${role} ${theme}: mouse and keyboard video hints centered on left, clear neighboring icon column`,()=>{
  for(const viewportWidth of [375,1440]){
   const f=fixture(role,theme,viewportWidth),button=f.makeButton(170,'Проверить камеру и микрофон'),next=f.makeButton(208,'Настройки');
   const fire=(event,target,relatedTarget=null)=>f.events.get(event)?.({target,relatedTarget});
   const verify=()=>{
    assert.equal(f.nodes.length,1);const tip=f.nodes[0];assert.equal(tip.dataset.side,'left');assert.equal(tip.getAttribute('role'),'tooltip');
    assert.equal(tip.textContent,button.dataset.ppControlTooltip);
    assert.ok(parseFloat(tip.style.left)+tip.offsetWidth<=button.rect.left-8);
    assert.ok(parseFloat(tip.style.left)+tip.offsetWidth<next.rect.left);
    assert.ok(Math.abs(parseFloat(tip.style.top)+tip.offsetHeight/2-(button.rect.top+17))<1);
   };
   fire('pointerover',button);verify();fire('pointerout',button);assert.equal(f.nodes.length,0);
   fire('focusin',button);verify();fire('focusout',button,next);assert.equal(f.nodes.length,0);
   fire('pointerover',button);fire('pointerdown',next);assert.equal(f.nodes.length,0);
   f.dispose();assert.equal(f.events.size,0);
  }
  assert.match(css,/pointer-events:none/);
  assert.match(css,/data-side="left"\]::after[^}]*pointer-events:none|\.pp-classroom-control-tooltip::after\{[^}]*pointer-events:none/);
  assert.match(css,theme==='dark'?/data-theme="dark"[^}]*--pp-tooltip-bg:#ded3f0;--pp-tooltip-ink:#2d203d/:/--pp-tooltip-bg:#51406b;--pp-tooltip-ink:#fff/);
 });
}
test('ordinary Classroom hints are above the control, with below fallback near top edge; Materials rail untouched',()=>{
 const f=fixture('teacher','light',1440),rect={left:600,right:700,top:130,bottom:164,height:34};
 assert.equal(f.position(rect,100,24,1440,600,false).side,'above');
 assert.equal(f.position({...rect,top:8,bottom:42},100,24,1440,600,false).side,'below');
 f.dispose();
 assert.match(read('../src/ui/classroomTooltips.ts'),/const scope=.*\.pp149-panel/);
 assert.doesNotMatch(read('../src/ui/classroomTooltips.ts'),/materials-rail/);
});
test('existing dark brand graphic resolves within staging and production asset directories',()=>{
 const source=read('../../legacy/css/classroom-redesign.css');
 assert.match(source,/data-theme="dark"\] img\[src\*="ProfoProfit_logo"\]\{content:url\("\.\.\/ProfiProfit-logo-dark\.svg"\)/);
 assert.match(read('../../legacy/ProfiProfit-logo-dark.svg'),/#C4BDCF/);
 assert.doesNotMatch(read('../../legacy/ProfiProfit-logo-dark.svg'),/#000000/);
});
test('Classroom check/reset and sorting tokens use shared control corners; panel corners stay separate',()=>{
 const source=read('../src/builder/preview-layout.css');
 assert.match(source,/Classroom exercise actions and sortable answer tiles[\s\S]*?not\(\[data-homework-mode="true"\]\)[\s\S]*?\.mb-columns-preview \.mb-column-token\{\s*border-radius:var\(--pp-control-radius,8px\)!important/);
 assert.match(source,/\.mb-column-target\{padding:8px;border-radius:12px/);
});

test('word-bank answer gaps never open generic tooltips, even via their accessible labels',()=>{
 for(const theme of ['light','dark'])for(const role of ['teacher','student']){
  const f=fixture(role,theme,1440),gap=f.makeButton(170,'Место для ответа 1');gap.isGap=true;delete gap.dataset.ppControlTooltip;
  f.events.get('pointerover')({target:gap});assert.equal(f.nodes.length,0);
  f.events.get('focusin')({target:gap});assert.equal(f.nodes.length,0);
  assert.equal(gap.getAttribute('aria-label'),'Место для ответа 1');
  f.dispose();
 }
});
test('notes transcription label is localized and the speech icon has viewport clearance',()=>{
 const source=read('../src/builder/PreviewWorkspaceTools.tsx');
 assert.match(source,/aria-label=\{t\('format.transcription'\)\} title=\{t\('format.transcription'\)\}/);
 assert.equal(JSON.parse(read('../../localization/ru.json'))['format.transcription'],'Транскрипция');
 assert.match(read('../src/builder/TeacherPrompts.tsx'),/viewBox="-2 -2 28 28"/);
});
test('drag ghost uses themed fill and keeps its border inside the captured image',()=>{
 const source=read('../src/builder/dragFeedback.ts');
 assert.match(source,/dataset.theme==='dark'\?'#514160':'#EEE6F8'/);
 assert.match(source,/boxShadow:'inset 0 0 0 1px #9277b5'/);
 assert.match(source,/setDragImage\(el,/);
 assert.match(read('../src/builder/preview-layout.css'),/>h2\.mb-preview-instruction\{margin-block-end:10px!important;\}/);
});
test('only circled classroom controls show a tooltip, with native titles suppressed on other controls',()=>{
 for(const theme of ['light','dark'])for(const role of ['teacher','student']){
  const f=fixture(role,theme,1440);
  const allowed=role==='student'?['.mb-preview-notebook-button','.mb-preview-vocabulary-button']:['.mb-teacher-prompts-button','.mb-teacher-hints-toggle','[data-lesson-follow]','.mb-bring-here','.mb-fillers-toggle','.mb-preview-controls .mb-preview-timer','.mb-snapshot-change','[data-teacher-progress] > button','.mb-notes-format [data-transcription-tool]'];
  for(const selector of [...allowed,'.mb-navigation-arrow','.mb-snapshot-finish-button','.mb-header-mode-switch','.mb-preview-progress > button','.mb-notes-format button','.mb-preview-teacher-note-toggle','.mb-preview-text-size button','.mb-choice-answer']){
   const b=f.makeButton(120,'Label');b.selector=selector;delete b.dataset.ppControlTooltip;b.setAttribute('title','Label');
   for(const [enter,leave] of [['pointerover','pointerout'],['focusin','focusout']]){
    f.events.get(enter)({target:b});assert.equal(f.nodes.length,Number(allowed.includes(selector)),selector);
    assert.equal(b.hasAttribute('title'),false);assert.equal(b.getAttribute('aria-label'),'Label');
    f.events.get(leave)({target:b});assert.equal(b.getAttribute('title'),'Label');
   }
  }
  f.dispose();
 }
});
test('Materials toolbar uses localized bubbles outside the navigation rail',()=>{
 for(const theme of ['light','dark']){
  const f=fixture('teacher',theme,1440);
  for(const name of ['ml-import-icon','ml-new-material-icon','ml-new-folder-icon','ul-search-toggle','ml-search-filter-toggle']){
   const b=f.makeButton(120,'Новый материал');
   b.selector='.ml-preview.ul-library .ul-tools .ul-actions button.'+name;
   b.closest=selector=>selector==='button'||selector.split(',').includes('button')||b.matches(selector)?b:null;
   b.setAttribute('title','Новый материал');
   for(const [enter,leave] of [['pointerover','pointerout'],['focusin','focusout']]){
    f.events.get(enter)({target:b});
    assert.equal(b.hasAttribute('title'),false);
    assert.equal(f.nodes[0].textContent,'Новый материал');
    assert.equal(f.nodes[0].dataset.side,'above');
    f.events.get(leave)({target:b});
    assert.equal(f.nodes.length,0);
   }
  }
  f.dispose();
 }
});
