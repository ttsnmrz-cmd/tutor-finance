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
### Финальная приёмка d388852

- Draft PR #53 синхронизирован. Проверяемый код — d388852, база refactor-modules — ae2f4a6. GitHub показывает отсутствие конфликтов.
- В Chrome работали одновременно два изолированных контекста с настоящим GoTrue для преподавателя, персональной ссылкой ученика, PostgreSQL, PostgREST и Realtime. Оба загружали материал через свои RPC. Действия ученика сохранялись на сервере и отображались у преподавателя. Пройдены 17 сценариев: ввод слова, банк слов, True/False, Multiple Choice, ввод в пропуск на изображении, два независимых задания Matching, Inline Choice, сортировка с ответами и свободная сортировка, составление предложения и слова, обычное и свободное Ordering, Image Labeling, legacy Drag & Drop и перетаскивание в пропуск на изображении.
- Первоначально прежние определения SQL в сохранённой синтетической БД скрывали поля проверки. После установки определений из d388852 локально этот симптом исчез. Исходники приложения не менялись.
- Edge Runtime v1.79.5 запустил существующий student-material-image. Подписанный URL вернул ожидаемые байты из закрытого Storage. Неверный токен и путь за пределами материала вернули HTTP 403.
- На изолированном PostgreSQL проверена целиком объединённая миграция. Искусственная ошибка перед завершением транзакции откатила изменения схемы, функций и прав. При успешном применении подтвердилось сохранение ответа и сохранность полей проверки. Репетиция функционального отката восстановила прежние определения и права, сохранила прогресс и снимок, прежнее чтение работало.
- Сборка, полное закрытие и повторное открытие Chrome, конфликт ревизий, продолжение на следующем уроке и Homework были проверены ранее. Повторно не прогонялись.

Решение — **NO-GO для выпуска**. Остаётся один приёмочный блокер: открыть один синтетический урок через штатные полные кабинеты преподавателя и ученика и провести парный прогон через эти точки входа. Проверка с двумя экземплярами ExercisePreview покрывает исполнение упражнений и реальный обмен данными. Она не проверяет переходы до плеера из календаря и кабинета, обвязку из production-сборки и получение media URL непосредственно из полного кабинета. При продолжении использовать уже проверенный Edge Runtime и синтетические аккаунты. Обновление production SQL, merge и деплой требуют отдельного разрешения.



### Финальная приёмка cd722c1

Код кандидата: cd722c12ed899110ee8dce01444879be1e84741f. База PR: refactor-modules, ae2f4a6. Предыдущий протокол сохранён и включён выше. Предыдущие прогоны 17 сценариев упражнений и подписывания медиа в настоящем Edge Runtime перенесены как результаты для неизменившихся частей.

- TypeScript и сборка Vite прошли. Прошли 5 целевых тестов прогресса и 8 проверок подключения Classroom и персональной ссылки ученика.
- Настоящие локальные GoTrue, PostgREST и PostgreSQL подтвердили отказ для роли ученика, HTTP 409 при устаревших ревизиях, завершение по актуальным ревизиям, повтор завершения, чтение закрытого урока, отклонение поздней записи и перенос последнего подтверждённого состояния на следующий урок. Экспорт черновика во время отправки и после открытия закрытого урока подтверждён тестом транспорта. Скачивание файла в полном кабинете остаётся непроверенным.
- В отдельной синтетической PostgreSQL пройдены полная обновлённая миграция и атомарный откат при ошибке перед COMMIT. Проверены права новых RPC, установка completed и ended_at, удаление двух новых RPC при откате, восстановление прежних определений и прав, сохранность снимка и прогресса.
- При полном возврате прежнего RPC чтения завершённый урок перестаёт открываться, хотя данные остаются. При восстановлении функций начала и смены материала с сохранением совместимого RPC чтения исторический снимок по-прежнему доступен через API. Совместимость такого частичного отката с предыдущей версией кабинета отдельно не подтверждена.

Итог — **NO-GO**. На cd722c1 серверные RPC завершения существуют, штатное действие преподавателя в интерфейсе к ним не подключено. Существующий протокол отдельно требует подтверждения сохранения от ученика прежде, чем подключать завершение. Сквозной прогон из календаря и кабинета ученика остаётся открытым. Результаты по SQL и компонентам не заменяют полный пользовательский сценарий. Перед выпуском также требуется подтвердить доступ к завершённым урокам при выбранном варианте отката. Production SQL, merge и публикация требуют отдельного согласования.

### Завершение урока и откат с доступом к истории

- Ученик подтверждает сохранение только после получения номера ревизии от сервера и если по этому уроку в текущем браузере нет черновиков. Преподаватель сначала дожидается сохранения своих правок и затем завершает занятие. Сервер проверяет текущий снимок и подтверждение каждого участника для его актуальной ревизии под той же блокировкой, которую используют записи прогресса. Новая запись делает предыдущее подтверждение недействительным.
- Если подтверждения не хватает, появляется подсказка. Конфликт требует проверки и новой попытки. При потере ответа после завершения повторный запрос сначала узнаёт состояние урока. Закрытие урока не удаляет локальные черновики. Другой браузер или устройство вне связи нельзя проверить удалённо. Перед подтверждением следует сохранить работу на использовавшемся устройстве.
- Завершённый урок открывается из календаря преподавателя по существующему снимку без запуска и смены материала. Для ученика остаётся существующий маршрут кабинета.
- Для отката использовать 20261129_snapshot_progress_rollback.sql и предыдущую сборку Classroom с поддержкой снимков (проверена cd722c1). Оставить совместимую маршрутизацию календаря для завершённых уроков, функции чтения и прогресса, RLS и все строки. Скрипт отзывает права на подтверждение и завершение. Сборка production до появления снимков не умеет отображать сохранённые ответы, поэтому её нельзя использовать как единственный способ доступа к истории.
- PASS: TypeScript и Vite, пять целевых тестов, настоящий GoTrue/PostgREST с подтверждением по ревизии и переносом на следующий урок, атомарная миграция и функциональный откат в изолированном PostgreSQL. После отката сборка cd722c1 в Chrome открыла завершённый снимок только для чтения и показала сохранённый ответ.
- PASS: парный Chrome-прогон плеера с настоящими RPC. Завершение без подтверждения отклонено, после восстановления сети локальный ответ сохранился, ученик подтвердил сохранение, преподаватель завершил урок, ученик открыл его повторно. Chrome сохранил JSON черновика на диск. Отдельный запуск штатного JS-обработчика календаря подтвердил открытие завершённого снимка без записи, с синтетической подстановкой списка материалов.
- До выпуска остаётся один приёмочный прогон на полном сайте с началом в штатном календаре преподавателя и входом из кабинета ученика. Браузерные проверки выше покрывают плеер, предыдущую сборку и календарный обработчик, но полная оболочка сайта в паре не пройдена. Production SQL, merge и деплой не выполнялись.

### Полный локальный прогон, 30 ноября 2026

**GO к согласованию выпуска.** На полном локальном сайте в двух отдельных профилях Chrome пройден один сценарий без прямого монтирования плеера. Преподаватель вошёл по паролю через локальный GoTrue, открыл первый урок карточкой штатного календаря и подтвердил материал. Ученик открыл активное занятие из своего кабинета, ввёл ответы в двух упражнениях и перешёл ко второму. Преподаватель увидел оба ответа и отметку пройденного шага. Ученик подтвердил актуальную сохранённую ревизию, преподаватель подтвердил завершение, оба кабинета показали режим чтения. Завершённый урок повторно открыт из обоих календарей. В следующем занятии с тем же материалом восстановились ответы и позиция ученика.

При первом прогоне кнопка Join lesson могла выбрать занятие со статусом ready, для которого материал ещё недоступен. Исправлен выбор доступного занятия и подключено открытие активных и завершённых уроков по карточке календаря ученика. После исправления полностью пройден общий сценарий. Отдельно проверена видимая кнопка Join lesson, когда одно занятие активно, а следующее ожидает запуска. Код оплаты, автоматическое проведение занятий и данные production не менялись.

На стенде использовались исходные страницы сайта, собранный Classroom, настоящие локальные GoTrue, PostgreSQL, PostgREST и прокси Realtime, синтетические пользователи и данные. Служебные RPC оболочки кабинета использовали локальные тестовые данные. Облачная CAPTCHA была заменена только на стенде, вход по паролю обработал GoTrue. Ранее подтверждённые сценарии по Edge Runtime, выгрузке JSON и откату действуют для неизменившихся компонентов.

#### Порядок выпуска после отдельного разрешения

1. Сверить точный HEAD этого Draft, текущий production и CI. При изменении одной из веток просмотреть разницу и повторить только затронутые проверки. Подготовить проверенную копию БД и сохранить предыдущую сборку Classroom с поддержкой снимков (cd722c1) и текущие production-ассеты.
2. Выбрать окно без активных уроков. Применить только 20261129_snapshot_progress_combined.sql одной транзакцией. Проверить права RPC, доступ к материалам и отсутствие изменений в календарных и финансовых данных.
3. Объединить разрешённый PR, дождаться Stage compiled Classroom assets и публикации GitHub Pages. Сверить SHA исходников и HTML cache-busting, байты classroom.js и classroom.css и новую версию legacy/js/app.js. Не запускать исторический Publish unified Classroom с архивом внешней сборки. Если Pages не публикует сгенерированный коммит, использовать согласованный действующий канал публикации и повторно сверить байты до допуска пользователей.
4. Выполнить короткую проверку обоих кабинетов на специально согласованной тестовой паре. Проверить завершение, чтение и продолжение. При расхождении остановить выпуск.

#### Откат после выпуска

При ошибке миграции до COMMIT публикацию остановить. После успешной миграции выполнить функциональный 20261129_snapshot_progress_rollback.sql, который отключает подтверждение и завершение. Оставить таблицы, снимки, ответы, совместимые RPC чтения и прогресса, а также календарные маршруты просмотра. Вернуть проверенный Classroom cd722c1 с обновлением версии ассета. Проверить доступ к завершённому уроку и ответам обоих участников. Не возвращать прежнюю функцию чтения только активных уроков.
