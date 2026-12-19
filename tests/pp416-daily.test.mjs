import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { collectDailySql } from '../scripts/pp416-daily.mjs';

const env = {
  SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst',
  SUPABASE_ACCESS_TOKEN: 'synthetic-access-token',
};
const now = new Date('2027-01-01T00:15:00Z');
const row = { total: '25', paths: '25', statuses: '25', rest: 12, realtime: '3', errors: '20' };

test('makes one authorized aggregate GET for the previous UTC day', async () => {
  let requests = 0;
  const sql = await collectDailySql({
    env,
    now,
    fetchLogs: async (url, options) => {
      requests++;
      assert.equal(url.origin, 'https://api.supabase.com');
      assert.equal(url.pathname, '/v1/projects/abcdefghijklmnopqrst/analytics/endpoints/logs');
      assert.equal(url.searchParams.get('iso_timestamp_start'), '2026-12-31T00:00:00.000Z');
      assert.equal(url.searchParams.get('iso_timestamp_end'), '2027-01-01T00:00:00.000Z');
      assert.equal(options.method, 'GET');
      assert.equal(options.headers.Authorization, 'Bearer synthetic-access-token');
      assert.equal(options.redirect, 'error');
      const query = url.searchParams.get('sql');
      assert.match(query, /count\(\) AS total/);
      assert.match(query, /countIf\(notEmpty\(log_attributes\['request\.path'\]\)\) AS paths/);
      assert.match(query, /countIf\(toUInt16OrNull\(log_attributes\['response\.status_code'\]\) BETWEEN 100 AND 599\) AS statuses/);
      assert.match(query, /countIf\(startsWith\(log_attributes\['request\.path'\], '\/rest\/v1\/'\)\) AS rest/);
      assert.match(query, /countIf\(startsWith\(log_attributes\['request\.path'\], '\/realtime\/v1\/'\)\) AS realtime/);
      assert.match(query, /countIf\(toUInt16OrNull\(log_attributes\['response\.status_code'\]\) BETWEEN 500 AND 599\) AS errors/);
      assert.match(query, /FROM logs\s+WHERE source = 'edge_logs'\s+AND timestamp >= toDateTime64\('2026-12-31 00:00:00', 6, 'UTC'\)\s+AND timestamp < toDateTime64\('2027-01-01 00:00:00', 6, 'UTC'\)/);
      return Response.json({ result: [row], error: null });
    },
  });
  assert.equal(requests, 1);
  assert.equal(sql, "SELECT system_health_private.record_request_day('2026-12-31'::date, 12::bigint, 3::bigint, 20::bigint);\n");
});

test('accepts zero scoped counts with nonempty edge logs and exact bigint strings', async () => {
  const sql = await collectDailySql({
    env,
    now,
    fetchLogs: async () => Response.json({
      result: [{
        total: '9223372036854775807',
        paths: '9223372036854775807',
        statuses: '9223372036854775807',
        rest: 0,
        realtime: '0',
        errors: '9223372036854775807',
      }],
    }),
  });
  assert.match(sql, /0::bigint, 0::bigint, 9223372036854775807::bigint\);/);
});

test('rejects API failures and missing, empty, malformed or inconsistent aggregates', async () => {
  const invalidRows = [
    null,
    { total: '0', paths: 0, statuses: 0, rest: 0, realtime: 0, errors: 0 },
    { ...row, paths: 0, rest: 0, realtime: 0 },
    { ...row, statuses: 0, errors: 0 },
    { ...row, paths: 26 },
    { ...row, statuses: 26 },
    { ...row, paths: 24 },
    { ...row, statuses: 24 },
    { ...row, rest: undefined },
    { ...row, realtime: -1 },
    { ...row, total: Number.MAX_SAFE_INTEGER + 1 },
    { ...row, total: '9223372036854775808' },
    { ...row, rest: '0); SQL' },
    { ...row, rest: 23 },
    { ...row, errors: 26 },
  ];
  const cases = [
    new Response(null, { status: 302 }),
    new Response(null, { status: 403 }),
    new Response('invalid JSON'),
    Response.json({}),
    Response.json({ result: [] }),
    Response.json({ result: [row, row] }),
    Response.json({ result: [row], error: 'API error' }),
    ...invalidRows.map((entry) => Response.json({ result: [entry] })),
  ];
  for (const response of cases) {
    await assert.rejects(collectDailySql({ env, now, fetchLogs: async () => response }));
  }

  await assert.rejects(collectDailySql({
    env: { ...env, SUPABASE_PROJECT_REF: '../unsafe' },
    now,
    fetchLogs: async () => assert.fail('Invalid configuration must not fetch'),
  }), /Invalid Supabase connection configuration/);
});

test('CLI reports a generic failure on stderr and emits no SQL for invalid input', () => {
  const script = fileURLToPath(new URL('../scripts/pp416-daily.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script], { env: {}, encoding: 'utf8' });

  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, 'PP-416 daily request collection failed.\n');
});
