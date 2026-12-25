const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync('legacy/js/app.js','utf8');

test('settings preserve profile controls and keep preview read-only',()=>{
 for(const page of ['index.html','404.html','legacy/index.html']){
  const html=fs.readFileSync(page,'utf8');
  const settings=html.slice(html.indexOf('<section id="tab-settings"'),html.indexOf('<section id="tab-dashboard"'));
  const panels=settings.split('<div role="tabpanel"').slice(1);
  assert.equal(panels.length,3);
  assert.match(panels[0],/saveTeacherDisplayName\(\)/);
  assert.match(panels[0],/id="teacher-ai-rules"/);
  assert.match(panels[1],/saveTeacherTelegramUsername\(true\)/);
  assert.match(panels[1],/id="teacher-telegram-username"/);
  assert.match(panels[2],/вымышлены/);
  assert.match(panels[2],/datetime="2030-12-31"/);
  assert.match(panels[2],/max="1024" value="920"/);
  assert.doesNotMatch(panels[2],/<(?:input|button|form|script)\b/);
  assert.equal(html.split("switchTab('settings'").length-1,1);
  assert.match(html,/settingsPanel:'settings-general'.*Мой профиль/);
  assert.match(settings,/id="settings-heading"[^>]*>Мой профиль</);
  assert.doesNotMatch(html,/profile-menu-item[^\n]*>Настройки</);
 }
});

test('preview, Telegram anchor and keyboard navigation load rules only on first General visit',()=>{
 const panels=['general','notifications','plan'].map(name=>({id:'settings-'+name,contains(el){return el===this||el?.parent===this}}));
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
 open('settings-plan');
 assert.deepEqual(panels.map(p=>p.hidden),[true,true,false]);
 open();
 assert.equal(target.scrolled,true);
 assert.equal(tabs[1]['aria-selected'],'true');
 assert.equal(reads,0);
 tabs[1].keydown({key:'Home',preventDefault(){}});
 assert.equal(tabs[0].focused,true);
 tabs[2].click(); tabs[0].click();
 assert.equal(reads,1);
});
