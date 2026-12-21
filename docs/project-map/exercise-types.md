# Типы упражнений

Срез [production baseline](architecture.md). Идентификаторы ниже — поля сохранённого блока `type / choiceMode`. Для пункта **Multiple Choice** и других составных типов идентификатор меню отличается от сохранённой пары. Диспетчеры режимов находятся в [ExerciseEditor.tsx](../../classroom-app/src/builder/ExerciseEditor.tsx) и [ExercisePreview.tsx](../../classroom-app/src/builder/ExercisePreview.tsx). Имена файлов в таблице относятся к [src/builder](../../classroom-app/src/builder).

| Режим | Сохранённый идентификатор | Редактор → рендерер | Состояние ответа и ключ |
| --- | --- | --- | --- |
| Text / Reading, Speaking / Discussion, Writing | `text`, `questions`, `writing` | `ExerciseEditor` / `RichTextField` → `ExercisePreview` / `ExercisePresentation` | Текст и инструкции. Явные свободные поля хранят строки по ID поля. Автоматический ключ для свободного текста отсутствует. |
| Matching | `matching` | `MatchingExercise` → `MatchingPreview` | Индекс слева → индекс справа, отдельно `match-order`. Ключ — исходные пары. |
| True / False | `true_false` | `TrueFalseExercise` → `TrueFalsePreview` | Индекс утверждения → `True` или `False`. Ключ в `items[].expected`. |
| Gap Fill (Text) | `gaps` с прежним режимом | `GapTextEditor` / `ExerciseEditor` → `ExercisePresentation` | Если есть банк слов, `placements` хранит индекс пропуска → индекс слова в банке. Ключ — ожидаемый текст. Старые формы без банка могут отображать пропуски без интерактивного выбора. |
| Type the Missing Word | `gaps / typed` | `TypedGapExercise` → `TypedGapPreview` | Индекс пропуска → введённая строка. Ключи `expected` идут в порядке пропусков. |
| Ordering и свободный порядок | `ranking`, флаг `freeOrdering` | `ExerciseEditor` → `OrderingPreview` в `OrderingExercise.tsx` | Массив порядка `order`. Ключ задаёт исходная последовательность для проверяемого режима. |
| Build a Sentence / Build a Word | `ranking / sentence`, `ranking / letters` | `SentenceExercise` / `LettersExercise` → `SentencePreview` / `LettersPreview` | Стабильный ID строки → массив ID плиток или пустых мест. В sentence строка Bulk Edit содержит предложение либо «ответ | вопрос» (Build an answer). Вопрос хранится в sentenceHint. Для старых строк отдельный prompt, отличный от ответа, читается как подсказка. Порядок банка учитывает совпавшие позиции и пары слов. Режим букв использует общий рендерер с преобразованием данных. |
| Multiple Choice | `questions / single` | `MultipleChoiceExercise` → `MultipleChoicePreview` | Индекс вопроса → массив индексов выбранных вариантов. Проверка по сохранённым индексам ключа. |
| Inline Choice | `text / inline` | `InlineChoiceExercise` → `InlineChoicePreview` | ID маркера → индекс варианта. Ключ `choiceAnswerIndex`. |
| Sort into Columns / Free Sorting | `text / columns`, `text / free_columns` | `ColumnsExercise` → `ColumnsPreview` | ID слова → ID колонки. Свободный режим допускает произвольное размещение. |
| Image / Gallery | `text / gallery` | `GalleryExercise` → `GalleryPreview` | Галерея, без формата ответа. |
| Image Labeling | `text / image_labeling` | `ImageLabelingExercise` → `ImageLabelingPreview` | Индекс метки → координаты и ID зоны; проверка по зоне. |
| Image Gap Fill | `text / image_gap` | `ImageLabelingExercise` → `ImageGapPreview` | Только ввод текста. Нажатие на картинку создаёт поле с фокусом, за номер его можно переместить. Шрифт как у меток Image Labeling. При включённых подсказках преподаватель видит первый вариант ответа на отдельной зелёной метке рядом с полем, в том числе во время ввода и после проверки. Подсказка не записывается и не засчитывается как ответ. ID зоны → строка (`imageGapAnswers`), альтернативы через `\|`. Для старых заданий читается и `imageGapPlaced`, пока нет введённой строки. |
| Media / YouTube | `video` | `MediaExercise` → `MediaPreview` | Проигрывание медиа, без формата ответа. |
| Vocabulary List | `text / vocabulary_list` | `VocabularyListExercise` → `VocabularyListPreview` | Показывает `vocabularyWords`. Сохранение слова в личный словарь относится к [кабинету](student.md). |
| Game / Bingo | `text / game`, `game.kind = bingo` | `PlannedGameEditor` / `PlannedGamePreview` → `Bingo.tsx` в игре | Отдельный игровой прогресс: раунд, вызванные слова, отметки ролей, ошибки при включённых жизнях и завершение. Валидация и условия выигрыша в [plannedGame.ts](../../classroom-app/src/builder/plannedGame.ts). |

## Bulk Edit и Exchange

Для `kind="exercises"` поле `stage` необязательно. Если оно есть, импорт его игнорирует и добавляет все упражнения в секцию, которую выбрал преподаватель. Для `kind="lesson"` у каждого блока обязателен `stage` со значением `id` существующей секции из `plan.stages`.

- Для пропусков см. [формат исходного текста](../full-lesson-import-export.md#bulk-edit-пропуски-в-тексте) и [TypedGapBulkEditor](../../classroom-app/src/builder/TypedGapBulkEditor.tsx). Для Inline Choice см. [синтаксис и сохранение форматирования](../inline-choice-bulk-edit.md). У обычного Ordering порядок задаётся строками. Для редакторов со структурированным текстом проверьте парсеры [structuredBulkMarkdown](../../classroom-app/src/builder/structuredBulkMarkdown.ts) и [sentenceBulkMarkdown](../../classroom-app/src/builder/sentenceBulkMarkdown.ts). Для Bingo формат списка — слово или `слово | изображение` на строке.
- Bulk Edit меняет авторские данные. Exchange v1 переносит урок или блоки по [схеме](../profiprofit-exchange-v1.schema.json) и [проверке импорта](../../classroom-app/src/exchange/model.ts). Точный переносимый формат, ключи и файлы описаны в [регламенте обмена](../full-lesson-import-export.md). При добавлении режима сверяйте модель, схему, импорт и обратный экспорт, отдельно от формата прогресса.

## Проверка и совместимость

Проверяемые рендереры сравнивают состояние ответа с ключом, если ключ доступен для текущего представления. В защищённой домашней работе [useHomeworkGrade](../../classroom-app/src/builder/homeworkGrading.ts) вызывает `check_secure_student_homework` для предусмотренных рендерерами сценариев без локального ключа. Ответ RPC применяется к той же версии набора ответов. Для Classroom см. [синхронизацию](synchronization.md): Check в транспорте операций использует подтверждённое состояние, а сброс и новые правки инвалидируют прежнюю проверку. Состояние выбора, UI-подсказки и отметки проверки учитывайте отдельно от сохраняемых ответов.

В защищённой домашней работе Type the Missing Word всегда проверяется на сервере. RPC сопоставляет нулевые индексы полей с порядком ключей в снимке назначения. Для сравнения учитываются регистр, пробелы, завершающая точка и варианты апострофа `'` и `’`. Сохраняется строка, которую ввёл ученик. Пустое поле нейтрально, а результат проверки возвращается без ключа. Это правило действует для ранее назначенных работ и новых назначений. [SQL-кандидат](../../legacy/supabase/drafts/20261218_homework_typed_gap_grading.sql).

- Форматы и экспорт: [полный обмен](../../classroom-app/tests/full-lesson-exchange.test.mjs), [старые пакеты](../../classroom-app/tests/legacy-lesson-package.test.mjs), [форматирование Exchange](../profiprofit-exchange-v1.formatting-qa.md).
- Режимы и редактирование: [Inline Choice Bulk](../../classroom-app/tests/inline-choice-bulk.test.mjs), [Ordering](../../classroom-app/tests/ordering-state.test.mjs), [Bingo](../../classroom-app/tests/planned-game.test.mjs), [браузерная фикстура упражнений](../../classroom-app/tests/staging/p1-exercises.fixture.html).
- Проверка и ответы: [SQL домашней работы](../../tests/sql/homework-grading.sql), [контракт операций](../../classroom-app/tests/shared-answer-operation-contract.test.mjs), [сохранение прогресса](../../classroom-app/tests/snapshot-progress.test.mjs).
- При изменении типа проверьте конструктор, предпросмотр, Classroom обеих ролей, домашнюю работу и существующие сохранённые блоки. Особое внимание — перестановке ключей при изменении ID, смене типа, скрытым ключам, отсутствующим вложениям и восстановлению старого ответа.

Общий порядок в Preview/Classroom: заголовок упражнения (на одной строке с A/A/A для первого упражнения группы), затем Teacher Note только преподавателю, затем Add Text и содержимое упражнения. Vocabulary List не дублирует заголовок. Если заголовок отсутствует, новый не создаётся. (#519)

- Free answer markers in Text / Reading use the existing floating SelectionPopup with three size icons near the field. Resizing preserves stable field IDs and sanitized HTML; selection state is editor-only.

- Candidate #526: deterministic category-aware shuffle repairs runs above two (or the feasible bound for uneven categories), retaining stable IDs. Free Sorting and protected homework/review retain key-independent order.
- Candidate #527: retain last explicit Check marks on unchanged units; edited units and displaced pairs become neutral. Multiple Choice checks the entire question, ordering the entire sequence. Reset clears feedback. Protected homework displays only server-returned grades for the same answer; no new answer keys exposed. Verify all renderers and both live roles before rollout.

Live Bingo #562: зеркальное поле преподавателя доступно только для просмотра. Planned Bingo использует текущую настройку жизней, совместный Filler Bingo — пять сердец. Браузер показывает явную кнопку повтора при ошибке озвучивания или если движок не начал говорить за четыре секунды. Фактический звук проверяется на каждом устройстве.

## AI Generation Kit

Оба окна ImportDialog используют AIInstructions. Кнопка копирования текста загружает актуальный MD только при нажатии и предлагает ручное выделение при запрете буфера обмена. Ссылки ведут к статическим файлам в ai/ на том же домене. Кнопка не читает данные урока и не вызывает Supabase. Правила генерации описаны в [инструкции](../profiprofit-exchange-v1-chatgpt.md). [Сборка](../../scripts/build-ai-kit.py) сверяет эталоны с меню MaterialBuilder, parseExchange, blockWarnings и схемой. Старые типы остаются доступны импортеру. Для новых материалов разрешены только варианты меню, включая свободную сортировку и свободный порядок.

В настройках профиля преподаватель один раз сохраняет «Мои правила для ИИ». «Показать пример» раскрывает три правила. «Вставить пример» добавляет их в конец черновика без автоматического сохранения. При копировании инструкции и скачивании Markdown в импорте уроков и упражнений приложение автоматически добавляет сохранённый текст в конце. Очистка поля с сохранением удаляет правила. Хранение локальное, по ID преподавателя в этом браузере. В меню три действия — скачать инструкции, скопировать текст или скопировать ссылку. Ссылка ведёт на общую версию. После успешного копирования появляется подтверждение. Внешнему ИИ ничего автоматически не отправляется.
