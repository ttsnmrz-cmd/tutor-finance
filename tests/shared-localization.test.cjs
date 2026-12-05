const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('shared catalogs have parity and generated sources are current',()=>{
 execFileSync(process.execPath,['scripts/generate-localization.cjs','--check'],{cwd:root});
 const registry=JSON.parse(read('localization/locales.json'));
 assert.equal(registry.locales.pl.released,false,'Polish must remain disabled until full migration');
 assert.equal(JSON.parse(read('localization/pl.json'))['navigation.materials'],'Materiały');
});
test('legacy navigation uses stable shared IDs and preserves RU/EN switching',()=>{
 const script=read('legacy/js/i18n.js');
 const anchor='  function translateForNode(value,node){';
 assert.ok(script.includes(anchor));
 const instrumented=script.replace(anchor,'  window.translatePilot=translateForNode;window.readShared=sharedMessage;\n'+anchor);
 const window={addEventListener(){},dispatchEvent(){}};
 const doc={addEventListener(){},querySelectorAll(){return []},documentElement:{},getElementById(){return null}};
 vm.runInNewContext(instrumented,{window,document:doc,localStorage:{getItem(){return 'ru'},setItem(){}},CustomEvent:class{}});
 const en=JSON.parse(read('localization/en.json')),ru=JSON.parse(read('localization/ru.json'));
 for(const name of ['dashboard','students','materials']){
  const id='navigation.'+name;
  const selector='[data-native-tab="'+name+'"],#nav-'+name;
  const nav={nodeType:1,closest(s){return s===selector?this:null}};
  const text={nodeType:3,parentElement:nav};
  for(const node of [nav,text]){
   let value=' '+ru[id]+' ';
   for(const locale of ['en','ru','en','ru']){
    window.setLanguage(locale);
    value=window.translatePilot(value,node);
    assert.equal(value,' '+(locale==='en'?en:ru)[id]+' ');
    assert.equal(window.translatePilot(value,node),value);
   }
  }
  assert.equal(window.readShared(id,'unknown'),en[id]);
 }
 window.setLanguage('pl');
 assert.notEqual(window.getLanguage(),'pl','unreleased language must not be selectable');
 assert.equal(window.readShared('navigation.materials','pl'),'Materiały');
});
test('React library and root selectors use the shared Materials key',()=>{
 const runtime=read('classroom-app/src/i18n.ts');
 assert.match(runtime,/import \{sharedMessages,type SharedMessageId\}/);
 assert.match(runtime,/sharedMessages\[language\]\[id\]/);
 for(const p of ['materials/MaterialsLibraryPreview.tsx','materials/FolderDialog.tsx','builder/MaterialBuilder.tsx']){
  const src=read('classroom-app/src/'+p);
  assert.ok(src.includes("t('navigation.materials')"),p);
  assert.doesNotMatch(src,/ui\(['"]Materials['"]\)/);
 }
});
