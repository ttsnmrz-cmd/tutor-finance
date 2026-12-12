# Календарь

Преподаватель планирует разовые и повторяющиеся занятия, меняет время и статус, открывает карточку ученика или запускает Classroom с выбранным материалом. Кабинет ученика отражает доступные ему занятия и историю. Отображение посещаемости, цены и времени связано с данными расписания.

## Точки входа, данные и фоновые задачи

- [calendar.js](../../legacy/js/calendar.js) рендерит календарь, карточки и ответы по уроку. [lessons.js](../../legacy/js/lessons.js) работает с формами занятий и настройками напоминаний. [calendar-live-entry.js](../../legacy/js/calendar-live-entry.js) открывает выбор материала и совместную работу. [app.js](../../legacy/js/app.js) соединяет данные расписания и кабинетов.
- `lessons`, `students` и `payments` связаны через данные CRM и область преподавателя. [Ограничения между аккаунтами](../../legacy/supabase/migrations/004_harden_cross_tenant_relations.sql) и [финансовые связи по student ID](../../legacy/supabase/migrations/015_student_id_financial_links.sql) задают серверную границу. [Миграции времени](../../legacy/supabase/migrations/010_lesson_timezones.sql) и [серий](../../legacy/supabase/migrations/018_lesson_series_id.sql) объясняют соответствующие поля.
- Фоновая обработка описана в [автозавершении](../../legacy/supabase/migrations/046_auto_complete_lessons.sql) и [планировщике завершения снимков](../../legacy/supabase/migrations/20261204_schedule_snapshot_finish.sql). Уведомления обслуживают [notify-lesson-change](../../legacy/supabase/functions/notify-lesson-change) и [notify-lesson-reminders](../../legacy/supabase/functions/notify-lesson-reminders). [Миграция старта и статуса](../../legacy/supabase/migrations/026_live_session_start_and_student_status.sql) связывает расписание с Classroom. Время фоновых задач сверяйте по окружению.

## Что проверить при изменениях

Сохраняйте границы серии, часовой пояс урока, историю ответов и раздельную обработку статуса и цены. Проверьте обновление календаря и кабинета после переноса, а также запуск правильного занятия, выбор ученика, преподавателя и материала. Для обратной связи смотрите [lesson-feedback.js](../../legacy/js/lesson-feedback.js) и [SQL-проверку](../../tests/sql/lesson-feedback.sql).

- Проверки: [статус и время](../../tests/calendar-time-status-browser.html), [отображение ответов](../../tests/calendar-answer-layout-browser.html), [выбор материала](../../tests/material-picker-browser.html), [правила цены](../../classroom-app/tests/lesson-price-status.test.mjs), [Telegram-диалог расписания](../../classroom-app/tests/telegram-schedule-dialog.test.mjs).
- Риски и открытые задачи: границы суток и смена зоны, пересечение ручного завершения с фоновым, уведомления при переносе и старые вкладки. Изменения нагрузки ведутся в [#416](https://github.com/ttsnmrz-cmd/tutor-finance/issues/416). Соседи: Classroom, синхронизация и автозавершение, кабинет ученика, баланс и Telegram.

## Google Calendar

Интеграция с Google Calendar — отдельное направление в разработке. Её статус в этой карте — разработка. Разделы выше описывают календарь ProfiProfit в production baseline.

- New/Edit lesson: обязательные поля проверяются до обращения к Supabase. Ошибки ученика/группы, даты и длительности показываются в самой форме, с фокусом первого неверного поля. Логика сохранения и финансовых операций не меняется.

- После явного завершения Classroom преподавателем открывается отзыв для реального calendar_lesson_id подтверждённой сессии. «Сохранить отзыв» и «Напишу позже» возвращают в календарь; второй вариант не создаёт отзыв. Сохранение урока и отзыва остаются независимыми, автоматическое завершение не открывает модальное окно.

- Кандидат #521: [серверная синхронизация завершения](../../legacy/supabase/drafts/20261212_finish_calendar_status.sql) переводит связанный pending-урок в conducted при успешном active → completed снимка Classroom в той же транзакции, независимо от запланированного начала/конца. Сохраняются тариф, длительность и отмены. Старые расхождения не исправляются массово. До применения SQL в staging и проверки обеих ролей это не выпущенное поведение.

- Calendar → Go to lesson: first resolve the actual linked session and persisted calendar status. Completed snapshot opens directly (read-only via Classroom) without showing material picker or querying the library; use the session ID only, never fall back to editable source. If calendar was auto-completed while a snapshot is still active, resume that snapshot without changing it. Completed entries without a usable snapshot show a message and never start or change a session. Normal pending/active material selection remains unchanged. No DB/schema or finance changes.
- Shared material picker (calendar and homework): folder rows use a single amber open/closed folder icon synchronized with expansion and search, without a separate chevron or blank leading spacer. Material icons align with folders; homework material-to-section expanders retain their own affordance. Keyboard button semantics and aria-expanded are preserved.
- Teacher weekly grid cards display time, student/group name, and price + status on three rows, with smaller typography for short lessons. No changes to duration geometry, status calculation, or finance.

- Weekly calendar follow-up: time uses secondary ink; completed display status uses a quieter surface and title without reducing opacity or disabling actions; the current day has a lavender column/header highlight matching the existing current-hour accent and refreshes with the teacher timezone. The first row includes a hidden, compact source-icon slot for the future Google Calendar integration; only a verified linked event may reveal it once the integration provides the contract. No new data, requests, translations or status/finance changes.

- Lesson create/edit dialog uses a single 12px row gap between visible sections, including student, date/time, status, comment, recurrence and actions. Hidden optional rows do not introduce spacing; input dimensions and scheduling logic are unchanged.
