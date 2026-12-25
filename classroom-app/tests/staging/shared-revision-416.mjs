import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';

// Same #384 workload for both arms. Only the pilot has a hint to lose.
export async function compareShared({pilot,t,s,S,url,report,edit,expectAnswer,until,closeStudentSocket,navigations}){
 const views=[t,s];
 const stats=report.shared={pilot,hints:0,dropped:0,conditional:0};
 for(const v of views){
  await v.page.locator('.mb-shared-sync').first().waitFor({state:'attached'});
  v.page.on('request',req=>{
   if(req.method()==='POST'&&req.url()===url+'/rest/v1/rpc/pp384_read_transport'&&req.postDataJSON().p_if_revision>0)stats.conditional++;
  });
 }
 let drop=false;
 for(const v of views)await v.page.route(url+'/rest/v1/rpc/platform_live_dispatch',route=>{
  const r=route.request();
  const data=r.method()==='POST'?r.postDataJSON()?.p_payload:null;
  if(data?.revisionChanged){
   if(data.type!=='live-answer'||data.revisionChanged!==true||Object.keys(data).length!==2){
    stats.invalid=true;
    return route.abort();
   }
   stats.hints++;
   if(drop&&v===t){
    drop=false;
    stats.dropped++;
    return route.abort('failed');
   }
  }
  return route.fallback();
 });
 const answers=async (first,second)=>{
  for(const v of views){
   await expectAnswer(v,0,first);
   await expectAnswer(v,1,second);
  }
 };
 const grades=async count=>{
  for(const v of views)await until(async()=>await v.page.locator('.mb-typed-answer[data-result="correct"]').count()===count);
 };
 const start=Date.now();
 async function at(second,label){
  stats.phase=label;
  const wait=start+second*1000-Date.now();
  assert(wait>0);
  await sleep(wait);
  return Date.now();
 }
 const first=await at(210,'first answer');
 report.quiet=structuredClone({http:report.http,frames:report.frames});
 await edit(s,0,'drink');
 await expectAnswer(t,0,'drink');
 stats.firstMs=Date.now()-first;
 const simultaneous=await at(222,'concurrent edits');
 await Promise.all([edit(t,0,'milk'),edit(s,1,'tea')]);
 await answers('milk','tea');
 stats.concurrentMs=Date.now()-simultaneous;
 const missed=await at(236,'missed notification');
 drop=pilot;
 await edit(t,0,'drink');
 await answers('drink','tea');
 stats.missedMs=Date.now()-missed;
 assert.equal(stats.dropped,pilot?1:0);
 const check=await at(249,'Check');
 await t.page.locator('.mb-inline-check button.primary').click();
 await grades(2);
 stats.checkMs=Date.now()-check;
 const reload=await at(262,'F5');
 await Promise.all(views.map(v=>v.page.reload({waitUntil:'domcontentloaded'})));
 await answers('drink','tea');
 await grades(2);
 await until(()=>S.joined>=2&&report.sockets.teacher.joined>=2);
 stats.reloadMs=Date.now()-reload;
 await at(276,'offline');
 const before={...S},loads=navigations();
 await s.ctx.setOffline(true);
 await closeStudentSocket();
 await edit(t,1,'coffee');
 await sleep(3000);
 assert.equal(await s.fields.nth(1).inputValue(),'tea');
 stats.phase='reconnect';
 const returned=Date.now();
 const read=s.page.waitForRequest(r=>r.method()==='POST'&&r.url()===url+'/rest/v1/rpc/pp384_read_transport').then(()=>Date.now()-returned);
 await s.ctx.setOffline(false);
 stats.readMs=await read;
 await answers('drink','coffee');
 stats.answerMs=Date.now()-returned;
 await grades(0);
 await until(()=>S.closed>before.closed&&S.joined>before.joined);
 stats.rejoinedMs=Date.now()-returned;
 await at(300,'finish');
 await answers('drink','coffee');
 assert.equal(navigations(),loads);
 assert(stats.conditional>0&&!stats.invalid&&!report.failures);
 assert.equal(stats.hints,pilot?6:0);
 assert(!report.http.progress?.calls?.save_snapshot_progress);
 report.checks.push('concurrent edits','Check','F5','reconnect','grade invalidation');
}
