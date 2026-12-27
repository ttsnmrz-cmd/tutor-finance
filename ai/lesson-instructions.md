# ProfiProfit Exchange v1 · генерация JSON

Не проси архив, схему или запуск команд.

## Формат

- Упражнения, резерв и домашка → format, version, kind="exercises", blocks. Один блок на задание, objectives=[].
- Обычное задание: scope="lesson". Домашка: scope="homework", без teacherNote и флагов скрытия.
- Резерв оставь на месте вне Homework: `scope="reserve"`, `hiddenFromStudent=true`, `reserveForLesson=true`. Скрыт до открытия.
- Урок → format, version, kind="lesson", plan. Домашку выдай отдельно.
- В уроке необязателен plan.lessonCover (слайд 0). Минимум одно поле для ученика — intro до 300 знаков, goals (1–4 строки до 120), image для разрешённого файла (уникальный id до 64 [A-Za-z0-9_-], name до 160 без пути, alt необязателен, до 160; не повторяй название урока). Без разметки, ключей, заметок и минут.

В exercises опусти stage, в lesson block.stage = id из plan.stages. role: presentation, practice (включая разминку), assessment.

Пример упражнений

```json
{"format":"profiprofit-exchange","version":1,"kind":"exercises","blocks":[{"id":"check-in","title":"Quick check-in","type":"matching","instructions":"","content":"**Match each question to its answer.**","items":[{"prompt":"How are you?","expected":"I'm fine, thanks."},{"prompt":"When does it start?","expected":"At nine."}],"objectives":[],"role":"practice","scope":"lesson","minutes":3},{"id":"b1","type":"ranking","freeOrdering":true,"title":"My routine","instructions":"","content":"**Put the activities in your own order.**","items":[{"prompt":"Have breakfast"},{"prompt":"Take a shower"}],"objectives":[],"role":"practice","scope":"lesson","minutes":3},{"id":"b2","type":"ranking","choiceMode":"sentence","title":"Build a tag question","instructions":"","content":"**Put the tiles in order.**","items":[{"sentenceId":"s1","prompt":"You agree, don't you?","expected":"You agree, don't you?","options":["You","agree,","don't you?"],"sentenceTiles":[{"id":"t1","parts":["You"]},{"id":"t2","parts":["agree,"]},{"id":"t3","parts":["don't","you?"]}]}],"objectives":[],"role":"practice","scope":"reserve","hiddenFromStudent":true,"reserveForLesson":true,"minutes":3}]}
```

Пример урока

```json
{"format":"profiprofit-exchange","version":1,"kind":"lesson","plan":{"schemaVersion":1,"lessonCover":{"intro":"Share your morning routine."},"title":"Daily life","cefr":"A2","age":"Adults","duration":5,"framework":"PPP","grammar":"Present simple\nTime expressions","vocabulary":"Meals\nDaily routines","topicTags":["Home","Time"],"outcomes":"Describe a routine.","objectives":[{"id":"o1","text":"Describe a morning.","criterion":"Name two activities."}],"stages":[{"id":"s1","name":"Warm-up / Lead-in","minutes":5,"purpose":"Activate vocabulary.","notes":"","homework":false,"reflection":false}],"blocks":[{"id":"b1","stage":"s1","type":"text","title":"My morning","instructions":"","content":"**Describe two things you do before work.**\n||I wash my face.\nThen I eat breakfast.||","items":[],"objectives":["o1"],"role":"practice","scope":"lesson","minutes":5}]}}
```

## Правила заполнения

Без личных данных, Live Notes и приватных материалов. Учитывай возраст и уровень. Взрослым по умолчанию английский.
- instructions="". Начни content с жирной инструкции и одного переноса: `**Read.**\nText`. Не дублируй задания и ключи из items.
- Спойлер `||Example answer||`. Один на весь Transcript: `||Sam: Ready?\nKim: Yes.||` в content. `||` вплотную к тексту, без HTML и блока кода. Один клик открывает все строки. Не дублируй скрытые ответы из Hint.
- RU→EN с пропусками: русская подсказка, один `\n`, английская строка с `____`. Между парами `\n\n`; без `1.`, `2.` и списков. Ключи в items по порядку.

Сохрани этапы, порядок и минуты. Не добавляй разминку, не объединяй этапы. По умолчанию 60 минут. Этапы: Warm-up / Lead-in, Presentation, Controlled Practice, Freer Practice / Production, Review / Consolidation, Cool-down / Wrap-up. Сумма минут lesson = minutes этапа, сумма этапов = duration. Резерв не входит. grammar/vocabulary: 2–5 уникальных тегов через \n, topicTags: массив из 2–5 тем. Для медиа без источника используй запрос на прикрепление.

## Проверка перед выдачей

1. По возможности проверь JSON парсером. При ошибке проверь кавычки и скобки. Не выдумывай результаты проверок.
2. Сверь ID, ссылки, минуты, типы, маркеры, ключи и плитки. Для 20 вариантов дай по блоку на тип. Исправляй только ошибочные поля.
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

<!-- generation-contract c930157565914980be6e6684542c6bebf475d96c7aaf99a1cfb055d3691d6e2e -->
