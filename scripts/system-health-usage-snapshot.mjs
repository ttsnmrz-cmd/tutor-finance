import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const usageMetrics = new Set([
  'database_billing', 'storage_billing', 'egress_uncached', 'egress_cached',
  'logs_ingest', 'edge_invocations', 'realtime_messages', 'log_query',
  'realtime_peak_connections', 'monthly_active_users',
]);
const snapshotFields = new Set(['value', 'quota', 'measured_at', 'reset_at']);

function readInstant(value) {
  const iso = typeof value === 'string' &&
    /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!iso || !Number.isFinite(Date.parse(value)) ||
      new Date(iso[1]).toISOString().slice(0, 10) !== iso[1]) {
    throw new Error('Use an ISO timestamp with an explicit UTC offset');
  }
  return new Date(value).toISOString();
}

export function usageSnapshotSql(snapshot, now = new Date()) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('Expected an object with verified usage observations');
  }
  const entries = Object.entries(snapshot);
  if (!entries.length) throw new Error('The usage snapshot is empty');

  let timestamp;
  let reset;
  const records = entries.map(([metric, row]) => {
    if (!usageMetrics.has(metric)) throw new Error('The snapshot contains a non-usage metric');
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        Object.keys(row).some(field => !snapshotFields.has(field))) {
      throw new Error('Unexpected observation fields');
    }
    const { value, quota } = row;
    if (!Number.isSafeInteger(value) || value < 0 ||
        (quota !== null && (!Number.isSafeInteger(quota) || quota <= 0))) {
      throw new Error('Expected integer values in base units and a positive or null quota');
    }
    const measuredAt = readInstant(row.measured_at);
    const resetAt = readInstant(row.reset_at);
    if (!(Date.parse(measuredAt) <= +now && +now < Date.parse(resetAt))) {
      throw new Error('Use a verified sample from the current billing period');
    }
    if ((timestamp && timestamp !== measuredAt) || (reset && reset !== resetAt)) {
      throw new Error('Every row must belong to the same snapshot and billing cycle');
    }
    timestamp = measuredAt;
    reset = resetAt;
    return `('${metric}', '${measuredAt}'::timestamptz, ${value}, ${quota ?? 'NULL::numeric'}, '${resetAt}'::timestamptz)`;
  });

  return `INSERT INTO system_health_private.observations AS target
  (metric, measured_at, value, quota, reset_at)
SELECT sample.metric, sample.measured_at, sample.value, sample.quota, sample.reset_at
FROM (VALUES
  ${records.join(',\n  ')}
) AS sample(metric, measured_at, value, quota, reset_at)
WHERE sample.measured_at <= statement_timestamp() AND sample.reset_at > statement_timestamp()
ON CONFLICT (metric) DO UPDATE SET measured_at=excluded.measured_at, value=excluded.value,
  quota=excluded.quota, reset_at=excluded.reset_at
WHERE target.measured_at < excluded.measured_at
  AND (target.reset_at IS NULL OR target.reset_at <= excluded.reset_at)
RETURNING metric, measured_at;
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Pass the path to one verified snapshot JSON');
    const snapshot = JSON.parse((await readFile(process.argv[2], 'utf8')).replace(/^\uFEFF/, ''));
    process.stdout.write(usageSnapshotSql(snapshot));
  } catch {
    // JSON parser errors can quote input. Only print a fixed message on the CLI.
    process.stderr.write('Invalid System Health usage snapshot. Check the operator runbook.\n');
    process.exitCode = 1;
  }
}
