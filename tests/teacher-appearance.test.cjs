const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');
const source=readFileSync(require('node:path').join(__dirname,'../legacy/js/app.js'),'utf8');
const section=source.slice(source.indexOf('let ppTeacherAppearance=null'),source.indexOf('let headers ='));

function browser(server,legacy={}){
 const storage=new Map(Object.entries(legacy));
 const listeners={};
 let language='ru',theme,wallpaper,collapsed;
 const context={
  URLSearchParams,location:{search:''},THEME_STORAGE_KEY:'profiprofit-theme',
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
  window:{
   getLanguage:()=>language,
   setLanguage:value=>{language=value;listeners['profiprofit:language']?.({detail:{language}});},
   addEventListener:(event,listener)=>listeners[event]=listener,
  },
  document:{documentElement:{dataset:{}},getElementById:()=>null,querySelector:()=>({classList:{toggle:(_,value)=>{collapsed=value;}}})},
  applyTheme:value=>{theme=value;context.document.documentElement.dataset.theme=value;storage.set('profiprofit-theme',value);},
  ppApplyStudentBackground:()=>{},
  ppLegacyTeacherWallpaperChoice:()=>storage.get('pp-teacher-wallpaper')||'automatic',
  ppTeacherWallpaperChoice:()=>vm.runInContext('ppTeacherAppearance?.value.wallpaper',context)||storage.get('pp-teacher-wallpaper')||'automatic',
  ppApplyTeacherWallpaper:()=>{wallpaper=vm.runInContext('ppTeacherAppearance.value.wallpaper',context);},
  supabaseClient:{from:()=>({
   select:()=>({eq:(_,id)=>({maybeSingle:async()=>({data:server.rows.get(id)||null,error:server.offline?'offline':null})})}),
   upsert:async row=>{
    if(server.offline)return {error:'offline'};
    if(!server.rows.has(row.teacher_id)){const {teacher_id,...data}=row;server.rows.set(teacher_id,data);}
    return {};
   },
   update:patch=>({eq:(_,id)=>({select:()=>({maybeSingle:async()=>{
    if(server.offline)return {error:'offline'};
    server.rows.set(id,{...server.rows.get(id),...patch});
    return {data:{teacher_id:id}};
   }})})}),
  })},
 };
 vm.createContext(context);vm.runInContext(section,context);
 vm.runInContext(source.slice(source.indexOf('function toggleDarkMode('),source.indexOf('function toggleProfileMenu()')),context);
 vm.runInContext(source.slice(source.indexOf('function ppTeacherWallpaperForTheme('),source.indexOf('function ppTeacherWallpaperImage(')),context);
 return {storage,listeners,context,values:()=>({theme,wallpaper,language,sidebar_collapsed:collapsed})};
}

test('legacy preferences migrate once; a second device loads the same account appearance',async()=>{
 const server={rows:new Map()};
 const first=browser(server,{'profiprofit-theme':'dark','pp-teacher-wallpaper':'lavender','pp-sidebar-collapsed':'1'});
 await first.context.ppRestoreTeacherAppearance({id:'A',user_metadata:{interface_language:'en'}});
 const expected={theme:'dark',wallpaper:'lavender',language:'en',sidebar_collapsed:true};
 assert.deepEqual(first.values(),expected);
 const otherDevice=browser(server);
 await otherDevice.context.ppRestoreTeacherAppearance({id:'A'});
 assert.deepEqual(otherDevice.values(),expected);
 await first.context.ppRestoreTeacherAppearance({id:'B'});
 assert.deepEqual(first.values(),{theme:'light',wallpaper:'automatic',language:'ru',sidebar_collapsed:false});
 assert.deepEqual(server.rows.get('A'),expected);
});

test('offline teacher changes remain scoped, retry online, and persist after fresh login',async()=>{
 const server={rows:new Map()};
 const first=browser(server);
 await first.context.ppRestoreTeacherAppearance({id:'A'});
 server.offline=true;
 first.context.ppSaveTeacherAppearance({wallpaper:'wallpaper-misty-lavender'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(JSON.parse(first.storage.get('pp-teacher-appearance:A')).pending.wallpaper,'wallpaper-misty-lavender');
 assert.equal(server.rows.get('A').wallpaper,'automatic');
 server.offline=false;
 first.listeners.online();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(JSON.parse(first.storage.get('pp-teacher-appearance:A')).pending,{});
 const another=browser(server);
 await another.context.ppRestoreTeacherAppearance({id:'A'});
 assert.equal(another.values().wallpaper,'wallpaper-misty-lavender');
});

test('focus refreshes appearance from server without overwriting existing account preferences',async()=>{
 const server={rows:new Map()};
 const first=browser(server,{'profiprofit-theme':'dark','pp-teacher-wallpaper':'lavender'});
 await first.context.ppRestoreTeacherAppearance({id:'A'});
 const other=browser(server);
 await other.context.ppRestoreTeacherAppearance({id:'A'});
 other.context.ppSaveTeacherAppearance({theme:'light',wallpaper:'wallpaper-blue-light'});
 await new Promise(resolve=>setImmediate(resolve));
 first.listeners.focus();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(first.values().theme,'light');
 assert.equal(first.values().wallpaper,'wallpaper-blue-light');
 assert.equal(server.rows.get('A').wallpaper,'wallpaper-blue-light');
});

test('teacher theme switch saves the matched wallpaper together with theme and preserves no-wallpaper/automatic',async()=>{
 const server={rows:new Map()},f=browser(server);
 await f.context.ppRestoreTeacherAppearance({id:'A'});
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 for(const [initial,expectedDark,expectedLight] of [
  ['wallpaper-blue-light','dark','wallpaper-misty-lavender'],
  ['wallpaper-lavender-ribbons','dark','wallpaper-misty-lavender'],
  ['default','default','default'],
  ['automatic','automatic','automatic']
 ]){
  f.context.ppSaveTeacherAppearance({wallpaper:initial});
  await tick();
  f.context.toggleDarkMode('teacher');await tick();
  assert.equal(f.values().theme,'dark');
  assert.equal(f.values().wallpaper,expectedDark);
  assert.equal(server.rows.get('A').theme,'dark');
  assert.equal(server.rows.get('A').wallpaper,expectedDark);
  f.context.toggleDarkMode('teacher');await tick();
  assert.equal(f.values().theme,'light');
  assert.equal(f.values().wallpaper,expectedLight);
  assert.equal(server.rows.get('A').wallpaper,expectedLight);
 }
 assert.equal(f.context.ppResolveTeacherWallpaper('automatic','dark'),'dark');
 assert.equal(f.context.ppResolveTeacherWallpaper('automatic','light'),'wallpaper-misty-lavender');
 assert.equal(f.context.ppResolveTeacherWallpaper('wallpaper-blue-light','dark'),'wallpaper-blue-light');
});
test('student or public theme toggle cannot alter saved teacher wallpaper; manual choice survives reload',async()=>{
 const server={rows:new Map()},f=browser(server);
 await f.context.ppRestoreTeacherAppearance({id:'A'});
 f.context.ppSaveTeacherAppearance({wallpaper:'wallpaper-blue-light'});
 await new Promise(resolve=>setImmediate(resolve));
 f.context.toggleDarkMode();
 assert.equal(server.rows.get('A').theme,'light');
 assert.equal(server.rows.get('A').wallpaper,'wallpaper-blue-light');
 const other=browser(server);
 await other.context.ppRestoreTeacherAppearance({id:'A'});
 assert.equal(other.values().wallpaper,'wallpaper-blue-light');
});

 test('Polish teacher preference survives sync and fresh login',async()=>{
 const server={rows:new Map()},first=browser(server);
 await first.context.ppRestoreTeacherAppearance({id:'A'});
 first.context.window.setLanguage('pl');await new Promise(resolve=>setImmediate(resolve));
 assert.equal(server.rows.get('A').language,'pl');
 const second=browser(server);await second.context.ppRestoreTeacherAppearance({id:'A'});
 assert.equal(second.values().language,'pl');
 second.context.window.setLanguage('en');await new Promise(resolve=>setImmediate(resolve));
 assert.equal(server.rows.get('A').language,'en');
});
