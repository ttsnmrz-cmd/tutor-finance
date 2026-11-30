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

Статус выпуска — NO-GO. Draft PR остаётся на e4d0b76. Auto-review отклонил передачу обновлённого 404.html. Локальная интеграция сохранена, а ранее заблокированный legacy/js/app.js совпадает с уже опубликованной версией Draft PR. Для выпуска требуется синхронизировать проверенное локальное дерево с Draft, затем пройти совместный сценарий в полных кабинетах с каждым интерактивным типом и настоящим Edge Runtime. Production-миграции, merge и деплой требуют отдельного разрешения.

Локальный изолированный DR Lab ProfiProfit ранее был развёрнут и затем остановлен. Его отчёт о паузе подтверждает, что восстановленные данные остались в томах. Docker Desktop недоступен при текущей проверке. Действующий стенд только с синтетическими данными для PR #53 не подтверждён. Старый DR Lab и его тома оставить остановленными.

1. Взять из имеющейся резервной копии только определение схемы: таблицы, функции, триггеры, права и политики доступа. Убедиться, что экспорт не содержит строк таблиц, Auth-пользователей, объектов Storage, токенов или секретов.
2. На том же компьютере создать отдельный локальный Supabase с новыми томами и ключами. Использовать имеющиеся Docker-образы, если они доступны и совместимы. Оставить доступ только через localhost, держать Cron и внешние интеграции выключенными. Облачный проект не требуется.
3. Заполнить стенд вымышленными данными: преподаватель, два ученика, индивидуальный и групповой уроки, две версии материала, старое домашнее задание и тестовый медиафайл.
4. Перед применением SQL сверить сигнатуры и права функций со схемой, особенно защищённое чтение материала. Затем продолжить со staging-проверок выше. Эта проверка наличия стенда не запускала контейнеры, тесты и миграции.
