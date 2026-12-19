const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');

const source=readFileSync(join(__dirname,'../legacy/js/app.js'),'utf8');
const part=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
function fixture(path){
 const calls=[];
 const document={documentElement:{dataset:{theme:'light'}},
  querySelector:selector=>selector==='meta[name="pp-wallpaper-path"]'&&path?{content:path}:null};
 const supabaseClient={storage:{from(bucket){
  assert.equal(bucket,'classroom-backgrounds');
  return {getPublicUrl(name){calls.push(name);return {data:{publicUrl:'https://storage.invalid/'+encodeURIComponent(name)}};}};
 }}};
 const api=vm.runInNewContext(
  part('const ppStudentBackgrounds=', 'let ppAppearanceReady=')+
  part('function ppResolveWallpaper(', 'function ppApplyStudentBackground(')+
  part('function ppResolveTeacherWallpaper(', 'function ppApplyTeacherWallpaper(')+
  ';({student:ppStudentBackgroundImage,teacher:ppTeacherWallpaperImage,keys:Object.keys(ppStudentBackgrounds)})',
  {document,supabaseClient});
 return {api,document,calls};
}

test('configured gallery and both automatic themes use only static wallpaper paths',()=>{
 const prefix='/profiprofit-staging/pp416/wallpapers/';
 const {api,document,calls}=fixture(prefix);
 const files=new Set();
 for(const theme of ['light','dark']){
  document.documentElement.dataset.theme=theme;
  for(const image of [api.teacher('automatic'),api.student('automatic'),api.teacher('dark'),api.teacher('lavender'),
   ...api.keys.filter(k=>k.startsWith('wallpaper-')).map(k=>api.student(k))]){
   assert.ok(image.startsWith('url("'+prefix));
   files.add(image.split('/').pop().split('.png')[0]);
  }
 }
 assert.equal(files.size,12);
 assert.deepEqual(calls,[]);
 assert.equal(api.teacher('default'),'none');
 assert.match(api.student('cars'),/^url\("data:image\/svg/);
});

test('absent or external paths keep original Storage URLs and cache versions',()=>{
 for(const path of [undefined,'https://other.invalid/','//other.invalid/','/../outside/']){
  const {api}=fixture(path);
  assert.equal(api.student('automatic'),'url("https://storage.invalid/Soft%20Lavender%20Wave%20Ribbons.png?v=20261126-3")');
  assert.equal(api.teacher('dark'),'url("https://storage.invalid/Luminous%20Indigo%20Wave%20Ribbons.png")');
 }
});
