import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('worker SQL is private, lease guarded, bounded and does not install cron',()=>{
 const s=read('legacy/supabase/drafts/20261210_google_calendar_worker.sql');
 for(const g of ["FOR UPDATE OF t SKIP LOCKED","lease_until>ts","lease_id=p_lease","m.generation IS DISTINCT FROM p_generation","t.mode='google'","t.setup='active'","t.health IN ('ready','unavailable')","interval '3 minutes'","interval '5 minutes'","least(60","FROM PUBLIC,anon,authenticated","TO service_role"])assert.ok(s.includes(g),g);
 assert.doesNotMatch(s,/cron\.schedule|UPDATE public\.lessons|INSERT INTO public\.lessons/i);
});
test('worker checks single-use dispatch token and defaults to dry run before execution',()=>{
 const s=read('legacy/supabase/functions/google-calendar-worker/index.ts');const shared=read('legacy/supabase/functions/_shared/google-calendar-worker.ts');
 assert.ok(s.indexOf('X-Calendar-Worker-Token')<s.indexOf('executeCalendarWorker({apply})'));
 assert.ok(s.indexOf('GOOGLE_CALENDAR_WORKER_ENABLED')<s.indexOf('executeCalendarWorker({apply})'));
 assert.ok(s.includes('GOOGLE_CALENDAR_WORKER_APPLY_ENABLED')&&s.includes('==="true"'));
 assert.ok(shared.includes('AbortSignal.timeout(20000)')&&shared.includes('runCalendarPilot')&&shared.includes('pp_google_calendar_worker_finish'));
 assert.doesNotMatch(s,/console\.log|console\.error/);
});

test('foreground and cron share targeted claim and same runner; native metadata rides existing access RPC',()=>{const sql=read('legacy/supabase/drafts/20261210_google_calendar_worker.sql'),edge=read('legacy/supabase/functions/google-calendar-connect/index.ts'),shared=read('legacy/supabase/functions/_shared/google-calendar-worker.ts');for(const s of ['p_teacher IS NULL OR t.teacher_id=p_teacher','CASE WHEN p_force THEN 15 ELSE 60 END','calendarSync','get_platform_access_state'])assert.ok(sql.includes(s),s);assert.ok(edge.includes('executeCalendarWorker({teacherId,force:body.force'));assert.ok(edge.includes('use_shared_worker'));assert.ok(shared.includes('p_teacher:teacherId,p_force:force'));});

test('native foreground skips worker, uses existing access response, no interval',()=>{const ui=read('legacy/js/google-calendar-integration.js'),access=read('legacy/js/platform-access.js'),app=read('legacy/js/app.js');assert.ok(ui.includes("syncMode?.mode!=='google'"));assert.ok(ui.includes("action:'refresh_schedule'"));assert.ok(ui.includes("force?15000:60000"));assert.ok(access.includes("data?.calendarSync"));assert.ok(app.includes("if(t==='dashboard')void window.ppGoogleCalendarRefresh?.()"));assert.doesNotMatch(ui,/setInterval\(/);});

test('sync indicator mounts on an older shell, stays inline and is hidden for native teachers',()=>{
 const nodes=new Map();
 function el(tag){
  const flags=new Set(),children=[],attrs={};
  return {tag,children,attrs,id:'',className:'',textContent:'',parentNode:{},disabled:false,style:{},
   classList:{add:k=>flags.add(k),toggle:(k,on)=>on?flags.add(k):flags.delete(k),contains:k=>flags.has(k)},
   setAttribute:(k,v)=>{attrs[k]=v;},addEventListener(){},append(...x){for(const c of x){children.push(c);c.parentNode=this;if(c.id)nodes.set(c.id,c);}},
   querySelector:q=>children.find(c=>q==='button'?c.tag==='button':q==='[data-sync-label]'&&Object.hasOwn(c.attrs,'data-sync-label')),
   insertAdjacentElement:(where,x)=>{assert.equal(where,'beforebegin');nodes.set(x.id,x);}
  };
 }
 const range=el('p');range.id='week-range';nodes.set(range.id,range);
 const window={PP_GOOGLE_CALENDAR_ENABLED:true,currentUser:{id:'teacher-a'},getLanguage:()=>'en',addEventListener(){}};
 vm.runInNewContext(read('legacy/js/google-calendar-integration.js'),{window,document:{getElementById:id=>nodes.get(id),createElement:el},Date,Intl});
 window.ppGoogleCalendarAccessState('teacher-a',{mode:'native'});
 assert.equal(nodes.has('pp-google-calendar-sync'),false);
 window.ppGoogleCalendarAccessState('teacher-a',{mode:'google',health:'ready'});
 const root=nodes.get('pp-google-calendar-sync'),line=nodes.get('pp-calendar-date-line');assert.ok(root);assert.equal(root.parentNode,line);assert.equal(range.parentNode,line);assert.match(line.style.cssText,/white-space:nowrap/);assert.match(root.querySelector('button').style.cssText,/border:0/);
 window.ppGoogleCalendarRenderSync();assert.equal(nodes.get('pp-google-calendar-sync'),root);
 nodes.delete('pp-google-calendar-sync');window.ppGoogleCalendarRenderSync();assert.ok(nodes.get('pp-google-calendar-sync'));
 window.ppGoogleCalendarAccessState('teacher-a',{mode:'native'});assert.equal(nodes.get('pp-google-calendar-sync').style.display,'none');
});

test('scheduler dispatch is due-only and uses private one-time token without exposing raw secret',()=>{const sql=read('legacy/supabase/drafts/20261210_google_calendar_scheduler.sql'),edge=read('legacy/supabase/functions/google-calendar-worker/index.ts');for(const s of ['REVOKE ALL ON TABLE net.http_request_queue FROM PUBLIC,anon,authenticated','extensions.gen_random_bytes(32)','extensions.digest(token','consumed_at IS NULL','expires_at>clock_timestamp()','interval \'90 seconds\'','w.next_run_at<=ts','pg_try_advisory_xact_lock','TO service_role'])assert.ok(sql.includes(s),s);assert.doesNotMatch(sql,/cron\.schedule/);assert.ok(edge.includes('pp_google_calendar_worker_authorize'));assert.ok(edge.includes('data===true'));});

test('direct scheduler signs requests in Vault and never uses pg_net or an embedded credential',()=>{const sql=read('legacy/supabase/drafts/20261210_google_calendar_scheduler_direct.sql');for(const s of ["vault.create_secret","vault.decrypted_secrets","extensions.hmac(payload,signing_key,'sha256')","ON CONFLICT(token_hash) DO NOTHING","interval '90 seconds'","CURLOPT_SSL_VERIFYPEER","extensions.http(ROW","w.next_run_at<=ts","TO service_role"])assert.ok(sql.includes(s),s);assert.doesNotMatch(sql,/net\.http_post|cron\.schedule/);});
