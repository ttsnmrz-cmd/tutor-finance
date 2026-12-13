# Кабинет ученика и учебные данные

Ученик видит расписание, баланс и историю, открывает занятие и выполняет домашние задания. В интегрированных учебных экранах также есть личные заметки, словарь и тетрадь. Наличие отдельных возможностей зависит от используемого маршрута и условий включения.

## Точки входа и доступ

- [app.js](../../legacy/js/app.js) загружает кабинет, статус занятия и домашние задания. [embed.tsx](../../classroom-app/src/embed.tsx) подключает упражнения, [StudentNotebook](../../classroom-app/src/builder/StudentNotebook.tsx) и [StudentVocabulary](../../classroom-app/src/builder/StudentVocabulary.tsx).
- `get_secure_student_cabinet` проверяет токен; совместимость со старым кабинетом ведёт `get_public_student_cabinet`. У защищённого доступа токен связывает ученика с преподавателем. Права и белый список полей описаны в [миграциях кабинета](../../legacy/supabase/migrations/016_public_cabinet_by_student_id.sql), [списке разрешённых полей](../../legacy/supabase/migrations/017_public_cabinet_student_fields_whitelist.sql) и [инвентаре RPC](../platform-administration-rpc-inventory.md).
- Данные `homework_assignments` хранят назначение, ответы и состояние проверки. Точки входа начинаются с [схемы назначений](../../legacy/supabase/migrations/042_homework_assignments.sql), [сохранения и отправки](../../legacy/supabase/migrations/044_homework_save_submit.sql) и [проверки](../../legacy/supabase/migrations/045_homework_review.sql). `save_secure_student_homework` и `check_secure_student_homework` работают через scoped RPC. Для закрытых вложений см. [student-material-image](../../legacy/supabase/functions/student-material-image).
- Для записей тетради и словаря используются токенные `get_secure_student_notebook`, `save_secure_student_notebook_entry`, `get_secure_student_vocabulary` и `save_secure_student_vocabulary`. RLS и права обёрток разбираются в [регламенте тетради](../student-notebook-rollout.md). Группы и происхождение записей описаны в [группах словаря](../vocabulary-groups-preview.md) и [сохранении источника](../vocabulary-source-persistence-rollout.md). Для активации ориентируйтесь на сверенный релиз и флаги, поскольку часть документов сохраняет инструкции для staging.

## Сохранение и смежные проверки

Автосохранение домашнего задания учитывает переход в отправленное/проверенное состояние. Тетрадь различает ревизии, текст при ошибке остаётся в открытом интерфейсе. Опрос статуса кабинета и чтение ресурсов открытого урока находятся на разных путях. См. [синхронизацию](synchronization.md).

- Проверки: [ссылка кабинета](../../tests/student-cabinet-link.test.cjs), [опрос статуса](../../tests/student-live-status-polling.test.cjs), [автосохранение ДЗ](../../tests/homework-autosave.test.cjs), [оценивание ДЗ](../../tests/sql/homework-grading.sql), [тетрадь](../../classroom-app/tests/student-notebook.test.mjs), [словарь](../../classroom-app/tests/student-vocabulary.test.mjs).
- Риски: смена и отзыв токена, архивирование ученика, старые ссылки, открытое ДЗ при изменении материала, восстановление после ошибки сети. Соседи: доступ, Classroom, календарь и финансы. Совместимость публичных маршрутов отслеживается в [инвентаре RPC](../platform-administration-rpc-inventory.md).

В staging-кандидате [#488](https://github.com/ttsnmrz-cmd/tutor-finance/pull/488) проверенные ДЗ скрываются из списка по умолчанию, преподаватель может показать завершённые; проверка и возврат на исправление остаются отдельными действиями. Проверить навигацию в режиме review, включая планшет.

Staging #488, повторная визуальная проверка: внутренний scrollport проверки ДЗ растягивается внутри симметричных боковых отступов; кнопки верхней панели используют единый шрифт. Позитивное SVG-состояние списка ученика показывается только при наличии назначений, все из которых проверены; пустая история сохраняет обычное сообщение.

- Словарь: при сортировке по дате слова одной партии с одинаковой известной датой добавления сохраняют порядок исходного массива. Между партиями действует выбранное направление сортировки; сортировка A–Z не меняется. Старые записи без даты и слова, добавленные ранее из других источников, не пересортировываются на сервере.

- Статус проведённого занятия в календаре ученика имеет приоритет над запланированным временем. Подтверждённое завершение из существующего live-status RPC или открытого Classroom обновляет отображение даже при устаревшей строке календаря; отмены сохраняют приоритет. Финансы по-прежнему используют серверные записи, дополнительные опросы не добавляются. В завершённом Classroom статус виден прямо в шапке без раскрытия.

- Candidate #457: editable Kids homework uses student-local Check cues, with a browser-local mute preference. Protected True/False and Columns use the same validated server grade returned for the explicit request. No audio on restore/review, no new persistence or RPC. Local-key grade is independent of the existing save receipt.
