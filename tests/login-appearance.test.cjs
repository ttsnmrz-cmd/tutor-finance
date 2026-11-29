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

test('fresh sign-in preserves only teacher material deep links and clears prior session navigation',()=>{
 const code=source.slice(source.indexOf('function resetTeacherLoginRoute('),source.indexOf('function showTeacherLanding('));
 for(const [url,expected] of [
  ['https://profiprofit.com/materials?lesson=p1&exercise=ex2&preview=1','https://profiprofit.com/materials?lesson=p1&exercise=ex2&preview=1'],
  ['https://profiprofit.com/materials','/dashboard'],
  ['https://profiprofit.com/materials?lesson=p1&token=secret','/dashboard'],
  ['https://profiprofit.com/dashboard?lesson=p1','/dashboard']
 ]){
  const removed=[];let route;
  const context={URLSearchParams,location:new URL(url),TAB_PATHS:{dashboard:'/dashboard',materials:'/materials'},sessionStorage:{removeItem:key=>removed.push(key)},resetIntegratedMaterials(){},history:{replaceState:(state,title,path)=>route=path}};
  vm.createContext(context);vm.runInContext(code,context);context.resetTeacherLoginRoute('teacher');
  assert.equal(route,expected);assert.deepEqual(removed,['profiprofit:classroom:location:teacher','profiprofit:pending-live-material']);
 }
});
