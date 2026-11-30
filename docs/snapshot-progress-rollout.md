# Snapshot Progress MVP

This release adds durable progress for an active calendar lesson, scoped to its session, immutable material snapshot and selected student. Token links use the existing student identity. Teacher edits keep the student's saved position. A conflicting write leaves the saved revision intact and requires an explicit reload of the saved version. Teachers select a participant in group lessons. Previously assigned homework continues through its existing APIs.

## Staging prerequisites

1. Use a disposable staging database with the current schema and synthetic teacher, students, group lesson, old live session and homework. Inspect the current definitions and grants of all three functions replaced by `legacy/supabase/drafts/20261129_snapshot_progress_combined.sql`. Capture those definitions and grants for rollback. Verify the existing secure material RPC delegates to the public reader and uses the expected token type and argument signature. Verify the student media Edge Function against the same fixture. Stop if staging differs from the migration assumptions.
2. Apply only the combined SQL file in staging. It runs in one transaction and fails if the secure reader dependency is absent. Inspect its schema and effective privileges and run type checking, the build and `node --test classroom-app/tests/snapshot-progress.test.mjs`. The automated SQL test uses PGlite and a minimal schema. It cannot verify production definitions, Supabase RPC routing, or simultaneous connections.
3. With two independent browsers, start an individual lesson using a token link, answer exercises, refresh and reopen both teacher and student views. Switch between a draft and a published version, edit the source after snapshot capture, and switch back. Check image/audio signing for the original snapshot. Start a group lesson and verify one student's answers stay invisible to peers and that teacher changes retain the student's place.
4. Test overlapping writes, reconnect, revision conflict, retry, reload, student token rotation, logout, leaving with unsaved answers, and replacing material while a student has pending edits. Verify that legacy live sessions still open, old UUID links retain their existing access, and a pre-existing homework can be resumed, submitted and reviewed. Navigation and fillers still use the existing Realtime path. Snapshot answers use only scoped RPCs. Verify the existing Realtime controls separately before broad rollout.
5. Repeat staging acceptance with the actual compiled assets, the SQL gateway, and both roles. Confirm cache-busted HTML for `index.html` and `404.html` and verify student cabinet scrolling and the calendar from PR #52.

## Durable local drafts

The browser stores unacknowledged progress per view in its local storage, indexed by the server-issued live session (teacher scope), immutable snapshot (material and version), participant and role. The cabinet token is excluded. A draft is read only after the server authorizes the corresponding scope. This survives a complete Chrome exit in the same browser profile and origin. Private browsing, site-data deletion, and storage restrictions can prevent recovery. Confirmed server progress remains available on other devices.

Auto-retry requires a matching server revision. The server still applies compare-and-set under concurrent writes. If the browser finds different pending drafts or a newer revision, it stops auto-saving. Download drafts before explicitly choosing the server version if you want to keep the local copies. Acknowledging one write never removes a different draft changed by another open view.

## Local synthetic Supabase

From `classroom-app`, use Windows PowerShell 7 and an installed Docker engine. Run `tests/staging/start-snapshot-stage.ps1 -EnvironmentFile <absolute-path-outside-repository>`. It uses an isolated Compose project, synthetic keys and loopback ports 55491–55494. Cron is disabled. It uses cached images only and never starts the existing DR project.

After services become ready, run `node --env-file <same-path> --test --test-concurrency=1 tests/staging/snapshot-live-gateway.test.mjs`. Optionally set SNAPSHOT_TEST_BROWSER_FILE to a new path outside the repository to obtain only synthetic browser fixture IDs. For the browser fixture use those IDs, the synthetic anon JWT, and the local Vite server. Keep the same test Chrome profile across both full browser exits. Stop only this Compose project when finished. A repeat run creates fresh synthetic lessons and accounts.

## Coordinated rollout and rollback

Stop the rollout if staging fails. After explicit authorization, schedule a window without active lessons. Coordinate application of the combined SQL and publication of the compiled Classroom bundle and HTML. Keep the earlier bundle and SQL definitions available. Run the two-browser smoke test before starting normal lessons. Never apply the separate draft SQL files alongside the combined transaction.

For rollback, restore the previous application bundle and the previous definitions and grants of the session start, change-material and public lesson material functions. Keep snapshot and progress tables and their rows. Rehearse rollback before rollout, including reopening a lesson which already had a snapshot. Existing active lessons are not backfilled. Old links without a token do not write durable snapshot progress. Closing a browser after accepting a warning can discard unsaved edits. The snapshot stores references to media, so staging must confirm the referenced uploads remain accessible through the existing media endpoint.

## Точка продолжения PR #53

Локальная интеграция от 30 ноября 2026 включает production b00fe5f. Сборка TypeScript/Vite и 12 последовательных тестов Classroom прошли. В Chrome проверены перезагрузка вкладки с несохранённым ответом, восстановление текущего упражнения и пройденного шага, повторная отправка и возврат к сохранённому ответу. Регрессия P1 покрыла свободную сортировку, сброс, общие ответы, подсказки, домашнее задание и режим проверки.

На следующем уроке переносится последняя подтверждённая запись того же ученика и преподавателя для того же плана, версии и тела материала. SQL-тест подтвердил перенос, отказ после изменения материала и отклонение устаревшей записи. По зашифрованному снимку от 29 ноября сверены сигнатуры четырёх функций, их права и делегирование защищённого чтения к общему.

Следующий этап проверен в отдельном Compose-проекте без production-данных. Настоящие GoTrue и PostgREST подтвердили вход, права, два одновременных сохранения (один успех и один HTTP 409), изоляцию учеников и продолжение материала. Проверены смена материала и запрет поздней записи в прежний снимок. Storage выдал рабочую подписанную ссылку на закрытый файл, а Realtime доставил навигацию между двумя клиентами. Два последовательных процесса Chrome с одним профилем подтвердили закрытие браузера с несохранённым ответом и его последующую отправку в PostgREST вместе с позицией и пройденным шагом.

Локальная проверка использует синтетическую схему необходимых таблиц. До выпуска остаётся совместная проверка полного кабинета преподавателя и ученика с каждым типом упражнения, имеющим интерактивный интерфейс, и существующей Edge Function подписывания медиа. Тест форматов ответов через RPC и тест подписей Storage покрывают отдельные уровни этой проверки.

### Повторная синхронизация Draft PR #53

Production-база ae2f4a6 содержит обновлённую геометрию Live Notes. Сохранены production-разметка и стиль, исторический просмотр завершённых занятий из Draft PR и локальный постоянный журнал черновиков. Исторический просмотр загружает подтверждённый прогресс и не пытается повторно отправлять локальные черновики. Объединённый SQL сохраняет позицию и пройденные шаги ученика при записи преподавателя и отклоняет запись в закрытое занятие. Платёжный тест оставлен в версии production.

После синхронизации прошли сборка TypeScript/Vite, целевая SQL-проверка исторического чтения и целевая проверка через GoTrue/PostgREST на том же синтетическом стенде. Реальный обработчик student-material-image отдельно исполнен с локальными RPC и Storage: выданная ссылка вернула точные байты файла, неверный токен и путь вне материала получили 403. Обработчик запускался в Node с подстановкой интерфейса Deno, поэтому интеграция с настоящим Edge Runtime не подтверждена.

Статус выпуска — NO-GO до завершения совместной приёмки в полных кабинетах и проверки подписывания в настоящем Edge Runtime. Production-миграции, merge и деплой требуют отдельного разрешения.

- Recheck actual production reader definitions and media authorization before replacing RPCs. The repository's legacy reader removes `expected` and other grading fields, whereas Matching, typed gaps and several other student renderers need grading data. Do not deploy a snapshot reader that changes the existing student's exercise rendering or grading contract; do not broaden access to private teacher material. Validate the actual secure reader and decide its equivalent snapshot projection on staging.
- Reopen a calendar lesson after its live session is no longer active. Only an authorized participant may read the recorded snapshot and progress. Completed snapshots are read-only; active progress remains editable. Verify real live session status names and calendar history in staging. No inferred reconstruction of older attempts.
- Use two distinct Matching blocks and all other exercise types. Verify match order, partial answers, checked state, reset isolation, navigation, reload, another browser, token rotation, and simultaneous edits. Teacher navigation must not overwrite student position or passed steps.
- Use synthetic student data only. Do not test on Natalia or Denis. Do not upload student backups to the repository. No production SQL until staging and rollback pass.

### Production schema inspection (2026-11-30)

Owner supplied read-only results: neither new table nor progress RPC exists; live_sessions, live_session_participants, student_portal_access, teaching_lesson_plans and teaching_lesson_versions column types match the draft's assumptions. Actual get_public_student_lesson_material retains expected/answer/correctAnswer and strips teacherNote/privateNotes; secure reader delegates to it using resolve_student_portal_token(uuid). Combined SQL now retains grading fields and excludes private notes; this is compatibility with the current client-side grading design, not server-side anti-cheat. Confirm unique constraint on live_session_participants(session_id,student_id), actual session status constraints/lifecycle, resolver definition and media permissions before staging. Production remains unchanged.

### Classroom completion backend (2026-11-30)

Production owner diagnostics confirmed all 14 calendar lessons with live sessions are `conducted`, while 13 live sessions are `active` and one `ready`; none has `ended_at`. Session status check permits ready/active/completed, participant and calendar unique constraints are confirmed, and token resolver verifies teacher/student ownership and rejects archived students. No old sessions are changed. Do not equate automatic calendar billing status with live completion.

Added teacher-only `get_snapshot_finish_state` and `finish_calendar_live_session` RPCs. Finish locks the same live session row as progress saves, requires the current snapshot and all participant revisions to match the review, sets completed and ended_at once, and leaves calendar/finance untouched. A changed revision or snapshot requires a new review. The SQL test verifies wrong role, stale revisions, idempotency, reopening read-only and next-lesson continuation. The gateway fixture exercises real RPC calls instead of a privileged direct status UPDATE. **No frontend Finish button is wired yet**: these RPCs only protect acknowledged database writes, and cannot see offline drafts. Before wiring a button require explicit student save/acknowledgment, a clear finish warning and a tested recovery/export path for late or offline drafts. Do not apply production SQL yet.

### Late/offline draft recovery

Transport now exposes an acknowledged revision only when no save or conflict is pending. Local unacknowledged drafts can be exported during a save, on a save error or conflict, and from an authorized historical read-only preview. Exports include session/snapshot/student/role recovery scope and never the access token. Historical preview does not replay those drafts. These are recovery controls, not proof that another device has flushed its pending changes; keep the Finish button gated on the remaining participant-acknowledgment design and real two-browser tests.
