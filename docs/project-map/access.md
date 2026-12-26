# Доступ и администрирование

Редактор визитки находится в четвёртой вкладке «Настройки» → «Профиль для учеников». Для ранее опубликованной и затем скрытой визитки публичный API возвращает только признак снятия. Чтение через auth.uid(), запись через Edge с проверкой Auth и выдача закрытых документов по текущему снимку, привязка к преподавателю через токен ученика и чтение публичной визитки по отдельному адресу разделены. [Контракт и проверка №245 на стенде](../teacher-intro.md).

Преподаватель входит в свой кабинет, получает доступ в рамках статуса аккаунта и выпускает ссылку ученику. У администратора есть каталог и настройки преподавателей, история и вход в System Health.

## Объём файлов (изолированный стенд)

На изолированном стенде применить [SQL учёта](../../legacy/supabase/drafts/teacher_storage_usage.sql) и [администрирования](../../legacy/supabase/drafts/20261202_platform_administration.sql) до [SQL индикатора](../../legacy/supabase/drafts/teacher_plan_attention.sql). В уже установленной админке требуются добавление trial_ends_on и обновление определений get_platform_admin_dashboard_v2 и обеих сигнатур platform_admin_update_teacher с правами. «Демо до» — необязательная календарная дата рядом с тарифом. Пустое поле передаёт NULL, старый клиент без параметра сохраняет дату. Изменения попадают в журнал. Дата не влияет на доступ, тариф и оплату.

В админке «Демо» или заданная дата демо без индивидуального порога дают 500 МБ. После ручного подтверждения оплаты администратор выбирает «Платный» (10 ГБ, 10 240 МБ). При переходе на него форма сбрасывает дату демо и сохраняет увеличенный индивидуальный порог, если он выше 10 ГБ. Пустое значение storage_alert_bytes означает подстановку по плану. Для Free, Beta, Custom без даты и ручного порога значение не задаётся. Никаких выводов об оплате по платежам учеников.

В «План и лимиты» показываем преимущества и «Посмотреть планы» для активного демо, «Продлить доступ» за 7 дней и после окончания, «Управлять подпиской» для платного. Действия открывают письмо с темой на адрес поддержки, без автосообщений, цен и списаний. Срок и объём не ограничивают загрузки или чтение. Если появится жёсткий лимит, он должен касаться только новых загрузок и сохранять доступ к назначенным материалам.

Профиль использует существующий storage_alert_bytes. Админка и профиль пересчитывают МБ как 1024² байт. Порог служит только для уведомлений и не ограничивает загрузки.

get_platform_access_state возвращает plan_state при входе и фокусе окна. При отсутствии порога не читает Storage. «План и лимиты» использует свежий результат для текущего пользователя, иначе запрашивает get_my_plan_state(). При выходе состояние сбрасывается. Опроса нет. В расчёт входят оригиналы classroom-images, classroom-media и teacher-documents по первому сегменту пути auth.uid(). Неизвестный размер не равен нулю. Ошибка чтения не снимает подтверждённое предупреждение.

Объём файлов от 80% порога и срок до 7 календарных дней дают предупреждение, от 95% и до 2 дней включительно дают критический статус. После истечения указанной даты индикатор остаётся до обновления условий. Сравнение даты ведётся по местному календарю браузера. Без порога нет шкалы, без даты нет срока.

[Проверка изоляции](../../tests/sql/teacher-storage-usage.sql) требует тестовых аккаунтов 1 и 2 из стенда визитки с разными непустыми наборами файлов.

## Точки входа и данные

Кнопка «Продолжить с Google» вызывает `loginWithGoogle()` с параметром OAuth `prompt=select_account` при каждом явном входе. После выхода из ProfiProfit пользователь может выбрать прежний или другой аккаунт в Google. Выход завершает сессию Supabase, сохраняя вход в Google. При F5 `initApp()` восстанавливает действующую сессию через `getSession()` без запроса выбора аккаунта. [Регрессионный тест](../../tests/teacher-refresh.test.cjs) моделирует переход между двумя кабинетами.

- Старт приложения и Auth находятся в [index.html](../../index.html), [config.js](../../legacy/js/config.js) и [app.js](../../legacy/js/app.js). [platform-access.js](../../legacy/js/platform-access.js) вызывает `get_platform_access_state`. [students.js](../../legacy/js/students.js) вызывает `issue_student_portal_token`.
- [platform-admin.js](../../legacy/js/platform-admin.js) загружает панель и каталог через `get_platform_admin_dashboard` и версионированные RPC. Изменения аккаунта идут через `platform_admin_update_teacher`. Приглашения и уведомления регистрируются в сценариях [platform-admin-invite](../../legacy/supabase/functions/platform-admin-invite) и [notify-platform-registrations](../../legacy/supabase/functions/notify-platform-registrations).
- См. [SQL панели](../../legacy/supabase/drafts/20261202_platform_administration.sql), [документацию каталога](../platform-admin-directory.md) и [RPC-инвентарь](../platform-administration-rpc-inventory.md) для схем и доступа. Грант исполнения RPC и проверка прав внутри функции — отдельные границы. Для scoped таблиц и тем Realtime проверяйте RLS, привязку к владельцу и отзыв доступа.
- Для регистрации см. [#416 registration gate](../pp416-registration-gate.md). У инвентаря RPC собственная дата, а no-hook указан в нём как эксперимент. Для текущих разрешений нужна сверка с целевой средой.

## Проверки и риски

- Проверки: [доступ и администрирование](../../tests/platform-admin.test.cjs), [каталог SQL](../../tests/sql/platform-administration-directory.sql), [права Live SQL](../../tests/sql/platform-administration-live.sql), [регистрация](../../classroom-app/tests/pp416-registration-gate.test.mjs) и [ссылка ученика](../../tests/student-cabinet-link.test.cjs).
- Проверьте другой аккаунт, блокировку, отзыв или смену токена, повторную регистрацию, отдельный административный доступ, актуализацию состояния текущей вкладки и Realtime. Соседи: кабинет ученика, Classroom, финансы, эксплуатация. Открытая проверка совместимости публичных UUID/PIN путей отмечена в [RPC-инвентаре](../platform-administration-rpc-inventory.md).

**[#467 · production 2026-12-13](../pp467-release.md)** Only an active teacher owning the current session can load revision context or save. Both APIs require authenticated access. Revision storage has RLS enabled and no client privileges. Private helpers have no anon or authenticated EXECUTE.

## Публичные юридические страницы

[Privacy Policy](../../privacy.html) и [Terms of Service](../../terms.html) — самостоятельные публичные документы на EN/RU/PL. Главная страница и route fallback содержат одинаковые ссылки в footer; подписи используют общие ключи `legal.privacy` и `legal.terms` (EN/RU/PL). Документы описывают текущий ограниченный бесплатный доступ, не активируют подписки, автоматическое удаление или интеграцию Google Calendar. Запросы о данных и закрытии аккаунтов направляются оператору по указанному email; будущая автоматизация — [#546](https://github.com/ttsnmrz-cmd/tutor-finance/issues/546). Проверка Google Branding и правовых оснований трансграничной обработки остаётся в [#544](https://github.com/ttsnmrz-cmd/tutor-finance/issues/544).

[#518 production](../pp518-acceptance.md) · Only authenticated callers can execute pp518_reveal_reserve. The active teacher must own the live session and match its current snapshot. RLS protects pp518_revealed_reserves. Client roles cannot read or write receipts directly or execute private helpers.

## Стартовые материалы при приглашении преподавателя

Миграция `20261226000300_teacher_starter_pack.sql` требует штатной таблицы `platform_teacher_invites`, схемы корзины материалов, диагностики и `vocabulary_sets.properties`. Триггер `starter_pack_on_first_invitation` срабатывает на первом успешном переходе pending → sent с заполнением teacher_id. Он проверяет почту и время создания приглашённой учётной записи в Auth относительно резервирования и установки триггера. Вход, чтение каталога и повторная отправка с известным teacher_id ничего не создают.

Четыре записи создаются одной транзакцией внутри обработки приглашения. При ошибке откатывается весь комплект, приглашение сохраняется, в журнал попадает Starter pack v1 skipped и SQLSTATE. Повторного заполнения при входе нет. Для отключения удалить триггер на public.platform_teacher_invites и затем функцию material_private.seed_invited_teacher_v1(). Созданные материалы принадлежат преподавателям и сохраняются.

Регрессия на одноразовой БД — `tests/sql/teacher-starter-pack.sql`. Состав комплекта описан в [карте конструктора](builder.md).
