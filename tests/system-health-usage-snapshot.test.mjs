import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usageSnapshotSql } from '../scripts/system-health-usage-snapshot.mjs';

const now = new Date('2026-12-22T12:00:00Z');
const row = { value: 42, quota: null, measured_at: '2026-12-22T12:58:00+01:00', reset_at: '2027-01-16T00:00:00Z' };

test('emits a private write only for supplied observations, with a stale-write guard', () => {
  const sql = usageSnapshotSql({ logs_ingest: row, log_query: { ...row, value: 0, quota: 100e9 } }, now);
  assert.match(sql, /'logs_ingest', '2026-12-22T11:58:00\.000Z'::timestamptz, 42, NULL::numeric/);
  assert.match(sql, /'log_query', '[^']+'::timestamptz, 0, 100000000000/);
  assert.match(sql, /WHERE target\.measured_at < excluded\.measured_at/);
  assert.match(sql, /target\.reset_at <= excluded\.reset_at/);
  assert.doesNotMatch(sql, /collector_status|egress|DELETE|TRUNCATE/);
});

test('rejects stale billing periods, future and mixed snapshots', () => {
  assert.throws(() => usageSnapshotSql({logs_ingest:{...row, reset_at:'2026-12-01T00:00:00Z'}}, now));
  assert.throws(() => usageSnapshotSql({logs_ingest:{...row, measured_at:'2026-12-23T00:00:00Z'}}, now));
  assert.throws(() => usageSnapshotSql({logs_ingest:row, log_query:{...row, reset_at:'2027-01-17T00:00:00Z'}}, now));
  assert.throws(() => usageSnapshotSql({logs_ingest:row, log_query:{...row, measured_at:'2026-12-22T11:57:00Z'}}, now));
});

test('rejects unknown metrics, unit ambiguity, invalid dates and strings in values', () => {
  assert.throws(() => usageSnapshotSql({}, now));
  assert.throws(() => usageSnapshotSql({ rest_requests: row }, now));
  for (const fields of [
    { value:'42 GB' }, { value:0.6 }, { value:-1 }, { quota:0 }, { unit:'GB' },
    { measured_at:'2026-12-22T11:58:00' }, { measured_at:'2026-02-31T12:00:00Z' },
    { reset_at:"2027-01-16T00:00:00Z'); --" },
  ]) assert.throws(() => usageSnapshotSql({ logs_ingest:{...row,...fields} }, now));
});
