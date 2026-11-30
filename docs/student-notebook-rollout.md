# My Notebook release checklist (PR #58)

The existing UI flag in `legacy/js/app.js` stays off. The cabinet, Live Lesson and Homework use the same notebook dialog. It is available only on the token-based student path when enabled. The server derives the student from the current portal access record, including the teacher association and archive status. The URL's student UUID grants no notebook access. Direct table access and the original UUID-based RPCs remain revoked.

## Verify on isolated staging

1. Compare the deployed notebook table, RLS, original RPC signatures and grants, and the portal access schema with the assumptions in `legacy/supabase/drafts/20261129_secure_student_notebook.sql`. Confirm tokens are unique random capabilities and rotation or revocation changes the access row. Review whether anyone has elevated grants outside the usual API roles. Use synthetic students and media.
2. Apply only the phase 1 SQL in staging. It installs locked wrappers and a deletion timestamp. Confirm anon and authenticated cannot call the new wrappers yet, old RPCs or the internal resolver, or read/write the table. Do not replay the original notebook database migration.
3. Apply phase 2, `legacy/supabase/drafts/20261129_enable_secure_student_notebook.sql`, in staging. With real PostgREST calls, verify two independent students, invalid/missing/rotated tokens, archive state, UUID-only links, and simultaneous calls from two devices. Verify that deleting and recreating the same day cannot make an old revision valid. Deletion clears entry HTML and retains a date and revision for conflict protection.
4. Enable the flag only in the staging frontend. Open from the cabinet, Live Lesson and Homework with a token and verify both languages/themes on touch devices. Check search, copying, formatting, highlight contrast, speech, British IPA, closing during save, network recovery, and explicit conflict resolution. Before enabling production, verify the app script and compiled bundle are served together with fresh cache versions.
5. After acceptance and explicit approval, apply production phase 1, recheck effective privileges, apply phase 2, then publish the flag change and smoke-test with dedicated test accounts. To roll back, switch the flag off and revoke EXECUTE on the two secure wrappers from anon and authenticated; keep the table and its revisions.

Unsaved text is held in the open notebook during network errors and protected by the browser's navigation warning. The browser may still close if the user accepts that warning, the process is killed or a mobile OS terminates it. The notebook does not write text or tokens to browser storage. Speech depends on installed browser voices. IPA uses the existing dictionary lookup for a selected word and inserts only a UK-labelled transcription when available.

Run local checks with `node --test classroom-app/tests/student-notebook.test.mjs` and the Classroom TypeScript and Vite build. The SQL test uses PGlite with a synthetic schema and does not replace checks against the deployed Supabase access gateway.

## 2026-11-29 local acceptance and reproduction

- Docker uses existing Supabase PostgreSQL 17.12 and PostgREST 16.6 images. The database container is `pp-mvp-stage-db`, has no published port, and is attached only to the internal `pp-mvp-stage-net`. Cron is disabled. The gateway `pp-mvp-stage-rest` is published only on `127.0.0.1:55483`. Both containers have the label `profiprofit.synthetic=true`. No cloud resources were created.
- The encrypted production archive dated 26 November supplied the `public` schema only. All 30 public tables were restored without rows. Explicit object ACLs were restored, while default privileges bound to source roles were omitted. The notebook baseline was added locally with raw RPCs locked, because the archive predates the notebook table. The supplied notebook SQL phases were then applied verbatim. No production data, Auth identities, stored files or production keys were restored.
- The archive predates the current secure screen endpoints. The staging-only fixture adapters in `classroom-app/tests/staging/student-notebook-fixtures.sql` provide a reproducible first pass. For final acceptance they were replaced with 15 exact definitions and effective client EXECUTE grants read from the current production catalog, including the token resolver and the cabinet, Live Lesson and Homework reader chains. The browser suite then passed again. The notebook used the release SQL and real PostgREST throughout. Full Auth, Realtime, Storage and unrelated schema changes after the archive date were outside this rehearsal.
- Run the unit tests and the real gateway test below. The gateway test seeds today's notebook text through HTTP and rotates and restores only a synthetic token. Run the browser test after it. Pass the path to a local Tailwind browser bundle, the compiled Classroom directory and an installed Chrome executable. The browser server serves the actual app with the flag enabled only in memory and proxies requests to the local gateway. It blocks remote resource loads.

```text
node --test classroom-app/tests/student-notebook.test.mjs
node --test classroom-app/tests/staging/student-notebook-postgrest.test.mjs
node classroom-app/tests/staging/student-notebook-browser.mjs <classroom-build> <local-tailwind-js> <chrome-exe>
```

- The gateway test passed parallel same-revision writes, independent token scopes, denial of raw RPC/table access, delete and recreate, stale revision rejection, and token rotation. The browser test passed the three entry points, formatting persistence, waiting during save and close, network error, explicit conflict recovery, deletion, and a separate Russian dark-theme student session. The SQL rollback was rehearsed over PostgREST: status changed to 401, notebook rows and revisions stayed unchanged, and reactivation returned 200.
- For PR #53, restore the same schema-only source into a separate local database or container and seed its own synthetic live sessions. Do not apply Snapshot Progress to this notebook database or include its SQL in the notebook release. The current container can be stopped and restarted without recreating it.

## Approval and production checks

Run the read-only catalog check below in Supabase SQL Editor before applying phase 1. Every boolean should be true. Confirm the token column type, the teacher and student ID joins, and live availability of the application's existing token adapters. The read-only production catalog check passed on 29 November 2026, including confirmation that direct client access and the original notebook RPCs remained locked. Repeat it before the release in case the schema or grants have changed.

```sql
SELECT c.relrowsecurity AS notebook_rls
FROM pg_catalog.pg_class c
WHERE c.oid = 'public.student_notebook_entries'::regclass;

SELECT to_regprocedure('public.get_student_notebook(uuid)') IS NOT NULL AS original_read_exists,
       to_regprocedure('public.save_student_notebook_entry(uuid,date,text,bigint)') IS NOT NULL AS original_write_exists,
       to_regprocedure('public.get_secure_student_cabinet(uuid)') IS NOT NULL AS cabinet_adapter_exists,
       to_regprocedure('public.get_secure_student_lesson_material(uuid,bigint)') IS NOT NULL AS lesson_adapter_exists,
       to_regprocedure('public.get_secure_student_homework_material(uuid,uuid)') IS NOT NULL AS homework_adapter_exists;

SELECT data_type = 'uuid' AS access_token_is_uuid
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'student_portal_access' AND column_name = 'access_token';
```

Phase 2 now refuses to grant access if RLS is off or either client role has effective table, column, raw RPC or resolver access. After approval, apply phase 1 and confirm the wrappers are still closed. Apply phase 2, run a synthetic-token smoke test through the API, and only then publish the flag change. To roll back, turn off the flag and run `legacy/supabase/drafts/20261129_disable_secure_student_notebook.sql`. This leaves existing entries in place.
