# ProfiProfit Exchange v1 · генерация JSON

Выполни запрос сразу, без архива, схемы и команд от преподавателя.

## Выбери формат по запросу

- Упражнения (включая одно, все 20, резерв или домашку) → format, version, kind="exercises", blocks. Одно задание = один блок. В каждом objectives=[].
- Обычное задание: scope="lesson". Домашка: scope="homework", без teacherNote и флагов скрытия.
- Резерв на случай свободного времени оставь на месте вне Homework. Это флаги каждого такого блока: `scope="reserve"`, `hiddenFromStudent=true`, `reserveForLesson=true`. До открытия преподавателем ученик его не видит.
- Урок → format, version, kind="lesson", plan. Домашку выдай отдельно.

Для exercises опусти stage (секцию выбирает преподаватель). В lesson каждый block.stage = id секции plan.stages. role: presentation, practice (включая разминку) или assessment. scope: lesson, homework или reserve.

Matching, Free Ordering и резервный Build a Sentence

```json
{"format":"profiprofit-exchange","version":1,"kind":"exercises","blocks":[{"id":"check-in","title":"Quick check-in","type":"matching","instructions":"","content":"**Match each question to its answer.**","items":[{"prompt":"How are you?","expected":"I'm fine, thanks."},{"prompt":"When does it start?","expected":"At nine."}],"objectives":[],"role":"practice","scope":"lesson","minutes":3},{"id":"b1","type":"ranking","freeOrdering":true,"title":"My routine","instructions":"","content":"**Put the activities in your own order.**","items":[{"prompt":"Have breakfast"},{"prompt":"Take a shower"}],"objectives":[],"role":"practice","scope":"lesson","minutes":3},{"id":"b2","type":"ranking","choiceMode":"sentence","title":"Build a tag question","instructions":"","content":"**Put the tiles in order.**","items":[{"sentenceId":"s1","prompt":"You agree, don't you?","expected":"You agree, don't you?","options":["You","agree,","don't you?"],"sentenceTiles":[{"id":"t1","parts":["You"]},{"id":"t2","parts":["agree,"]},{"id":"t3","parts":["don't","you?"]}]}],"objectives":[],"role":"practice","scope":"reserve","hiddenFromStudent":true,"reserveForLesson":true,"minutes":3}]}
```

Пример структуры урока:

```json
{"format":"profiprofit-exchange","version":1,"kind":"lesson","plan":{"schemaVersion":1,"title":"Daily life","cefr":"A2","age":"Adults","duration":5,"framework":"PPP","grammar":"Present simple\nTime expressions","vocabulary":"Meals\nDaily routines","topicTags":["Home","Time"],"outcomes":"Describe a routine.","objectives":[{"id":"o1","text":"Describe a morning.","criterion":"Name two activities."}],"stages":[{"id":"s1","name":"Warm-up / Lead-in","minutes":5,"purpose":"Activate vocabulary.","notes":"","homework":false,"reflection":false}],"blocks":[{"id":"b1","stage":"s1","type":"text","title":"My morning","instructions":"","content":"**Describe two things you do before work.**\n||I wash my face and eat breakfast.||","items":[],"objectives":["o1"],"role":"practice","scope":"lesson","minutes":5}]}}
```

## Правила заполнения

Сохраняй поля. Без личных данных, Live Notes и приватных материалов. Учитывай уровень и возраст. Для взрослых по умолчанию английский.
- instructions="". В content короткая жирная инструкция. Перед материалом ровно один перенос: `**Read.**\nText`. Без пустой строки. Если материал выводится из items (True/False, сборка), оставь только инструкцию, не повторяй задания и ключи.
- В content спойлер только `||Example answer||`, без HTML. В Preview ответ скрыт до клика. Не показывай скрытый ключ или ответ из Hint в тексте, заголовке или заметках.

Сохрани заданные этапы, порядок и минуты. Не добавляй разминку и не объединяй этапы. По умолчанию 60 минут. Названия этапов Warm-up / Lead-in, Presentation, Controlled Practice, Freer Practice / Production, Review / Consolidation, Cool-down / Wrap-up. Сумма минут блоков lesson = minutes этапа, сумма этапов = duration. Резерв исключи. grammar и vocabulary содержат по 2–5 разных тегов через \n, topicTags — массив из 2–5 тем. Для аудио или видео без источника используй запрос на прикрепление.

## Проверка перед выдачей

1. Проверь синтаксис всего JSON парсером, если доступен. При Invalid JSON проверь кавычки, ] и последнюю }. Не заявляй о неисполненных проверках.
2. Сверь ID, ссылки, минуты, типы, маркеры, ключи и сборку плиток. Для 20 вариантов дай по блоку на строку таблицы. При исправлении меняй только ошибочные поля, проверь весь файл.
3. Верни один полный .json UTF-8 или блок JSON без комментариев и многоточий. При обрыве собери целиком. Если резерв не помещается, выдай его отдельно (kind="exercises") от полного урока. Медиа и разметку укажи вне JSON.

# Закрытый технический справочник — 18 типов / 20 вариантов

«Найди отличия» с картинкой A/B добавляйте через «Игры» в конструкторе. В схему JSON этот режим не входит.
Каждая строка — один допустимый вариант. Прочерк означает, что поле choiceMode нужно опустить. Для устной и письменной практики применяй Text / Reading.

| Тип | type | choiceMode | Данные |
|---|---|---|---|
| Text / Reading | text | — | content; items=[] |
| Matching | matching | — | items: prompt и expected, без left, right и id. Текст → картинка: matchingPictures=true, в editorFormatting.expected — span с data-mec-image и отдельный запрос inline на пару |
| True / False | true_false | — | items: prompt, expected="True" или "False" |
| Multiple Choice | questions | single | items: prompt, options, choiceAnswerIndices; при одном ключе также choiceAnswerIndex и expected |
| Inline Choice | text | inline | content с маркерами, items: inlineChoiceId, prompt, options, choiceAnswerIndex, expected |
| Drag into gaps | gaps | — | content с ____, items: prompt="", expected |
| Type in gaps | gaps | typed | то же; gapSize=short/long/multiline в item |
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
| Word Puzzle | gaps | typed | content="", puzzle.cards и items по порядку |
| Bingo | text | game | items=[], game={kind:bingo,pairs,size,mode,goal,listenOnly,lives?} |

## Общие поля
Каждый блок: id, title, type, instructions="", content, items, objectives, role (presentation/practice/assessment), scope (lesson/homework/reserve), minutes. Неприменимые поля опускай. Никаких данных владельца, ученика, прогресса, publication, typeConversionBackups, storagePath, подписанных ссылок, токенов, Base64.
Все ID не пустые, уникальные в соответствующей коллекции. Для exercises опусти stage, objectives=[]. Для lesson обязательны ссылки на существующие секции (stage) и цели (objectives).
Reserve — флаг блока, не секция: три поля обязательны для каждого резервного упражнения. Не использовать в Homework.
## Ключи и маркеры
- Inline Choice. Каждому ⟦choice:a1⟧ в content соответствует один item в том же порядке. ID уникальны, только [a-f0-9-]+. expected=prompt=options[choiceAnswerIndex].
- Multiple Choice. Индексы от нуля, минимум два разных варианта. Один ключ — choiceAnswerIndices=[i], choiceAnswerIndex=i, expected=options[i]. Несколько — только choiceAnswerIndices и инструкция выбрать все подходящие.
- Gaps: ровно четыре подчёркивания (`____`) на ответ, по порядку items; prompt="", без options. Банк из ключей. Typed внутри слова: замени только заданные буквы без пробелов. `profesor____` + `{"prompt":"","expected":"em","gapSize":"short"}` → `profesorem`. Сверь и ключ, и целое слово после подстановки. gapSize только в item.
- Build a Sentence: sentenceTiles — массив из ≥2 объектов {"id":"t1","parts":["get","up"]} в порядке ответа. Не используй массив строк, объект {"parts":...} вместо массива или ключ text. options — по одной строке на плитку (parts через пробел); prompt = expected = весь ответ. Плитки перемешивает платформа. Для Build an answer вопрос только в sentenceHint. В content не раскрывай ответ. Build a Word: expected — одно слово.
- Ordering: не перемешивай исходные элементы, ключом служит их порядок. Free Ordering не оценивается. В обоих вариантах Ordering минимум два элемента. Для сортировки нужны минимум две колонки. Для Columns не вставляй название колонки вместо ID в expected.
- Word Puzzle. 1–50 карточек {"word":"robot","mask":"r_b_t","image":"🤖","rebus":false,"left":"","right":""}, на каждую item {"prompt":"","expected":"oo"}. Слово до 32 букв a–z. Ребус: rebus=true, left и/или right до 5 букв, expected — всё слово.
- Bingo. В game задай kind="bingo", size=3, mode="words", goal="line", listenOnly=true. pairs — от 9 до 100 пар вида ["coffee",""] с уникальными словами. Для size 4 или 5 нужно минимум size² слов. Допустимы goal="full", mode="pictures" с заполненными вторыми значениями.
## Медиа
- Не выдумывай ссылки и координаты. Пример поля блока — "mediaRequests":[{"id":"m1","kind":"image","target":"gallery","name":"Morning activities"}]. Для обоих заданий с зонами target="label", для audio/video — "media".
- Без картинки задай labelZones=[] и labelPendingAnswers со списком подписей. После прикрепления нужна разметка. При известной геометрии зоны содержат id, answer, x, y, w, h в процентах в пределах изображения.

<!-- generation-contract cb28472a6a13dfb82c5aed12dd3c2185541a73566d05deaeaf8c73b687b0e375 -->
