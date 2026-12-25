const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync('legacy/js/app.js','utf8');

test('release profile keeps two tabs and excludes preview data',()=>{
 for(const page of ['index.html','404.html','legacy/index.html','legacy/404.html']){
  const html=fs.readFileSync(page,'utf8');
  const settings=html.slice(html.indexOf('<section id="tab-settings"'),html.indexOf('<section id="tab-dashboard"'));
  const panels=settings.split('<div role="tabpanel"').slice(1);
  assert.equal(panels.length,2);
  assert.equal(settings.match(/role="tab"/g).length,2);
  assert.doesNotMatch(settings,/settings-(?:tab-)?plan|settings-demo|profile-preview|План и лимиты|Обо мне/);
  assert.doesNotMatch(app,/settingsPreviewPlan|renderPlan\(/);
  assert.match(panels[0],/saveTeacherDisplayName\(\)/);
  assert.match(panels[0],/id="teacher-ai-rules"/);
  assert.match(panels[1],/saveTeacherTelegramUsername\(true\)/);
  assert.match(panels[1],/id="teacher-telegram-username"/);
  assert.match(panels[1],/onchange="saveTeacherTelegramUsername\(true\)"/);
  assert.match(panels[1],/id="teacher-telegram-copy"[^>]*hidden/);
  assert.equal(html.split("switchTab('settings'").length-1,1);
  assert.match(html,/settingsPanel:'settings-general'.*Мой профиль/);
  assert.match(settings,/id="settings-heading"[^>]*>Мой профиль</);
  assert.doesNotMatch(html,/profile-menu-item[^\n]*>Настройки</);
 }
});

test('profile, Telegram anchor and keyboard navigation load rules only on first General visit',()=>{
 const panels=['general','notifications'].map(name=>({id:'settings-'+name,contains(el){return el===this||el?.parent===this}}));
 const tabs=panels.map(panel=>({
  getAttribute:()=>panel.id,setAttribute(key,value){this[key]=value},
  addEventListener(key,fn){this[key]=fn},focus(){this.focused=true}
 }));
 let reads=0;
 const target={parent:panels[1],scrollIntoView(){this.scrolled=true}};
 const root={querySelector:()=>({querySelectorAll:()=>tabs})};
 const document={getElementById:id=>id==='tab-settings'?root:id==='homework-tg'?target:panels.find(p=>p.id===id)||null};
 const window={addEventListener(){},ppTeacherRules:{open(){reads++}}};
 const open=vm.runInNewContext(app.slice(app.indexOf('function setupTeacherSettings'),app.indexOf('function switchTab(t,options'))+'\nopenTeacherSettings',{document,window,location:{hash:'#homework-tg'}});
 open('settings-notifications');
 assert.deepEqual(panels.map(p=>p.hidden),[true,false]);
 open();
 assert.equal(target.scrolled,true);
 assert.equal(tabs[1]['aria-selected'],'true');
 assert.equal(reads,0);
 tabs[1].keydown({key:'Home',preventDefault(){}});
 assert.equal(tabs[0].focused,true);
 tabs[1].click(); tabs[0].click();
 assert.equal(reads,1);
});

test('both legacy settings URLs resolve to the teacher profile',()=>{
 const code=app.slice(app.indexOf('const TAB_PATHS='),app.indexOf('// A shared app-styled dialog'));
 for(const pathname of ['/settings','/settings/']){
  assert.equal(vm.runInNewContext(code+'\ngetTabFromPath()',{location:{pathname}}),'settings');
 }
});
