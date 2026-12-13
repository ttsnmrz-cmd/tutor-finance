# Стратегия регрессионного тестирования ProfiProfit

[Карта проекта](README.md) определяет точки входа и границы модулей. Используйте её вместе с этой матрицей при выборе тестов для PR и релиза.

## Матрица покрытия

«CI по путям» означает запуск при соответствующем фильтре GitHub Actions. «Локально» означает отдельный запуск разработчиком. Тип окружения относится к указанной проверке.

| Модуль | Что проверяют | Существующие проверки | Окружение и запуск |
| --- | --- | --- | --- |
| [Classroom](classroom.md) | Монтирование, выбор материала, завершение занятия | [Mount](../../tests/classroom-mount.test.cjs), [Picker](../../tests/material-picker-browser.html), [Finish](../../classroom-app/tests/staging/snapshot-finish.fixture.html) | Node и Chrome с фикстурами, CI по путям |
| [Синхронизация](synchronization.md) | Очередь ответов, чтение состояния, клиентские и серверные контракты | [Очередь](../../classroom-app/tests/shared-answer-queue.test.mjs), [SQL](../../classroom-app/tests/shared-answer-operations-sql.test.mjs), [Браузерная фикстура](../../classroom-app/tests/staging/shared-answer-live.fixture.html), [Polling](../../tests/pp473-classroom-polling.test.mjs), [двухролевой прогон](../../classroom-app/tests/staging/run-pp384-gateway.ps1) | Node, PGlite и Chrome в CI по путям. Двухролевой прогон с PostgREST запускается отдельно, события Realtime моделируются |
| [Конструктор и обмен](builder.md) | Импорт и экспорт, совместимость пакетов, порядок и история материалов | [Exchange](../../classroom-app/tests/full-lesson-exchange.test.mjs), [Legacy](../../classroom-app/tests/legacy-lesson-package.test.mjs), [История](../../classroom-app/tests/staging/material-history.fixture.html) | Node и Chrome с фикстурами, CI по путям |
| [Упражнения](exercise-types.md) | Форматы и состояние ответов, перетаскивание, оценивание | [Inline Choice](../../classroom-app/tests/inline-choice-bulk.test.mjs), [Ordering](../../classroom-app/tests/ordering-pointer-browser.mjs), [Grading](../../tests/sql/homework-grading.sql) | Node, Chrome с фикстурами и PostgreSQL, CI по путям |
| [Кабинет и домашние задания](student.md) | Автосохранение, оценки и сохранённые ответы для учебных записей разных преподавателей, тетрадь и словарь | [Autosave](../../tests/homework-autosave.test.cjs), [Grading](../../tests/sql/homework-grading.sql), [Notebook](../../classroom-app/tests/student-notebook.test.mjs), [Vocabulary](../../classroom-app/tests/staging/student-vocabulary.fixture.html) | Node, Chrome с фикстурами и PostgreSQL, CI по путям |
| [Календарь](calendar.md) | Время, статус, правила цены и обратная связь | [Время и статус](../../tests/calendar-time-status-browser.html), [Правила цены](../../classroom-app/tests/lesson-price-status.test.mjs), [Feedback](../../tests/lesson-feedback-gateway.mjs) | Chrome, Node и тестовый HTTP-сервис, CI по путям |
| [Оплаты](finance.md) | Создание, повтор операции, итоговая сумма и обработка уведомлений | [Клиент](../../tests/payment-creation.test.cjs), [PostgreSQL](../../tests/payment-postgres.test.cjs), [Баланс](../../tests/telegram-balance-dedupe.test.mjs) | Node и PostgreSQL для оплаты локально; баланс в CI по путям |
| [Доступ](access.md) | Поведение интерфейса и серверные правила ролей | [Клиент](../../tests/platform-admin.test.cjs), [SQL](../../tests/sql/platform-administration.sql) | Node с фикстурами и PostgreSQL, CI по путям |
| [Диагностика](operations.md) | Отображение состояния и обработка отчёта | [Браузер](../../tests/system-health-browser.html), [Отчёт](../../tests/backup-health-report.test.mjs) | Chrome и Node с фикстурами, CI по путям |
| [Интерфейс](../design-system.md) и [локализация](../localization.md) | Узкие и широкие окна, каталоги, строки руководства | [Portal](../../tests/p2-portal-browser.html), [Каталоги](../../tests/shared-localization.test.cjs), [Guide](../../tests/teacher-guide-locale.test.cjs) | Chrome, Node и статические проверки, CI по путям |

## Проверки перед релизом

Выполните короткий набор на версии кандидата в изолированном тестовом окружении с синтетическими данными. Для каждого шага ожидается видимый результат.

1. Учитель и ученик открывают один запланированный урок, каждый в своей роли.
2. Обе роли видят сохранённые ответы. Завершённый урок открывается с результатом.
3. Учитель назначает и проверяет домашнее задание, ученик видит итог.
4. Импортированный материал открывается в конструкторе и предпросмотре, при экспорте сохраняется согласованное содержимое.
5. Перенос урока отображается в календаре и кабинете. Повтор подтверждения той же синтетической оплаты оставляет одну платёжную запись.
6. На узком экране основные действия доступны, выбранный язык сохраняется при переходе между экранами.

## Выбор расширенной регрессии

| Затронутая область | Что добавить к быстрым проверкам |
| --- | --- |
| Classroom, синхронизация, форматы ответов | Две роли, переподключение, ответы, навигация, Check и Finish. При изменении форматов добавьте ДЗ и просмотр результатов. |
| Конструктор, обмен, виды упражнений | Импорт → редактирование → экспорт, старые форматы и сравнение представлений для обеих ролей. |
| Кабинет и ДЗ | Назначение, продолжение после обновления страницы, отправка, оценивание и повторное открытие. |
| Календарь и финансы | Перенос урока, статусы, расчёты и повтор финансовой операции. Запустите подходящие SQL-тесты. |
| Вход, права и данные | Проверки штатных ролей на изолированном сервере и целевые сценарии модулей, которые используют изменённый контракт. |
| Общий CSS, оболочка и локализация | Затронутые экраны в узком и широком окне, обе темы и языки, паритет точек входа. |
| Только Markdown | Проверка документации и ссылок. |

## Правила запуска и отчётности

- Для обычного PR запустите ближайший unit или SQL-тест. Если меняется действие пользователя, добавьте целевую проверку интерфейса. Для общего контракта объедините наборы затронутых модулей.
- Полный браузерный набор планируйте для релиза с широкими изменениями или отдельного регрессионного прогона. Условия обязательного CI определяются действующими workflows.
- Записывайте версию, команду или сценарий, фактический результат, окружение и ограничения. Отдельно указывайте сборку, статику, проверки с подставными данными и сценарии с тестовым сервером.
- Для исправления бага приложите регрессионный тест либо конкретное обоснование отсутствия автоматизации. По возможности покажите падение до исправления и успешный прогон после него.
- Проверяйте затронутые пользовательские сценарии через их обычные точки входа. Для серверных и сквозных тестов используйте изолированное окружение и синтетические данные.

## Следующие проверки

Матрица описывает проверенное поведение на указанном уровне. Полное покрытие P0 остаётся открытым. Дальнейшая работа отслеживается в задачах по [запуску платёжного теста в CI](https://github.com/ttsnmrz-cmd/tutor-finance/issues/513), [проверкам ролей](https://github.com/ttsnmrz-cmd/tutor-finance/issues/512) и [двухролевому прогону с Realtime](https://github.com/ttsnmrz-cmd/tutor-finance/issues/511).

- [#518 reserve Follow regression](../../classroom-app/tests/staging/reserve-follow.fixture.html): two actual React lesson views, guarded channel mock, delayed student material update. Verifies Follow stays enabled across a skipped reserve, automatic Bring after confirmed reveal, no navigation before student material authorization, and superseding commands.
