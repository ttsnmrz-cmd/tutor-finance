// Run only against the loopback staging fixture in docs/teacher-intro.md.
const {chromium}=require('playwright-core');
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const origin='http://127.0.0.1:8251';
const id=(kind,n)=>kind+'0000000-0000-4000-8000-00000000000'+n;
const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
function jwt(n){
  const payload=encode({alg:'HS256',typ:'JWT'})+'.'+encode({role:'authenticated',sub:id(1,n),exp:Math.floor(Date.now()/1000)+600});
  return payload+'.'+crypto.createHmac('sha256',process.env.INTRO_TEST_SECRET).update(payload).digest('base64url');
}
async function run(browser,n,student,width,lang,theme){
 const p=await browser.newPage({viewport:{width,height:940}});
 p.setDefaultTimeout(6000);
 await p.context().grantPermissions(['clipboard-read','clipboard-write'],{origin});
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
  if(['/rpc/get_my_plan_state','/rpc/manage_teacher_intro','/rpc/get_secure_teacher_intro'].includes(path.slice(8))){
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
 const field=key=>['bio','education'].includes(key)?modal.locator('[data-intro-field='+key+'] .rich-editor'):modal.locator('[name="'+key+'"]');
 const open=async()=>{
  if(student){
   await p.locator('.pp-student-settings-trigger').click();
   const title=await p.evaluate(()=>window.ppSharedMessage('teacherIntro.title'));
   const about=p.locator('.pp-student-settings-menu').getByRole('button',{name:title,exact:true});
   await p.evaluate(()=>document.fonts.ready);
   assert.ok(await about.evaluate(button=>button.offsetHeight===button.parentElement.querySelector('.pp-student-language-row').offsetHeight));
   await about.click();
  }else{
   if(width<=768){await p.locator('#pp-mobile-menu').click();await p.locator('.pp-mobile-profile-entry').click();}
   else await p.locator('#profile-menu-button').click();
   assert.equal(await p.locator('[data-intro-editor]').count(),0);
   await p.locator('#profile-menu [onclick*="settings"]').click();
   await p.locator('#settings-tab-profile').click();
   assert.equal(await p.locator('#settings-profile > section#pp-teacher-intro').count(),1);
   assert.equal(await p.locator('dialog#pp-teacher-intro').count(),0);
  }
  await modal.waitFor();
  await modal.locator(student?'article, div > p.pp-intro-hint':'fieldset').first().waitFor();
  assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 };
 const save=async key=>{
  const response=p.waitForResponse(r=>r.url().endsWith('/functions/v1/teacher-intro'));
  await action(key).click();
  const res=await response;
  assert.equal(res.status(),200);
  await modal.locator('fieldset:enabled').waitFor();
 };
 return {p,open,modal,field,action,save};
}
async function copied(ctx,url){
 await ctx.p.bringToFront();
 await ctx.action('copy').click();
 await ctx.p.waitForFunction(value=>navigator.clipboard.readText().then(x=>x===value),url);
}
function isolated([path,ref,auth,cookie]){
 // The self-hosted font can receive only the static stylesheet as referrer.
 return !auth&&!cookie&&(!ref||(path.endsWith('.ttf')&&ref.startsWith(origin+'/legacy/css/style.p0-')&&!/student|token/i.test(ref)));
}
async function publicRoutes(context){
 const requests=[];
 await context.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  requests.push([url.pathname,req.headers().referer,req.headers().authorization,req.headers().cookie]);
  if(url.hostname==='example.org')return r.fulfill({body:'External'});
  if(url.origin!==origin)return r.abort();
  if(url.pathname==='/legacy/js/intro-public-config.js')return r.fulfill({
    contentType:'text/javascript',body:"window.ppIntroConfig={endpoint:'/rest/v1/rpc/get_public_teacher_intro',key:'test-only'};"
  });
  if(url.pathname==='/rest/v1/rpc/get_public_teacher_intro'){
   assert.deepEqual(Object.keys(req.postDataJSON()),['p_slug']);
   const res=await fetch('http://127.0.0.1:8245/rpc/get_public_teacher_intro',{
    method:'POST',headers:{'Content-Type':'application/json'},body:req.postData()});
   assert.match(res.headers.get('cache-control'),/no-store/);
   const data=await res.json();
   if(data?.withdrawn)assert.deepEqual(data,{withdrawn:true});
   else if(data)assert.deepEqual(Object.keys(data).sort(),['bio','bioHtml','docs','education','educationHtml','name','photo','telegram']);
   return r.fulfill({json:data,headers:{'Cache-Control':'private, no-store'}});
  }
  return r.continue();
 });
 return requests;
}
// Pure UI boundary checks. Real account totals are verified separately in SQL.
async function checkPlanAttention(page){
 const results=await page.evaluate(()=>{
  const id=window.currentUser.id;
  const targets=['#pp-mobile-menu','#profile-menu-button','.pp-mobile-profile-entry','#profile-settings-entry','#settings-tab-plan'].map(s=>document.querySelector(s));
  const size=()=>targets.map(el=>[el.offsetWidth,el.offsetHeight]);
  const before=JSON.stringify(size());
  for(const plan of ['demo','paid']){
   window.ppApplyTeacherPlan(id,{plan,storage_bytes:125,storage_alert_bytes:100});
   const notice=document.querySelector('#settings-storage-notice');
   if(notice.hidden||!document.querySelector('#settings-storage-used').textContent.includes('125'))throw Error('Missing overage');
   for(const link of document.querySelectorAll('#plan-action,#plan-renew,#plan-question,#settings-storage-action')){
    const url=new URL(link.href);
    if(url.protocol!=='mailto:'||url.pathname!=='profiprofit.com@gmail.com'||!url.searchParams.get('subject')||url.searchParams.size!==1)throw Error('Plan actions must only draft a support email');
   }
  }
  return [[79,8],[80,8],[94,7],[95,7],[null,2],[null,3],[null,7],[null,8],[80,1],[null,null]].map(([used,days])=>{
   const d=new Date();
   d.setDate(d.getDate()+days);
   window.ppApplyTeacherPlan(id,{storage_bytes:used,storage_alert_bytes:used===null?null:100,trial_ends_on:days===null?null:d.toLocaleDateString('sv-SE')});
   const levels=new Set(targets.map(el=>el.dataset.planAttention||''));
   if(levels.size!==1||JSON.stringify(size())!==before)throw Error('Inconsistent indicators or shifted controls');
   return [...levels][0];
  });
 });
 assert.deepEqual(results,['','warning','warning','critical','critical','warning','warning','','critical','']);
}
async function checkSettingsFocus(t){
 const page=t.p, rail=page.locator('.pp-settings-tabs');
 await page.evaluate(()=>document.fonts.ready);
 await rail.locator('[aria-selected=true]').hover();
 const states=await rail.evaluate(el=>{
  const color=value=>{
   const ctx=document.createElement('canvas').getContext('2d');
   ctx.fillStyle=value;ctx.fillRect(0,0,1,1);
   const [r,g,b,a]=ctx.getImageData(0,0,1,1).data;
   const lin=x=>(x/=255)<=.04045?x/12.92:((x+.055)/1.055)**2.4;
   return {l:.2126*lin(r)+.7152*lin(g)+.0722*lin(b),a};
  };
  const surface=getComputedStyle(el.closest('#tab-settings'));
  const student=getComputedStyle(document.querySelector('#tab-students'));
  for(const key of ['backgroundColor','backdropFilter','opacity','borderBottom']){
   if(surface[key]!==student[key])throw Error('Settings surface differs: '+key);
  }
  const panel=color(surface.backgroundColor);
  const dark=document.documentElement.dataset.theme==='dark';
  return [...el.children].map(btn=>{
   const css=getComputedStyle(btn),bg=color(css.backgroundColor),fg=color(css.color);
   const l=bg.a?bg.l:(panel.a?panel.l:(dark?0:1));
   return {contrast:(Math.max(l,fg.l)+.05)/(Math.min(l,fg.l)+.05),opaque:fg.a===255&&css.opacity==='1',
    filled:btn.ariaSelected==='true'?bg.a===255&&css.borderBottomWidth==='2px':true,
    metrics:[btn.offsetHeight,css.fontSize,css.padding,css.fontWeight],grow:css.flexGrow};
  });
 });
 for(const s of states){
  assert.ok(s.opaque&&s.filled&&s.contrast>=4.5,JSON.stringify(s));
  assert.deepEqual(s.metrics,states[0].metrics);
  assert.equal(s.grow,'0');
 }
 const frame=t.modal.locator('.rich-frame').first();
 const size=()=>frame.evaluate(el=>[el.offsetWidth,el.offsetHeight]);
 const before=await size();
 await t.field('bio').focus();
 assert.deepEqual(await size(),before);
 assert.equal(await t.field('bio').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
 await page.keyboard.press('Shift+Tab');
 assert.ok(await frame.evaluate(el=>getComputedStyle(el).outlineStyle!=='none'&&
  el.querySelector('.rich-toolbar button:focus-visible')&&getComputedStyle(document.activeElement).outlineStyle!=='none'));
 assert.deepEqual(await size(),before);
}
async function fileAccess(id,slug,n,status){
 const headers={'Content-Type':'application/json'};
 if(n)headers.Authorization='Bearer '+jwt(n);
 const response=await fetch(origin+'/functions/v1/teacher-intro',{method:'POST',headers,body:JSON.stringify({id,slug})});
 assert.equal(response.status,status);
 assert.match(response.headers.get('cache-control'),/no-store/);
 if(status===200)assert.equal(response.headers.get('content-type'),'image/png');
 await response.arrayBuffer();
}
const documents=[];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const shot=async (ctx,label)=>{
  if(process.env.INTRO_SHOTS)await ctx.modal.screenshot({path:process.env.INTRO_SHOTS+'/'+label+'.png'});
 };
 const teachers=[],students=[],urls=[];
 const guest=await browser.newPage({viewport:{width:390,height:900},locale:'ru-RU'});
 const requests=await publicRoutes(guest.context());
 for(const n of [1,2]){
  const t=await run(browser,n,false,n===1?1280:390,n===1?'ru':'en',n===1?'light':'dark');
  teachers[n]=t;
  await t.open();
  await checkSettingsFocus(t);
  await checkPlanAttention(t.p);
  assert.equal(await t.field('name').inputValue(),n===1?'Anna':'Boris');
  await t.field('bio').fill(n===1?'Помогаю заговорить по-английски.':'Polish for travel and work.');
  await t.field('education').fill(n===1?'Варшавский университет':'University of Warsaw');
  await t.field('telegram').fill('@teacher_'+n);
  await t.field('education').evaluate((node,n)=>{
   node.innerHTML='<strong>Degree</strong> <a href="https://example.org/'+n+'">University</a>';
   node.dispatchEvent(new Event('input',{bubbles:true}));
  },n);
  const png=await t.p.evaluate(n=>{
    const c=document.createElement('canvas'),g=c.getContext('2d');
    c.width=c.height=640;g.fillStyle=n===1?'#594292':'#376558';g.fillRect(0,0,640,640);
    g.font='bold 320px sans-serif';g.fillStyle='white';g.fillText(n===1?'A':'B',200,430);
    return c.toDataURL().split(',')[1];
  },n);
  await t.field('photo').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await t.modal.locator('img:visible').waitFor();
  await t.modal.locator('.dc-chooser').setInputFiles({name:'Diploma'+n+'.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await t.modal.locator('.dc-name').waitFor();
  await shot(t,'teacher'+n);
  await t.action('preview').click();
  assert.equal(await t.modal.locator('article header img').evaluate(async e=>{await e.decode();return e.naturalWidth}),512);
  await shot(t,'preview'+n);
  await t.action('back').click();
  await t.save('save');
  await t.p.reload();
  await t.open();
  assert.equal(await t.modal.locator('.dc-name').innerText(),'Diploma'+n);
  const state=await fetch('http://127.0.0.1:8245/rpc/manage_teacher_intro',{
   method:'POST',headers:{Authorization:'Bearer '+jwt(n),'Content-Type':'application/json'},body:JSON.stringify({p_action:'load'})
  }).then(r=>r.json());
  const doc=documents[n]=state.draft.docs[0].id;
  await fileAccess(doc,null,n,200);
  await fileAccess(doc,null,3-n,404);
  await fileAccess(doc,null,null,404);
  const forged=new FormData();
  forged.set('action','save');
  forged.set('profile',JSON.stringify(state.draft));
  assert.equal((await fetch(origin+'/functions/v1/teacher-intro',{method:'POST',headers:{Authorization:'Bearer '+jwt(3-n)},body:forged})).status,400);
  const student=await run(browser,n,true,n===1?390:820,n===1?'ru':'pl',n===1?'dark':'light');
  students[n]=student;
  await student.open();
  assert.equal(await student.modal.locator('article').count(),0);
  assert.equal(await student.action('share').count(),0);
  await student.action('close').click();
  assert.equal(await t.action('copy').count(),0);
  assert.equal(await t.modal.locator('[readonly]').count(),0);
  await t.save('publish');
  const panel=t.modal.locator('.pp-intro-public');
  urls[n]=await panel.locator('[readonly]').inputValue();
  assert.match(urls[n],/^http:\/\/127\.0\.0\.1:8251\/t\/#[a-f0-9]{32}$/);
  await copied(t,urls[n]);
  assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  if(process.env.INTRO_SHOTS)await panel.screenshot({path:process.env.INTRO_SHOTS+'/panel'+n+'.png'});
  await t.action('preview').click();
  assert.equal(await t.modal.locator('article h3').innerText(),n===1?'Anna':'Boris');
  assert.ok(await t.action('share').evaluate(button=>{
   const probe=document.createElement('span');
   probe.style.backgroundColor='var(--intro-action)';
   button.append(probe);
   const matches=getComputedStyle(probe).backgroundColor===getComputedStyle(button).backgroundColor;
   probe.remove();
   return matches;
  }));
  await t.action('back').click();
  console.log('draft, preview and publication',n);
 }
 async function check(n,s=students[n]){
  await s.open();
  const card=s.modal.locator('article');
  assert.equal(await card.locator('h3').innerText(),n===1?'Anna':'Boris');
  assert.equal(await card.locator('section a').getAttribute('href'),'https://example.org/'+n);
  assert.equal(await card.locator('header img').getAttribute('src'),await teachers[n].modal.locator('.pp-intro-portrait img').getAttribute('src'));
  assert.doesNotMatch(await card.innerText(),/private-|draft only/);
  assert.equal(await s.modal.locator('input,textarea').count(),0);
  assert.ok((await s.modal.boundingBox()).width<=460);
  assert.ok(await s.action('share').evaluate(btn=>btn.offsetWidth<btn.parentElement.offsetWidth));
  assert.equal(await s.p.evaluate(()=>window.ppIntroCard({name:'Anna',bio:' ',education:' ',links:[]}).querySelectorAll('h4,p,ul').length),0);
  assert.equal(await card.locator('[data-intro-action=contact]').getAttribute('href'),'https://t.me/teacher_'+n);
  assert.equal(await card.locator('strong').innerText(),'Degree');
  await card.locator('.dc-open').click();
  await s.p.locator('.dc-view img').waitFor();
  await s.p.keyboard.press('Escape');
  await shot(s,'student'+n);
  assert.equal(await s.action('open').count()+await s.action('copy').count(),0);
  await s.p.bringToFront();
  await s.p.evaluate(()=>{
   Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
   return navigator.clipboard.writeText('unchanged');
  });
  await s.action('share').click();
  await s.p.waitForFunction(value=>navigator.clipboard.readText().then(x=>x===value),urls[n]);
  assert.equal(await s.modal.locator('[role=status]').innerText(),await s.p.evaluate(()=>ppSharedMessage('teacherIntro.linkCopied')));
  await s.action('close').click();
 }
 assert.notEqual(urls[1],urls[2]);
 const publicDoc=()=>[documents[1],urls[1].split('#')[1],null];
 await fileAccess(...publicDoc(),200);
 await fileAccess(documents[1],urls[2].split('#')[1],null,404);
 await check(1); await check(2);
 const other=await run(browser,3,true,360,'ru','light');
 await check(1,other);
 await other.open();
 await other.p.evaluate(()=>{
  Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{ window.shared=data; }});
  return navigator.clipboard.writeText('unchanged');
 });
 await other.action('share').click();
 assert.deepEqual(await other.p.evaluate(()=>window.shared),{url:urls[1]});
 await other.p.evaluate(()=>Object.defineProperty(navigator,'share',{value:async()=>{throw new DOMException('cancel','AbortError')}}));
 await other.action('share').click();
 assert.equal(await other.p.evaluate(()=>navigator.clipboard.readText()),'unchanged');
 assert.equal(await other.modal.locator('[role=status]').textContent(),'');
 await guest.goto(urls[1]);
 await guest.locator('article').waitFor({timeout:6000});
 assert.equal(await guest.evaluate(()=>document.referrer),'');
 assert.equal(await guest.evaluate(()=>window.opener),null);
 if(process.env.INTRO_SHOTS)await guest.screenshot({path:process.env.INTRO_SHOTS+'/public245.png',fullPage:true});
 await teachers[1].field('bio').fill('Long text '.repeat(60));
 await teachers[1].save('save');
 await guest.bringToFront();
 const html=await (await guest.reload()).text();
 assert.doesNotMatch(html,/token|student|dashboard|balance|crm|Anna|Boris/i);
 await guest.locator('article').waitFor({timeout:5000});
 assert.equal(await guest.locator('article h3').innerText(),'Anna');
 assert.match(await guest.locator('.rich-output').first().innerText(),/Long text/);
 for(const [lang,width] of [['ru',390],['pl',820],['en',1280]]){
  await guest.setViewportSize({width,height:900});
  await guest.selectOption('select',lang);
  assert.ok(await guest.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  if(process.env.INTRO_SHOTS)await guest.screenshot({path:process.env.INTRO_SHOTS+'/card-'+lang+'.png',fullPage:true});
  await guest.locator('header button').click();
 }
 const [external]=await Promise.all([guest.waitForEvent('popup'),guest.locator('article section a').click()]);
 assert.equal(await external.evaluate(()=>document.referrer),'');
 await external.close();
 await guest.locator('.dc-open').click();
 await guest.locator('.dc-view img').waitFor();
 await guest.keyboard.press('Escape');
 assert.ok(requests.every(isolated));
 assert.equal(await guest.locator('article header img').evaluate(async img=>{await img.decode();return img.naturalWidth}),512);
 await teachers[1].save('hide');
 await fileAccess(...publicDoc(),404);
 await students[1].open();
 assert.equal(await students[1].modal.locator('article').count(),0);
 await check(2);
 await teachers[1].field('bio').fill('draft only');
 await teachers[1].save('save');
 await guest.bringToFront();
 await guest.reload();
 await guest.getByText('Профиль снят с публикации').waitFor({timeout:5000});
 assert.equal(await guest.locator('article').count(),0);
 await teachers[1].p.reload();
 await teachers[1].open();
 assert.equal(await teachers[1].field('bio').innerText(),'draft only');
 assert.equal(await teachers[1].modal.locator('.pp-intro-badge').innerText(),'Снят с публикации');
 await teachers[1].save('publish');
 await fileAccess(...publicDoc(),200);
 assert.equal(await teachers[1].modal.locator('[readonly]').inputValue(),urls[1]);
 await guest.bringToFront();
 await guest.reload();
 await guest.getByText('draft only').waitFor();
 await guest.goto(origin+'/t/#invalid');
 await guest.getByText('Профиль недоступен').waitFor();
 await guest.route('**/get_public_teacher_intro',r=>r.abort());
 await guest.goto(urls[1]);
 await guest.getByText(await guest.evaluate(()=>ppSharedMessage('teacherIntro.loadError'))).waitFor();
 console.log('PASS student isolation, public URL, no session forwarding, external link, withdrawal and republication');
 }finally{await browser.close()}
})();
