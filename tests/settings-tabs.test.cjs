const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync('legacy/js/app.js','utf8');

test('settings preserve profile controls and keep preview read-only',()=>{
 for(const page of ['index.html','404.html','legacy/index.html','legacy/404.html']){
  const html=fs.readFileSync(page,'utf8');
  const settings=html.slice(html.indexOf('<section id="tab-settings"'),html.indexOf('<section id="tab-dashboard"'));
  const panels=settings.split('<div role="tabpanel"').slice(1);
  assert.equal(panels.length,3);
  assert.match(panels[0],/saveTeacherDisplayName\(\)/);
  assert.match(panels[0],/id="teacher-ai-rules"/);
  assert.match(panels[1],/saveTeacherTelegramUsername\(true\)/);
  assert.match(panels[1],/id="teacher-telegram-username"/);
  assert.match(panels[2],/вымышлены/);
  assert.doesNotMatch(panels[2],/2030|920|1024/);
  assert.match(panels[2],/role="meter"/);
  assert.ok(panels[2].includes(JSON.parse(fs.readFileSync('localization/ru.json','utf8'))['settings.storageTip']));
  assert.doesNotMatch(panels[2],/mailto:|корзин/i);
  assert.match(panels[1],/onchange="saveTeacherTelegramUsername\(true\)"/);
  assert.match(panels[1],/id="teacher-telegram-copy"[^>]*hidden/);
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

test('storage feedback changes only at 80% and 100% and only the stand supplies data',()=>{
 const nodes={};
 const el=id=>nodes[id]??={dataset:{},firstElementChild:{style:{}},querySelector:el,setAttribute(key,value){this[key]=value}};
 const ctx={window:{ppSharedMessage:id=>id},document:{getElementById:el},ppAdminBytes:n=>String(n)};
 const render=vm.runInNewContext(app.slice(app.indexOf('  function renderPlan()'),app.indexOf("  window.addEventListener('profiprofit:language',renderPlan)"))+'\nrenderPlan',ctx);
 render();
 assert.deepEqual(nodes,{});
 for(const [used,state] of [[0,'normal'],[799,'normal'],[800,'near'],[999,'near'],[1000,'full'],[1100,'full']]){
  ctx.window.settingsPreviewPlan={used,limit:1000,expires:'2028-01-01'};
  render();
  assert.equal(el('profile-storage').dataset.state,state);
  assert.equal(el('profile-help').hidden,state==='normal');
  assert.equal(el('[role="meter"]').firstElementChild.style.width,Math.min(100,used/1000*100)+'%');
 }
});
