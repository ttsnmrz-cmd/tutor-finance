import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const root = new URL('../../', import.meta.url);
const migration = readFileSync(new URL('legacy/supabase/drafts/20261210_pp416_registration_gate.sql', root), 'utf8');
const source = readFileSync(new URL('legacy/supabase/functions/notify-platform-registrations/index.ts', root), 'utf8')
  .replace(/^import .*;\r?\n/m, '');

function fakeWorker(events) {
  let handler;
  let fail = false;
  let rest = 0;
  let deliveries = 0;
  const deno = { env: { get: () => 'synthetic-only' }, serve: fn => { handler = fn; } };
  const db = {
    from(table) {
      assert.equal(table, 'platform_registration_events');
      rest++;
      return {
        select() { return this; },
        is() { return this; },
        order() { return this; },
        async limit(n) { return { data: events.filter(event => !event.completed).slice(0, n) }; },
        update() { return this; },
        async eq(column, id) {
          assert.equal(column, 'user_id');
          events.find(event => event.user_id === id).completed = true;
          return {};
        }
      };
    }
  };
  const telegram = async url => {
    assert.match(url, /^https:\/\/api\.telegram\.org\/.*\/sendMessage$/);
    if (fail) {
      fail = false;
      return Response.json({ ok: false }, { status: 503 });
    }
    deliveries++;
    return Response.json({ ok: true });
  };
  new Function('Deno', 'createClient', 'fetch', stripTypeScriptTypes(source))(deno, () => db, telegram);
  return {
    run: () => handler(new Request('https://isolated.invalid', {
      method: 'POST', headers: { authorization: 'Bearer synthetic-only' }
    })),
    failNext: () => { fail = true; },
    counts: () => ({ rest, deliveries })
  };
}

test('registration gate preserves empty, shadow, fail-open and legacy behavior', async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.platform_registration_events (telegram_notified_at timestamptz);
      CREATE TABLE invocations (value int);
      ${migration}`);
    const dispatch = async mode => (await db.query(
      'SELECT pp416_registration_gate.dispatch($1, $2) AS called',
      [mode, 'INSERT INTO invocations VALUES (1)']
    )).rows[0].called;
    const calls = async () => (await db.query('SELECT count(*)::int AS n FROM invocations')).rows[0].n;
    const started = performance.now();
    for (let i = 0; i < 24; i++) assert.equal(await dispatch('enabled'), false);
    const enabledMs = performance.now() - started;
    for (let i = 0; i < 24; i++) assert.equal(await dispatch('legacy'), true);
    assert.equal(await calls(), 24);
    const before = fakeWorker([]);
    const after = fakeWorker([]);
    for (let i = 0; i < 24; i++) await before.run();
    assert.deepEqual(before.counts(), { rest: 24, deliveries: 0 });
    assert.deepEqual(after.counts(), { rest: 0, deliveries: 0 });
    console.log(JSON.stringify({ emptyTicks: 24, oldEdge: 24, gatedEdge: 0, mockRestBefore: 24, mockRestAfter: 0, enabledRoundTripMs: enabledMs }));
    await db.exec('INSERT INTO public.platform_registration_events VALUES (NULL)');
    assert.equal(await dispatch('shadow'), true);
    assert.equal(await calls(), 24);
    assert.equal(await dispatch('enabled'), true);
    await db.exec('UPDATE public.platform_registration_events SET telegram_notified_at = now()');
    assert.equal(await dispatch('enabled'), false);
    await db.exec('DROP TABLE public.platform_registration_events');
    assert.equal(await dispatch('enabled'), true);
    assert.equal(await calls(), 26);
    await db.exec('SET ROLE anon');
    await assert.rejects(() => dispatch('enabled'), /permission denied/);
  } finally { await db.close(); }
});

test('existing worker retries a failed send and drains 45 registrations in batches without repeating acknowledged entries', async () => {
  const entries = Array.from({ length: 45 }, (_, i) => ({ user_id: String(i), registered_at: '2026-12-10T00:00:00Z' }));
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.platform_registration_events (user_id text, telegram_notified_at timestamptz);
      INSERT INTO public.platform_registration_events SELECT n::text, NULL FROM generate_series(0,44) n;
      ${migration}`);
    const normally = fakeWorker(structuredClone(entries));
    const gated = fakeWorker(entries);
    const sentPerTick = [];
    let gateInvocations = 0;
    for (const worker of [normally, gated]) {
      worker.failNext();
      const counts = [];
      for (let tick = 0; tick < 5; tick++) {
        const run = worker === normally || (await db.query(
          "SELECT pp416_registration_gate.dispatch('enabled', 'SELECT 1') AS called"
        )).rows[0].called;
        if (!run) continue;
        if (worker === gated) gateInvocations++;
        const response = await worker.run();
        if (tick === 0) assert.equal(response.status, 502);
        else counts.push((await response.json()).sent);
        if (worker === gated) {
          for (const entry of entries.filter(entry => entry.completed)) {
            await db.query('UPDATE public.platform_registration_events SET telegram_notified_at = now() WHERE user_id = $1 AND telegram_notified_at IS NULL', [entry.user_id]);
          }
        }
      }
      sentPerTick.push(counts);
    }
    assert.deepEqual(sentPerTick, [[20, 20, 5, 0], [20, 20, 5]]);
    assert.equal(gateInvocations, 4);
    assert.deepEqual(normally.counts(), { rest: 50, deliveries: 45 });
    assert.deepEqual(gated.counts(), { rest: 49, deliveries: 45 });
    console.log(JSON.stringify({ batchTicks: 5, oldEdge: 5, gatedEdge: 4, mockRestBefore: 50, mockRestAfter: 49, missedRegistrations: 0 }));
  } finally { await db.close(); }
});

test('restart resumes the remaining queue after a failed attempt', async () => {
  const events = [
    { user_id: 'acknowledged', completed: true, registered_at: '2026-12-10T00:00:00Z' },
    { user_id: 'waiting', registered_at: '2026-12-10T00:01:00Z' }
  ];
  const first = fakeWorker(events);
  first.failNext();
  assert.equal((await first.run()).status, 502);
  const restarted = fakeWorker(events);
  assert.equal((await (await restarted.run()).json()).sent, 1);
  assert.equal((await (await restarted.run()).json()).sent, 0);
  assert.equal(restarted.counts().deliveries, 1);
});
