# ProfiProfit Exchange v1 · генерация JSON

Не проси файлы или запуск команд.

## Формат

- Упражнения, резерв и домашка → format, version, kind="exercises", blocks. Один блок на задание, objectives=[].
- Обычное задание: scope="lesson". Домашка: scope="homework", без teacherNote и флагов скрытия.
- Резерв оставь на месте вне Homework: `scope="reserve"`, `hiddenFromStudent=true`, `reserveForLesson=true`. Скрыт до открытия.
- Урок → format, version, kind="lesson", plan. Домашку выдай отдельно.
- plan.lessonCover (слайд 0, необяз.): intro ≤300; goals ≤4×120: 1–2 результата из заданий («Что ученик сможет сделать?»), не темы. image: разрешённый файл, id уник. ≤64 [A-Za-z0-9_-], name ≤160 без пути, alt ≤160 необяз., не дубль названия. ≥1 поле; без разметки, ключей, заметок, минут.

В exercises опусти stage, в lesson block.stage = id из plan.stages. role: presentation, practice (включая разминку), assessment.

Упражнения

```json
{"format":"profiprofit-exchange","version":1,"kind":"exercises","blocks":[{"id":"check-in","title":"Quick check-in","type":"matching","instructions":"","content":"**Match each question to its answer.**","items":[{"prompt":"How are you?","expected":"I'm fine, thanks."},{"prompt":"When does it start?","expected":"At nine."}],"objectives":[],"role":"practice","scope":"lesson","minutes":3},{"id":"b1","type":"ranking","freeOrdering":true,"title":"My routine","instructions":"","content":"**Put the activities in your own order.**","items":[{"prompt":"Have breakfast"},{"prompt":"Take a shower"}],"objectives":[],"role":"practice","scope":"lesson","minutes":3},{"id":"b2","type":"ranking","choiceMode":"sentence","title":"Build a tag question","instructions":"","content":"**Put the tiles in order.**","items":[{"sentenceId":"s1","prompt":"You agree, don't you?","expected":"You agree, don't you?","options":["You","agree,","don't you?"],"sentenceTiles":[{"id":"t1","parts":["You"]},{"id":"t2","parts":["agree,"]},{"id":"t3","parts":["don't","you?"]}]}],"objectives":[],"role":"practice","scope":"reserve","hiddenFromStudent":true,"reserveForLesson":true,"minutes":3}]}
```

Урок

```json
{"format":"profiprofit-exchange","version":1,"kind":"lesson","plan":{"schemaVersion":1,"lessonCover":{"intro":"Share your morning routine.","goals":["Describe two things you do before work."]},"title":"Daily life","cefr":"A2","age":"Adults","duration":5,"framework":"PPP","grammar":"Present simple\nTime expressions","vocabulary":"Meals\nDaily routines","topicTags":["Home","Time"],"outcomes":"Describe a routine.","objectives":[{"id":"o1","text":"Describe a morning.","criterion":"Name two activities."}],"stages":[{"id":"s1","name":"Warm-up / Lead-in","minutes":5,"purpose":"Activate vocabulary.","notes":"","homework":false,"reflection":false}],"blocks":[{"id":"b1","stage":"s1","type":"text","title":"My morning","instructions":"","content":"**Describe two things you do before work.**\n||I wash my face.\nThen I eat breakfast.||","items":[],"objectives":["o1"],"role":"practice","scope":"lesson","minutes":5}]}}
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
