# Offline lesson finish rollout

The manual fallback uses the exact server revisions reviewed by the teacher. Online confirmations remain required for everyone outside the explicit fallback list. The scheduled job closes due snapshot sessions without client acknowledgements. It leaves calendar status, recorded answers and Live Notes in place and only considers sessions started after the job was installed.

## Staging acceptance

1. Start the isolated Docker Supabase from [Snapshot Progress rollout](snapshot-progress-rollout.md). Use synthetic accounts and loopback endpoints. Include `SNAPSHOT_CRON_JOBS=on` in the same environment file for the real pg_cron check. Keep `SNAPSHOT_TEST_BROWSER_FILE` unset for this run.
2. Run `node --env-file <file> --test --test-concurrency=1 tests/staging/snapshot-live-gateway.test.mjs` from `classroom-app`. The cron check uses committed data and waits for the scheduled job, then checks both roles, notes, saved revisions and refusal of a late write. It must pass through the actual gateway and worker.
3. Use a separate run with `SNAPSHOT_TEST_BROWSER_FILE` set to a new file outside the repository, `SNAPSHOT_TEST_OFFLINE_BROWSER=1` and `SNAPSHOT_CRON_JOBS=off`. Then run `node --env-file <file> tests/staging/run-exchange-auth.mjs <chrome> snapshot-offline-gateway` with the same fixture-file variable. Remove the synthetic fixture file after the run. The browser test uses real Supabase RPCs, simulates a dropped student save connection and unmounts the student view before the teacher finishes. Also repeat with two actual browser windows, including a group with one student still connected, and verify both full cabinets and Live Notes.
4. Take the student browser offline and type an answer. Cancel the fallback, reconnect and verify normal saving. Repeat and accept the fallback while offline. After reopening, check that the server answer is unchanged and the unsent draft can still be exported from the original browser profile.
5. Schedule a synthetic session to end shortly, save answers and notes, leave a local-only draft and close both browsers. Wait until after the scheduled end plus the one-minute grace period and a cron tick. Reopen both cabinets and check the completed status, read-only answers, Live Notes and draft export.
6. On the combined #203 branch, repeat the browser cases with the guarded transport. Check Follow me, Bring here, Draw and reconnect.

## Verified locally

- The Supabase gateway closed a group session using the saved revision of the participant without an acknowledgement, while requiring the other participant's acknowledgement. A stale revision and the wrong teacher were rejected.
- The real pg_cron worker closed a synthetic session without a browser or Realtime client. Student material and teacher finish state reported completion. Answers and Live Notes remained readable, and a later answer write was denied.
- Chromium and real Supabase RPCs verified an interrupted save, retry after reconnect, teacher fallback with the student preview unmounted, a read-only student reopen and retention of the local-only draft.
- The combined #203 Classroom build passed TypeScript and the browser fixture for Follow me, Bring here, Draw, reconnect and finish. That fixture simulates the guarded Realtime and RPC exchange. The fully integrated portals on a staging database restored from the current production schema remain a release check.

## Production order after approval

1. Confirm there are no active lessons. Verify the deployed definitions and privileges of the strict finish and snapshot save RPCs, including the session row lock. Confirm the type of the calendar fields and that the existing production pg_cron worker runs jobs under a role authorized to update live sessions. Record the current deployed asset versions and verify the migration does not replace the calendar job.
2. Apply `legacy/supabase/migrations/20261204_finish_with_saved_progress.sql` and check its grants and PostgREST schema cache. Only authenticated callers can invoke it, and ownership and exact revisions are checked inside the function.
3. Apply `legacy/supabase/migrations/20261204_schedule_snapshot_finish.sql` in the same quiet window. Check the named cron job and its next run. Inspect completed sessions and verify that historical active rows are outside the activation cutoff.
4. Publish the Classroom assets and HTML through the existing pipeline. Verify both HTML entry points use the new JS and CSS versions, then run a smoke test with synthetic accounts.

## Rollback

If the schedule behaves unexpectedly, stop future runs with `SELECT cron.unschedule('finish-due-snapshot-sessions');` using the job owner. Restore the previous client bundle and HTML. After old assets are live, the fallback RPC can be revoked from `authenticated` if needed. Keep all saved answers, notes and snapshots. Review any already-completed sessions individually before taking corrective action.
