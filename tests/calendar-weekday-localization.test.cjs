const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync('legacy/js/i18n.js','utf8');
for(const lang of ['ru','en','pl'])test('weekday fragments stay out of learning text in '+lang,()=>{
 const window={addEventListener(){},dispatchEvent(){}};
 const document={addEventListener(){},querySelectorAll(){return []},documentElement:{},getElementById(){return null}};
 const script=source.replace('  function translateForNode(value,node){','  window.translateNode=translateForNode; function translateForNode(value,node){');
 vm.runInNewContext(script,{window,document,localStorage:{getItem(){return lang},setItem(){}},CustomEvent:class{}});
 const node={nodeType:3,parentElement:{closest:()=>null}};
 for(const text of ['Demo · Saturday Plans: Rain or Shine?', 'The shop ___ open last Sunday.', 'Monday Tuesday Wednesday Thursday Friday', 'Sat','Sun','Сб','Вс','Пн Вт Ср Чт Пт']){
  assert.equal(window.translateNode(text,node),text);
 }
});
