# Full Lesson Import / Export

[Пример JSON урока A1](full-lesson.example.json) показывает тело урока ProfiProfit в модели `Plan` (`schemaVersion: 1`). В примере пять блоков, форматированный текст, два задания с ключами, устная проверка и домашняя работа. Идентификаторы условные. Формат будущего файла обмена пока не утверждён.

## Общие поля

- Урок: `schemaVersion`, `title`, `cefr`, `age`, `duration`, `framework` (PPP, TTT, TBL, Guided Discovery, Custom), `vocabulary`, `grammar`, `outcomes`, `objectives`, `stages`, `blocks`. Необязательные поля: `source`, `readiness` (draft или ready).
- Цель: `id`, `text`, `criterion`. Этап: `id`, `name`, `purpose`, `minutes`, `notes`, `reflection`, `homework`.
- Блок: `id`, `stage` (ID этапа), `type`, `title`, `instructions`, `content`, `items`, `objectives` (массив ID целей), `role` (presentation, practice, assessment), `scope` (lesson, homework, reserve), `minutes`. Заголовок и текстовые поля могут быть пустыми. У элемента в `items` есть `prompt`, а `expected` и `options` зависят от вида задания. Сохраняйте порядок массивов.
- У блока встречаются дополнительные `teacherNote`, `hiddenFromStudent`, `joinPrevious` и `typeConversionBackups`. ID записи, владелец, раздел библиотеки, ревизия и сведения о публикации находятся вне тела `Plan`.

## Планирование времени (Lesson Timing)

При генерации полного урока в ProfiProfit Exchange v1 заполняйте существующие числовые поля времени, в минутах:

- `plan.duration` — согласованная продолжительность занятия (обычно 60 минут, но приоритет у задания преподавателя).
- `stages[].minutes` — ориентировочный бюджет времени на этап занятия, включая его упражнения.
- `blocks[].minutes` — время на выполнение упражнения, включая инструкцию, обсуждение и обратную связь. При необходимости распределите время переходов между заданиями в эти оценки.

Для нового полностью спланированного урока используйте целые неотрицательные минуты. Сумма бюджетов основных этапов должна соответствовать `plan.duration`, а сумма минут основных упражнений каждого этапа — его `minutes`. Не складывайте длительность этапов и их упражнений повторно. Объединённые для показа упражнения сохраняют собственные оценки; их бюджет суммируется.

Время домашнего задания (`scope: "homework"` или этап с `homework: true`), резерва (`scope: "reserve"`) и скрытых от ученика блоков (`hiddenFromStudent: true`) не входит в основной бюджет занятия. Для полностью домашнего этапа можно отдельно указать оценку самостоятельной работы; не включайте её в сумму аудиторного времени. Оценка 0 означает, что отдельное время не запланировано. Не придумывайте время для старых материалов, в которых его не было: существующие нулевые значения и прежние файлы остаются допустимыми.

Пример: при длительности 60 минут запланировать 5 минут разминки, 10 минут контекста, 10 минут направляемого открытия, 5 минут уточнения, 10 минут контролируемой практики, 15 минут свободной практики и 5 минут закрепления. Домашняя работа и резерв — отдельно.

Эти поля уже принимаются импортом и сохраняются при переназначении ID. Новых полей или версии формата не требуется. Отображение планового и фактического темпа в интерфейсе разрабатывается отдельно (issue #262); наличие времени в JSON само по себе не означает, что такой индикатор уже доступен.

## Типы упражнений

Колонка справа описывает данные, необходимые для содержательного блока. Конструктор допускает пустые черновики, а `isPlan` проверяет только версию, тип заголовка и наличие трёх массивов.

| Вид | `type` / `choiceMode` | Данные |
| --- | --- | --- |
| Text / Reading | `text` | `content` с текстом. |
| Speaking / Discussion | `questions` | Вопросы в `content`. |
| Writing | `writing` | Текст задания в `content`. |
| Matching | `matching` | Пары в `items`: `prompt` слева, `expected` справа. |
| True / False | `true_false` | Утверждение в `prompt`, ключ `expected` со строкой `True` или `False`. |
| Gap Fill (Text) | `gaps` | Пропуски `____` в тексте и `items[].expected` по их порядку. В старых Dropdown и Drag & Drop сохраняются `items[].options` и пропуски в `content` или отдельных `prompt`. |
| Type the Missing Word | `gaps` / `typed` | По одному элементу с непустым `expected` на каждый пропуск `____` в `content`. Вариантов в `options` нет. |
| Ordering | `ranking` | `items[].prompt` в правильной последовательности. |
| Build a Sentence | `ranking` / `sentence` | `items[]` с `sentenceId` и упорядоченными `sentenceTiles[]` ({id, parts}). Редактор также сохраняет `prompt`, `expected` и `options` на основе плиток. |
| Build a Word | `ranking` / `letters` | `items[]` с `letterWordId` и словом в `expected`. `prompt` может быть подсказкой. |
| Multiple Choice | `questions` / `single` | Непустой `prompt`, минимум два непустых `options` и хотя бы один индекс ключа. |
| Inline Choice | `text` / `inline` | Маркер `⟦choice:<id>⟧` в тексте, соответствующий `items[].inlineChoiceId`, варианты и индекс ответа `choiceAnswerIndex`. Редактор сохраняет также `expected` и при наличии `originalHtml`. |
| Sort into Columns | `text` / `columns` | Минимум две подписанные колонки `columns[]` ({id, title}) и слова в `items[]` ({columnWordId, prompt, expected}), где `expected` — ID колонки. |
| Free Sorting | `text` / `free_columns` | `columns[]` ({id, title}) и слова `items[]` ({columnWordId, prompt}), без проверяемой привязки к колонке. |
| Image / Gallery | `text` / `gallery` | `galleryImages[]` с объектами {id, name, caption, storagePath?}. |
| Image Labeling | `text` / `image_labeling` | `labelImage` той же формы и `labelZones[]` ({id, answer, x, y, w, h, shape?}). Сохраняются также `labelDistractors` и `labelImageWidth`, если заданы. |
| Image Gap Fill | `text` / `image_gap` | То же изображение и зоны с ответами. `imageGapMode` задаёт ввод (`type`) или перетаскивание (`drag`). |
| Media | `video` | Хотя бы один элемент в `mediaFiles`, `mediaLinks` или `externalMedia`. Поддерживается прежний YouTube-источник в `content` с необязательным `legacyMediaCaption`. |
| Vocabulary List | `text` / `vocabulary_list` | `vocabularyWords[]` ({word, ipa, translation}), при наличии `wordsPerColumn`. |

## Bulk Edit: пропуски в тексте

Для **Type the Missing Word** и **Gap Fill (Text)** используйте одинаковый текстовый формат: каждый правильный ответ обозначается двумя звёздочками с каждой стороны. Подсказки и весь остальной текст остаются видимыми. Один ответ может содержать несколько слов, но не перенос строки.

```text
I'd rather have an **aisle seat** (место у прохода) than a **middle seat** (место посередине).
Could you **recline** (откинуть) your seat?
```

В Type the Missing Word ученик вводит ответ, в Gap Fill (Text) выбирает или перетаскивает слово из автоматически сформированного банка. Не добавляйте отдельный банк ответов, пустые подчёркивания или Markdown-выделение: двойные звёздочки зарезервированы для пропусков. Для буквальной звёздочки используйте `\*`.

Это синтаксис текстового Bulk Edit, а не изменение схемы Exchange v1: в JSON по-прежнему `____` в `content` и ключи в `items[].expected` в порядке пропусков. Старые упражнения с отдельными `options` остаются в прежнем редакторе.

## Ключи, форматирование и медиа

- **Ключи.** Поле `expected` может содержать текст, значение True/False или ID колонки. У Multiple Choice приоритет у `choiceAnswerIndices` (массив индексов с нуля). Если массива нет, используется `choiceAnswerIndex`, затем ищется точное совпадение `expected` с вариантом. При одном ключе редактор сохраняет все три поля, при нескольких — только массив. Порядок вариантов и заданий влияет на проверку. В закрытом файле преподавателя ключи и заметки доступны тому, кто получит JSON.
- **Форматирование.** `editorFormatting[имяПоля]` хранит пару {plain, html} у блока или элемента. HTML применяется, пока `plain` точно совпадает со значением поля. Сохраняйте переносы, маркеры пропусков и Inline Choice, ссылки, выделение, таблицы и их атрибуты, спойлеры и выноски. Рендерер очищает HTML по списку разрешённых элементов, стилей и атрибутов.
- **Изображения.** Галерея и задания с зонами используют записи об изображениях. В форматированном тексте используются `span` с `data-mec-image` и метаданными `data-storage-path`, `data-wrap`, `data-width`, `data-alt` или допустимой внешней ссылкой GIPHY в `data-sticker-url`. Важно сохранить геометрию зон и подписи.
- **Аудио и видео.** `mediaFiles[]` хранит {id, name, mime, kind, caption, storagePath?}, `mediaLinks[]` — {id, videoId, caption} для YouTube, `externalMedia[]` — {id, url, kind, caption} для прямых ссылок. `kind` принимает `audio` или `video`.
- **Переносимость.** Загруженные файлы лежат отдельно в хранилищах `classroom-images` и `classroom-media`. Доступ к ним зависит от прав, а подписанные ссылки временны. Локальное превью может хранить файлы в браузере по ID. JSON содержит метаданные и ссылки. Для переноса загруженных файлов между средами понадобится перенос самих файлов и обновление путей, включая ссылки внутри HTML.

Сверено с [моделью Plan](../classroom-app/src/planning/model.ts), [сохранением Plan](../classroom-app/src/planning/api.ts), [созданием блоков](../classroom-app/src/builder/commands.ts), [режимами упражнений](../classroom-app/src/builder/choiceData.ts) и [компонентами конструктора](../classroom-app/src/builder/).
