import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { monitor } from '../scripts/pp416-monitor.mjs';

const env={SUPABASE_PROJECT_REF:'abcdefghijklmnopqrst',SUPABASE_ORG_SLUG:'demo',SUPABASE_ACCESS_TOKEN:'fixture-token'};
const now=new Date('2026-12-19T02:30:00Z');
const start='2026-12-01T00:00:00Z',end='2027-01-01T00:00:00Z';
const fetchApi=async url=>{
  const u=new URL(url),id=u.pathname.split('/').pop();
  if (id==='logs') return Response.json({result:[{total:10,paths:10,statuses:10,rest:8,realtime:1,errors:0}]});
  if (id===env.SUPABASE_PROJECT_REF) return Response.json({organization_slug:'demo'});
  if (id==='subscription') return Response.json({data:{attributes:{billing_cycle:{start,end},rates:[
    {meter:'realtime_messages',variant:null,included:{scope:'organization',quantity:5000000}}
  ]}}});
  const aggregation=({monthly_active_users:'last',realtime_peak_connections:'max'})[id]||'sum';
  return Response.json({data:{id,attributes:{start_at:u.searchParams.get('start_at'),end_at:u.searchParams.get('end_at'),
    aggregation,summary:{quantity:55,variants:['cached','uncached','platform'].map((variant,i)=>({variant,quantity:i+1}))}}}});
};
test('one daily batch, verified cycle and organization, no wall-clock quota estimates',async()=>{
  let calls=0;
  const r=await monitor({env,now,fetchApi:u=>{calls++;return fetchApi(u)}});
  assert.equal(calls,10);
  assert.equal(r.failed,false);
  assert.match(r.sql,/record_request_day\('2026-12-18'/);
  assert.match(r.sql,/realtime_messages', '2026-12-19T02:00:00.000Z'::timestamptz, 55, 5000000/);
  assert.match(r.sql,/monthly_active_users'.+?, 3, NULL/);
  assert.doesNotMatch(r.sql,/fixture-token|database_billing|storage_billing/);
});
test('failed meters preserve existing values and the successful request batch',async()=>{
  for (const [status,reason] of [[403,'access'],[429,'limit'],[503,'api']]) {
    const r=await monitor({env,now,fetchApi:u=>new URL(u).pathname.endsWith('/logs')?fetchApi(u):new Response(null,{status})});
    assert.ok(r.failed && r.sql.includes('record_request_day') && r.sql.includes("'"+reason+"'"));
    assert.doesNotMatch(r.sql,/INSERT INTO system_health_private.observations/);
  }
});
test('other organization or invalid response never writes quotas',async()=>{
  for(const body of [{organization_slug:'other'},{}]){
    const r=await monitor({env,now,fetchApi:async()=>Response.json(body)});
    assert.ok(r.failed);
    assert.doesNotMatch(r.sql,/record_request_day|INSERT INTO system_health_private.observations/);
  }
});
test('weekly backup uses eight days, expiry follows event even after a new report',()=>{
  const ctx=vm.createContext({ppAdminTr:x=>x});
  vm.runInContext(readFileSync('legacy/js/system-health.js','utf8'),ctx);
  for(const [days,expected] of [[6,'current'],[8,'current'],[9,'stale']]){
    const event_at=new Date(+now-days*86400000).toISOString();
    const row={measured_at:days===9?now.toISOString():event_at,event_at};
    const m=ctx.ppHealthModel({observations:{backup_weekly:row}},['backup_weekly','Backup','','date','monitor'],+now);
    assert.equal(m.state,expected);
    assert.equal(m.badgeStatus==='overdue',days===9);
  }
});
