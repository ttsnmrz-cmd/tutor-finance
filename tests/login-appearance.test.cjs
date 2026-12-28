const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');
const source=readFileSync('legacy/js/app.js','utf8');
const code=source.slice(source.indexOf('let turnstileWidgetId='),source.indexOf('function showAuthMode('));
test('Turnstile follows application theme, language and available width; stale callbacks cannot replace token',()=>{
 const calls=[],container={clientWidth:360},dialog={open:false};
 const form={classList:{contains:()=>false}};
 let lang='en';
 const context={window:{getLanguage:()=>lang,addEventListener(){},turnstile:{render(el,options){calls.push(options);return calls.length},remove(id){calls.push({removed:id})},reset(){}}},document:{documentElement:{dataset:{theme:'dark'}},getElementById(id){return {'lp-auth-dialog':dialog,'auth-login-form':form,'turnstile-login-container':container}[id]||null}},TURNSTILE_SITE_KEY:'synthetic'};
 vm.createContext(context);vm.runInContext(code,context);
 context.renderTurnstileWidget();assert.equal(calls.length,0);
 dialog.open=true;context.renderTurnstileWidget();assert.equal(calls[0].theme,'dark');assert.equal(calls[0].language,'en');assert.equal(calls[0].size,'normal');
 calls[0].callback('old');context.renderTurnstileWidget();assert.equal(calls.length,1);
 context.document.documentElement.dataset.theme='light';lang='ru';container.clientWidth=260;context.renderTurnstileWidget();
 assert.equal(calls[1].removed,1);assert.equal(calls[2].theme,'light');assert.equal(calls[2].language,'ru');assert.equal(calls[2].size,'compact');
 calls[2].callback('current');calls[0].callback('stale');assert.equal(vm.runInContext('turnstileRegisterToken',context),'current');
});
test('both routed entry points keep registration hidden and use a single visible login title',()=>{
 for(const path of ['index.html','404.html']){
  const html=readFileSync(path,'utf8'),dialog=html.slice(html.indexOf('<dialog id="lp-auth-dialog"'),html.indexOf('</dialog>',html.indexOf('<dialog id="lp-auth-dialog"')));
  assert.match(dialog,/aria-labelledby="lp-auth-title"/);assert.match(dialog,/<div id="auth" class="pp-auth-content">/);
  assert.match(dialog,/<div hidden style="display:none!important">\s*<button id="auth-tab-login"/);assert.match(dialog,/id="auth-register-form" class="hidden/);
  assert.equal((dialog.match(/id="lp-auth-title"/g)||[]).length,1);
  assert.match(dialog,/id="teacher-password-input"/);assert.match(dialog,/turnstile-login-container/);
 }
});

test('fresh sign-in preserves material and payment deep links and clears prior session navigation',()=>{
 const code=source.slice(source.indexOf('function isPaymentStudentsLink('),source.indexOf('function showTeacherLanding('));
 for(const [url,expected] of [
  ['https://profiprofit.com/materials?lesson=p1&exercise=ex2&preview=1','https://profiprofit.com/materials?lesson=p1&exercise=ex2&preview=1'],
  ['https://profiprofit.com/students?from=payment','/students'],
  ['https://profiprofit.com/students/?from=payment','/students'],
  ['https://profiprofit.com/students','/dashboard'],
  ['https://profiprofit.com/students?from=payment&token=secret','/dashboard'],
  ['https://profiprofit.com/materials','/dashboard'],
  ['https://profiprofit.com/materials?lesson=p1&token=secret','/dashboard'],
  ['https://profiprofit.com/dashboard?lesson=p1','/dashboard']
 ]){
  const removed=[];let route;
  const context={URL,URLSearchParams,location:new URL(url),TAB_PATHS:{students:'/students',dashboard:'/dashboard',materials:'/materials'},sessionStorage:{removeItem:key=>removed.push(key)},resetIntegratedMaterials(){},history:{replaceState:(state,title,path)=>route=path}};
  vm.createContext(context);vm.runInContext(code,context);context.resetTeacherLoginRoute('teacher');
  assert.equal(route,expected);assert.deepEqual(removed,['profiprofit:classroom:location:teacher','profiprofit:pending-live-material']);
 }
});


test('only successfully opened legacy student links warn after homework restoration, in both languages',async()=>{
 const code=source.slice(source.indexOf('async function initPublicStudent(){'),source.indexOf('// Finance values and payment history'));
 for(const [route,valid,lang,warn] of [
  ['/?student=fixture',true,'ru',true],
  ['/students?student=fixture',true,'en',true],
  ['/?token=synthetic',true,'ru',false],
  ['/?student=fixture&token=synthetic',true,'en',false],
  ['/students?student=unknown',false,'ru',false],
  ['/students',false,'en',false]
 ]){
  const events=[],notices=[],url=new URL(route,'https://example.test');
  const element={classList:{remove(){}},textContent:''};
  const context={URL,URLSearchParams,location:url,document:{getElementById:()=>element},
   history:{replaceState(_state,_title,next){events.push('replace');context.location=next;}},
   console,sessionStorage:{getItem:()=>null,removeItem(){}},
   showAppLoadingOverlay:()=>({remove(){events.push('loader-removed');}}),
   ppStudentRpc:async(name)=>({data:name==='get_public_student_cabinet'?(valid?{student:{id:'fixture',name:'Synthetic'}}:null):[],error:null}),
   ppLoadAppearance:async()=>{},ensureStudentPortalLayout(){},openStudentCabinet:async()=>{},
   refreshPublicHomework:async()=>{},updatePublicJoinButton(){},setPublicQuickActionsLoading(){},
   restorePublicHomework:async()=>{events.push('homework-restored');},
   ppRefreshStudentTests:async()=>{events.push('tests-availability');},
   ppOpenStudentTests:async restore=>{if(restore)events.push('tests-restored');},
   homeworkText:(en,ru)=>lang==='en'?en:ru,
   ppAskDialog:(title,message,choices,cancel)=>{events.push('notice');notices.push({title,message,choices,cancel});return Promise.resolve('ok');}
  };
  vm.createContext(context);vm.runInContext(code,context);await context.initPublicStudent();
  assert.equal(notices.length,warn?1:0,route);
  assert.equal(events.includes('tests-restored'),valid&&url.searchParams.has('token'),route);
  assert.equal(events.includes('tests-availability'),valid&&url.searchParams.has('token'),route);
  if(warn){
   assert.ok(events.indexOf('homework-restored')<events.indexOf('notice'));
   assert.ok(events.indexOf('loader-removed')<events.indexOf('notice'));
   assert.equal(notices[0].title,lang==='en'?'Outdated student link':'Устаревшая ссылка');
   assert.match(notices[0].message,lang==='en'?/ask your teacher/:/Попросите преподавателя/);
   assert.equal(notices[0].choices[0].label,'OK');assert.equal(context.location.href,url.href);
   assert.ok(!events.includes('replace'));
  }
 }
});

test('entry pages can start without the jsDelivr runtime scripts',()=>{
 const fs=require('node:fs');
 for(const entry of ['index.html','404.html','legacy/index.html','legacy/404.html']){
  const html=fs.readFileSync(entry,'utf8');
  assert.doesNotMatch(html,/cdn\.jsdelivr\.net\/npm\/@(?:tailwindcss|supabase)\//);
  for(const name of ['tailwind-browser','supabase']){
   const file=html.match(new RegExp('<script src="/(legacy/vendor/'+name+'-[0-9.]+[.]js)"'))?.[1];
   assert.ok(file&&fs.statSync(file).size>0,entry+' '+name);
  }
 }
});
