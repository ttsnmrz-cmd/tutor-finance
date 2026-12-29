# Синхронизация Classroom

Преподаватель и ученик видят актуальный материал и совместный прогресс. Позиция, указатель и присутствие имеют отдельные каналы от сохранения ответов. Возобновление после перезагрузки и завершение занятия проверяются в обеих ролях.

| Поток | Клиент и сервер |
| --- | --- |
| Материал и Live Notes | [app.js](../../legacy/js/app.js) опрашивает `get_public_student_live_resources` или `get_secure_student_live_resources` каждые 1,5 с в активном студенческом контейнере. Версии независимы. История читает заметки один раз. [Контракт #491](../pp416-student-live-resources.md) и [SQL](../../legacy/supabase/drafts/20261211_pp416_student_live_resources.sql) описывают авторизацию и короткий ответ при совпадении версий. |
| Снимок и ответы | [snapshotProgress.ts](../../classroom-app/src/builder/snapshotProgress.ts) связывает scoped progress с `get_snapshot_progress` / `save_snapshot_progress`; варианты доступа определяет роль. [durableProgressJournal.ts](../../classroom-app/src/builder/durableProgressJournal.ts) хранит неподтверждённые правки в браузере. [Регламент](../snapshot-progress-rollout.md) описывает ревизии, RLS и локальное восстановление. |
| Операции ответа в разрешённых областях | [sharedSnapshotProgress.ts](../../classroom-app/src/builder/sharedSnapshotProgress.ts), [sharedAnswerQueue.ts](../../classroom-app/src/builder/sharedAnswerQueue.ts), [sharedAnswerRpc.ts](../../classroom-app/src/builder/sharedAnswerRpc.ts). Закрытые таблицы ревизий и квитанций обслуживаются проверяемыми RPC. [Документ #384](../384-shared-answer-operations.md) содержит стадии разработки и условия активации. Доступность транспорта проверяйте для конкретной сессии, снимка и участника. |
| Image Gap Fill | Для старых снимков с `imageGapMode=drag` перед обновлением клиента примените [дополнение к валидатору #384](../../legacy/supabase/drafts/20261218_image_gap_typing.sql) в окружениях с этим транспортом. Оно разрешает строку `imageGapAnswers` по существующему ID зоны и сохраняет поддержку старых клиентов. |
| Навигация и присутствие | [guardedChannel.ts](../../classroom-app/src/live/guardedChannel.ts), [useSessionNavigation.ts](../../classroom-app/src/live/useSessionNavigation.ts). Приватный Realtime Broadcast и RPC `platform_live_dispatch` / `platform_live_receive` проверяют разрешения. Исследование штатного интервала 2,5 с и истечения присутствия опубликовано отдельно. [#493](https://github.com/ttsnmrz-cmd/tutor-finance/issues/493) |
| Видео №149, staging | Браузер загружает Call Object после отдельного входа. Существующее состояние Classroom определяет, когда показывать допуск и отключать панель. Провайдер получает серверное закрытие комнаты после фиксации Finish, а минутная задача повторяет незавершённую доставку. [Контракт видео](classroom.md#видео-в-classroom-149--приёмка-на-staging). |

[Кандидат #416 для staging](../pp416-client-load.md). Для неизменившейся положительной ревизии #384 клиент получает разрешение и статус без полного состояния. При разрыве соединения сохранённая версия сбрасывается. Частота опроса сохраняется.

## Быстрый ввод и перезагрузка

Если во время сохранения ответа ученик продолжает печатать или нажимает Check, локальный журнал снимка сохраняет и последнюю правку, и промежуточное состояние отправленного запроса. При F5 сервер может успеть принять запрос до того, как браузер получит подтверждение. Клиент продолжает сохранение с этой версии только при полном совпадении отправленного состояния и следующей по порядку серверной ревизии. Для отличающихся данных или пропущенных ревизий сохраняются обычные правила проверки конфликтов.

## Пометки текста в снимке урока

[Клиент](../../classroom-app/src/builder/LessonTextMarks.tsx) загружает пометки по ID сессии и снимка. [Маркер](../../classroom-app/src/blocks/pointer-engine.js) переводит смещения UTF-16 в видимом общем тексте блока в диапазоны CSS Custom Highlight. При смене упражнения он заново отображает только блоки на экране. В запись не входят текст, соседние слова, ключи или координаты.

[Очередь](../../classroom-app/src/builder/lessonMarks.ts) отправляет одно готовое действие через `pp133_write_mark`. Писать может только преподаватель активного урока. Чтение через `pp133_read_marks` проверяет доступ к прогрессу участника. Для всех участников снимка набор общий. Ластик помечает запись удалённой, поэтому повторная отправка старого ID не восстанавливает её. Неподтверждённые операции остаются в sessionStorage вкладки, если он доступен. Перед Finish клиент ожидает подтверждения очереди. При ошибке доступна повторная отправка.

В той же транзакции сервер отправляет через `platform_live_dispatch` в существующий `pointer-sync` уведомление о ревизии пометок. Ученик запрашивает изменения после своей ревизии при уведомлении, подключении и восстановлении связи. Отдельного опроса нет. Ревизии ответов, их транспорт и перенос прогресса между уроками не используются для пометок.

Перед обновлением клиента требуется отдельно применить [SQL №133](../../legacy/supabase/drafts/20261222_lesson_text_marks.sql) в целевой базе после проверки зависимостей `access_snapshot_progress`, `pp384_require_platform_access`, `pp467_effective_material` и `platform_live_dispatch`. Сначала проверить на изолированной базе. При откате клиента сохранить таблицу. Проверки охватывают [SQL и доступ](../../classroom-app/tests/lesson-marks-sql.test.mjs), [повторы](../../classroom-app/tests/lesson-marks.test.mjs) и [историю двух ролей](../../classroom-app/tests/staging/snapshot-finish.fixture.html).

## Правила и проверка изменений

При несохранённых ответах студенческий контейнер удерживает принятую версию материала. Правки из локального журнала восстанавливаются после авторизации области. Для Check в транспорте операций используются подтверждённые ответы. Сохраняйте привязку к роли, участнику и снимку, защиту от повторов и завершение таймеров. При смене транспорта или политик Realtime проверяйте изменение материала на занятии, домашнюю работу, выход из вкладки, старый клиент, параллельные вкладки, Reset, гонку Finish и потерю ответа RPC. Отдельная Edge Function для объединённого чтения в #492 отсутствует, чтение выполняется SQL RPC.

Существующие проверки: [snapshot-progress](../../classroom-app/tests/snapshot-progress.test.mjs), [очередь операций](../../classroom-app/tests/shared-answer-queue.test.mjs), [SQL операций](../../classroom-app/tests/shared-answer-operations-sql.test.mjs), [регрессия опроса #473](../../tests/pp473-classroom-polling.test.mjs), [двухролевой шлюз #384](../../classroom-app/tests/staging/run-pp384-gateway.ps1), [онлайн-сценарий #511](../pp511-classroom-realtime.md). В [контрольной точке #473](../pp473-classroom-polling-checkpoint.md) описан экспериментальный срез. Статус выпуска уточняйте по последующим записям. Проба 4 с остаётся экспериментом, а P0 по нагрузке отслеживается в [#416](https://github.com/ttsnmrz-cmd/tutor-finance/issues/416). [Сравнение фоновых запросов и активного сценария #416](../pp416-classroom-presence.md).

- Candidate #527: block-scoped check-feedback metadata records dirty answer units at the confirmed revision; optimistic rendering mirrors the diff without granting a grade. Legacy whole-check flags still invalidate as before. Reset removes block-prefixed data. No new API or polling. Guarded SQL draft must be verified on isolated staging against installed reducer/publisher definitions; #467 compatibility remains a separate release requirement.

**[#467 · production 2026-12-13](../pp467-release.md)** The client uses get_live_revision_context and save_live_material_revision with source revision, generation and operation ID. A retry reconciles the receipt. Keep the draft until acknowledgment. Student material and Live Notes continue through #491. No polling changes.

- #518 phase A is local-only; no new RPC, polling, channel or changes to current material/progress readers. Live reveal is explicitly not implemented. Before phase B inspect deployed snapshot readers (including secure/legacy conditional resource readers), answer authorization, media/grade paths, effective material revision contracts (#328/#467), and finish locking. No client-only hiding as an access control; reveal must be idempotent and preserve source/answer IDs and position.

- #518 phase A explicit reserve uses the pre-existing hidden flag for compatibility, plus reserveForLesson and scope. No server grant or reader change. Phase B must independently prove student payloads and answer/media access omit hidden AND reserve blocks; do not infer privacy from legacy client filtering.

- #518 production · [SQL source](../../legacy/supabase/drafts/pp518_reserve_reveal_private.sql), [synthetic regression](../../classroom-app/tests/reserve-reveal-sql.test.mjs). Inspected installed staging dump: teacher and student material readers and #384 use `pp467_effective_material`; conditional readers hash payload. Reveal overlay keyed by snapshot/live block ID, independent of #467 generation, applies to effective readers only; legacy whole-state writer rejects pending reserve targets. Session lock serializes with Finish and answer writes; inherited progress is captured before projection changes. Only authenticated clients can invoke the public RPC. The server verifies the active teacher and session ownership. No new polling. An edited reserve with a new live ID becomes pending again. Exact installed #467 writer/retired lookup anchors are additionally patched to project revealed IDs in fallback navigation and late-operation validation without modifying raw revision comparison. All existing participants' initial states are materialized before first reveal (inherited or empty) so a matching previous revealed lesson cannot unexpectedly become the new inheritance source. The active student host currently remounts on material change; implement position-safe in-place update before exposing live reveal.

- The live client has an explicitly gated reveal callback (`reserve_reveal_enabled` in the teacher snapshot, false until the authenticated RPC grant). Student pure-reveal updates use the existing material read and update the mounted React root, stable exercise ID selection and current navigation lookup; ordinary revisions keep the previous remount path. No new polling. Pending reserve answers, games and Follow/Bring are blocked in teacher view; Follow stays enabled while navigation dispatch is suspended.

- #518 owner staging acceptance (555448e): all nine original functional checks passed. Follow refinement: entering an unrevealed reserve suspends navigation dispatch without toggling Follow off; skipping it resumes normal Follow. Successful server-confirmed reveal enables Follow and immediately issues existing guarded teacher-position with a reserve marker. Student holds an early reveal navigation briefly until its authorized material contains that revealed exercise; a later navigation cancels it. Bounded retry only on existing student position heartbeat, no additional polling. Two-role browser regression covers reveal before material delivery and skipping a reserve.
> #518 — [локальная техническая приёмка и порядок отката](../pp518-acceptance.md). Для проверки на установленной схеме нужны обе функции #491. Не включать раскрытие до проверки доступа к медиа и Realtime. При неоднозначном ID сервер отклоняет раскрытие, чтобы одна запись не открыла несколько блоков.

Live Bingo передаёт готовность в существующем сигнале позиции (2,5 с) через защищённый канал. Принимается подтверждение от текущего ученика для соответствующего снимка, группы упражнений или раунда Filler. Индикатор пропадает вместе с присутствием. При переподключении planned использует существующий запрос состояния, открытый Filler возвращает состояние с подтверждённой учителем доской. Нового опроса и записи готовности в БД нет.

В planned Bingo отметка ученика видна сразу. Запоздавшая копия текущего розыгрыша не убирает её до подтверждения преподавателя. При ошибке отправки или переходе к другому розыгрышу решающим остаётся подтверждённое состояние.

Word Puzzles использует существующие сообщения Fillers в lesson-navigation. Преподаватель передаёт карточку через filler. Для хода ученика используется тот же memory-turn с состоянием филлера, что и у других игр кроме Bingo. Для открытой карточки принимаются только буквы, порядок ввода и отметка проверки от выбранного ученика с совпадающим идентификатором раунда. Результат вычисляется локально. При переподключении преподаватель повторяет состояние по requestFiller.

В Word Puzzles редактор и набор остаются у преподавателя. Для своей карточки передаётся только текущая задача с уменьшенной растровой иллюстрацией (до 40 000 символов data URL). Ответные ходы ученика содержат только раунд, введённые буквы, порядок и признак проверки. Выбор другой игры исключает данные Word Puzzles из сообщения.

[Условное чтение #384](../pp416-client-load.md#384-conditional-read-on-isolated-online-staging) — сравнение объёма ответов на онлайн-стенде.

### Старый канал ученика · #474

[Проект SQL](../../legacy/supabase/drafts/20261225_pp474_student_live_guard.sql) касается только `send_student_realtime_event(uuid,uuid,jsonb)`. Текущий Classroom использует `platform_live_dispatch`. Для старого RPC запрос по ученической ссылке проверяет статус владельца урока через `platform_live_enabled` под общей с администрированием транзакционной блокировкой. После ожидания повторно проверяются владелец, токен, участие и активность урока. При блокировке или действующей паузе отправка отклоняется с `42501` до публикации. Права вызова и формат событий сохраняются.

SQL применяется отдельно после согласования. При несовпадении исходного определения остановиться и сверить версию. [Регрессия PostgreSQL](../../tests/sql/platform-administration-474.sql) проверяет отправку через заглушку Realtime. Отзыв уже открытых подписок остаётся отдельной частью #474.

### Текущий состав группового занятия · #474

[Проект миграции](../../legacy/supabase/drafts/20261226_pp474_live_membership.sql) после #671 выделяет общее правило кабинета и Classroom в `pp474_lesson_member`. Для активной группы требуется запись ученика в `lesson_members` именно этого занятия. Совпадения с `lessons.student_id` недостаточно. Для истории и индивидуальных занятий кабинет сохраняет прежнее условие.

Проверка `pp474_live_member` дополняет исходный список участников. Она применяется при выдаче темы, подписке, определении отправителя, подборе адресатов и получении содержимого события, включая ранее выданный идентификатор. После фиксации исключения доставка новых ответов прекращается без перезагрузки. Уже показанные ответы остаются на экране. Старые каналы также проверяют состав при подписке и отправке. Сессии без календарного занятия сохраняют прежнее поведение.

[Регрессия PostgreSQL](../../tests/sql/platform-administration-group.sql) проверяет исключение одного из двух учеников. Перед отдельным выпуском сверить исходные определения и сохранить их для согласованного отката. При расхождении остановить применение. Список участников сессии, историю и снимки миграция не переписывает.

## №150 · ожидание на staging

В [кабинете](../../legacy/js/app.js) открытая обложка использует существующий цикл startPublicJoinPolling. Изменение статуса, наличия материала, cover_version или восстановление связи вызывает повторное чтение защищённой проекции. Дополнительного таймера или канала нет. Для восстановления после F5 хранится только идентификатор ученика, занятия и признак ожидания. Счётчик запросов исключает запоздалые ответы после замены, закрытия или отмены. При подтверждении active выполняется штатное чтение материала с повторной проверкой статуса. [Контракт и порядок проверки](classroom.md).

### Free Board

Для совместной работы в Classroom используется [расширение валидатора операций](../../legacy/supabase/drafts/20261229_free_board.sql) на базе PP384. Оно сохраняет ACL и отклоняет неизвестную версию функции. Новых каналов и RPC нет. Операция set записывает в answers ключ tN (строка), iN (изображение), a0–a39 (добавленная карточка с текстом) или shuffle. Координаты x/y относятся к доступному диапазону перемещения, z задаёт порядок слоёв. Отправка происходит при отпускании или шаге клавиатуры. Смена round одной операцией shuffle сбрасывает позиции, сохраняя текст. Вне общего режима используется обычное локальное состояние предпросмотра.

Карточки создаются только в конструкторе. Клиент сохраняет поддержку ранее созданных карточек a0–a39, включая их перемещение и сброс. Проверка порядка и подсветка остаются локальными. В план урока изменения доски не записываются.

#### Проверка на staging 29 декабря 2026

Исторический прогон до удаления добавления на уроке. В текущей версии вместо добавления проверьте совпадение кнопок в превью и у обеих ролей.

[Сборка pp729](https://ttsnmrz-cmd.github.io/profiprofit-staging/pp729/materials/?v=2062ef9), исходный коммит `2062ef9`. Два изолированных контекста Chromium 158, окна 1450×1000 и 1200×1000. Тестовый урок с PP384, шесть текстовых карточек, проверка порядка включена. Использованы действующие тестовые сессии и сетевые запросы к staging. Вход через форму не проверялся.

| Действие | Наблюдение |
| --- | --- |
| Передвинуть Waterloo Bridge преподавателем, затем London учеником | После отпускания оба перемещения видны партнёру. Расхождение нормированных координат при замере до 0,001. |
| Почти одновременно добавить Museum и Palace | Обе записи сохранены под ключами a0 и a20. Карточки наложились в точке (0,35, 0,35). |
| Сдвинуть Palace учеником и Westminster Abbey преподавателем | Оба изменения видны в обоих окнах. |
| Нажать «Проверить» у ученика, затем переместить Museum у преподавателя | Только у ученика появился результат 1/6. После перемещения он исчез. Две новые карточки в оценку не вошли. |
| Обновить обе страницы с теми же участниками после сохранения | В каждом окне восстановились все восемь карточек и их позиции. |
| Выполнить сброс сначала учеником, затем преподавателем | После каждого сброса порядок совпал, добавленные карточки остались. В исходном плане по-прежнему шесть карточек. |
| Почти одновременно переместить London в разные места | В обоих окнах итоговая позиция (0,94, 0,27) совпала с перемещением ученика. Один прогон не устанавливает приоритет роли. |

При повторной проверке сравнивайте относительные координаты ручных перемещений и порядок после сброса. Размеры карточек и доступный ход зависят от окна. См. [управление доской](classroom.md#free-board).
