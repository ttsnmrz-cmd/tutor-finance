# Full Lesson Import / Export

Диагностические тесты используют отдельный [Diagnostic Exchange v1](profiprofit-diagnostic-v1.md). Уроки и домашние задания для повторения импортируются через ProfiProfit Exchange v1.

Для генерации используйте [инструкцию](profiprofit-exchange-v1-chatgpt.md), [урок](ai-kit/lesson.example.json) и [21 вариант](ai-kit/exercise-types.example.json). [Схема обмена](profiprofit-exchange-v1.schema.json) также описывает совместимость. Файлы full-lesson.example.json (внутренний Plan), teaching.example, fixture и formatting-qa служат только для регрессии. Старые Speaking / Discussion и Writing остаются доступны при чтении прежних уроков.

## Общие поля

- Урок: `schemaVersion`, `title`, `cefr`, `age`, `duration`, `framework` (PPP, TTT, TBL, Guided Discovery, Custom), `vocabulary`, `grammar`, `outcomes`, `objectives`, `stages`, `blocks`. Необязательные поля: `source`, `readiness` (draft или ready), `topicTags` (массив тематических тегов). При генерации полного урока заполняйте `grammar`, `vocabulary` (2–5 релевантных английских тегов, каждый на новой строке), `topicTags` (2–5 английских тегов).
- Цель: `id`, `text`, `criterion`. Этап: `id`, `name`, `purpose`, `minutes`, `notes`, `reflection`, `homework`.
- Блок: `id`, `stage` (ID этапа), `type`, `title`, `instructions`, `content`, `items`, `objectives` (массив ID целей), `role` (presentation, practice, assessment), `scope` (lesson, homework, reserve), `minutes`. Заголовок и текстовые поля могут быть пустыми. У элемента в `items` есть `prompt`, а `expected` и `options` зависят от вида задания. Сохраняйте порядок массивов.
- У блока встречаются дополнительные `teacherNote`, `hiddenFromStudent`, `joinPrevious` и внутренние `typeConversionBackups`. Не генерируйте `typeConversionBackups`. ID записи, владелец, раздел библиотеки, ревизия и сведения о публикации находятся вне тела `Plan`.

## Обложка урока

В `kind="lesson"` необязательный объект `plan.lessonCover` задаёт слайд 0. Он не меняет структуру, хронометраж, оценивание и прогресс. Для старого урока достаточно названия, уровня и длительности из плана. В обложке заполните хотя бы одно поле.

- `intro` содержит от 1 до 300 знаков.
- `goals` содержит от одной до четырёх строк по 1–120 знаков. Пишите для ученика, не копируйте критерии из objectives.
- `phrases` содержит от одной до трёх реплик по 1–60 знаков.
- `highlight` задаёт точный фрагмент названия до 120 знаков с учётом регистра. При экспорте после переименования фрагмент, которого больше нет в названии, пропускается.
- `goalIcons` содержит по одному значению на цель в порядке `goals`. Допустимы `auto` (автовыбор), `none` (скрыть) и chat, swap, pin, book, target, headphones, pencil, clock, star, heart, globe, camera, music, check, eye, flag, play, lightbulb, calendar, person.
- `image.width` задаёт ширину области картинки в процентах от ширины верхней части обложки. Допустимы целые числа от 20 до 45. По умолчанию используется 33. При уменьшении ширины картинка сохраняет пропорции.
- `image` описывает разрешённое вложение. Обязательны уникальный среди медиазапросов урока `id` (1–64 латинские буквы, цифры, дефис или подчёркивание), `name` (имя файла без пути до 160 знаков). `alt` — необязательное описание изображения (1–160 знаков, если указано). Не дублируйте заголовок; при отсутствии описания не включайте поле.

Поля содержат простой текст. Не вставляйте ответы, персональные данные, заметки преподавателя или разметку. Проверка отклоняет неизвестные поля обложки, пустые значения и ссылки на хранилище вместо файла. В предпросмотре проверки виден текст. Картинку выберите при импорте или позже в Builder. Сама обложка переносит только запрос на файл, даже при экспорте с медиа. При замене урока картинку прежней обложки нужно выбрать заново. Поле `lessonCoverAsset` хранится только во внутреннем плане.

## Типы упражнений

Колонка справа описывает данные, необходимые для содержательного блока. Конструктор допускает пустые черновики, а `isPlan` проверяет только версию, тип заголовка и наличие трёх массивов.

| Вид | `type` / `choiceMode` | Данные |
| --- | --- | --- |
| Text / Reading | `text` | `content` с текстом. |
| [Spot the difference](ai-kit/spot-differences.example.json) | `text` / `image_labeling` | `spotDifferences=true`, одна картинка A/B с target=label. Зоны не нужны. |
| [Word Puzzle](ai-kit/word-puzzle.example.json) | `gaps` / `typed` с `puzzle.cards` | Карточки хранятся в уроке. В `items` по порядку укажите пустой `prompt` и `expected` с пропущенными буквами или полным словом для ребуса. |
| Game | `text` / `game` | Конфигурация Bingo в game. |
| Ordering (свободный) | `ranking` | freeOrdering = true. |
| Matching | `matching` | Пары в `items`: `prompt` слева, `expected` справа. |
| True / False | `true_false` | Утверждение в `prompt`, ключ `expected` со строкой `True` или `False`. |
| Drag into gaps | `gaps` | Пропуски `____` в тексте и `items[].expected` по их порядку. В старых Dropdown и Drag & Drop сохраняются `items[].options` и пропуски в `content` или отдельных `prompt`. |
| Type in gaps | `gaps` / `typed` | По одному элементу с непустым `expected` на каждый пропуск `____` в `content`. Вариантов в `options` нет. |
| Ordering | `ranking` | `items[].prompt` в правильной последовательности. |
| Build a Sentence | `ranking` / `sentence` | `items[]` с `sentenceId` и упорядоченными `sentenceTiles[]` ({id, parts}). Редактор также сохраняет `prompt`, `expected` и `options` на основе плиток. | Для вопроса используется sentenceHint.
| Build a Word | `ranking` / `letters` | `items[]` с `letterWordId` и словом в `expected`. `prompt` может быть подсказкой. |
| Multiple Choice | `questions` / `single` | Непустой `prompt`, минимум два непустых `options` и хотя бы один индекс ключа. |
| Inline Choice | `text` / `inline` | Маркер `⟦choice:<id>⟧` в тексте, соответствующий `items[].inlineChoiceId`, варианты и индекс ответа `choiceAnswerIndex`. Редактор сохраняет также `expected` и при наличии `originalHtml`. |
| Sort into Columns | `text` / `columns` | Минимум две подписанные колонки `columns[]` ({id, title}) и слова в `items[]` ({columnWordId, prompt, expected}), где `expected` — ID колонки. |
| Free Sorting | `text` / `free_columns` | `columns[]` ({id, title}) и слова `items[]` ({columnWordId, prompt}), без проверяемой привязки к колонке. |
| Image / Gallery | `text` / `gallery` | `galleryImages[]` с объектами {id, name, caption, storagePath?}. |
| Image Labeling | `text` / `image_labeling` | `labelImage` той же формы и `labelZones[]` ({id, answer, x, y, w, h, shape?}). Сохраняются также `labelDistractors` и `labelImageWidth`, если заданы. |
| Image Gap Fill | `text` / `image_gap` | Текстовые поля в центрах зон. Для новых заданий укажите `imageGapMode: "type"` или опустите его. Старое значение `drag` принимается при импорте и открывается с вводом текста. |
| Media | `video` | Хотя бы один элемент в `mediaFiles`, `mediaLinks` или `externalMedia`. Поддерживается прежний YouTube-источник в `content` с необязательным `legacyMediaCaption`. |
| Vocabulary List | `text` / `vocabulary_list` | `vocabularyWords[]` ({word, ipa, translation}), при наличии `wordsPerColumn`. |

## Bulk Edit: пропуски в тексте

Для **Type in gaps** и **Drag into gaps** используйте одинаковый текстовый формат: каждый правильный ответ обозначается двумя звёздочками с каждой стороны. Подсказки и весь остальной текст остаются видимыми. Один ответ может содержать несколько слов, но не перенос строки.

```text
I'd rather have an **aisle seat** (место у прохода) than a **middle seat** (место посередине).
Could you **recline** (откинуть) your seat?
```

В Type in gaps ученик вводит ответ, в Drag into gaps выбирает или перетаскивает слово из автоматически сформированного банка. Не добавляйте отдельный банк ответов, пустые подчёркивания или Markdown-выделение: двойные звёздочки зарезервированы для пропусков. Для буквальной звёздочки используйте `\*`.

Это синтаксис текстового Bulk Edit, а не изменение схемы Exchange v1: в JSON по-прежнему `____` в `content` и ключи в `items[].expected` в порядке пропусков. Старые упражнения с отдельными `options` остаются в прежнем редакторе.

## Ключи, форматирование и медиа

- **Ключи.** Поле `expected` может содержать текст, значение True/False или ID колонки. У Multiple Choice приоритет у `choiceAnswerIndices` (массив индексов с нуля). Если массива нет, используется `choiceAnswerIndex`, затем ищется точное совпадение `expected` с вариантом. При одном ключе редактор сохраняет все три поля, при нескольких — только массив. Порядок вариантов и заданий влияет на проверку. В закрытом файле преподавателя ключи и заметки доступны тому, кто получит JSON.
- **Форматирование.** `editorFormatting[имяПоля]` хранит пару {plain, html} у блока или элемента. HTML применяется, пока `plain` точно совпадает со значением поля. Сохраняйте переносы, маркеры пропусков и Inline Choice, ссылки, выделение, таблицы и их атрибуты, спойлеры и выноски. Рендерер очищает HTML по списку разрешённых элементов, стилей и атрибутов.
- **Изображения.** Галерея и задания с зонами используют записи об изображениях. В форматированном тексте используются `span` с `data-mec-image` и метаданными `data-storage-path`, `data-wrap`, `data-width`, `data-alt` или допустимой внешней ссылкой GIPHY в `data-sticker-url`. Важно сохранить геометрию зон и подписи.
- **Аудио и видео.** `mediaFiles[]` хранит {id, name, mime, kind, caption, storagePath?}, `mediaLinks[]` — {id, videoId, caption} для YouTube, `externalMedia[]` — {id, url, kind, caption} для прямых ссылок и видео Google Drive (`kind: video`, HTTPS-ссылка на файл `/file/d/ID/view`, при необходимости с `resourcekey`). Google Drive воспроизводится во встроенном плеере после клика, не загружается в Storage; доступ определяется настройками Google, синхронизации воспроизведения нет. `kind` принимает `audio` или `video`.
- В упражнении **Audio / Video** каждый запрос на вложение можно закрыть одним поддерживаемым аудио или видео. Поле `kind` в запросе подсказывает исходный замысел, но не запрещает замену; фактический тип вложения сохраняется для плеера. Запросы изображений и проверка типа вложений, уже упакованных в JSON, не меняются.
- **Переносимость.** Загруженные файлы лежат отдельно в хранилищах `classroom-images` и `classroom-media`. Доступ к ним зависит от прав, а подписанные ссылки временны. Локальное превью может хранить файлы в браузере по ID. JSON содержит метаданные и ссылки. Переносимый JSON не должен содержать пути Storage, подписанные URL, ID владельцев или учеников. Используйте `mediaRequests` и, только для имеющихся файлов, `exchangeFiles` с Base64. Экспорт создаёт запросы и переносимые маркеры автоматически; импорт загружает файлы в текущий аккаунт. При отсутствии файла запрос сохраняется.

Сверено с [моделью Plan](../classroom-app/src/planning/model.ts), [сохранением Plan](../classroom-app/src/planning/api.ts), [созданием блоков](../classroom-app/src/builder/commands.ts), [режимами упражнений](../classroom-app/src/builder/choiceData.ts) и [компонентами конструктора](../classroom-app/src/builder/).


## Форматирование Exchange v1

### Markdown при импорте

При отсутствии соответствующей записи в editorFormatting импорт преобразует поддерживаемый Markdown в обычный текст и безопасный HTML. Для content, instructions, teacherNote:

| Синтаксис | Результат |
| --- | --- |
| `**word**` | Жирный |
| `*word*` | Курсив |
| `__word__` | Подчёркивание |
| `~~word~~` | Зачёркивание |
| `==word==` | Маркер |
| `\|\|word\|\|` | Спойлер (включая несколько строк) |
| `***word***` | Жирный курсив |
| `# / ## / ###` | Заголовки H1 / H2 / H3 |
| `- item; 1. item` | Списки, простые вложенные списки. Каждый нумерованный список начинается с номера первого пункта (1–6 цифр). После обычной строки новый список сохраняет свой начальный номер через `<ol start="…">`. В диалогах и сравнениях строка `B: …` сразу после `5. A: …` остаётся в том же пункте с новой строки. Пара `5. A. …` и `B. …` обрабатывается так же с сохранением точек. |
| `> quote` | Цитата |
| `--- (отдельная строка)` | Разделитель |
| `[label](https://example.com)` | Ссылка HTTP(S), без учётных данных |
| Обратные кавычки | Код в строке |
| Закрытый блок из тройных обратных кавычек или тильд | Многострочный код без интерпретации Markdown |
| `- [ ] / - [x]` | Статический чек-лист, не интерактивный ответ |
| Таблица с внешними вертикальными чертами и строкой разделителей | Markdown-таблица; выравнивание через двоеточия |
| Отдельная прямоугольная TSV-таблица | Таблица из строк с табуляциями |

Это ограниченный диалект, не полная реализация CommonMark. Не используйте HTML непосредственно в Markdown-поле: он будет текстом. Не помещайте пропуски, Inline Choice или интерактивные маркеры в код, ссылки и спойлеры. Не рассчитывайте на интерпретацию произвольных вложенных конструкций, незакрытых блоков или неоднозначных таблиц.

### Явное форматирование

Пример поля блока: content = "A reliable supplier"; editorFormatting.content = {"plain":"A reliable supplier","html":"A <strong>reliable</strong> supplier"}. При наличии записи импорт не преобразует Markdown этого поля, даже если plain не совпадает. Рендерер показывает HTML только при точном совпадении plain со значением поля. Не смешивайте два способа для одного поля. После редактирования сохраняются текст и HTML.

Разрешённые теги: B, STRONG, I, EM, U, S, STRIKE, P, DIV, BR, UL, OL, LI, H1, H2, H3, SPAN, A, FONT (преобразуется в SPAN), TABLE, TBODY, THEAD, TR, TD, TH, BLOCKQUOTE, HR, CODE, PRE, SUP, SUB. Стили: color, background-color (hex или rgb/rgba), text-align (left/center/right/justify). Не генерируйте MARK, произвольные размеры шрифта, CSS, JS, iframe, raw img, audio/video или обработчики событий. Используйте span style="background-color:#F3DFAB" вместо MARK. Heading 1–3 и Quote доступны в меню стилей абзаца; вложенные маркированные списки используют круг, контурный круг и квадрат.

| Владелец editorFormatting | Ключ | С чем совпадает plain |
| --- | --- | --- |
| block | content, instructions, teacherNote | Соответствующее поле блока |
| item | prompt | Текст видимой карточки/вопроса/подсказки |
| Matching item | expected | Текст правой карточки |
| Multiple Choice / Inline Choice item | option:0, option:1, … | options[index] (исходный индекс, не позиция после перемешивания) |
| Gap Fill item | bank | Текст слова банка, без пробелов по краям |
| item.sentenceTiles[] | text | parts.join(' ') |
| columns[] | title | title |
| labelZones[] | bank | answer.trim(), для старых drag Image Gap сохраняется первая альтернатива без крайних пробелов |
| block | distractor:0, distractor:1, … | labelDistractors[index].trim() |

Для Multiple Choice, True/False, Matching, Ordering, Columns / Free Columns и подсказок Build a Word поддерживается ограниченная автоматическая нормализация inline Markdown. Для вариантов Inline Choice нужен разрешимый исходный ключ. Используйте простое однострочное выделение без ссылок и спойлеров в карточках. Для sentenceTiles, банка Gap Fill, зон изображения и distractors используйте явное editorFormatting. В Vocabulary List, названиях упражнений и подписях медиа используйте обычный текст. Для Speaking/Writing оформляйте content, а не items.prompt. Не вкладывайте интерактивные элементы, ссылки и спойлеры в кнопки/перемещаемые карточки. Ключи проверки, parts, ID колонок и варианты typed answers — обычный текст; не размечайте их как Markdown.

### Специальные элементы

- Спойлер: `<span data-spoiler="true">Hint</span>`. Не является защитой данных.
- Выноска: `<div data-callout="tip">Tip</div>`; допустимы information, attention, tip, remember, mistake, example.
- Поле свободного ответа: `<span data-answer-field="00000000-0000-4000-8000-000000000001" data-answer-size="short">□</span>`; размеры short, long, multiline. Уникальный UUID на поле в блоке. В plain используется □. Это свободный ответ, не автоматически проверяемый пропуск.
- Таблица: data-table-borders="visible" или "hidden"; data-table-width="15"–"85" (устаревший параметр; 40/60 — пресеты ширины первого столбца); data-column-widths="40,60" (положительные числа, соответствующие числу колонок и в сумме около 100); data-table-outer-width="15"–"100" (необязательная ширина всей таблицы в процентах от доступного контейнера). Если пользователь не задал ширины столбцов, вставленные таблицы получают равномерные колонки. Перетаскивание внутренней границы меняет соседние столбцы, правой внешней — всю таблицу.
- Встроенное изображение: `<span data-mec-image="UUID" data-wrap="left" data-width="40" data-alt="Description"></span>`. wrap = left/right/block, width = 5–100. ID совпадает с mediaRequests[].id (target inline); в plain не добавляйте отдельный символ изображения. Только для известного действительного стикера допустим data-sticker-url GIPHY; не выдумывайте URL.
- В редакторе Add text объединяет старые instructions и content; для новых упражнений помещайте инструкцию или внутренний заголовок жирным Markdown в начало content, оставляя instructions пустой строкой. Для Gap Fill, Type in gaps и Inline Choice инструкция также помещается в начало content без синтаксиса интерактивных пропусков или вариантов. Старые инструкции с буквальными маркерами или интерактивными полями остаются отдельными для сохранения ответов. Старые файлы Exchange v1 совместимы; при редактировании объединённого текста он сохраняется в content. Teacher Notes — только для преподавателя, поддерживают форматирование и локальные спойлеры, но не поля ответа и изображения. Не помещайте приватные заметки в content, instructions или mediaRequests. Серверное исключение приватных полей из ученических RPC зависит от применения миграции 20261204_student_material_private_notes.sql и проверки staging. Сам файл Exchange доступен получателю целиком.
- Gallery: galleryLayout carousel/vertical; ширина каждого изображения через mediaRequests.widthPercent (30–100). Image Labelling/Image Gap: labelImageWidth 30–100, зоны в процентах, shape rectangle/oval; x+w и y+h не больше 100. Если реальной картинки нет, не угадывайте координаты: labelZones=[], labelPendingAnswers с известными подписями.
- Image Gap принимает обычный текст с альтернативами через |. Новое поле сохраняется как зона 1 × 1 % вокруг точки нажатия. Размер зоны не задаёт размер поля или шрифта. Для перетаскивания меток и лишних вариантов используйте Image Labelling. Free Ordering: freeOrdering=true. Время резервных заданий и домашней работы не входит в продолжительность основного урока.

### Проверка перед импортом

Для полного урока сумма blocks.minutes (scope lesson) по каждой основной секции равна stages.minutes; сумма основных секций равна plan.duration. Домашние и резервные упражнения не входят в этот тайминг. При генерации полного урока предпочтительны названия Warm-up / Lead-in, Presentation, Controlled Practice, Freer Practice / Production, Review / Consolidation, Cool-down / Wrap-up, Homework. Секции можно повторять. Не добавляйте новые поля для тайминга.

Сверьте ID и ссылки, количество пропусков и ключей, индексы вариантов, геометрию, теги и размеры пакета. Схема проверяет структуру, приложение — дополнительные ограничения; корректность методики, времени и реальных материалов требует проверки автора. См. [QA-план](profiprofit-exchange-v1.formatting-qa.md).

Ученические API-проекции исключают приватные заметки, резервные копии преобразований и служебные метаданные импорта (`mediaRequests`, `inlineMediaSources`, `exchangeFiles`). Действительные медиафайлы и маркеры в видимом материале сохраняются. Полная информация об источниках остаётся в материалах преподавателя и в его экспорте.

В редакторе вложенность маркированных и нумерованных списков меняется кнопками Increase/Decrease list indent или Tab / Shift+Tab внутри пункта списка. Если переход на другой уровень невозможен, Tab сохраняет обычную навигацию по элементам интерфейса.

After a successful exercise import, the Builder selects the first newly appended block by its generated ID and expands the destination section. Failed saves retain the existing pending batch for retry without generating new IDs. Applies to ordinary and live-source Builder; does not itself append to the current live snapshot.
