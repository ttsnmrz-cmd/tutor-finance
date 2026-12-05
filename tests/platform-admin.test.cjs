const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const core=fs.readFileSync('legacy/js/platform-access.js','utf8');
const source=core+'\n'+fs.readFileSync('legacy/js/platform-admin.js','utf8');
function fixture({admin=true,results=[],user={id:'owner'}}={}){
 const calls=[],notices=[],panel={replaceChildren(){calls.push('clear')}};
 const context={window:{currentUser:user,getLanguage:()=> 'en',addEventListener(){}},URLSearchParams,location:{search:'',hash:''},platformAdmin:admin,console:{warn(){}},document:{getElementById:id=>id==='platform-admin-content'?panel:null,querySelector:()=>null,createElement:()=>({})},ppNotify:message=>notices.push(message),supabaseClient:{rpc:async name=>{calls.push(name);return results.shift()||{data:null,error:null}},auth:{getSession:async()=>({data:{session:{user}}}),signOut:async()=>{calls.push('signOut');}}}};
 vm.createContext(context);vm.runInContext(source,context);context.ppAdminRender=()=>calls.push('render');context.ppAdminEl=()=>({});context.ppAdminButton=()=>({});
 return {context,calls,notices};
}
test('search, sorting, statuses and storage threshold use real metadata',()=>{
 const {context:c}=fixture();
 const rows=[{id:'a',name:'Anna',email:'anna@example.test',access_status:'active',students_count:2,materials_count:4,last_seen_at:'2026-12-02',storage_bytes:1048576},{id:'b',name:'Ben',access_status:'paused',storage_bytes:3145728,storage_alert_bytes:2097152},{id:'c',name:'Chris',access_status:'active',storage_bytes:null},{id:'d',name:'Dan',access_status:'blocked'}];
 assert.equal(c.ppAdminStatus(rows[2]),'new');
 assert.equal(c.ppAdminStatus(rows[3]),'blocked');
 assert.deepEqual(Array.from(c.ppAdminRows(rows,'','all','storage'),r=>r.id),['b','a','c','d']);
 assert.deepEqual(Array.from(c.ppAdminRows(rows,'anna@','active','registered'),r=>r.id),['a']);
 assert.deepEqual(Array.from(c.ppAdminRows(rows,'','paused','registered'),r=>r.id),['b']);
 assert.equal(vm.runInContext('ppAdminBytes(null)',c),'—');
 assert.equal(vm.runInContext('ppAdminBytes(1048576)',c),'1 MB');
 c.teacher=rows[1];assert.equal(vm.runInContext('ppAdminOverStorage(teacher)',c),true);
});
test('CSV export neutralizes formula cells and escapes quotes',()=>{const {context:c}=fixture();assert.equal(c.ppAdminCsvCell('=1+1'),'"\'=1+1"');assert.equal(c.ppAdminCsvCell('a,"b"'),'"a,""b"""');assert.equal(c.ppAdminCsvCell('  @cmd'),'"\'  @cmd"');});
test('no admin role means no dashboard request',async()=>{const f=fixture({admin:false});await f.context.ppAdminLoad();assert.ok(!f.calls.includes('get_platform_admin_dashboard_v2'));});
test('compatibility fallback only on missing RPC; permission errors never fall back',async()=>{const missing=fixture({results:[{error:{code:'PGRST202'}},{data:{teachers:[]}}]});await missing.context.ppAdminLoad();assert.ok(missing.calls.includes('get_platform_admin_dashboard'));assert.ok(missing.calls.includes('render'));const denied=fixture({results:[{error:{code:'42501'}}]});await denied.context.ppAdminLoad();assert.ok(!denied.calls.includes('get_platform_admin_dashboard'));});
test('blocked teacher is signed out and shown a reason; missing migration is compatible',async()=>{const f=fixture({admin:false,results:[{data:{access_status:'blocked',is_admin:false}}]});assert.equal(await f.context.ppCheckTeacherAccess({id:'owner'}),false);assert.ok(f.calls.includes('signOut'));assert.match(f.notices[0],/blocked/);const old=fixture({results:[{error:{code:'PGRST202'}}]});assert.equal(await old.context.ppCheckTeacherAccess({id:'owner'}),true);});
test('root and route fallback have hidden admin navigation and no secret in browser code',()=>{for(const path of ['index.html','404.html']){const html=fs.readFileSync(path,'utf8');assert.match(html,/data-platform-admin-sidebar data-native-tab="admin" hidden/);assert.match(html,/platform-access\.js/);assert.doesNotMatch(html,/<script[^>]+src="[^\"]*\/(?:platform-admin|system-health)\.js/);assert.match(html,/data-platform-health-sidebar data-native-tab="system-health" hidden/);assert.match(html,/id="tab-system-health" class="hidden"/);}assert.doesNotMatch(source,/SUPABASE_SERVICE_ROLE_KEY|auth\.admin\./);});

test('system health route is independent, admin-only, and preserves tab routing',()=>{
 const app=fs.readFileSync('legacy/js/app.js','utf8');
 const paths=app.slice(app.indexOf('const TAB_PATHS='),app.indexOf('// A shared app-styled dialog'));
 const switcher=app.slice(app.indexOf('function switchTab(t,options={})'),app.indexOf("window.addEventListener('popstate'"));
 const calls=[];
 const context={URLSearchParams,location:new URL('https://example.test/system-health'),platformAdmin:true,window:{dispatchEvent:()=>true},CustomEvent:class{},Event:class{},document:{getElementById:()=>null,querySelector:()=>null},history:{replaceState:(_,__,p)=>calls.push(p),pushState:(_,__,p)=>calls.push(p)},loadPlatformAdminDashboard:()=>calls.push('admin'),loadPlatformSystemHealth:()=>calls.push('health'),loadIntegratedMaterials(){}};
 vm.createContext(context);vm.runInContext(paths+switcher,context);
 assert.equal(context.getTabFromPath(),'system-health');
 context.switchTab('system-health',{history:false});assert.deepEqual(calls,['health']);
 context.platformAdmin=false;context.switchTab('system-health',{replace:true});assert.deepEqual(calls,['health','/dashboard']);
 context.platformAdmin=true;context.switchTab('admin');assert.deepEqual(calls,['health','/dashboard','/admin','admin']);
});

test('access state supplies an account-bound admin role; absent role does not invent access',async()=>{
 const f=fixture({results:[{data:{access_status:'active',is_admin:true}}]});
 assert.equal(await f.context.ppCheckTeacherAccess({id:'owner'}),true);
 assert.equal(f.context.ppAdminRoleFromAccess('owner'),true);
 assert.equal(f.context.ppAdminRoleFromAccess('another'),null);
});
test('lazy scripts are independent, deduplicated and retryable; ordinary access needs no script',async()=>{
 const f=fixture({admin:false,results:[{data:{access_status:'active',is_admin:false}}]});
 const scripts=[];f.context.document.createElement=()=>({remove(){this.removed=true;}});f.context.document.head={append:s=>scripts.push(s)};
 await f.context.ppCheckTeacherAccess({id:'owner'});assert.equal(scripts.length,0);
 const a=f.context.ppLoadPlatformScript('health'),b=f.context.ppLoadPlatformScript('health');
 assert.equal(a,b);assert.equal(scripts.length,1);assert.match(scripts[0].src,/system-health\.js/);
 scripts[0].onerror();await assert.rejects(a);
 const retry=f.context.ppLoadPlatformScript('health');assert.equal(scripts.length,2);scripts[1].onload();await retry;
 const admin=f.context.ppLoadPlatformScript('admin');assert.equal(scripts.length,3);assert.match(scripts[2].src,/platform-admin\.js/);scripts[2].onload();await admin;
});

test('screen navigation rechecks account, role and visible tab before fetching metrics',async()=>{
 const app=fs.readFileSync('legacy/js/app.js','utf8');
 const code=app.slice(app.indexOf('async function ppOpenPlatformScreen('),app.indexOf("document.addEventListener('visibilitychange',",app.indexOf('async function ppOpenPlatformScreen(')));
 const calls=[];let hidden=false,finish;
 const panel={textContent:''};
 const ctx={window:{currentUser:{id:'owner'}},platformAdmin:true,document:{getElementById:id=>id.startsWith('tab-')?{classList:{contains:()=>hidden}}:panel},homeworkText:en=>en,ppLoadPlatformScript:name=>{calls.push(name);return new Promise(resolve=>{finish=resolve;});},console};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 const pending=ctx.loadPlatformSystemHealth();
 assert.deepEqual(calls,['health']);
 hidden=true;ctx.ppAdminLoadHealth=()=>calls.push('metrics');finish();await pending;
 assert.deepEqual(calls,['health'],'leaving tab before lazy load must not fetch metrics');
 hidden=false;await ctx.loadPlatformSystemHealth();assert.deepEqual(calls,['health','metrics']);
 ctx.platformAdmin=false;await ctx.loadPlatformSystemHealth();assert.deepEqual(calls,['health','metrics']);
});
test('recording activity cannot delay navigation or duplicate the modern role check',async()=>{
 const app=fs.readFileSync('legacy/js/app.js','utf8');
 const code=app.slice(app.indexOf('async function initializePlatformMonitoring(){'),app.indexOf('async function ppOpenPlatformScreen('));
 const calls=[];
 const ctx={window:{currentUser:{id:'owner'}},platformAdmin:false,ppAdminRoleFromAccess:()=>true,supabaseClient:{rpc:name=>{calls.push(name);return new Promise(()=>{});}},document:{getElementById:()=>null,querySelector:()=>null},renderTeacherHeaderGreeting:()=>calls.push('ready'),console};
 vm.createContext(ctx);vm.runInContext(code,ctx);await ctx.initializePlatformMonitoring();
 assert.equal(ctx.platformAdmin,true);
 assert.deepEqual(calls.slice().sort(),['ready','record_teacher_activity']); 
});
