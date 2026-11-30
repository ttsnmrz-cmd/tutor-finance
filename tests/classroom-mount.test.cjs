const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');
const source=readFileSync(require('node:path').join(__dirname,'../legacy/js/app.js'),'utf8');
const section=source.slice(source.indexOf('// Mount Classroom only'),source.indexOf('// Homework uses the existing public cabinet'));
function fixture(){
 const element=hidden=>({classList:{hidden,contains(x){return x==='hidden'&&this.hidden},add(x){if(x==='hidden')this.hidden=true},remove(x){if(x==='hidden')this.hidden=false}},replaceChildren(){this.textContent=''},textContent:''});
 const elements={'teacher-main':element(true),'tab-materials':element(false),'classroom-materials-root':element(false),'native-materials-fallback':element(true)};
 let mounts=0,unmounts=0,fallbacks=0;
 const ctx={URLSearchParams,location:{search:''},window:{currentUser:null},document:{getElementById:id=>elements[id]},supabaseClient:{},homeworkText:e=>e,console,loadNativeMaterials:async()=>{fallbacks++}};
 vm.createContext(ctx);vm.runInContext(section,ctx);
 return {ctx,elements,auth(id='teacher'){ctx.window.currentUser={id};elements['teacher-main'].classList.remove('hidden')},install(){ctx.window.mountProfiProfitMaterials=()=>{mounts++;return ()=>{unmounts++}}},counts:()=>({mounts,unmounts,fallbacks})};
}
test('bundle arriving before auth does not mount legacy or React library',async()=>{
 const f=fixture();f.install();
 await f.ctx.loadIntegratedMaterials();
 assert.deepEqual(f.counts(),{mounts:0,unmounts:0,fallbacks:0});
 f.auth();await f.ctx.loadIntegratedMaterials();await f.ctx.loadIntegratedMaterials();
 assert.deepEqual(f.counts(),{mounts:1,unmounts:0,fallbacks:0});
 assert.equal(f.elements['native-materials-fallback'].classList.hidden,true);
});
test('auth arriving first waits for assets, successful mount clears stale fallback',async()=>{
 const f=fixture();f.auth();await f.ctx.loadIntegratedMaterials();
 assert.equal(f.counts().fallbacks,0);
 f.elements['native-materials-fallback'].classList.remove('hidden');
 f.install();await f.ctx.loadIntegratedMaterials();
 assert.equal(f.counts().mounts,1);
 assert.equal(f.elements['native-materials-fallback'].classList.hidden,true);
 f.ctx.resetIntegratedMaterials();assert.equal(f.counts().unmounts,1);
});
test('only explicit asset failure falls back; student links never mount teacher library',async()=>{
 const f=fixture();f.auth();f.ctx.location.search='?token=test';f.ctx.classroomAssetsFailed();await f.ctx.loadIntegratedMaterials();
 assert.equal(f.counts().fallbacks,0);
 f.ctx.location.search='';await f.ctx.loadIntegratedMaterials();assert.equal(f.counts().fallbacks,1);
 f.install();await f.ctx.loadIntegratedMaterials();
 assert.equal(f.elements['native-materials-fallback'].classList.hidden,true);
});
