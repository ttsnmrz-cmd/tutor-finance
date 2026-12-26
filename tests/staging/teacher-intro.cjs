// Run only against the loopback staging fixture in docs/teacher-intro.md.
const {chromium}=require('playwright-core');
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const origin='http://127.0.0.1:8246';
const id=(kind,n)=>kind+'0000000-0000-4000-8000-00000000000'+n;
const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
function jwt(n){
  const payload=encode({alg:'HS256',typ:'JWT'})+'.'+encode({role:'authenticated',sub:id(1,n),exp:Math.floor(Date.now()/1000)+600});
  return payload+'.'+crypto.createHmac('sha256',process.env.INTRO_TEST_SECRET).update(payload).digest('base64url');
}
async function run(browser,n,student,width,lang,theme){
 const p=await browser.newPage({viewport:{width,height:940}});
 p.setDefaultTimeout(6000);
 const name=n===1?'Anna':'Boris';
 const session=student?null:{access_token:jwt(n),refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+600,user:{id:id(1,n),user_metadata:{}}};
 await p.addInitScript(({session,lang,theme})=>{
  localStorage.setItem('profiprofit-language',lang);
  localStorage.setItem('profiprofit-theme',theme);
  if(session)localStorage.setItem('sb-127-auth-token',JSON.stringify(session));
 },{session,lang,theme});
 await p.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url()),path=url.pathname;
  if(url.hostname==='cdn.jsdelivr.net'&&path.includes('supabase-js'))return r.fulfill({path:process.env.INTRO_SUPABASE_JS});
  if(url.hostname==='cdn.jsdelivr.net'&&path.includes('tailwindcss'))return r.fulfill({path:process.env.INTRO_TAILWIND_JS});
  if(url.origin!==origin)return r.abort();
  if(req.resourceType()==="document")return r.fulfill({path:"index.html"});
  if(path.startsWith('/legacy/js/config.'))return r.fulfill({contentType:'text/javascript',body:fs.readFileSync('legacy/js/config.js','utf8')
   .replace(/^const SUPABASE_URL = .*$/m,"const SUPABASE_URL = location.origin;")
   .replace(/^const SUPABASE_KEY = .*$/m,"const SUPABASE_KEY = 'test-only';")});
  if(!path.startsWith('/rest/v1/'))return r.continue();
  if(['/rpc/manage_teacher_intro','/rpc/get_secure_teacher_intro'].includes(path.slice(8))){
   const headers={'Content-Type':'application/json'};
   if(!student)headers.Authorization=req.headers().authorization;
   const res=await fetch('http://127.0.0.1:8245'+path.slice(8),{method:'POST',headers,body:req.postData()});
   return r.fulfill({status:res.status,contentType:'application/json',body:await res.text()});
  }
  const fixtures={get_secure_student_appearance:{theme,language:lang,wallpaper:'none'},profiles:[{id:id(1,n),name,timezone:'UTC'}],get_platform_access_state:{is_admin:false,access_status:'active'},
    get_secure_student_cabinet:{student:{id:id(2,n),name:'Student '+n,timezone:'UTC'},lessons:[],payments:[]}};
  return r.fulfill({json:fixtures[path.split('/').pop()]??[]});
 });
 p.on('pageerror',e=>console.warn(e.message.slice(0,100)));
 await p.goto(origin+'/?'+(student?'token='+id(3,n):''),{waitUntil:'domcontentloaded'});
 const modal=p.locator('#pp-teacher-intro');
 const action=key=>modal.locator('[data-intro-action="'+key+'"]');
 const field=key=>modal.locator('[name="'+key+'"]');
 const open=async()=>{
  if(student){
   await p.locator('.pp-student-settings-trigger').click();
   await p.locator('.pp-student-settings-item').first().click();
  }else{
   if(width<=768){await p.locator('#pp-mobile-menu').click();await p.locator('.pp-mobile-profile-entry').click();}
   else await p.locator('#profile-menu-button').click();
   await p.locator('[data-intro-editor]').click();
  }
  await modal.waitFor();
  await modal.locator(student?'article, div > p.pp-intro-hint':'fieldset').first().waitFor();
  assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 };
 const save=async key=>{
  const response=p.waitForResponse(r=>r.url().endsWith('/manage_teacher_intro'));
  await action(key).click();
  const res=await response;
  assert.equal(res.status(),200);
  await modal.locator('fieldset:enabled').waitFor();
 };
 return {p,open,modal,field,action,save};
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const shot=async (ctx,label)=>{
  if(process.env.INTRO_SHOTS)await ctx.modal.screenshot({path:process.env.INTRO_SHOTS+'/'+label+'.png'});
 };
 const teachers=[],students=[];
 for(const n of [1,2]){
  const t=await run(browser,n,false,n===1?1280:390,n===1?'ru':'en',n===1?'light':'dark');
  teachers[n]=t;
  await t.open();
  assert.equal(await t.field('name').inputValue(),n===1?'Anna':'Boris');
  await t.field('bio').fill(n===1?'Помогаю заговорить по-английски.':'Polish for travel and work.');
  await t.field('education').fill(n===1?'Варшавский университет':'University of Warsaw');
  await t.action('addLink').click();
  await t.field('label').fill('Dictionary '+n);
  await t.field('url').fill('javascript:alert(1)');
  await t.action('preview').click();
  assert.equal(await t.modal.locator('article').count(),0);
  await t.field('url').fill('https://example.org/'+n);
  const png=await t.p.evaluate(n=>{
    const c=document.createElement('canvas'),g=c.getContext('2d');
    c.width=c.height=640;g.fillStyle=n===1?'#594292':'#376558';g.fillRect(0,0,640,640);
    g.font='bold 320px sans-serif';g.fillStyle='white';g.fillText(n===1?'A':'B',200,430);
    return c.toDataURL().split(',')[1];
  },n);
  await t.field('photo').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await t.modal.locator('img:visible').waitFor();
  await shot(t,'teacher'+n);
  await t.action('preview').click();
  assert.equal(await t.modal.locator('article img').evaluate(async e=>{await e.decode();return e.naturalWidth}),512);
  await shot(t,'preview'+n);
  await t.action('back').click();
  await t.save('save');
  await t.p.reload();
  await t.open();
  assert.equal(await t.field('label').inputValue(),'Dictionary '+n);
  const student=await run(browser,n,true,n===1?390:820,n===1?'ru':'pl',n===1?'dark':'light');
  students[n]=student;
  await student.open();
  assert.equal(await student.modal.locator('article').count(),0);
  await student.action('close').click();
  await t.save('publish');
  console.log('draft, preview and publication',n);
 }
 async function check(n){
  const s=students[n];
  await s.open();
  const card=s.modal.locator('article');
  assert.equal(await card.locator('h3').innerText(),n===1?'Anna':'Boris');
  assert.equal(await card.locator('a').getAttribute('href'),'https://example.org/'+n);
  assert.equal(await card.locator('img').getAttribute('src'),await teachers[n].modal.locator('img').getAttribute('src'));
  assert.doesNotMatch(await card.innerText(),/private-|draft only/);
  assert.equal(await s.modal.locator('input,textarea').count(),0);
  await shot(s,'student'+n);
  await s.action('close').click();
 }
 await teachers[1].field('bio').fill('draft only');
 await teachers[1].save('save');
 await check(1); await check(2);
 await teachers[1].save('hide');
 await students[1].open();
 assert.equal(await students[1].modal.locator('article').count(),0);
 await check(2);
 console.log('PASS student isolation, unpublished edits and independent hiding');
 }finally{await browser.close()}
})();
