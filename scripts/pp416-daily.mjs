import { pathToFileURL } from 'node:url';

const MAX_BIGINT = 9223372036854775807n;

function readCount(value) {
  const digits = typeof value === 'number' && Number.isSafeInteger(value)
    ? String(value)
    : value;
  if (typeof digits !== 'string' || !/^(?:0|[1-9][0-9]{0,18})$/.test(digits)) {
    throw new Error('Invalid request count');
  }
  const count = BigInt(digits);
  if (count > MAX_BIGINT) throw new Error('Request count exceeds bigint');
  return count;
}

export async function collectDailySql({
  env = process.env,
  now = new Date(),
  fetchLogs = fetch,
} = {}) {
  const { SUPABASE_PROJECT_REF: projectRef, SUPABASE_ACCESS_TOKEN: token } = env;
  if (typeof projectRef !== 'string' || !/^[a-z0-9]{20}$/.test(projectRef)
      || typeof token !== 'string' || !token || /\s/.test(token)) {
    throw new Error('Invalid Supabase connection configuration');
  }

  const end = new Date(now);
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 1);
  const day = start.toISOString().slice(0, 10);
  const endDay = end.toISOString().slice(0, 10);

  const url = new URL(`https://api.supabase.com/v1/projects/${projectRef}/analytics/endpoints/logs`);
  url.searchParams.set('iso_timestamp_start', start.toISOString());
  url.searchParams.set('iso_timestamp_end', end.toISOString());
  url.searchParams.set('sql', `
SELECT
  count() AS total,
  countIf(notEmpty(log_attributes['request.path'])) AS paths,
  countIf(toUInt16OrNull(log_attributes['response.status_code']) BETWEEN 100 AND 599) AS statuses,
  countIf(startsWith(log_attributes['request.path'], '/rest/v1/')) AS rest,
  countIf(startsWith(log_attributes['request.path'], '/realtime/v1/')) AS realtime,
  countIf(toUInt16OrNull(log_attributes['response.status_code']) BETWEEN 500 AND 599) AS errors
FROM logs
WHERE source = 'edge_logs'
  AND timestamp >= toDateTime64('${day} 00:00:00', 6, 'UTC')
  AND timestamp < toDateTime64('${endDay} 00:00:00', 6, 'UTC')`);

  const response = await fetchLogs(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error('Supabase logs request failed');

  const payload = await response.json();
  if (payload?.error != null || !Array.isArray(payload?.result) || payload.result.length !== 1) {
    throw new Error('Expected one request-count row');
  }
  const row = payload.result[0];
  const [total, paths, statuses, rest, realtime, errors] = ['total', 'paths', 'statuses', 'rest', 'realtime', 'errors']
    .map((column) => readCount(row?.[column]));
  if (total === 0n || paths !== total || statuses !== total
      || rest + realtime > paths || errors > statuses) {
    throw new Error('Empty or inconsistent request counts');
  }

  return `SELECT system_health_private.record_request_day('${day}'::date, ${rest}::bigint, ${realtime}::bigint, ${errors}::bigint);\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(await collectDailySql());
  } catch {
    process.stderr.write('PP-416 daily request collection failed.\n');
    process.exitCode = 1;
  }
}
