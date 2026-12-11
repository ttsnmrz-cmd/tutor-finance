# Ученики, финансы и уведомления

Преподаватель ведёт список учеников, открывает карточки, записывает оплату и сверяет остаток. Ученик получает доступ к своему кабинету и, при настроенном Telegram, к уведомлениям. Оплата из карточки и из общей формы проходит через один обработчик.

## Точки входа и серверные границы

- [students.js](../../legacy/js/students.js) и [app.js](../../legacy/js/app.js) управляют карточками и данными кабинета. [payment-creation.js](../../legacy/js/payment-creation.js) координирует запись и восстановление результата.
- Основные таблицы — `students`, `lessons`, `payments`. Постоянная связь строится по student ID в области преподавателя. [Миграция финансовых связей](../../legacy/supabase/migrations/015_student_id_financial_links.sql) и [политики CRM](../../legacy/supabase/migrations/004_harden_cross_tenant_relations.sql) объясняют перенос исторических данных и изоляцию.
- `create_payment_once` принимает ключ операции в области преподавателя. Ключ хранится для повторной попытки, браузер координирует повтор между вкладками, БД проверяет владельца, ученика и уникальность. RLS и триггеры ограничивают и прямую запись. Правила неоднозначной доставки, отмены ключа и повтора описаны в [регламенте оплат](../payment-rollout.md).
- [notify-payment](../../legacy/supabase/functions/notify-payment), [notify-student-balance](../../legacy/supabase/functions/notify-student-balance) и [telegram-student-bot](../../legacy/supabase/functions/telegram-student-bot) обслуживают уведомления. [Миграция состояния Telegram-баланса](../../legacy/supabase/migrations/020_telegram_balance_state.sql) хранит состояние, нужное для устранения повторных уведомлений.

## В разработке: событийный баланс

[#497](https://github.com/ttsnmrz-cmd/tutor-finance/issues/497) добавляет закрытую очередь для уведомлений о балансе. Первый SQL-срез фиксирует изменение урока и состава, ставит в очередь ограниченную выборку старых незавершённых пар и проверяет срок аренды при подтверждении. См. [статус и эксплуатационные границы кандидата](../pp497-balance-event-queue.md). Production продолжает использовать минутный обработчик #472.

## Проверки и риски

- Проверки: [создание оплаты](../../tests/payment-creation.test.cjs), [Postgres](../../tests/payment-postgres.test.cjs), [уведомления](../../tests/payment-notification.test.cjs), [повторы](../../tests/telegram-balance-dedupe.test.mjs), [нулевая и отрицательная цена](../../tests/pp416-balance-nonpositive-price.test.mjs), [обновление финансов кабинета](../../classroom-app/tests/student-finance-refresh.test.mjs).
- При изменениях проверьте обе формы, потерю ответа и повтор, расчёт при изменении периода или статуса занятия, старые записи и отдельное состояние доставки Telegram. Соседи: календарь, кабинет, доступ и фоновые уведомления. Инвентарь известных путей записи и остаточный риск внешних клиентов зафиксированы в [регламенте оплат](../payment-rollout.md).
