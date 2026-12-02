# Platform Administration MVP

Status: staged implementation. Do not apply the draft SQL or deploy the changed Edge Functions to production until the isolated and live-configuration checks below pass.

## Included
- Reuse the existing `platform_admins` allowlist. The Admin entry is shown only after a server role check; the old dashboard is a read-only compatibility fallback.
- Account identity, email confirmation, registration/activity, active/archived students, material count and logical JSON size, lesson/homework counts, storage object count and size by private teacher folder. Missing size metadata is shown as unknown, not zero. Storage totals cover classroom-images and classroom-media, not egress, backups, public wallpapers or database billing.
- Search, status filter, sort, CSV, registration chart, private admin notes, audit history, plan labels (no billing), individual student and material quotas. Storage threshold is monitoring only; dashboard shows exceeded thresholds. Telegram quota notifications are a follow-up.
- Active / paused / blocked, optional pause expiry and reason, protected admin accounts. Pause permits teacher table reads; write and unreviewed RPC calls are denied. Student public-token endpoints and scheduled service work retain their existing behavior. No deletion. Block denies platform data access; it does not change the Auth account or invalidate already-issued signed URLs.
- Invite teacher by name/email via `platform-admin-invite` and Supabase invitation email. The browser never has a service role key. The recipient establishes their own password; public registration UI stays closed.

## Rollout checklist (production changes require separate authorization)
1. Confirm production schema, applied 008 and 024 migrations, administrator allowlist, teacher ownership columns and RLS, existing PostgREST hook configuration, and actual storage buckets. Run the read-only preflight SQL. Back up the database and verify restoration.
2. Apply the draft on an isolated Supabase project matching production, not just the minimal CI PostgreSQL fixture. Run real PostgREST requests for an active, paused, blocked and restored synthetic teacher (including SECURITY DEFINER RPCs); test storage writes/reads, private Realtime authorization, outstanding signed URLs, teacher-authenticated Edge Functions, and anonymous student links/homework. Verify active accounts and admin are unchanged. Existing Realtime connections and signed URLs may need expiry/reconnect; do not describe the restriction as instantaneous revocation.
3. Review any existing PostgREST pre-request function and compose the hook if necessary (migration aborts rather than silently overwrite). Audit all exposed RPCs and schemas, including any not present in the repository. Any new RLS tables need equivalent restrictive policies. Check read-only flows for paused accounts and the configured Auth/GraphQL/Realtime behavior.
4. Supabase Auth: verify public new-user signups are disabled server-side (hiding a UI form is not sufficient); review OAuth signup behavior. Configure an allowed invite redirect `https://profiprofit.com/?teacher-invite=1` and the standard implicit invitation callback (`#type=invite&access_token=...`); test actual email delivery and expiration using configured SMTP. Use a separate approved site origin via PLATFORM_ADMIN_SITE_URL for staging. The frontend captures the invite token only to bind the password setup to that session, and does not store it.
5. Apply the SQL migration, reload PostgREST schema/config, deploy the updated giphy-stickers, notify-payment and notify-lesson-change functions plus platform-admin-invite. These changed functions expect the new access-state RPC; don't deploy them before it exists. Verify admin and invitation integration, then publish the frontend. Do not restrict real teachers until all access checks pass.
6. Verify normal teacher cannot call admin RPCs, invite endpoint, or see admin details. Verify no admin can suspend themselves or another administrator. Confirm invitation duplicate handling, audit history, password setup, email and student/material metrics.
7. For rollback, first restore existing Edge Function versions and frontend; in a maintenance window review removing the platform-specific hook/policies and restoring the original 007 student quota trigger. Removing restrictions restores access, so do not roll back silently. Keep controls and audit data; no account or material deletion is needed.

## Test coverage
CI runs browser/Node tests for navigation, search/filter, invitation form and auth gating, and isolated PostgreSQL tests for aggregates, allowlist, pause/block/restore, RLS, quotas and audit. The synthetic SQL fixture does not establish that actual Supabase Auth, PostgREST, Storage, Realtime or SMTP integration works in production.

## Isolated acceptance — 2026-12-02

The draft applied to a dedicated local Supabase stack with synthetic app tables and accounts, PostgreSQL 17, GoTrue, PostgREST, Storage, Realtime and Mailpit. No production connection was used.

| Actor or state | Observed result |
| --- | --- |
| Administrator | Dashboard and transitions succeeded. Audit history returned all three transitions. |
| Unrelated active teacher | Own data remained visible throughout. Admin dashboard rejected the teacher. |
| Active / restored teacher | Own data, SECURITY DEFINER write, private Storage and private Realtime join passed. |
| Paused teacher | Own table and Storage reads passed. SECURITY DEFINER write and Storage upload were rejected. A private Realtime join still succeeded. Broadcast behavior on an already-connected or new channel remains to be tested. |
| Blocked teacher | Table reads, SECURITY DEFINER writes, Storage reads/writes and a new private Realtime join were rejected. Existing connections and signed URLs remain unverified. |
| Anonymous student model | Admin dashboard denied access. A synthetic token RPC remained callable through each teacher transition. Actual student cabinet, homework and lesson contracts still need testing on the complete application schema. |
| Invitation and SMTP | GoTrue sent through Mailpit. Repeating an invite for an unconfirmed email returned HTTP 200 on the same account and sent a second email. Stopping Mailpit caused HTTP 500 and left zero Auth rows for the failed email. Public email signup was rejected in this local configuration. |

### Release gates

- Add a server-side reservation with a unique normalized email and retry state before calling GoTrue. Test concurrent invitations, retries after SMTP failure and an already-registered email. Test the Edge handler's audit failure path. The current handler reports success with `audit_recorded: false` if an email was sent but the audit insert failed. That case needs a durable reconciliation path because the email cannot be recalled.
- The current global PostgREST hook safely denied the synthetic SECURITY DEFINER write, which RLS alone cannot guard. Prefer restrictive per-table policies and explicit guards inside reviewed privileged RPCs for a narrower change. Build an inventory of callable privileged functions and views first and test each read/write contract, including all student-token routes. Keep the existing guarded draft out of production until that review is complete. Any transition hook must preserve the existing configuration and be tested for actual PostgREST routing, including pause behavior for read-only RPCs.
- Re-run the matrix on the full pre-release schema, including the actual student links, consent/auth callbacks, Storage signed URLs and Realtime send/receive before and after a status change. Use only a local sink or explicitly approved test recipient for SMTP. Confirm OAuth signup policy and allowed redirect without updating live settings.
- Use the 2026-12-02 19:55 Minsk verified backup as present evidence. Reassess freshness before production authorization. The key-table restore and Storage archive integrity passed. End-to-end Supabase plus Storage restoration was not exercised. A separately encrypted Vault export was authenticated in memory and held two populated entries.
- Before applying SQL in an authorized window, capture the effective pre-request settings, affected policy definitions, original student-limit function/trigger, previous frontend asset versions and Edge deployments. Rehearse restoring those definitions without dropping the new control/audit tables. Stop if that rehearsal, configuration checks or the role matrix fail. If any real teacher restrictions have been applied, reconcile them before removing guardrails in a rollback.
