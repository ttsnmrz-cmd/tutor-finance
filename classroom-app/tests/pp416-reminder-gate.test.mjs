import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const root = new URL('../../', import.meta.url);
const migration = readFileSync(new URL('legacy/supabase/drafts/20261210_pp416_reminder_gate.sql', root), 'utf8');
const edge = readFileSync(new URL('legacy/supabase/functions/notify-lesson-reminders/index.ts', root), 'utf8');
const startOfConverter = edge.indexOf('function zonedTimestamp(');
const endOfConverter = edge.indexOf('function displayTime(', startOfConverter);
const convert = new Function(stripTypeScriptTypes(edge.slice(startOfConverter, endOfConverter)) + '\nreturn zonedTimestamp;')();
const now = '2026-12-10T12:00:00.000Z';

function dueByLegacy(lesson, tickMs) {
  if (lesson.status !== 'pending') return false;
  try {
    const start = convert(lesson.date, lesson.time || '11:00', lesson.zone || 'Europe/Minsk');
    const minutes = (start - tickMs) / 60000;
    return minutes >= 59 && minutes <= 60 || minutes >= 9 && minutes <= 10;
  } catch {
    return false;
  }
}

async function makeDb() {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE public.lessons (date date, time text, timezone text, status text);
    CREATE TABLE invocations (value int);
    ${migration}`);
  return db;
}

async function loadLesson(db, lesson) {
  await db.exec('DELETE FROM public.lessons');
  await db.query('INSERT INTO public.lessons VALUES ($1, $2, $3, $4)', [lesson.date, lesson.time, lesson.zone, lesson.status]);
}

async function gate(db, tick, delay) {
  return (await db.query('SELECT pp416_reminder_gate.has_possible_due($1, $2) AS called', [tick, delay])).rows[0].called;
}

test('Warsaw and Berlin retain real Edge due windows through DST gaps and folds', async () => {
  const db = await makeDb();
  try {
    for (const zone of ['Europe/Warsaw','Europe/Berlin']) {
      for (const date of ['2026-03-29','2026-10-25','2026-07-14','2026-12-10']) {
        const lesson={date,time:'02:30',zone,status:'pending'};
        await loadLesson(db,lesson);
        const start=convert(date,lesson.time,zone);
        for(const minutes of [9,9.5,10,59,59.5,60]){
          const due=start-minutes*60000;
          assert.ok(dueByLegacy(lesson,due));
          for(const delay of [0,30000,120000]){
            assert.equal(await gate(db,new Date(due-delay).toISOString(),120),true);
          }
        }
        assert.equal(await gate(db,new Date(start-6*3600000).toISOString(),120),false);
      }
    }
    await loadLesson(db,{date:'2026-12-10',time:'13:00',zone:'America/New_York',status:'pending'});
    assert.equal(await gate(db,now,120),true);
  } finally {await db.close();}
});

test('shadow compares fixed zones, legacy fallbacks, DST and scheduling boundaries without dispatch', async () => {
  const db = await makeDb();
  try {
    const lessons = [
      { date: '2026-12-10', time: '13:00', zone: 'UTC', status: 'pending' },
      { date: '2026-12-10', time: '15.10', zone: '', status: 'pending' },
      { date: '2026-12-10', time: '15:11', zone: 'Europe/Minsk', status: 'pending' },
      { date: '2026-12-10', time: '', zone: null, status: 'pending' },
      { date: '2026-12-10', time: '25:01', zone: 'UTC', status: 'pending' },
      { date: '2026-03-29', time: '02:30', zone: 'Europe/Berlin', status: 'pending' },
      { date: '2026-10-25', time: '02:30', zone: 'Europe/Berlin', status: 'pending' },
      { date: '2026-12-10', time: '13:00', zone: 'Invalid/Zone', status: 'pending' },
      { date: '2026-12-10', time: '13:00', zone: 'UTC', status: 'cancelled' },
      { date: '2026-12-11', time: '00:09', zone: 'UTC', status: 'pending' }
    ];
    let missed = 0;
    for (const lesson of lessons) {
      await loadLesson(db, lesson);
      const ticks = lesson.date === '2026-12-11'
        ? ['2026-12-10T23:59:00Z']
        : [lesson.date + 'T00:29:00Z', lesson.date + 'T00:59:00Z', lesson.date + 'T12:00:00Z'];
      for (const tick of ticks) {
        const possible = await gate(db, tick, 120);
        for (const seconds of [0, 0.1, 1, 30, 60, 90, 119.9, 120]) {
          if (dueByLegacy(lesson, Date.parse(tick) + seconds * 1000) && !possible) missed++;
        }
      }
    }
    assert.equal(missed, 0);
    // Keep an unsupported DST zone as the unconditional fallback fixture.
    await loadLesson(db, {...lessons[5],zone:'Europe/Vienna'});
    assert.equal(await gate(db, '2026-03-29T12:00:00Z', 120), true);
    assert.equal(await gate(db, now, null), true);
    assert.equal(await gate(db, now, 121), true);
    const dispatch = async mode => (await db.query(
      'SELECT pp416_reminder_gate.dispatch($1,$2,120) AS called',
      [mode, 'INSERT INTO invocations VALUES (1)']
    )).rows[0].called;
    await dispatch('shadow');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM invocations')).rows[0].n, 0);
    await db.exec('DROP TABLE public.lessons');
    assert.equal(await dispatch('enabled'), true);
    assert.equal(await dispatch('legacy'), true);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM invocations')).rows[0].n, 2);
    await db.exec('SET ROLE anon');
    await assert.rejects(() => dispatch('enabled'), /permission denied/);
    console.log(JSON.stringify({ cases: lessons.length, missed }));
  } finally { await db.close(); }
});

test('one-hour shadow traffic sample with a synthetic lesson, no Telegram or external requests', async () => {
  const db = await makeDb();
  try {
    const lesson = { date: '2026-12-10', time: '13:00', zone: 'UTC', status: 'pending' };
    await loadLesson(db, lesson);
    let possible = 0, legacyDue = 0, missed = 0;
    const timings = [];
    for (let minute = 0; minute < 60; minute++) {
      const ms = Date.parse(now) + minute * 60000;
      const before = performance.now();
      const called = await gate(db, new Date(ms).toISOString(), 120);
      timings.push(performance.now() - before);
      if (called) possible++;
      if (dueByLegacy(lesson, ms)) {
        legacyDue++;
        if (!called) missed++;
      }
    }
    assert.equal(possible, 6);
    assert.equal(legacyDue, 4);
    assert.equal(missed, 0);
    timings.sort((a, b) => a - b);
    console.log(JSON.stringify({ ticks: 60, legacyEdge: 60, predictedEdge: possible, minimumInitialRestBefore: 60, minimumInitialRestAfter: possible, legacyDue, missed, localGateP95RoundTripMs: timings[56] }));
  } finally { await db.close(); }
});
