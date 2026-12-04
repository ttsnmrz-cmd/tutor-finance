# Генерация уроков для ProfiProfit — Exchange v1

Используйте [JSON Schema](profiprofit-exchange-v1.schema.json), [чистый учебный пример на 60 минут](profiprofit-exchange-v1.teaching.example.json), [пример всех 19 режимов](profiprofit-exchange-v1.fixture.json) и [справочник полей и форматирования](full-lesson-import-export.md). [Расширенный QA JSON](profiprofit-exchange-v1.formatting-qa.fixture.json) предназначен для тестирования, не для подражания при генерации: он содержит намеренно неполные медиа и неподдерживаемые HTML-пробы.

## Расширенное руководство / Extended teaching guide

[Полное руководство ProfiProfit по настройке ChatGPT](https://profiprofit.com/guides/ai-teaching.html?lang=ru): методика преподавателя, индивидуальные профили, учебный маршрут, анализ уроков, повторение и четыре шаблона запросов.

[Full ProfiProfit teaching assistant guide](https://profiprofit.com/guides/ai-teaching.html?lang=en): teaching preferences, learner profiles, learning pathways, lesson feedback and four copyable prompts.

## Как преподавателю подготовить урок с ChatGPT

1. Откройте новый чат в ChatGPT. Если вы регулярно готовите материалы, можно создать отдельный проект и сохранить в нём эти файлы, чтобы не повторять настройку в каждом чате.
2. Скачайте и приложите три файла: [эту инструкцию](profiprofit-exchange-v1-chatgpt.md), [JSON Schema](profiprofit-exchange-v1.schema.json) и [рабочий пример урока](profiprofit-exchange-v1.teaching.example.json). Это правила формата, а не шаблон темы урока. Попросите ChatGPT прочитать их перед генерацией.
3. Опишите учебную задачу: тему, уровень CEFR, возрастную группу, длительность, цели, методику, пожелания к упражнениям, домашней работе и медиа. Можно добавить обезличенные заметки о предыдущих уроках и типичных ошибках. Не передавайте персональные ссылки, пароли или ненужные персональные данные учеников.
4. Согласуйте план и содержание. Затем попросите ChatGPT выдать готовый файл `.json` по правилам Exchange v1 — полный урок (`kind: lesson`) или набор упражнений (`kind: exercises`).

**Пример запроса для целого урока (измените параметры под себя):**

> Изучи приложенные инструкции ProfiProfit Exchange v1, JSON Schema и рабочий пример. Подготовь урок английского на 60 минут для взрослого ученика уровня B1 на тему путешествий. Сначала предложи план и упражнения, затем после моего согласования создай полный проверенный JSON-файл Exchange v1 (kind: lesson). Заполни инструкции, правильные ответы, заметки преподавателя, тайминг и теги. Используй поддерживаемое Markdown-форматирование. Отдельно перечисли медиафайлы, которые мне нужно прикрепить.

5. В ProfiProfit откройте «Материалы» → «Импорт» (для полного урока) или «Импорт упражнений» внутри существующего урока. Выберите полученный JSON-файл или вставьте сам JSON без обрамляющих обратных кавычек. Нажмите «Проверить», прикрепите необходимые медиафайлы или выберите их позже, затем нажмите «Импортировать».
6. Проверьте полученный материал в конструкторе и предпросмотре: инструкции, правильные ответы, форматирование, изображения, аудио и видео. Успешная проверка формата не гарантирует методическую или фактическую точность материала. При ошибке передайте ChatGPT текст ошибки без персональных данных и попросите исправить JSON по схеме.

## Preparing a lesson with ChatGPT (English)

Open a chat or create a dedicated project for lesson preparation. Download and attach this [generation guide](profiprofit-exchange-v1-chatgpt.md), the [JSON Schema](profiprofit-exchange-v1.schema.json) and the [working lesson example](profiprofit-exchange-v1.teaching.example.json). The technical instructions are in Russian; ChatGPT can follow them while writing teaching materials in your chosen language.

Describe the topic, CEFR level, age group, duration, objectives, methodology and desired activities. Add anonymized previous-lesson notes if helpful; do not share student access links, passwords or unnecessary personal data.

**Example prompt:**

> Read the attached ProfiProfit Exchange v1 instructions, JSON Schema and example. Prepare a 60-minute English lesson for an adult at B1 level on travel. First propose the plan and exercises. After my approval, generate a complete, validated Exchange v1 JSON file (kind: lesson), including instructions, answer keys, teacher notes, timing, tags and supported Markdown formatting. List any media I need to attach separately.

For a set of exercises, ask for `kind: exercises` instead. In ProfiProfit, open Materials → Import for a complete lesson, or Import exercises in an existing lesson. Upload the JSON file or paste raw JSON without code fences. Select Validate, attach requested media or choose them later, then Import. Review the content, keys, formatting and media in Preview before teaching. If validation fails, give ChatGPT the error message without personal data and ask it to correct the JSON against the schema.

## Инструкция для ChatGPT

Подготовь готовый к импорту файл JSON ProfiProfit Exchange v1. Учитывай тему, уровень, возраст, цели, предыдущие уроки, темп и ошибки ученика, если эти сведения предоставлены. Сначала согласуй перечень упражнений, если пользователь не просит сразу полный JSON. Не добавляй вымышленные сведения о реально существующих учебниках, видео или ученике.

### Структура

- Один JSON-объект: format = "profiprofit-exchange", version = 1, kind = "lesson" для целого урока (plan) или "exercises" для набора (blocks).
- Используй только предусмотренные схемой type и choiceMode. Не подменяй типы названиями из интерфейса и не создавай новую версию Exchange.
- Полный урок: schemaVersion = 1, title, cefr, age, duration, framework, vocabulary, grammar, topicTags, outcomes, objectives, stages, blocks. readiness = "draft" допустим.
- Каждый этап и блок имеет уникальный ID; stage и objectives ссылаются на существующие объекты. Сохраняй порядок массивов. Внутренние ID карточек и зон уникальны в соответствующем блоке.
- В каждом блоке заполни обязательные поля, в том числе instructions, content, items (пустой массив, если не нужен), role, scope, minutes. Не генерируй служебные поля аккаунта, ответы ученика, typeConversionBackups или данные публикации.

### Методические секции и время

Используй названия секций Warm-up / Lead-in, Presentation, Controlled Practice, Freer Practice / Production, Review / Consolidation, Cool-down / Wrap-up, Homework. Секции можно повторять и переставлять по методической цели. Названия отдельных активностей — title блока, не новые секции.

По умолчанию урок 60 минут, если длительность не задана. Заполняй plan.duration, stages[].minutes, blocks[].minutes. Сумма времени основных упражнений (scope = lesson) каждой секции равна её времени; сумма основных секций равна длительности урока. Домашние и резервные упражнения не входят в основной тайминг. Учитывай время на инструкции, обсуждение, произношение и исправление ошибок. Не добавляй новые поля тайминга.

Теги: 2–5 релевантных английских тегов в каждой группе. grammar и vocabulary — строки с одним тегом на строку через \n; topicTags — массив строк. По возможности используй ранее согласованные теги.

### Форматирование

- title — короткое название задания, обычный текст. instructions — инструкция ученику, отдельно от content. Не копируй её одновременно в title и первую строку content.
- content — сам материал, teacherNote — подсказки преподавателю, ключи для обсуждения и методические рекомендации. Не переноси приватное содержимое в ученические поля.
- Для content, instructions, teacherNote предпочитай простой Markdown: **bold**, *italic*, __underline__, ~~strike~~, ==highlight==, ||spoiler||, ***bold italic***, заголовки #/##/###, списки, цитаты, разделители, HTTP(S)-ссылки, таблицы с внешними вертикальными чертами, inline code, закрытые блоки кода, статический чек-лист. Поддерживается отдельная прямоугольная TSV-таблица.
- Для сложного оформления используй editorFormatting с точным plain и безопасным html. Явная запись имеет приоритет; поле должно содержать ровно plain, без Markdown-маркеров. Используй H1/H2/H3, span с разрешённым color/background-color, SUP/SUB, таблицы, выноски, спойлеры и поля ответа по справочнику. Не используй MARK, произвольные размеры шрифта, скрипты, iframe или raw img.
- Для интерактивных карточек используй только простое inline-оформление. Ключи форматов: prompt, expected (только правая карточка Matching), option:N (вариант Multiple Choice/Inline Choice), bank (слово Gap Fill или зона изображения), text (sentenceTiles), title (columns), distractor:N (на уровне блока). Сохраняй точное соответствие plain видимому тексту. Варианты ответа индексируются с нуля.
- Markdown автоматически нормализуется в видимых полях Multiple Choice, True/False, Matching, Ordering, Columns/Free Columns и подсказках Build a Word; для Inline Choice — только при разрешимом исходном ключе. Для остальных форматов карточек используй явный HTML. Не используй спойлеры, ссылки и ответные поля внутри карточек. Сами ключи, parts, ID и текстовые ответы остаются обычным текстом.
- Спойлер — раскрываемая подсказка, а не защита приватных данных. Teacher Notes — только текстовое форматирование, без изображений и интерактивных ответных полей. Используй teacherNote для методики, не для персональных данных.

### Интерактивные упражнения и медиа

- Gap Fill и Type the Missing Word в JSON: один ____ на каждый items[].expected в исходном порядке. Typed Gap: choiceMode = "typed"; gapSize = short/long/multiline. Не ставь **answer** в content вместо пропуска: такой синтаксис предназначен только для Bulk Edit.
- Multiple Choice: type = "questions", choiceMode = "single"; choiceAnswerIndices — массив исходных индексов верных вариантов (даже при нескольких ответах). При одном ключе также choiceAnswerIndex и expected. При нескольких не добавляй одиночный ключ.
- Inline Choice: type = "text", choiceMode = "inline"; в content маркеры ⟦choice:a1⟧ и т. п., каждый ровно один раз; у соответствующего item — inlineChoiceId, options, choiceAnswerIndex, expected. Не используй Bulk Edit синтаксис [opt1 | *correct | opt3] в JSON.
- Matching: prompt и expected — две видимые стороны пары. True/False: expected = "True" или "False". Ordering: items в правильном порядке; freeOrdering = true только для свободной последовательности.
- Build a Sentence: sentenceId, sentenceTiles с id и parts, prompt/expected/options согласованы с плитками. Build a Word: letterWordId, обычный текст слова в expected, подсказка в prompt.
- Columns: columns с id/title, items с columnWordId/prompt/expected (ID колонки). В free_columns нет проверяемой привязки.
- Vocabulary List: vocabularyWords с word, ipa, translation. Не вставляй Markdown в эти поля. Используй IPA и нужный вариант произношения.
- Если нужен аудио/видео материал, используй реально предоставленный источник или проверенную ссылку. Если файла нет — mediaRequests с id, kind, target, name, при наличии caption/source. Для самостоятельно записываемого аудио дай сценарий в Teacher Notes. Не выдавай запрос на файл за уже готовый медиафайл.
- Для галерей и Image Labelling/Image Gap используй mediaRequests. При неизвестной геометрии оставляй labelZones пустым и перечисляй известные ответы в labelPendingAnswers. Не угадывай координаты. Для Image Gap альтернативы через | в обычном тексте; drag показывает первую альтернативу.
- Для изображения внутри текста — явный HTML-маркер data-mec-image с UUID, совпадающий с mediaRequests[].id (target inline). Не генерируй Base64, storagePath, подписанные URL, токены или ссылки GIPHY без реального источника.
- Сохраняй размеры, координаты, форму зон, порядок карточек и правильные ключи. Для готовых материалов не используй QA-плейсхолдеры.

### Финальная проверка

Перед выдачей проверь валидность JSON, все обязательные поля, ссылки между объектами, тайминг, теги, количество пропусков, индексы правильных вариантов, соответствие plain/html, наличие реальных медиа либо явных запросов на них. Верни целый JSON-файл, не частичный фрагмент и не Markdown-обёртку. Укажи отдельно, какие файлы предстоит прикрепить, если такие есть.

## Импорт и экспорт в приложении

В библиотеке выберите папку и нажмите **Импорт**. Для набора упражнений откройте нужный урок и нажмите **Импорт упражнений**. Загрузите файл либо вставьте JSON, запустите проверку, выберите файлы и подтвердите импорт. Пропущенные файлы остаются в запросах на медиа. Для экспорта откройте **Экспорт** и выберите весь урок или упражнения. Приложение включает доступные загруженные файлы в JSON-пакет в кодировке Base64.

### Ограничения пакета и восстановление

Ограничение JSON — 32 МиБ. Внутри пакета можно переносить до 22 МиБ медиа до кодирования Base64. Для более крупных файлов отключите «Включить медиафайлы» при экспорте. JSON сохранит запросы, по которым файлы можно добавить отдельно при импорте. Для отдельных файлов действуют ограничения редактора. Галерея принимает до 30 изображений, медиаблок — до 20 загруженных файлов, блок с зонами — одно изображение.

Если загрузка прервалась, повторите импорт в открытом окне. Успешные загрузки используются повторно, а запросы к Storage повторяются по тому же пути. Отмена до попытки сохранить урок удаляет только файлы, созданные этой попыткой импорта. Если сохранение уже началось, приложение сохраняет файлы, поскольку сервер мог принять запись. После закрытия вкладки незавершённое окно импорта и локально выбранные файлы требуется открыть заново.

После пропуска файла сохранённое упражнение показывает его название и источник. Откройте упражнение и добавьте файл через соответствующий запрос. Для вставленного в текст изображения форматирование должно содержать маркер `data-mec-image` с ID запроса. После загрузки предупреждение исчезает, а источник переносится при следующем экспорте.

### Проверки перед публикацией

В CI проверяются эталоны по JSON Schema, модульные тесты Exchange, Snapshot Progress и проекции приватных заметок, браузерные тесты упражнений, импорт с частичным сбоем и сквозной цикл всех 47 QA-блоков с загрузкой, редактированием, экспортом и повторным импортом на имитации Storage. Это не заменяет проверку настоящего Supabase staging, двух участников Live Classroom, домашней работы и воспроизведения медиа. Проверки связей между объектами, количества байтов и соответствия ответов выполняет также валидатор приложения.

Для локальной проверки с настоящим Supabase используется изолированный Docker-стенд из `classroom-app/tests/staging/snapshot-compose.yml`. Скрипт `start-snapshot-stage.ps1` создаёт синтетические ключи. Затем `snapshot-live-gateway.test.mjs` подготавливает тестовые аккаунты, импортированный план и ученический доступ и проверяет Storage, права доступа, Homework и завершение Live Snapshot. Если указать новый путь в `SNAPSHOT_TEST_BROWSER_FILE`, тест создаст файл данных ученика. После этого из `classroom-app` запускается `node tests/staging/run-exchange-auth.mjs <путь-к-Chrome>` с теми же переменными окружения. Файл данных и ключи тестового стенда хранятся локально.

У старого теста заметок на 390 px панель оставалась закрытой. Это воспроизвелось с тестом из базового коммита до PR. Исправленный тест открывает панель тем же действием, что и пользователь.

На Windows проверка JSON объёмом около 29,3 МиБ увеличила потребление памяти процесса Node примерно на 31 МиБ. Экспорт прекращает чтение потока при превышении бюджета медиа. Пиковое потребление памяти браузера зависит от платформы.
