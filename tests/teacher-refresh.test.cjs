const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');
const source=readFileSync(require('node:path').join(__dirname,'../legacy/js/app.js'),'utf8');
const section=source.slice(source.indexOf('function resetTeacherLoginRoute(userId){'),source.indexOf('function lessonGroupContext(){'));
function fixture({session={user:{id:'teacher'},access_token:'token'},failure=false,signOutDuringAppearance=false,search=''}={}){
 const element=hidden=>({classList:{hidden,add(){this.hidden=true},remove(){this.hidden=false}},textContent:''});
 const elements={'teacher-app':element(true),'teacher-main':element(true),'teacher-header':element(true),'landing-page':element(false)};
 const calls=[];const errors=[];
 const ctx={URLSearchParams,location:{search,pathname:'/dashboard',href:'https://profiprofit.com/dashboard'+search},window:{},document:{getElementById:id=>elements[id]},supabaseClient:{auth:{getSession:async()=>({data:{session},error:null}),refreshSession:async()=>{calls.push('refresh');throw Error('Unexpected refresh')}}},SUPABASE_KEY:'test',headers:{},console:{error(){}},initPublicStudent:async()=>!!search,showAppLoadingOverlay:()=>({remove(){calls.push('loader removed')}}),resetIntegratedMaterials:()=>calls.push('reset'),ppRestoreTeacherAppearance:async()=>{if(signOutDuringAppearance){ctx.window.currentUser=null;ctx.showTeacherLanding()}},loadTeacherTimezone:async()=>{},loadData:async()=>{if(failure)throw Error('Dashboard unavailable')},initializePlatformMonitoring:async()=>{},renderDashboard(){},renderWeek(){},renderDay(){},renderStudents(){},getTabFromPath:()=> 'materials',switchTab:(tab,options)=>calls.push([tab,options.history]),showError:e=>errors.push(e.message),setTimeout:fn=>fn()};
 vm.createContext(ctx);vm.runInContext(section,ctx);
 return {ctx,calls,errors,elements};
}
test('reload restores authenticated Materials without rotating token or closing restored editor',async()=>{
 const f=fixture();await f.ctx.initApp();
 assert.equal(f.ctx.window.currentUser.id,'teacher');
 assert.deepEqual(f.calls,[['materials',false],'loader removed']);
 assert.equal(f.elements['teacher-main'].classList.hidden,false);
 assert.equal(f.elements['landing-page'].classList.hidden,true);
});
test('Materials still opens when dashboard requests fail',async()=>{
 const f=fixture({failure:true});await f.ctx.initApp();
 assert.deepEqual(f.calls,[['materials',false],'loader removed']);
 assert.deepEqual(f.errors,['Dashboard unavailable']);
});
test('missing session shows public landing, not empty private shell',async()=>{
 const f=fixture({session:null});await f.ctx.initApp();
 assert.equal(f.elements['teacher-main'].classList.hidden,true);
 assert.equal(f.elements['landing-page'].classList.hidden,false);
 assert.deepEqual(f.calls,['reset','loader removed']);
});
test('sign out during appearance loading cannot reopen the private shell',async()=>{
 const f=fixture({signOutDuringAppearance:true});await f.ctx.initApp();
 assert.equal(f.elements['teacher-main'].classList.hidden,true);
 assert.equal(f.elements['landing-page'].classList.hidden,false);
 assert.deepEqual(f.calls,['loader removed']);
});
test('student links never switch to teacher landing',async()=>{
 const f=fixture({search:'?token=student'});await f.ctx.initApp();f.ctx.showTeacherLanding();
 assert.equal(f.elements['teacher-app'].classList.hidden,true);
 assert.deepEqual(f.calls,[]);
});

test('fresh login clears stale exercise navigation, not unsaved draft recovery',()=>{
 const f=fixture(),storage=new Map([
  ['profiprofit:classroom:location:teacher','old exercise'],
  ['profiprofit:pending-live-material','old session'],
  ['profiprofit:builder:recovery:teacher','unsaved draft'],
  ['profiprofit:classroom:location:other','other account']
 ]);
 f.ctx.sessionStorage={removeItem:key=>storage.delete(key)};
 f.ctx.TAB_PATHS={dashboard:'/dashboard'};
 f.ctx.history={replaceState:(state,title,path)=>f.calls.push(path)};
 f.ctx.resetTeacherLoginRoute('teacher');
 assert.equal(storage.has('profiprofit:classroom:location:teacher'),false);
 assert.equal(storage.has('profiprofit:pending-live-material'),false);
 assert.equal(storage.get('profiprofit:builder:recovery:teacher'),'unsaved draft');
 assert.equal(storage.get('profiprofit:classroom:location:other'),'other account');
 assert.deepEqual(f.calls,['reset','/dashboard']);
});
test('password login opens dashboard rather than previous route',async()=>{
 const f=fixture();
 const login=source.slice(source.indexOf('async function loginTeacher(){'),source.indexOf('async function loginWithGoogle(){'));
 const user={id:'teacher'};
 const original=f.ctx.document.getElementById;
 f.ctx.document.getElementById=id=>id==='teacher-email-input'||id==='teacher-password-input'?{value:'test'}:id==='teacher-login-error'?{textContent:''}:original(id);
 f.ctx.turnstileRegisterToken='test';
 f.ctx.resetTurnstileWidget=()=>{};
 f.ctx.supabaseClient.auth.signInWithPassword=async()=>({data:{session:{user,access_token:'test'}},error:null});
 f.ctx.resetTeacherLoginRoute=id=>{f.calls.push('fresh:'+id);return 'dashboard';};
 vm.runInContext(login,f.ctx);
 await f.ctx.loginTeacher();
 assert.deepEqual(f.calls,['fresh:teacher',['dashboard',false],'loader removed']);
 f.calls.length=0;f.ctx.resetTeacherLoginRoute=id=>{f.calls.push('fresh:'+id);return 'materials';};await f.ctx.loginTeacher();assert.deepEqual(f.calls,['fresh:teacher',['materials',false],'loader removed']);
 assert.equal(f.elements['landing-page'].classList.hidden,true);
});

test('refresh waits for the restored classroom instead of releasing the original loader early',async()=>{
 const f=fixture();
 f.ctx.location.pathname='/materials';f.ctx.location.search='?lesson=p1&exercise=ex2&preview=1';
 f.ctx.initPublicStudent=async()=>false;
 let ready=false,changed,deadline,stopped=false,started=false;
 const host={querySelector(selector){assert.equal(selector,'.ml-preview:not([aria-busy="true"])');return ready?{}:null;}};
 const hidden={classList:{contains:()=>true}};
 const visible={classList:{contains:()=>false}};
 const original=f.ctx.document.getElementById;
 f.ctx.document.getElementById=id=>id==='classroom-materials-root'?host:id==='native-materials-fallback'?hidden:id==='tab-materials'?visible:original(id);
 f.elements['teacher-main'].classList.contains=()=>f.elements['teacher-main'].classList.hidden;
 f.ctx.MutationObserver=class{constructor(fn){changed=fn}observe(){}disconnect(){stopped=true}};
 f.ctx.setTimeout=fn=>{deadline=fn;return 1};f.ctx.clearTimeout=()=>{};
 f.ctx.initializePlatformMonitoring=async()=>{started=true;};
 const boot=f.ctx.initApp();
 for(let i=0;i<30&&!started;i++)await Promise.resolve();
 assert.equal(started,true);
 assert.deepEqual(f.calls,[['materials',false]]);
 assert.equal(typeof deadline,'function');
 ready=true;changed();await boot;
 assert.equal(stopped,true);
 assert.deepEqual(f.calls,[['materials',false],'loader removed']);
});

test('teacher refresh selects skeleton from the start, not coins, and waits for access before revealing shell',async()=>{
 const f=fixture();let resolveAccess;
 f.ctx.showAppLoadingOverlay=(mode,kind)=>{assert.equal(mode,'skeleton');assert.equal(kind,'materials');return {remove(){f.calls.push('loader removed')}};};
 f.ctx.ppCheckTeacherAccess=()=>new Promise(resolve=>{resolveAccess=resolve;});
 const boot=f.ctx.initApp();for(let i=0;i<10&&!resolveAccess;i++)await Promise.resolve();
 assert.equal(typeof resolveAccess,'function');assert.equal(f.elements['teacher-main'].classList.hidden,true);
 resolveAccess(true);await boot;assert.equal(f.elements['teacher-main'].classList.hidden,false);
});
test('student startup selects a single appropriate loader before the first request',async()=>{
 const part=source.slice(source.indexOf('async function initPublicStudent(){'),source.indexOf('// Finance values and payment history'));
 for(const [search,saved,expected] of [
  ['?token=student',null,'skeleton'],
  ['?token=student',{studentId:'s',lessonId:1},'coins'],
  ['?student=s',{studentId:'s',lessonId:1},'coins'],
  ['?student=s',{studentId:'other',lessonId:1},'skeleton'],
  ['?token=student',{studentId:'s',lessonId:'invalid'},'skeleton'],
 ]){
  const calls=[],element={classList:{remove(){}},textContent:''};
  const ctx={URLSearchParams,location:{search},document:{getElementById:()=>element},sessionStorage:{getItem:()=>JSON.stringify(saved)},showAppLoadingOverlay:(mode,kind)=>{calls.push(['loader',mode,kind]);return{remove(){calls.push('removed')}}},ppStudentRpc:async()=>{calls.push('request');return{data:null}},setPublicQuickActionsLoading(){}};
  await vm.runInNewContext(part+'\ninitPublicStudent()',ctx);
  assert.deepEqual(calls,[['loader',expected,'student'],'request','removed']);
 }
});

test('refresh keeps one startup loader through the first admin route request',async()=>{
 const f=fixture();f.ctx.getTabFromPath=()=> 'system-health';let finish;
 f.ctx.showAppLoadingOverlay=(mode,kind)=>{assert.equal(mode,'skeleton');assert.equal(kind,'health');return {attach(){throw Error('Second skeleton is forbidden');},remove(){f.calls.push('loader removed');}};};
 f.ctx.switchTab=tab=>{assert.equal(tab,'system-health');return new Promise(resolve=>{finish=resolve;});};
 const boot=f.ctx.initApp();
 for(let i=0;i<30&&!finish;i++)await Promise.resolve();
 assert.equal(typeof finish,'function');assert.ok(!f.calls.includes('loader removed'));
 finish();await boot;assert.deepEqual(f.calls,['loader removed']);
});
test('student startup retains its original loader until the lesson surface is ready',async()=>{
 const part=source.slice(source.indexOf('function ppWaitForStudentLessonSurface('),source.indexOf('async function initPublicStudent(){'));
 let changed,ready=false,finished=false,disconnected=false;
 const ctx={MutationObserver:class{constructor(fn){changed=fn}observe(){}disconnect(){disconnected=true}},setTimeout:()=>1,clearTimeout(){}};
 vm.createContext(ctx);vm.runInContext(part,ctx);
 const overlay={isConnected:true,querySelector:selector=>{assert.match(selector,/mb-builder\.mb-student-preview/);return ready?{}:null}};
 const wait=ctx.ppWaitForStudentLessonSurface(overlay).then(()=>{finished=true});
 await Promise.resolve();assert.equal(finished,false);
 changed();await Promise.resolve();assert.equal(finished,false);
 ready=true;changed();await wait;assert.equal(finished,true);assert.equal(disconnected,true);
 const boot=source.slice(source.indexOf('async function initPublicStudent(){'),source.indexOf('// Finance values and payment history'));
 assert.doesNotMatch(boot,/loader\.attach/);
 assert.ok(boot.indexOf('await ppWaitForStudentLessonSurface(')<boot.indexOf('loader.remove()'));
});
