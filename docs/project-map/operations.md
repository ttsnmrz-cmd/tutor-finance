# Эксплуатация и System Health

Администратор смотрит состояние БД, Storage, квот и подтверждённых резервных копий. Оператор публикует и проверяет агрегаты по подтверждённым источникам. Резервное копирование, проверка архивов, доставка показателей и восстановление имеют отдельные процессы.

## Точки входа и серверные границы

- [system-health.js](../../legacy/js/system-health.js) рендерит виджет, панель и историю через `get_platform_health_sidebar`, `get_platform_system_health` и `get_platform_system_health_with_history`. [System Health MVP](../system-health-mvp.md) описывает приватные наблюдения `system_health_private.observations`, административные права RPC, кеш успешного ответа на минуту и отдельные правила истории. Основной экран обновляется по открытию и явному запросу.
- [Справочник биллинга](../system-health-billing-reference.md) и [FAQ оператора](../system-health-operator-faq.md) объясняют квоты, свежесть, источники и ручное подтверждение восстановления. Проверяйте, какие сборщики и расписания активны в целевой среде.
- [Чтение квитанций](../../scripts/system-health-backups.py) использует метаданные подтверждённых архивов. [Отправитель](../../scripts/system-health-backup-report.py), [backup-health-report](../../legacy/supabase/functions/backup-health-report) и [SQL доставки](../../legacy/supabase/drafts/backup-health-report.sql) описаны как отдельный кандидат в [регламенте доставки](../backup-health-report.md). Обработчик аутентифицирует отчёт, серверная роль ограничена узкой записью метрик, а старые даты не замещают новые. Наличие кода в срезе не подтверждает установку функции или таймера.
- Сценарий публикации и проверка версии артефактов описаны в [архитектуре](architecture.md).

## Проверки, риски и соседи

- Проверки: [панель в браузере](../../tests/system-health-browser.html), [история SQL](../../tests/sql/system-health-history.sql), [виджет SQL](../../tests/sql/system-health-sidebar.sql), [приём отчёта](../../tests/backup-health-report.test.mjs), [отправитель](../../tests/test_backup_health_report.py).
- Проверьте доступ обычного преподавателя и администратора, неизвестные и устаревшие метрики, повторную доставку, даты суточной и недельной копий и отдельную дату восстановления. Соседи: права администратора, релизный процесс и открытые задачи по [нагрузке #416](https://github.com/ttsnmrz-cmd/tutor-finance/issues/416).
