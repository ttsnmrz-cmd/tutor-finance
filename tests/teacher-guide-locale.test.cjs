const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const script=fs.readFileSync(path.join(root,'legacy/js/i18n.js'),'utf8');
test('all guide phrases in current and legacy routes switch RU/EN repeatedly without mixed copy',()=>{
 const anchor='  function translateForNode(value,node){';
 assert.ok(script.includes(anchor));
 const instrumented=script.replace(anchor,'  window.guidePhrases=guidePhrases;window.guideTranslate=translateGuideText;\n'+anchor);
 const window={addEventListener(){},dispatchEvent(){}};
 const doc={addEventListener(){},querySelectorAll(){return []},documentElement:{},getElementById(){return null}};
 vm.runInNewContext(instrumented,{window,document:doc,localStorage:{getItem(){return 'ru'},setItem(){}},CustomEvent:class{}});
 const source=new Map(window.guidePhrases.map(([original,ru,en])=>[original,{ru,en}]));
 for(const file of ['index.html','404.html','legacy/index.html','legacy/404.html']){
  const html=fs.readFileSync(path.join(root,file),'utf8');
  const start=html.indexOf('<div id="help-modal"');
  const end=[html.indexOf('<div class="native-layout">',start),html.indexOf('<main id="teacher-main">',start)].filter(n=>n>start).sort((a,b)=>a-b)[0];
  assert.ok(start>=0&&end>start,file);
  const texts=html.slice(start,end).split(/<[^>]+>/g).map(s=>s.trim()).filter(Boolean);
  for(const s of texts){
   const pair=source.get(s);assert.ok(pair,file+': '+s);
   let text=window.guideTranslate(s);
   assert.equal(text,pair.ru);
   for(const language of ['en','ru','en','ru']){
    window.setLanguage(language);
    text=window.guideTranslate(text);
    assert.equal(text,pair[language],file+': '+s);
    assert.equal(window.guideTranslate(text),text);
    if(language==='en')assert.doesNotMatch(text,/[А-Яа-яЁё]/);
    else assert.doesNotMatch(text,/\b(?:Manual Input|Bulk Edit|Preview|Follow me|Bring student here|Live Notes|Fillers|Finish lesson|Homework|Submit|My Notebook|My Vocabulary|username|Email)\b/);
   }
  }
 }
 assert.equal(window.guideTranslate('Закрыть'),'Закрыть');
 window.setLanguage('en');assert.equal(window.guideTranslate('Закрыть'),'Close');
 assert.equal(window.guideTranslate('  Нажмите  '),'  Press  ');
});
