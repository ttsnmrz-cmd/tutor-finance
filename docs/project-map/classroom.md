# Classroom

Преподаватель открывает занятие из кабинета или календаря, выбирает материал и участника, ведёт занятие и завершает его. Ученик открывает своё занятие, выполняет упражнения, видит заметки и обновления материала. Завершённый урок доступен для просмотра сохранённого состояния.

## Панель выделенного текста

Преподаватель может пометить до 600 символов общего текста одного упражнения, включая несколько пунктов списка и встроенные варианты ответа. Выделение текста внутри варианта не выбирает ответ. Подсказки преподавателя, введённые ответы и служебные кнопки в пометку не входят. Верхний ряд [панели](../../classroom-app/src/builder/PreviewWorkspaceTools.tsx) позволяет выделить текст цветом, подчеркнуть его или снять ластиком последнюю пометку, пересекающую выделенный диапазон. Исходный текст, ответы и результаты проверки не меняются.

В занятии со снимком обе роли видят одни и те же пометки. Они остаются при переходах, перезагрузке и восстановлении связи. После Finish сохранённые пометки видны вместе с ответами в режиме чтения. Новый урок с тем же материалом начинается без них. В Preview пометки живут до закрытия предпросмотра. Устаревший режим без снимка поддерживает показ во время занятия без записи в историю. [Условия хранения и установки](synchronization.md#пометки-текста-в-снимке-урока).

Нижний ряд озвучивает выделенную фразу через браузер или добавляет её целиком в конец Live Notes. При нажатии «В Live Notes» для одного английского слова [штатный поиск](../../classroom-app/src/builder/lookupIpa.ts) добавляет доступную транскрипцию в квадратных скобках. Фразы и выделения с готовой транскрипцией переносятся без поиска. Если транскрипция не найдена или произошла ошибка, в заметки попадает исходный текст. Оба действия не создают пометок. Набор действий ученика не меняется.

В доступной для редактирования панели «Заметки» преподавателя в Preview и на занятии действуют [те же автозамены, что в Builder](builder.md#автозамена-при-наборе). [PreviewNotes](../../classroom-app/src/builder/PreviewWorkspaceTools.tsx) сохраняет введённые символы обычным способом. Загрузка заметок, вставка и добавление фразы из выделения не запускают автозамену.

## Точки входа и компоненты

- [calendar-live-entry.js](../../legacy/js/calendar-live-entry.js) связывает календарь с запуском Classroom. [app.js](../../legacy/js/app.js) содержит оболочку преподавателя и ученика, `loadIntegratedMaterials` и монтирование студенческого материала.
- [embed.tsx](../../classroom-app/src/embed.tsx) экспортирует `mountProfiProfitMaterials` и `mountProfiProfitStudentLesson`. [LiveWorkspace](../../classroom-app/src/live/LiveWorkspace.tsx) обслуживает работу преподавателя. [ExercisePreview](../../classroom-app/src/builder/ExercisePreview.tsx) разделяется между режимами.
- [native-live-notes.js](../../legacy/js/native-live-notes.js), [liveNoteSaving.ts](../../classroom-app/src/builder/liveNoteSaving.ts) и [lesson-pointer.js](../../classroom-app/src/live/lesson-pointer.js) — заметки и указатель. [live/api.ts](../../classroom-app/src/live/api.ts) — доступ к серверным операциям занятия.

## Данные и правила

Для активных групповых уроков см. [проект проверки текущего состава группы](synchronization.md#текущий-состав-группового-занятия--474).

Сессия занятия связывает материал, преподавателя и участника. Снимок хранит содержание, прогресс записывается в рамках снимка и участника. Базовые точки входа SQL находятся в [миграции запуска и статуса](../../legacy/supabase/migrations/026_live_session_start_and_student_status.sql), [публичном чтении материала](../../legacy/supabase/migrations/027_public_student_lesson_material.sql) и [чтении заметок](../../legacy/supabase/migrations/028_public_live_notes.sql). Для правил доступа и ограничений см. [снимки и прогресс](../snapshot-progress-rollout.md). При проверке RLS и RPC учитывайте связь преподаватель–ученик, действующую сессию и авторизованный маршрут ученика. Закрытое медиа обслуживает [student-material-image](../../legacy/supabase/functions/student-material-image).

Изменение авторского материала и обновление занятия имеют разные последствия. Действие добавления на занятии ограничено новыми видимыми упражнениями без домашней работы. Правила добавления и гонок с завершением описаны в [#328](../live-append-exercises-rollout.md). Завершение с сохранением прогресса и запланированная обработка описаны в [регламенте](../offline-lesson-finish-rollout.md). Опрос, локальные черновики и Realtime описаны в [синхронизации](synchronization.md).

## Проверки и риски

- Начните с [classroom-mount.test.cjs](../../tests/classroom-mount.test.cjs), [classroom-reserve-library.test.cjs](../../tests/classroom-reserve-library.test.cjs) и [student-live-link.test.cjs](../../tests/student-live-link.test.cjs). Для двух ролей и сброса/завершения есть [браузерные фикстуры](../../classroom-app/tests/staging).
- При изменениях монтирования или статуса проверьте календарь, кабинет ученика, конструктор, домашнюю работу и завершённые уроки. Учитывайте старые вкладки и уже открытые занятия. Для текущих ограничений нагрузки см. [#416](https://github.com/ttsnmrz-cmd/tutor-finance/issues/416).

В staging-кандидате [#488](https://github.com/ttsnmrz-cmd/tutor-finance/pull/488) Teacher Notes раскрываются локально, без интерактивных ответов и без передачи текста ученику. Предпросмотр ограничивает ширину содержимого и сохраняет три размера чтения; требуется визуальная проверка после сборки.

- Кандидат #521: успешное завершение снимка и перевод связанного pending-занятия в conducted атомарны после установки [SQL](../../legacy/supabase/drafts/20261212_finish_calendar_status.sql). Проверки ревизий и доступа прежние; автоматическая обработка также не должна оставлять новый завершённый снимок с pending. Проверить реальный gateway, повторы и гонки с отменой/cron до выпуска.

## Автоматическое завершение snapshot-сессий

[#529](https://github.com/ttsnmrz-cmd/tutor-finance/issues/529) в production выполняет ранний отсев будущих сессий в том же SQL-операторе. Для наступившего срока или неопределённости остаётся исходная проверка часового пояса и завершение с прежними триггерами. [Проверки, ограничения и откат](../pp529-snapshot-deadline.md). Изолированный staging подтвердил совместимость с минутным cron, триггером #521 и действующим поведением Realtime. SQL опубликован через [#531](https://github.com/ttsnmrz-cmd/tutor-finance/pull/531). Приёмка первого естественного автоматического завершения остаётся открытой. Отзыв доступа для уже открытых Realtime-подписок ведётся отдельно в [#474](https://github.com/ttsnmrz-cmd/tutor-finance/issues/474).

**[#467 · production 2026-12-13](../pp467-release.md)** Save and return preserves the active snapshot. Unchanged exercises keep their identities, answers and Check feedback. Replacing or removing an exercise retires its live identity and clears obsolete progress. Late operations on retired IDs are superseded.

- #518 Builder Preview: ordinary local teacher Builder Preview shows explicit reserve exercises and can simulate adding their authored minutes. Preview never changes a live lesson.

- #518 correction: Hidden is archived from lesson flow; only explicit Reserve is teacher-visible and eligible for session-local reveal. No automatic reclassification. Builder Preview only simulates inclusion.

- [#518 production](../pp518-acceptance.md) · 2026-12-13. Reveal is snapshot-local, stable live IDs and authored order preserved; effective timing adds reserve minutes exactly once; booking and source unchanged. The #467 raw material revision remains authoritative; changed live identity requires a new reveal.

- Live teacher reveal button and in-place student reserve-only material update are wired behind the explicit server capability. Preserve calendar timer target independently of the projected workload; pending reserve stays teacher-only and read-only. Reopening historical material omits unused reserves.

- #518 live navigation: after successful Reveal, Bring here is automatic and Follow remains enabled; walking past a still-private reserve does not change Follow. The learner may navigate to the revealed ID only after the authorized material update. No change to source visibility or database installation for this UI refinement.

Live Bingo выделен в самостоятельный релиз на основе [#487](https://github.com/ttsnmrz-cmd/tutor-finance/pull/487) и игровых исправлений [#488](https://github.com/ttsnmrz-cmd/tutor-finance/pull/488). В planned и Filler Bingo преподаватель видит готовность ученика, его поле и отметки. Управление жеребьёвкой и новым раундом остаётся у преподавателя.

Владелец подтвердил приёмку [Live Bingo #562](https://github.com/ttsnmrz-cmd/tutor-finance/pull/562) 14 декабря 2026 года, 10/10, включая фактический звук у обеих ролей. Принятый исходный коммит — `0751e04a893e4828a39830fa4878506f70b919c8`. Проблема [навигации Homework при 390 px](https://github.com/ttsnmrz-cmd/tutor-finance/issues/563) отслеживается отдельно.

## Видео в Classroom №149 — изолированный прототип

[Задача №149](https://trello.com/c/jgENoxv6). Прототип в [браузерной фикстуре](../../classroom-app/tests/staging/classroom-video.fixture.html) переиспользует LessonHeader: у преподавателя видео в шапке, у ученика — справа над заметками, видно только видео преподавателя. Переключатель собственного превью есть только у преподавателя. В макете все поле заметок ученика занято текстом без панели форматирования; пустая подсказка исчезает при появлении текста. Не смонтирован в рабочем Classroom, календаре, истории или домашней работе. На статическом стенде доступны только вымышленные роли, сравнение высот 96/112/128 px, темы и RU/EN/PL. Макет не отправляет запросов видео-провайдеру. Кнопки камеры и микрофона в макете не включают устройства.

[Локальный сервер](../../classroom-app/tests/staging/video-server.mjs) обслуживает один синтетический урок и две случайные ссылки доступа на loopback. Открывать в разных профилях. Роль и имя задаёт сервер. Изменения урока приходят потоком событий, граница −5 минут рассчитывается клиентским таймером без опроса. До границы нет доступа к устройствам через интерфейс. Затем доступна локальная проверка камеры и уровня микрофона. Отказ не блокирует упражнения. Только подтверждённый Start преподавателя открывает упражнения. Вход требует одновременно наступления границы, активного урока и отдельного клика каждого участника. Перезагрузка не подключает повторно.

Вместо ручного ввода комнаты стенд выдаёт только тестовый пропуск и загружает [имитацию Call Object](../../classroom-app/tests/staging/video-mock.js) после допуска. Внешние подключения запрещены политикой CSP. Аудио и видео между клиентами не передаются. Первое нажатие входа открывает общее десятиминутное окно имитации. Отбой освобождает только собственные устройства, Finish закрывает допуск и отключает оба клиента. При потере потока состояния панель отключается, для повторного входа обновите страницу. Подтверждение Finish относится к серверу тестового урока, отключение реальной комнаты Daily не проверено.

Для повторения из `classroom-app` выполните `node --test tests/classroom-video-*.test.mjs`, затем `pnpm exec vite build --config tests/staging/classroom-video.vite.config.mjs` и `python tests/staging/video-smoke.py` с установленными Playwright и Chromium. Для ручной проверки после сборки задайте `PP149_START` в формате ISO с часовым поясом и запустите `node tests/staging/video-server.mjs`. Ссылки действуют до остановки процесса, не публикуйте их.

Перед реальным пилотом необходимы серверная выдача короткого пропуска только участникам активного урока, привязка комнаты к одному уроку, ограничения длительности и числа участников, завершение комнаты после подтверждённого Finish, отдельная проверка отзыва доступа, истинное имя из связанного профиля (только необходимое отображаемое имя, не email или заголовок календаря), контроль расходов и проверка условий обработки данных. До этого использовать только синтетические данные; существующие Meet и ручной импорт не меняются.

## Mobile Classroom and Builder Preview — responsive candidate (draft)

[Mobile redesign card](https://trello.com/c/uaL86Pex): at viewport widths up to 700 CSS px, the inner-scroll lesson view retains all actions with smaller content insets and wrapping Reset/Check controls (minimum 44 px). At widths up to 430 px the shared action-bar score occupies a separate row above the two actions (including Image Labelling's actual status element). The same inner-scroll component is used in local Builder Preview, live teacher and live student. The narrow host styles reduce duplicate borders, horizontal insets, Bingo word/picture tile heights, and flatten the teacher toolbar subgroup so existing buttons wrap together. Homework and viewports above 700 CSS px are excluded. Existing header collapse, game state, notes and navigation handlers remain unchanged; the exercise card remains the sole intended lesson scrollport. [Synthetic CSS browser regression](../../tests/classroom-mobile-layout-browser.html) covers narrow widths, both themes, all three view variants and three sets of button labels; real mobile and full staging acceptance remain required. On narrow teacher and Builder Preview layouts, one primary row holds menu, brand (when present), timer with adjacent presence lamp (name visually hidden), flexible space, icon-only Follow/Bring and overflow. Bring Here is a 54px target versus 36px Follow. During a temporary navigation block in an active lesson, the narrow teacher toolbar retains a disabled Follow placeholder; historical and confirmed finished lessons render no Follow/Bring control; no navigation guards or desktop action behavior are changed. Prompts, Hints, Fillers, Builder, Live Notes, annotation and unscheduled timer Start/Pause/Reset remain mounted but are shown only when the disclosure is expanded. Student header CSS is unchanged in this iteration. Escape and outside pointer interaction close it; existing sync and lifecycle warnings remain visible. Desktop retains its current controls. The learner shell at up to 550 CSS px uses a single narrow six-slot row for brand, return, timer, annotation, vocabulary and notebook; icon-only controls retain their existing accessible names, and status or save-error content gets a separate row. No changes to homework or the desktop shell. No new scroll architecture; visual acceptance must include the toolbar and real mobile interactions.

### Local Builder Preview on mobile (combined staging)

On phones, teacher Preview keeps the shared header and the mode switch available even with the teaching tools collapsed. The saved Builder focus preference is retained across the round trip. Standalone embeds without the teacher header keep their local controls.

The learner navigation keeps its pre-existing symmetric 8px insets on phone and tablet; the new compact 4px/6px navigation padding is teacher-only. The existing P2 portal test continues to enforce equal learner navigation insets.

### Word Puzzles

В Materials → Fillers и на уроке после Crack the Code доступна игра [Word Puzzles](../../classroom-app/src/builder/WordPuzzle.tsx). Преподаватель выбирает ребус (scarf, Hint открывает крайние буквы) или недостающие буквы (butterfly, bird). Next card циклически переключает карточки. Обе стороны могут набрать ответ и проверить его. Изображения Microsoft Fluent Emoji и текст лицензии MIT включены в сборку. Ответы живут только в состоянии филлера.

В Settings игры Word Puzzles преподаватель может сохранить свои наборы в localStorage текущего браузера отдельно для своего аккаунта. Введите название набора и английское слово (до 14 букв). Для ребуса добавьте буквы до картинки и/или после неё. Выберите PNG, JPEG или WebP либо вставьте изображение из буфера. В режиме Missing letters выделите пропуски кликами или проведите по буквам. В ребусе те же переключатели задают подсказку. Сохраните карточку, затем добавьте следующую или запустите набор с выбранной карточки. Удаление последней карточки удаляет набор.

### SVG в учебных материалах

Gallery, Image Labelling, Image Gap и изображения в тексте используют тот же закрытый бакет `classroom-images` и теги `img`. Загрузчик и импорт JSON Exchange проверяют статический SVG до записи, а `student-material-image` повторяет проверку перед выдачей ссылки преподавателю или ученику. [Общий фильтр](../../legacy/supabase/functions/_shared/staticSvg.ts) разрешает пустые атрибуты оформления, внутренние ссылки, встроенные стили и простые CSS-правила с безопасными свойствами. Скрипты, события, внешние ресурсы, foreignObject, DTD и анимация блокируются. Загрузчик удаляет неизвестные простые атрибуты с безопасными значениями и повторно проверяет результат. Если очистка не нужна, сохраняются исходные байты. Растеризации нет. Сообщения различают ошибки XML, безопасности, неподдерживаемой разметки и отображения. Лимиты составляют 10 МБ на изображение и 30 изображений в галерее. Общий бюджет Exchange не меняется.

На staging сначала обновить функцию вместе с `_shared`, затем применить [настройку бакета](../../classroom-app/supabase/classroom-images-svg.sql) и собрать приложение. Проверить выдачу ссылок в Classroom и Homework с разными ролями.

### Compact teacher lesson panel (Trello 134, draft)

Teacher Classroom, Builder and Preview share the global ProfiProfit shell. LessonHeader renders the same lesson row with an editable title in Builder and a disclosure in Preview. Each mode supplies its own actions. On wide screens the clickable parent, stage, CEFR level and minutes sit under the title. On phones the same information opens from the folder button. Teacher navigation appears above and below the exercise. Both bars share the current step, progress and arrows. Long exercises scroll with both bars inside the card. Student presence and sync precede Prompts and Hints. Clicking the lesson title or pressing Enter or Space on it toggles the tools. There is no separate chevron. The shell, authoring toolbar and lesson panels share their left and right edges. TeacherModeSwitch portals the original Preview (eye) and Builder (pencil) actions into one 36px slot beside the theme shortcut, which invokes the teacher profile theme action. The existing logo remains to the left of the wordmark. The shell menu keeps profile access. Save stays in the authoring toolbar. Both vertical gaps use 12px above 1180px and 10px at narrower widths. Long titles use ellipsis with the full title on hover. On phones the tools move to a second row with compact icons. Warnings can wrap to keep recovery actions available. The disclosure is independent of Builder focus. In its collapsed state the title and lesson clock remain visible; the mounted controls retain Hints, Follow and timer state. Read-only and sync/lifecycle warnings remain available. Hints and Fillers use their existing actions with compact accessible icons; the marker is available from the selection popup shipped in #615. The scheduled clock and unscheduled auto-start/storage algorithm are unchanged. Preview starts or pauses by clicking the clock; Stop/Reset controls are no longer displayed. An unscheduled live clock that has not started still permits manual start. No student, homework, transport or database contract changes. The material-history, snapshot-finish, compact-lesson-header and P1 browser fixtures cover the revised disclosure and timer behavior. Online staging acceptance remains required.

### Spot the difference
The A/B game with `spotDifferences: true` uses the ordinary placements map, with a null zone and percentage coordinates from the rendered image. Display the placement index plus one. Removing a mark deletes only its key and stops click propagation. Use the next number after the highest visible mark, reusing holes only at the bank limit. There is no score or Check action. Both halves belong to one image.
### Word Puzzle
LessonPuzzlePreview renders the shared WordPuzzle component one card at a time. Each zero-based typed answer unit stores letters, entry order and Check state. Both roles derive feedback from the lesson snapshot. Author Preview caches attempts per workspace in session storage. Live lessons use the shared answer queue, independent of temporary Fillers rounds.

## Слайд 0 и ожидание · №150 · кандидат для staging

[Карточка №150](https://trello.com/c/RCLHCTKs) · [контракт Exchange](../full-lesson-import-export.md) · [SQL для изолированного стенда](../../legacy/supabase/drafts/20261227_pp150_lesson_cover.sql).

В настройках Builder преподаватель редактирует заставку и видит её глазами ученика. В Preview и начатом Classroom кнопка обложки и переход назад с первого упражнения показывают локальный слайд 0. Возврат сохраняет выбранное упражнение. Обложка не участвует в списке шагов, подсчёте баллов и отправке позиции. Отдельного времени на неё нет.

В календаре «Назначить без старта» вызывает prepare_calendar_live_session и сохраняет снимок для конкретного занятия. Повторное назначение возможно только в состоянии ready. Явное «Начать урок» вызывает start_calendar_live_session. Для №149 и №150 сервер подтверждает начало по active с заполненным started_at. Вход, перезагрузка, календарное время и действия с устройствами не запускают урок.

Ученик входит из календаря по личной ссылке. get_secure_student_lesson_cover проверяет токен, преподавателя, занятие и участников. До старта разрешены название, уровень, длительность и поля обложки. Без назначения видна только надпись ожидания. Для изображения student-material-image получает путь из закрытой функции pp150_cover_image_path. Клиент передаёт токен, идентификатор занятия и cover=true. Внешний путь не принимается.

Проверка на стенде требует согласованного развёртывания SQL, функции выдачи изображений и сборки Classroom с синхронизированными legacy-ресурсами. Сначала проверить на синтетических ролях запрет чтения полных материалов, заметок, прогресса и вложений до старта, включая условные RPC и повторное подключение. Дальше проверить назначение, замену, старт, отмену и историю. SQL прерывается при несовпадении ожидаемых определений. Не применять к продакшену в рамках этой проверки.

### Продолжение после планового окончания · #694

Календарь может пометить занятие как проведённое через минуту после планового конца. При подтверждённом старте и активной сессии этот статус сохраняет доступ ученика к текущему снимку, заметкам и записи ответов, включая повторный вход. Статус проведённого занятия сам по себе не разрешает запуск. Отмена и перенос исключают доступ.

Для сессии со снимком поле active_snapshot в ответе статуса позволяет вернуться к уроку до фактического завершения, в том числе при задержке планировщика. Для старых ответов без поля сохраняется прежнее временное окно. После Finish или штатного finish_due_snapshot_sessions материал и сохранённый прогресс доступны в истории только для чтения. Расписание фоновых задач и финансовый статус календаря не меняются.
