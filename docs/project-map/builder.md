# Конструктор, материалы и обмен

Преподаватель находит урок в библиотеке, открывает черновик, редактирует структуру и упражнения, проверяет предпросмотр, импортирует или экспортирует материал. Из открытого занятия исходник можно редактировать с последующим явным добавлением новых упражнений по [правилам Classroom](classroom.md).

## Точки входа и данные

- [embed.tsx](../../classroom-app/src/embed.tsx) монтирует библиотеку. [MaterialsLibraryPreview](../../classroom-app/src/materials/MaterialsLibraryPreview.tsx) отвечает за поиск и выбор, [LessonStudio](../../classroom-app/src/planning/LessonStudio.tsx) за план, [MaterialBuilder](../../classroom-app/src/builder/MaterialBuilder.tsx) и [ExerciseEditor](../../classroom-app/src/builder/ExerciseEditor.tsx) за редактирование. [ExercisePreview](../../classroom-app/src/builder/ExercisePreview.tsx) используется и при показе ученику.
- [productionRepository.ts](../../classroom-app/src/materials/productionRepository.ts) работает с `teaching_lesson_plans`, `teaching_lesson_versions`, `material_sections`, `teacher_material_numbers`. Доступ к авторским материалам ограничивает область преподавателя. Для проверки доступа см. [права клиента](../../legacy/supabase/migrations/20261129_material_client_privileges.sql) и [хранилище Classroom](../../legacy/supabase/migrations/029_classroom_media_storage.sql). Границы API просмотра учеником описаны в [Classroom](classroom.md).
- [ExchangeDialogs](../../classroom-app/src/exchange/ExchangeDialogs.tsx), [model.ts](../../classroom-app/src/exchange/model.ts) и [packageMedia.ts](../../classroom-app/src/exchange/packageMedia.ts) ведут обмен, валидацию и упаковку медиа. Формат и совместимость описаны в [контракте импорта и экспорта](../full-lesson-import-export.md). [student-material-image](../../legacy/supabase/functions/student-material-image) обслуживает ученический доступ к закрытому медиа.

## Правила, сохранение и проверки

См. [справочник типов упражнений](exercise-types.md) для связки идентификаторов, редакторов, рендереров, форматов ответов и проверок.

Основной список использует метаданные и подгружает полное тело по ID. Восстановление черновика ограничено открываемым планом. См. [ленивую загрузку](../material-library-lazy-loading.md), [draftController](../../classroom-app/src/builder/draftController.ts) и [useDraftAutosave](../../classroom-app/src/builder/useDraftAutosave.ts). Авторские материалы и используемый в занятии снимок имеют отдельные версии. При изменении данных упражнений учитывайте старые форматы и стабильность идентификаторов. Для массового редактирования см. [Inline Choice](../inline-choice-bulk-edit.md), для старых сортировок — [совместимость колонок](../column-sorting-compatibility.md).

- Проверки: [полный обмен](../../classroom-app/tests/full-lesson-exchange.test.mjs), [старые пакеты](../../classroom-app/tests/legacy-lesson-package.test.mjs), [Inline Choice](../../classroom-app/tests/inline-choice-bulk.test.mjs), [история](../../classroom-app/tests/staging/material-history.fixture.html), [обновление медиа](../../classroom-app/tests/staging/media-renew.fixture.html).
- Проверьте повторный импорт после экспорта, закрытые медиа, восстановление после ошибки сохранения и открытие ранее сохранённого материала. Соседи: Classroom и его синхронизация, домашнее задание, выбор материала из календаря. Ограничения переносимости файлов и примеры ошибок перечислены в [документации обмена](../full-lesson-import-export.md).

Staging #502: при копировании упражнения в другую секцию/материал назначение `scope` определяется целевой секцией (Homework или Lesson), копия получает новый ID, `joinPrevious` сбрасывается, исходное упражнение не изменяется. Проверка в браузерной фикстуре. Обновление уже добавленного упражнения в текущем снимке требует отдельного защищённого контракта.

- После успешного импорта упражнений Builder открывает первое добавленное упражнение по его новому ID, раскрывает целевую секцию и синхронизирует навигацию. То же поведение при редактировании исходника из Classroom. При ошибке сохранения сохраняются те же ID для повтора без дублирования; переход происходит только после подтверждения сохранения.

- Lesson timing section headers expose missing-time/budget mismatch alerts using the existing core timing calculation. No change to stored timing or expansion state.

- Copy/Move exercise: use the calendar-style searchable destination tree with material numbers and expanded current-folder ancestors. Selection loads the destination stages through the existing repository; no changes to copy/move save semantics or access.

- Copy/Move exercise supports creating the destination section inline (including a material with no stages). Standard methodology choices/custom name; Homework sets homework scope. New section and transferred exercise are prepared as one destination revision; stable IDs prevent duplicates on retry; cross-material Move still saves the destination before removing the source. Existing-section transfer remains unchanged.

**[#467 · production 2026-12-13](../pp467-release.md)** During a lesson, edits and imported blocks stay in a local snapshot-scoped draft. Cancel discards it. Save and return to lesson commits one revision. Normal Builder autosave and the current Copy/Move picker remain available in their existing contexts.

- Candidate #518 phase A: local teacher Builder Preview includes explicit reserve exercises at authored positions (never inferred from title). Each reserve is its own preview step. The Show to student action in Builder Preview only projects timing in memory; no library write, live visibility or homework change. Reopening resets simulated inclusion.

- Owner clarification (#518): Visible, Hidden and Reserve are mutually exclusive authoring states. Hidden stays out of both lesson previews; Reserve alone appears in teacher Preview. New reserve uses explicit `reserveForLesson:true`, `scope:'reserve'`, and `hiddenFromStudent:true` so older readers still exclude it. No migration of older hidden blocks, including historical hidden scope-reserve blocks. Homework has only Visible/Hidden; transfer into homework clears reserve marker but keeps hidden protection. Existing unmarked scope-reserve blocks retain legacy visibility until explicitly reclassified.
