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
| Build a Sentence / Build a Word | `ranking / sentence`, `ranking / letters` | `SentenceExercise` / `LettersExercise` → `SentencePreview` / `LettersPreview` | Стабильный ID строки → массив ID плиток или пустых мест. Режим букв использует общий рендерер с преобразованием данных. |
| Multiple Choice | `questions / single` | `MultipleChoiceExercise` → `MultipleChoicePreview` | Индекс вопроса → массив индексов выбранных вариантов. Проверка по сохранённым индексам ключа. |
| Inline Choice | `text / inline` | `InlineChoiceExercise` → `InlineChoicePreview` | ID маркера → индекс варианта. Ключ `choiceAnswerIndex`. |
| Sort into Columns / Free Sorting | `text / columns`, `text / free_columns` | `ColumnsExercise` → `ColumnsPreview` | ID слова → ID колонки. Свободный режим допускает произвольное размещение. |
| Image / Gallery | `text / gallery` | `GalleryExercise` → `GalleryPreview` | Галерея, без формата ответа. |
| Image Labeling | `text / image_labeling` | `ImageLabelingExercise` → `ImageLabelingPreview` | Индекс метки → координаты и ID зоны; проверка по зоне. |
| Image Gap Fill | `text / image_gap` | `ImageLabelingExercise` → `ImageGapPreview` | ID зоны → строка (`imageGapAnswers`) либо индекс слова (`imageGapPlaced`), в зависимости от `imageGapMode`. Ключ — ответ зоны. |
| Media / YouTube | `video` | `MediaExercise` → `MediaPreview` | Проигрывание медиа, без формата ответа. |
| Vocabulary List | `text / vocabulary_list` | `VocabularyListExercise` → `VocabularyListPreview` | Показывает `vocabularyWords`. Сохранение слова в личный словарь относится к [кабинету](student.md). |
| Game / Bingo | `text / game`, `game.kind = bingo` | `PlannedGameEditor` / `PlannedGamePreview` → `Bingo.tsx` в игре | Отдельный игровой прогресс: раунд, вызванные слова, отметки ролей, ошибки при включённых жизнях и завершение. Валидация и условия выигрыша в [plannedGame.ts](../../classroom-app/src/builder/plannedGame.ts). |

## Bulk Edit и Exchange

- Для пропусков см. [формат исходного текста](../full-lesson-import-export.md#bulk-edit-пропуски-в-тексте) и [TypedGapBulkEditor](../../classroom-app/src/builder/TypedGapBulkEditor.tsx). Для Inline Choice см. [синтаксис и сохранение форматирования](../inline-choice-bulk-edit.md). У обычного Ordering порядок задаётся строками. Для редакторов со структурированным текстом проверьте парсеры [structuredBulkMarkdown](../../classroom-app/src/builder/structuredBulkMarkdown.ts) и [sentenceBulkMarkdown](../../classroom-app/src/builder/sentenceBulkMarkdown.ts). Для Bingo формат списка — слово или `слово | изображение` на строке.
- Bulk Edit меняет авторские данные. Exchange v1 переносит урок или блоки по [схеме](../profiprofit-exchange-v1.schema.json) и [проверке импорта](../../classroom-app/src/exchange/model.ts). Точный переносимый формат, ключи и файлы описаны в [регламенте обмена](../full-lesson-import-export.md). При добавлении режима сверяйте модель, схему, импорт и обратный экспорт, отдельно от формата прогресса.

## Проверка и совместимость

Проверяемые рендереры сравнивают состояние ответа с ключом, если ключ доступен для текущего представления. В защищённой домашней работе [useHomeworkGrade](../../classroom-app/src/builder/homeworkGrading.ts) вызывает `check_secure_student_homework` для предусмотренных рендерерами сценариев без локального ключа. Ответ RPC применяется к той же версии набора ответов. Для Classroom см. [синхронизацию](synchronization.md): Check в транспорте операций использует подтверждённое состояние, а сброс и новые правки инвалидируют прежнюю проверку. Состояние выбора, UI-подсказки и отметки проверки учитывайте отдельно от сохраняемых ответов.

- Форматы и экспорт: [полный обмен](../../classroom-app/tests/full-lesson-exchange.test.mjs), [старые пакеты](../../classroom-app/tests/legacy-lesson-package.test.mjs), [форматирование Exchange](../profiprofit-exchange-v1.formatting-qa.md).
- Режимы и редактирование: [Inline Choice Bulk](../../classroom-app/tests/inline-choice-bulk.test.mjs), [Ordering](../../classroom-app/tests/ordering-state.test.mjs), [Bingo](../../classroom-app/tests/planned-game.test.mjs), [браузерная фикстура упражнений](../../classroom-app/tests/staging/p1-exercises.fixture.html).
- Проверка и ответы: [SQL домашней работы](../../tests/sql/homework-grading.sql), [контракт операций](../../classroom-app/tests/shared-answer-operation-contract.test.mjs), [сохранение прогресса](../../classroom-app/tests/snapshot-progress.test.mjs).
- При изменении типа проверьте конструктор, предпросмотр, Classroom обеих ролей, домашнюю работу и существующие сохранённые блоки. Особое внимание — перестановке ключей при изменении ID, смене типа, скрытым ключам, отсутствующим вложениям и восстановлению старого ответа.

Общий порядок в Preview/Classroom: заголовок упражнения (на одной строке с A/A/A для первого упражнения группы), затем Teacher Note только преподавателю, затем Add Text и содержимое упражнения. Vocabulary List не дублирует заголовок. Если заголовок отсутствует, новый не создаётся. (#519)

- Sort into Columns candidate (#526): repair a deterministic seeded permutation only when its category runs exceed two (or the minimum feasible bound for strongly uneven categories). Stable word IDs and stored answers are unchanged; recompute from current items on revision changes. Free Sorting and homework/review retain the existing key-independent permutation to avoid exposing hidden keys. Both live roles must run the same client version; verify with a two-role session before release.

- Candidate #527: Check records the presentation state of answer units, not an automatic correctness oracle. Changed units (including displaced pairs or tiles) become neutral until another explicit Check; unchanged correct and incorrect units retain feedback. The aggregate score is hidden when edits invalidate the whole Check. Reset clears all feedback. Units: marker, question, statement, gap, matching pair, column word, image label/zone, sentence/word row; ordering is one sequence. Free modes and Bingo unchanged. For protected homework only server-issued results for the same answer may be retained. No new keys exposed. Candidate requires acceptance of every renderer, review and both live roles before rollout.

- Free answer fields in rich text: existing markers can be selected by clicking their surface, independently of the browser caret. The size menu edits the selected marker ID rather than inserting another. The sanitized HTML retains only the original ID and size, not the editor selection attribute; preview and saved answers use the same ID.

- Authoring follow-up: selected free answer markers expose direct size controls outside the editable surface. Resize updates the selected ID without relying on selection restoration or a hover menu; the stored HTML and preview share the original stable ID.
