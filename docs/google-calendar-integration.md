# Google Calendar integration (#403)

Phase 1 patch: standalone read-only reader and reconciliation planner, synthetic tests and private mapping schema draft. Not connected to existing portal or production database.

Google owns future lesson timing and per-occurrence Meet links. ProfiProfit owns billing, attendance, notes, materials, snapshots and history. One selected teaching calendar, explicit per-teacher connections. Never infer identity from summary or email. Series binding uses recurringEventId; one-off uses event ID. Recurring identity uses series + originalStartTime normalized to UTC, with exact event ID retained for cancellation tombstones. Multiple series may map to one student. Candidate lesson links are proposals requiring confirmation. Duplicate mappings, new series after "this and following", and missing identities require review.

Read bounded windows up to 90 days, paginate and fail closed on partial results. A missing event is not a cancellation. A linked cancellation requires explicit choice; do not delete, change payment, or set attendance automatically. Past, group, completed and live-linked lessons are protected. First release: individual lessons only. No writes in this patch. Linked events with no valid Meet room show unavailable/review rather than silently using another series' room. Unlinked lessons can retain the profile link. No descriptions, attendee lists or tokens in preview.

## Next slices

1. Separate staging Google Cloud OAuth web client, Calendar API enabled. Backend authorization-code flow with offline access, expiring single-use state bound to authenticated teacher, PKCE, fixed allowlisted callback/return URLs, exact read-only scopes (calendar.calendarlist.readonly, calendar.events.readonly), and verified Google subject. Request openid only as needed for verified identity. Existing Supabase login unchanged. Credentials encrypted server-side; never sent to client or logged. Handle revoked consent, token rotation, disconnect and retention.
2. RU/EN/PL teacher settings, calendar selection, explicit series mapping and preview. Verify actual schema on isolated staging and add scoped teacher RPCs, active-account guards and authorization tests before enabling private schema.
3. Transactional apply with stale revision/etag and local lesson state guards, teacher/lesson lock, idempotency, conflicts for manually edited dates and new series; no finance changes. Explicit new future lesson import using current student price only on approval; cancellation separate. Do not overwrite notes/materials/attendance/price.
4. Same per-lesson Meet resolver in secure student cabinet and Telegram reminders. Background sync bounded horizon, single worker per connection, backoff and reconnect status. Incremental sync tokens must use compatible query parameters; HTTP 410 triggers full reconciliation without inferring deletions.
5. Review Google OAuth verification, privacy policy and disconnect. External OAuth Testing refresh tokens for Calendar scopes generally expire after seven days; unattended sync is not verified until configured and tested.

References: https://developers.google.com/workspace/calendar/api/v3/reference/events ; https://developers.google.com/workspace/calendar/api/v3/reference/events/list ; https://developers.google.com/workspace/calendar/api/guides/recurringevents ; https://developers.google.com/workspace/calendar/api/guides/sync ; https://developers.google.com/identity/protocols/oauth2/web-server ; https://developers.google.com/identity/protocols/oauth2

Tests: `node --test tests/google-calendar-preview.test.mjs`. SQL draft is not applied; it does not provision OAuth credentials, public RPCs or cron.
