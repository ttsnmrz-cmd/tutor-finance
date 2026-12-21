# ProfiProfit Exchange v1 · генерация JSON

Этой инструкции достаточно для генерации. Сразу выполни задание. Python, архив и дополнительные файлы не требуются. Не проси преподавателя прислать схему, подтвердить перечисленные режимы, установить программы или выполнить команды. Даже без запуска кода самостоятельно проверь результат вручную и выдай полный JSON.

## Выбери формат по запросу

- Одно упражнение, набор, «все 19 вариантов», резерв и домашняя работа → kind="exercises". Для одного упражнения оставь один блок. В корне только format, version, kind и blocks. В каждом блоке objectives=[].
- Обычные упражнения имеют scope="lesson". Для резерва одновременно задай scope="reserve", hiddenFromStudent=true, reserveForLesson=true. Для домашки используй scope="homework" без teacherNote и флагов резерва или скрытия.
- Урок с планом → kind="lesson". В корне только format, version, kind и plan. Если нужна ещё и домашка, создай её отдельным файлом. Не переспрашивай, когда формат следует из запроса.

**Не путай поля.** Для `kind="exercises"` поле `stage` необязательно. Опускай его. Если оно есть, импорт его игнорирует и добавляет все упражнения в секцию, которую выбрал преподаватель. Для `kind="lesson"` у каждого блока обязателен `stage` со значением `id` существующей секции из `plan.stages`. `role` — только `presentation`, `practice`, `assessment`: разминка — `practice`, не `warm_up`. `scope` — только `lesson`, `homework`, `reserve`.

В Matching: `prompt` — левая карточка, `expected` — правая. Внутри пары нет `left`, `right` и `id`; у блока `id` нужен. Без `choiceMode`.

Пример набора: Matching, Free Ordering (freeOrdering — флаг блока, не choiceMode) и Build a Sentence в резерве. Для обычного Build a Sentence используй scope="lesson" без двух флагов резерва.

```json
{"format":"profiprofit-exchange","version":1,"kind":"exercises","blocks":[{"id":"check-in","title":"Quick check-in","type":"matching","instructions":"","content":"**Match each question to its answer.**","items":[{"prompt":"How are you?","expected":"I'm fine, thanks."},{"prompt":"Where are you going?","expected":"To the library."},{"prompt":"When does the lesson start?","expected":"At nine."}],"objectives":[],"role":"practice","scope":"lesson","minutes":3},{"id":"b1","type":"ranking","freeOrdering":true,"title":"My routine","instructions":"","content":"**Put the activities in your own order.**","items":[{"prompt":"Have breakfast"},{"prompt":"Take a shower"}],"objectives":[],"role":"practice","scope":"lesson","minutes":3},{"id":"b2","type":"ranking","choiceMode":"sentence","title":"Build a tag question","instructions":"","content":"**Put the tiles in order.**","items":[{"sentenceId":"s1","prompt":"You agree, don't you?","expected":"You agree, don't you?","options":["You","agree,","don't you?"],"sentenceTiles":[{"id":"t1","parts":["You"]},{"id":"t2","parts":["agree,"]},{"id":"t3","parts":["don't","you?"]}]}],"objectives":[],"role":"practice","scope":"reserve","hiddenFromStudent":true,"reserveForLesson":true,"minutes":3}]}
```

Минимальный пример структуры урока. Для полноценного урока расширь план и замени содержание под запрос.

```json
{"format":"profiprofit-exchange","version":1,"kind":"lesson","plan":{"schemaVersion":1,"title":"Daily life","cefr":"A2","age":"Adults","duration":5,"framework":"PPP","grammar":"Present simple\nTime expressions","vocabulary":"Meals\nDaily routines","topicTags":["Home","Time"],"outcomes":"Describe a routine.","objectives":[{"id":"o1","text":"Describe a morning.","criterion":"Name two activities."}],"stages":[{"id":"s1","name":"Warm-up / Lead-in","minutes":5,"purpose":"Activate vocabulary.","notes":"","homework":false,"reflection":false}],"blocks":[{"id":"b1","stage":"s1","type":"text","title":"My morning","instructions":"","content":"**Describe two things you do before work.**","items":[],"objectives":["o1"],"role":"practice","scope":"lesson","minutes":5}]}}
```

## Правила заполнения

Сохраняй все общие поля блока из примеров. Инструкция ученику идёт в начале content жирным Markdown, instructions всегда пустая строка. Не включай личные данные, Live Notes и приватные материалы. Подбери лексику по уровню и возрасту. Для взрослых задания на английском, если не указано иное.

В уроке по умолчанию 60 минут. Используй подходящие этапы Warm-up / Lead-in, Presentation, Controlled Practice, Freer Practice / Production, Review / Consolidation, Cool-down / Wrap-up. Сумма минут основных блоков этапа равна minutes этапа, сумма этапов равна duration. Резерв в расчёт не входит. grammar и vocabulary содержат по 2–5 разных тегов через \n, topicTags — массив из 2–5 тем. Для аудио или видео без источника используй запрос на прикрепление.

## Проверка перед выдачей

Самостоятельно сверь JSON с примерами и таблицей ниже. Проверь синтаксис JSON, число блоков, ID и ссылки, тайминг, type/choiceMode, маркеры, пропуски и ключи. При ошибке Validate проверь весь файл, не только первое сообщение. Для Build a Sentence заново собери ответ из плиток и сравни с expected. Исправь ошибки. Для всех 19 вариантов создай ровно по одному блоку на строку таблицы.

Верни целый файл .json в UTF-8. Если вложения недоступны, выведи весь JSON одним блоком без комментариев и многоточий. Вне JSON кратко укажи нужные вложения и разметку, если они есть. Не утверждай, что запускал автоматическую проверку, если проверил вручную.

# Закрытый технический справочник — 17 типов / 19 вариантов
Каждая строка — один допустимый вариант. Прочерк означает, что поле choiceMode нужно опустить. Для устной и письменной практики применяй Text / Reading.

| Тип | type | choiceMode | Данные |
|---|---|---|---|
| Text / Reading | text | — | content; items=[] |
| Matching | matching | — | items: `prompt` (левая карточка), `expected` (правая); без `left`, `right` и `id` внутри пары |
| True / False | true_false | — | items: prompt, expected="True" или "False" |
| Multiple Choice | questions | single | items: prompt, options, choiceAnswerIndices; при одном ключе также choiceAnswerIndex и expected |
| Inline Choice | text | inline | content с маркерами, items: inlineChoiceId, prompt, options, choiceAnswerIndex, expected |
| Gap Fill (Text) | gaps | — | content с ____, items: prompt="", expected |
| Type the Missing Word | gaps | typed | то же + gapSize=short/long/multiline |
| Ordering | ranking | — | items: prompt в правильном порядке |
| Free Ordering | ranking | — | freeOrdering=true; items: prompt, без ключа |
| Build a Sentence | ranking | sentence | items: sentenceId, prompt, expected, options, sentenceTiles[] |
| Build a Word | ranking | letters | items: letterWordId, prompt (необязательная по смыслу подсказка, пустая строка допустима), expected |
| Sort into Columns | text | columns | columns [{id,title}], items [{columnWordId,prompt,expected: ID колонки}] |
| Free Sorting | text | free_columns | columns [{id,title}], items [{columnWordId,prompt}], без expected |
| Image / Gallery | text | gallery | items=[], mediaRequests: image/gallery |
| Image Labeling | text | image_labeling | items=[], image/label, labelZones или labelPendingAnswers |
| Image Gap Fill | text | image_gap | то же; imageGapMode="type" |
| Media / YouTube | video | — | items=[], mediaRequests audio/video target media или реальный mediaLinks/externalMedia |
| Vocabulary List | text | vocabulary_list | items=[], vocabularyWords [{word,ipa,translation}] |
| Game | text | game | items=[], game={kind:bingo,pairs,size,mode,goal,listenOnly,lives?} |

## Общие поля
Каждый блок: id, title, type, instructions="", content, items, objectives, role (presentation/practice/assessment), scope (lesson/homework/reserve), minutes. Неприменимые поля опускай. Никаких данных владельца, ученика, прогресса, publication, typeConversionBackups, storagePath, подписанных ссылок, токенов, Base64.
Все ID не пустые, уникальные в соответствующей коллекции. Для exercises опусти stage, objectives=[]. Для lesson обязательны ссылки на существующие секции (stage) и цели (objectives).
Reserve требует трёх полей одновременно; не использовать в Homework.
## Ключи и маркеры
- Inline Choice. Каждому ⟦choice:a1⟧ в content соответствует один item в том же порядке. ID уникальны, только [a-f0-9-]+. expected=prompt=options[choiceAnswerIndex].
- Multiple Choice. Индексы от нуля, минимум два разных варианта. Один ключ — choiceAnswerIndices=[i], choiceAnswerIndex=i, expected=options[i]. Несколько — только choiceAnswerIndices и инструкция выбрать все подходящие.
- Оба вида gaps. Ровно один ____ на каждый ответ в порядке items. prompt="", без options. Банк формируется из ключей.
- Build a Sentence: sentenceTiles — массив из ≥2 объектов {"id":"t1","parts":["get","up"]} в порядке ответа. Не используй массив строк, объект {"parts":...} вместо массива или ключ text. options — по одной строке на плитку (parts через пробел); prompt = expected = весь ответ. Плитки перемешивает платформа. Для Build an answer вопрос только в sentenceHint. В content не раскрывай ответ. Build a Word: expected — одно слово.
- Ordering: не перемешивай исходные элементы, ключом служит их порядок. Free Ordering не оценивается. В обоих вариантах Ordering минимум два элемента. Для сортировки нужны минимум две колонки. Для Columns не вставляй название колонки вместо ID в expected.
- Bingo. В game задай kind="bingo", size=3, mode="words", goal="line", listenOnly=true. pairs — от 9 до 100 пар вида ["coffee",""] с уникальными словами. Для size 4 или 5 нужно минимум size² слов. Допустимы goal="full", mode="pictures" с заполненными вторыми значениями.
## Медиа
- Не выдумывай ссылки и координаты. Пример поля блока — "mediaRequests":[{"id":"m1","kind":"image","target":"gallery","name":"Morning activities"}]. Для обоих заданий с зонами target="label", для audio/video — "media".
- Без картинки задай labelZones=[] и labelPendingAnswers со списком подписей. После прикрепления нужна разметка. При известной геометрии зоны содержат id, answer, x, y, w, h в процентах в пределах изображения.

<!-- generation-contract 63fc55916a9fb84d193b29b3bff657e1d1dd31c87f74e44fbd141ca0b695ee0c -->
