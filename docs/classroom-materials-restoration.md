# Classroom в ProfiProfit

Этот документ описывает действующую интеграцию в `refactor-modules`. Исходная точка сверки — `6e8bb889`. История первоначального переноса доступна в Git.

## Входные точки

- Корневые `index.html` и `404.html` загружают версионированные `/legacy/classroom-assets/classroom.js` и `.css`. [Основной сайт](../index.html) и [резервная страница маршрутов](../404.html).
- Vite собирает библиотеку из `classroom-app/src/embed.tsx`. Основной сайт вызывает `mountProfiProfitMaterials`, передаёт идентификатор вошедшего преподавателя и существующий Supabase-клиент. При сбое загрузки или монтирования оболочка может открыть резервную библиотеку. [Вход Classroom](../classroom-app/src/embed.tsx), [оболочка сайта](../legacy/js/app.js).
- `MaterialsLibraryPreview` использует `createProductionRepository`. Библиотека открывает Material Builder с тем же сеансом. `ExercisePreview` используется в режиме предпросмотра, Live Classroom и Homework. Студенческий кабинет получает данные через свой серверный контракт и передаёт их в общий плеер. [Библиотека](../classroom-app/src/materials/MaterialsLibraryPreview.tsx), [плеер](../classroom-app/src/builder/ExercisePreview.tsx).

## Хранилище и восстановление

| Данные | Действующий контракт |
| --- | --- |
| Папки | `material_sections`. Поле `parent_id` задаёт вложенность. Репозиторий проверяет принадлежность папки текущему преподавателю и предотвращает циклы. |
| Черновики | `teaching_lesson_plans`. Поле `body` содержит `Plan`, `section_id` связывает план с папкой. При сохранении проверяются преподаватель и ожидаемая `revision`. При конфликте интерфейс сохраняет локальный черновик для восстановления. |
| Версии и номера | Публикация материала добавляет снимок в `teaching_lesson_versions`. Отображаемые номера библиотека читает из `teacher_material_numbers`. |
| Импорт и экспорт | Exchange v1 проверяет пакет и создаёт черновик через действующий репозиторий. Отложенные медиа остаются запросами. Прямые ссылки на приватные файлы Supabase заменяются ссылками внутри переносимого пакета либо запросами на медиа. |
| Медиа | Бакеты `classroom-images` и `classroom-media`. Доступ преподавателя определяется политиками Storage. Для ученических маршрутов проверяйте соответствующий серверный путь выдачи медиа, включая Edge Function `student-material-image`. |

Проверку владения на клиенте дополняют серверные разрешения Supabase. При восстановлении сопоставьте реальные таблицы, grants и RLS с исходниками, включая учётные записи преподавателей, версии материалов, номера, Storage, доступ к Snapshot Progress и Homework. Документы rollout и файлы из `supabase/drafts` содержат исторические планы и требуют сверки с фактически применённой схемой. [Репозиторий материалов](../classroom-app/src/materials/productionRepository.ts), [доступ к медиа](../legacy/supabase/functions/student-material-image/index.ts), [Exchange v1](profiprofit-exchange-v1-chatgpt.md), [Snapshot Progress](snapshot-progress-rollout.md).

## Сборка и безопасная проверка

1. Сверьте production-коммит, версии ассетов в обоих HTML и подготовьте проверенную точку отката. При восстановлении БД используйте отдельное окружение и проверьте восстановление до любых действий с production.
2. Установите зависимости по lock-файлу из `classroom-app` и запустите `pnpm build`. Workflow **Stage compiled Classroom assets** собирает JS/CSS и записывает их версии в корневой HTML. GitHub Pages публикует результат из `refactor-modules`. [Workflow сборки](../.github/workflows/stage-classroom-assets.yml).
3. На отдельном стенде проверьте вход двух преподавателей, изоляцию библиотек, папки, сохранение и конфликт ревизий, Exchange v1, доступ к файлам, Live Classroom и Homework. Используйте синтетические материалы и учеников.
4. После отдельно согласованного выпуска сверьте опубликованные HTML, JS и CSS с Git. При недоступности React-библиотеки проверьте панель загрузки, состояние текущего входа и резервную библиотеку.

Исторический standalone Classroom и его iframe-протокол относятся к [отдельному репозиторию](https://github.com/ttsnmrz-cmd/classroom-web). Для восстановления интегрированного Builder используйте исходники текущего ProfiProfit и штатную Vite-сборку.
