# Доступ и администрирование

Преподаватель входит в свой кабинет, получает доступ в рамках статуса аккаунта и выпускает ссылку ученику. У администратора есть каталог и настройки преподавателей, история и вход в System Health.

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

## Профиль преподавателя на стейджинге

Меню аватара → «Мой профиль» открывает /settings на вкладке «Общие». Инструкция доступна справа от заголовка. Якоря #settings-general, #settings-notifications, #settings-plan и прежние ссылки на поля открывают нужную панель. При переключении поля остаются в DOM. Правила ИИ загружаются при первом показе «Общие» за вход в профиль. Имя и правила сохраняются отдельными кнопками. Часовой пояс, валюта, длительность и таймер сохраняют прежние обработчики.

«Уведомления» объединяют контакт для учеников, подключение преподавателя и инструкцию для учеников. Выбор языка сообщений о домашних заданиях сразу сохраняет только homework_telegram. Значение auto использует язык профиля, off отключает уведомления. При ошибке восстанавливается предыдущий выбор. Копирование доступно при наличии токена до подключения. Статус обновляется при чтении профиля и создании ссылки, без опроса.

«План и лимиты» не запрашивает данные и не ограничивает доступ. Админка суммирует classroom-images и classroom-media в storage_bytes. При неизвестных размерах итог недоступен. storage_alert_bytes служит для мониторинга. Дату окончания демо и квоту кабинет не получает. Только изолированный стенд #677 передаёт иллюстративные значения из preview-api.js в settingsPreviewPlan. Форматирование ppAdminBytes использует степени 1024. При заполнении от 80% видна подсказка, от 100% индикатор красный. [Корзина](builder.md) не удаляет объекты Storage.

Проверки охватывают [вкладки](../../tests/settings-tabs.test.cjs) и [Telegram](../../tests/profile-telegram.test.cjs).
