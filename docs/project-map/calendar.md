# Календарь

Преподаватель планирует разовые и повторяющиеся занятия, меняет время и статус, открывает карточку ученика или запускает Classroom с выбранным материалом. Кабинет ученика отражает доступные ему занятия и историю. Отображение посещаемости, цены и времени связано с данными расписания.

[Кандидат #416 для staging](../pp416-client-load.md). [Эксперимент с напоминаниями](../pp416-reminder-gate.md) учитывает оба смещения для Варшавы и Берлина. Расписание не изменяется.

В основных настройках преподаватель задаёт длительность урока (от 15 до 90 минут с шагом 5, изначально 60 минут). Значение хранится в браузере отдельно для каждого аккаунта и применяется при создании занятия, нового плана и пакета для ИИ. Существующие занятия и импортированные планы сохраняют свои значения.

## Точки входа, данные и фоновые задачи

- [calendar.js](../../legacy/js/calendar.js) рендерит календарь, карточки и ответы по уроку. [lessons.js](../../legacy/js/lessons.js) работает с формами занятий и настройками напоминаний. [calendar-live-entry.js](../../legacy/js/calendar-live-entry.js) открывает выбор материала и совместную работу. [app.js](../../legacy/js/app.js) соединяет данные расписания и кабинетов.
- `lessons`, `students` и `payments` связаны через данные CRM и область преподавателя. [Ограничения между аккаунтами](../../legacy/supabase/migrations/004_harden_cross_tenant_relations.sql) и [финансовые связи по student ID](../../legacy/supabase/migrations/015_student_id_financial_links.sql) задают серверную границу. [Миграции времени](../../legacy/supabase/migrations/010_lesson_timezones.sql) и [серий](../../legacy/supabase/migrations/018_lesson_series_id.sql) объясняют соответствующие поля.
- В Telegram изменения расписания содержат [кнопку кабинета](finance.md). В напоминании за 10 минут есть только кнопка Google Meet, если доступна ссылка. В предупреждении о долге у преподавателя одна кнопка кабинета. В обычном напоминании преподавателю и напоминании за час ссылок и кнопок нет.
- Фоновая обработка описана в [автозавершении](../../legacy/supabase/migrations/046_auto_complete_lessons.sql) и [планировщике завершения снимков](../../legacy/supabase/migrations/20261204_schedule_snapshot_finish.sql). Уведомления обслуживают [notify-lesson-change](../../legacy/supabase/functions/notify-lesson-change) и [notify-lesson-reminders](../../legacy/supabase/functions/notify-lesson-reminders). [Миграция старта и статуса](../../legacy/supabase/migrations/026_live_session_start_and_student_status.sql) связывает расписание с Classroom. Время фоновых задач сверяйте по окружению.

## Удалить это занятие и последующие

В карточке индивидуального занятия меню использует [calendar_student_following](../../legacy/supabase/migrations/20261223224500_calendar_student_following.sql). Сначала клиент запрашивает список по ID открытого занятия и выбранного ученика. Граница — сохранённый момент начала в часовом поясе записи. Учитываются само занятие и строго более поздние запланированные индивидуальные занятия этого преподавателя по всем сериям и дням недели. Если открытое занятие уже началось, недоступно или не соответствует выбранному ученику, действие отменяется. Привязка по ID приоритетна. Для записей без ID требуется точное уникальное имя у преподавателя, включая проверку архивных тёзок. Группы, занятия с участниками группы, сессией Classroom, заметками или обратной связью исключаются.

Подтверждение показывает имя и количество. Отмена не вызывает удаление. При подтверждении RPC с правами вызывающего и RLS заново вычисляет список, сверяет его с подтверждённым и удаляет атомарно. При расхождении требуется повторный просмотр. Уведомления отправляются только после успешной операции. Удаление одного занятия и сохранение последующих по серии остаются отдельными действиями. Перед клиентом применить миграцию. [SQL-регрессия](../../tests/sql/calendar-student-following.sql) выполняется только на изолированной тестовой базе.

## Что проверить при изменениях

Сохраняйте границы серии, часовой пояс урока, историю ответов и раздельную обработку статуса и цены. Проверьте обновление календаря и кабинета после переноса, а также запуск правильного занятия, выбор ученика, преподавателя и материала. Для обратной связи смотрите [lesson-feedback.js](../../legacy/js/lesson-feedback.js) и [SQL-проверку](../../tests/sql/lesson-feedback.sql).

- Проверки: [статус и время](../../tests/calendar-time-status-browser.html), [отображение ответов](../../tests/calendar-answer-layout-browser.html), [выбор материала](../../tests/material-picker-browser.html), [правила цены](../../classroom-app/tests/lesson-price-status.test.mjs), [Telegram-диалог расписания](../../classroom-app/tests/telegram-schedule-dialog.test.mjs).
- Риски и открытые задачи: границы суток и смена зоны, пересечение ручного завершения с фоновым, уведомления при переносе и старые вкладки. Изменения нагрузки ведутся в [#416](https://github.com/ttsnmrz-cmd/tutor-finance/issues/416). Соседи: Classroom, синхронизация и автозавершение, кабинет ученика, баланс и Telegram.

## Google Calendar

Интеграция с Google Calendar — отдельное направление в разработке. Её статус в этой карте — разработка. Разделы выше описывают календарь ProfiProfit в production baseline.

- New/Edit lesson: обязательные поля проверяются до обращения к Supabase. Ошибки ученика/группы, даты и длительности показываются в самой форме, с фокусом первого неверного поля. Логика сохранения и финансовых операций не меняется.

- После явного завершения Classroom преподавателем открывается отзыв для реального calendar_lesson_id подтверждённой сессии. «Сохранить отзыв» и «Напишу позже» возвращают в календарь; второй вариант не создаёт отзыв. Сохранение урока и отзыва остаются независимыми, автоматическое завершение не открывает модальное окно.

- Кандидат #521: [серверная синхронизация завершения](../../legacy/supabase/drafts/20261212_finish_calendar_status.sql) переводит связанный pending-урок в conducted при успешном active → completed снимка Classroom в той же транзакции, независимо от запланированного начала/конца. Сохраняются тариф, длительность и отмены. Старые расхождения не исправляются массово. До применения SQL в staging и проверки обеих ролей это не выпущенное поведение.

- Lesson create/edit dialog uses a single 12px vertical gap between visible form sections. Hidden optional rows do not introduce spacing; scheduling logic is unchanged.

- Calendar → Go to lesson: first resolve the actual linked session and persisted calendar status. Completed snapshot opens directly without material picker or library queries; use session ID only, never fall back to editable source. If calendar was auto-completed while a snapshot is still active, resume that snapshot. Completed entries without a usable snapshot show a message and never start or change a session. No schema or finance changes.
- Shared calendar/homework material picker: amber open/closed folder icon synchronized with expansion and search, no redundant chevron or spacer; align material icons. Keyboard semantics and aria-expanded retained.
- Teacher weekly grid cards show time, student/group name and price/status on three rows, compact for short lessons. Muted time, subdued completed cards, today column/header highlight in teacher timezone. Hidden optional source icon slot for future verified Google sync. No new status or finance logic.

### Контекст следующего урока

В Lesson Feedback слева расположены результат и отзыв преподавателя, справа — доступные только для чтения заметки урока с отдельной прокруткой. При ширине меньше 720 px заметки идут под полями.

В Lesson Feedback кнопка ⓘ объясняет, как подготовить контекст. По запросу преподавателя [функция чтения](../../legacy/supabase/drafts/lesson_feedback_context.sql) проверяет владельца и доступность отзыва и возвращает снимок последней завершённой сессии или привязанную сохранённую версию. Без снимка и версии доступен только отзыв с заметками. Под заметками есть свёрнутая сводка «Что скопируется». Она показывает результат, число непустых строк заметок, текущий комментарий и название сохранённого плана при их наличии. Снимок запрашивается при раскрытии сводки или копировании и используется до закрытия формы.

«Скопировать контекст» копирует результат, полные Live Notes, текущий комментарий и JSON материала с резервом и домашним заданием. Действие не сохраняет отзыв. Если буфер обмена недоступен, в той же форме выделяется полный текст для ручного копирования. Прогресс ученика не запрашивается. Служебные ссылки, идентификаторы и вложения исключаются. Перед отправкой в чат проверьте авторский текст на личные данные. Запросов к ИИ нет. [Карточка](https://trello.com/c/vvLC3hCt).

- Preview/Builder: existing Start lesson shortcut covers the ten minutes before a scheduled lesson and the scheduled lesson itself (until its planned end). Prefer the latest-starting ongoing pending/scheduled lesson to the upcoming one; cancelled/completed entries remain excluded. Uses existing in-memory calendar, timezone conversion, picker revalidation and explicit server start; no extra queries or automatic start. Regression: `tests/lesson-cover-waiting.test.cjs`.

### Проверка устройств и выбор материала

За пять минут до индивидуального занятия в карточке преподавателя появляется кнопка настроек видео. Отдельное окно освобождает устройства при закрытии. Выбор материалов не запрашивает доступ к устройствам. Если преподаватель начал занятие без материала, последующий выбор вызывает `change_calendar_live_material` для уже начатой сессии. Для перехода к совместному уроку нужен подтверждённый `material_snapshot_id`.
