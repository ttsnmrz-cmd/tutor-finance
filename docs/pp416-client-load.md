# #416 · Staging checks for client requests

Base eb834463. The combined release includes #584 and [System Health #585](pp416-daily-load.md).
The cabinet readers use the existing access rules. The production site keeps its
Storage gallery. Existing #491 readers remain unchanged. The shared-answer
transport SQL and the reminder gate experiment are excluded from rollout.
Without the optional transport overload the client returns to the original
reader for that adapter. Compare identical fixtures, lesson lengths and tab counts.

## Cabinet

The [cabinet draft](../legacy/supabase/drafts/20261219_pp416_cabinet_reads.sql)
adds public and token variants of calendar_note_summaries and student_finances.
Verify that the target still uses the reviewed cabinet and notes authorization
contracts, membership and token resolution. The installation copies execution
eligibility for anon and authenticated from the corresponding old functions.
Coordinate future grant changes for both sets.

* History requests up to 50 lesson IDs per page. Titles and 141 characters
  support the existing 140-character preview. Both lists fetch the full note
  on click. Test empty notes, partial failure, archived students, revoked
  tokens, group membership and the notes-only filter.
* Financial refresh keeps the previous cadence and visibility checks. An
  authorized read returns the student ID, version and only status/price and
  date/amount pairs. If unchanged, it omits both arrays. Measure the SQL cost
  of computing the version alongside the reduction in response bytes.
* Only a missing function triggers the old path. Retain the old RPCs.

## Shared answers and media

The [transport draft](../legacy/supabase/drafts/20261219_pp416_transport.sql)
requires #384 and follows applicable #467 patches. The six-argument overload
of pp384_read_transport invokes the original reader as the caller. An unchanged
positive revision omits state and retains completion and permit data. Disconnect
clears the per-adapter baseline. Idle polls reuse the rendered view and still
reconcile position. The polling interval stays unchanged.

The sender obtains permit metadata from a private copy of the installed reader
with a narrow revision query under the existing write lock. Inspect the reader
and get_snapshot_progress before applying. Stop on changed access rules. Keep
the helper aligned with future reader changes. Save the exact previous sender
definition privately. Recheck grants and test two clients, offline reconnect,
concurrent edits, completion, revoked access and older clients before release.

Student media signing shares concurrent requests for identical client, scope,
capability, bucket and path. Entries are removed on success or failure.
Teacher requests stay independent. Check renewal and playback.

## Startup and operations

The root HTML keeps the Classroom script URL in an inert template. Student
links request it at startup. Teachers request it after access verification,
including restored sessions. Styles still load normally. Test sign-in,
deep links, retries and navigation. See the [reminder gate](pp416-reminder-gate.md)
for the separate #450 experiment.

### Wallpapers on isolated Pages

For the pp416 Pages preview include the 12 public PNGs named in the application's
wallpaper catalog under `pp416/wallpapers/`. Inject the following tag into every
generated preview HTML entry before publishing. Keep the main site's HTML unchanged.

```html
<meta name="pp-wallpaper-path" content="/profiprofit-staging/pp416/wallpapers/">
```

Only root-relative directory paths with simple segments and a trailing slash
are accepted. Verify both themes, the teacher and student galleries, every
image response and the absence of calls to the missing Storage bucket.
Use [the combined #491 readers](pp416-student-live-resources.md) on the test
database to measure material and notes together. Reopen any lesson that
previously selected the separate-reader fallback before measuring again.

### Rollback

For an approved rollback restore the previous client first. After draining
requests restore the saved sender before removing the metadata helper. Remove
only the new overload and cabinet readers after confirming no callers remain.

## #384 conditional read on isolated online staging

Base 416d1c4, independent of #612. The existing [SQL](../legacy/supabase/drafts/20261219_pp416_transport.sql) and [client](../classroom-app/src/builder/sharedAnswerRpc.ts) already implement the contract. The six-argument SECURITY INVOKER overload calls the authorized reader and returns unchanged=true without state only on a matching positive revision. Revision, completion and permit renewal remain available. This reduces response size while the server still computes the full state. The client requires a matching cached baseline and falls back to the original signature on PGRST202 or 42883. The SQL file also changes write acknowledgements. Both arms used the same installed SQL, so this comparison isolates reads only.

Follow [#511 setup](pp511-classroom-realtime.md) with a fresh synthetic shared-answers-v1 session for each arm, #384 migrations and the conditional overload installed. Both roles require EXECUTE on the original reader and sender. Use only isolated staging. From classroom-app run once per arm.

```sh
node tests/staging/run-pp384-browser.mjs --online-511 --full-384
node tests/staging/run-pp384-browser.mjs --online-511 --conditional-384
```

The control fixture omits p_if_revision before calling the real SDK. No response is mocked. After concurrent gap edits and teacher Check, record the first five completed reads per role at a single stable revision. Both roles saw 2/2. All ten full replies had state. All ten conditional replies omitted state and carried unchanged=true and a permit.

| Chromium CDP, bytes | Full | Conditional |
|---|---:|---:|
| Read RPC count | 10 | 10 |
| Decoded response bodies | 2400 | 1040 |
| Encoded response transfer | 6202 | 5631 |
| Request bodies | 2530 | 2710 |
| Request bodies + response transfer | 8732 | 8341 |

Decoded bodies fell 56.7%, response transfer 9.2%, combined measured bytes 4.5%. Excludes request headers, preflight, WebSocket and other calls. Small synthetic state and a single paired sample. No estimate for an entire lesson or claim about polling frequency.

Both roles retained answers and grading after F5. During student network loss the teacher changed one answer. Reconnect brought the new answer without another reload and invalidated the old grade. Both database records retained both final answers. The control initially timed out waiting for a WebSocket close while offline. Only the reconnect step resumed on that saved fixture after moving the close confirmation past network restoration. No byte sample was repeated. Four adapter tests passed. Temporary base RPC grants were revoked and test records removed. No production changes.
