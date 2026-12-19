import { pathToFileURL } from 'node:url';
import { collectDailySql } from './pp416-daily.mjs';

// Only compatible, organization-wide quantities. GB-hours are not bytes.
const meters = [
  ['egress', 'sum', {cached:'egress_cached', uncached:'egress_uncached'}],
  ['logs_ingested', 'sum', 'logs_ingest'],
  ['logs_queried', 'sum', 'log_query'],
  ['function_invocations', 'sum', 'edge_invocations'],
  ['realtime_messages', 'sum', 'realtime_messages'],
  ['realtime_peak_connections', 'max', 'realtime_peak_connections'],
  ['monthly_active_users', 'last', {platform:'monthly_active_users'}],
];
const iso = ms => new Date(ms).toISOString();
const valid = n => Number.isSafeInteger(n) && n >= 0;
const fail = code => { throw new Error(code); };
const reason = e => ['access','limit','schema','cycle','config','api'].includes(e?.message) ? e.message : 'api';

async function usage(env, now, get) {
  const slug = env.SUPABASE_ORG_SLUG;
  if (!/^[a-z0-9-]{1,63}$/.test(slug || '')) fail('config');
  const root = 'https://api.supabase.com/v2/organizations/' + slug;
  const project = await get('https://api.supabase.com/v1/projects/' + env.SUPABASE_PROJECT_REF);
  if (project.organization_slug !== slug) fail('config');
  const billing = (await get(root + '/billing/subscription')).data?.attributes;
  const start = Date.parse(billing?.billing_cycle?.start);
  const reset = Date.parse(billing?.billing_cycle?.end);
  const end = Math.floor(+now / 3600000) * 3600000;
  if (!(start < end && end <= +now && +now < reset) || start % 3600000 || end-start > 60*86400000) fail('cycle');
  const rows = [];
  let error = null;
  for (const [id, aggregation, fields] of meters) {
    try {
      const url = new URL(root + '/usage/meters/' + id);
      url.searchParams.set('start_at', iso(start));
      url.searchParams.set('end_at', iso(end));
      const {data} = await get(url);
      const a = data?.attributes;
      if (data?.id !== id || a?.aggregation !== aggregation ||
          Date.parse(a.start_at) !== start || Date.parse(a.end_at) !== end) fail('schema');
      const values = typeof fields === 'string' ? [[null,fields]] : Object.entries(fields);
      for (const [variant, metric] of values) {
        const samples = variant ? a.summary?.variants?.filter(v=>v.variant===variant) : [a.summary];
        const n = samples?.length === 1 ? samples[0]?.quantity : null;
        if (!valid(n)) { error ||= 'schema'; continue; }
        const rates = billing.rates?.filter(r=>r.meter===id && r.variant===variant &&
          r.included?.scope==='organization' && (!r.effective_to || Date.parse(r.effective_to)>=reset));
        const q = rates?.length === 1 ? rates[0].included.quantity : null;
        rows.push(`('${metric}', '${iso(end)}'::timestamptz, ${n}, ${valid(q) && q>0 ? q : 'NULL::numeric'}, '${iso(reset)}'::timestamptz)`);
      }
    } catch (e) {
      error = reason(e);
      if (error !== 'schema') break;
    }
  }
  const sql = rows.length ? `INSERT INTO system_health_private.observations AS o(metric,measured_at,value,quota,reset_at)
VALUES ${rows.join(',\n')}
ON CONFLICT(metric) DO UPDATE SET measured_at=excluded.measured_at,value=excluded.value,
quota=excluded.quota,reset_at=excluded.reset_at WHERE o.measured_at<=excluded.measured_at;` : '';
  return {sql,error};
}

export async function monitor({env=process.env,now=new Date(),fetchApi=fetch}={}) {
  const sql = ['BEGIN;'];
  let failed = false;
  const get = async (url,options) => {
    const r = await fetchApi(url, options || {redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{Authorization:'Bearer '+env.SUPABASE_ACCESS_TOKEN}});
    if (!r.ok) fail([401,403].includes(r.status)?'access':r.status===429?'limit':'api');
    return options ? r : r.json();
  };
  for (const source of ['requests','usage']) {
    let result;
    try {
      if (!/^[a-z0-9]{20}$/.test(env.SUPABASE_PROJECT_REF || '') ||
          !/^\S+$/.test(env.SUPABASE_ACCESS_TOKEN || '')) fail('config');
      result = source==='requests' ? {sql:await collectDailySql({env,now,fetchLogs:get})} : await usage(env,now,get);
    } catch (e) { result={error:reason(e)}; }
    if (result.sql) sql.push(result.sql);
    if (result.error) failed=true;
    sql.push(`INSERT INTO system_health_private.collector_status AS s(source,attempted_at,succeeded_at,error_code)
VALUES ('${source}',now(),${result.error ? 'NULL' : 'now()'},${result.error ? "'"+result.error+"'" : 'NULL'})
ON CONFLICT(source) DO UPDATE SET attempted_at=excluded.attempted_at,
succeeded_at=coalesce(excluded.succeeded_at,s.succeeded_at),error_code=excluded.error_code
WHERE s.attempted_at IS NULL OR s.attempted_at<=excluded.attempted_at;`);
  }
  return {sql:[...sql,'COMMIT;',''].join('\n'),failed};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await monitor();
  process.stdout.write(result.sql);
  if (result.failed) process.exitCode = 1;
}
