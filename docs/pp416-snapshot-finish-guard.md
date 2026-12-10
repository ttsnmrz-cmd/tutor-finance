# #416 A4 · Skip the empty snapshot-finish path

The extra EXISTS is an uncorrelated predicate in the existing UPDATE. It uses the same statement snapshot and repeats only the three session-side conditions (active, has snapshot, inside activation cutoff). The original join and all eligibility conditions still determine which rows change. The SQL files replace only the body of the existing function, retaining its signature, invoker permissions and owner. No schedule or index changes.

## Reproduce locally

1. Use a new disposable PostgreSQL 17 Windows cluster. The test starts its own server on loopback with a dynamically allocated port and stops it on exit. Initialize the cluster with `initdb -U pp416_test -A trust --no-locale -E UTF8` inside the isolated test directory. Run this exclusively with synthetic data.
2. Set `PP416_TEST_PGDATA` to that fresh cluster's absolute data path and `PP416_TEST_PGBIN` to the directory containing `pg_ctl.exe` and `libpq.dll`. Python uses libpq via the standard library.
3. From the repository root run `python legacy/supabase/tests/pp416_snapshot_finish_test.py`. Add `--functional-only` to skip timing. Each fresh cluster can be used once because the test is designed to fail on existing fixture objects.

## Local results

PostgreSQL 17.12 on Windows with source schema fixtures and synthetic rows. Actual UPDATE ran under EXPLAIN ANALYZE with rollback after each run. Each variant used two warmups and 30 measured runs per scenario. Times in milliseconds, shown as p50 / p95.

| Sessions | No active, baseline | No active, candidate | Three active due, baseline | Three active due, candidate |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 360.01 / 617.18 | 0.075 / 0.106 | 363.45 / 581.53 | 491.36 / 792.40 |
| 1,000 | 403.36 / 1,021.07 | 0.125 / 0.162 | 452.51 / 720.27 | 434.92 / 688.36 |
| 10,000 | 406.27 / 597.13 | 0.951 / 1.488 | 549.35 / 883.90 | 482.01 / 885.83 |

The empty-path plans went from one time-zone enumeration to zero. Active-path tests ran in blocks and were noisy. They do not establish an active-path performance gain or equivalence. Functional assertions cover row IDs, all changed fields, row and statement triggers, a local model for Realtime access revocation, strict and fallback Finish RPC races in both directions with commit/rollback, an in-flight progress save, and date/time-zone and access boundaries. The test uses the repository RPC definitions with synthetic supporting tables and roles. It does not exercise hosted Realtime or the full deployed schema.

## Acceptance and rollback

On separately authorized staging, verify the deployed baseline definition and ACL first. Check that the actual cron role can run the candidate without granting new rights, compare the affected rows and persisted access revocations with both variants, and repeat the active-path latency comparison with interleaved runs under representative load. The deployment gate is a repeatable empty-path gain with zero behavior differences and no material active-path latency regression. Do not enable a pilot if the active result remains inconclusive. Keep the existing cron job unchanged throughout.

Apply `legacy/supabase/drafts/20261210_pp416_snapshot_finish_rollback.sql` to restore the prior body, then verify the definition, ACL and next invocation for the existing job. Rollback affects future execution. It does not reopen sessions or undo completed data writes.

Refs #416.
