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
## Дополнительные параметры медиа
- Inline изображение: совпадающий UUID mediaRequests.id и data-mec-image в HTML. Не используй img, raw HTML в Markdown, GIPHY/временные ссылки без реального источника.
- mediaLinks: id, videoId (реальный YouTube ID 11 символов), caption. externalMedia: id, url (HTTPS без credentials), kind audio/video, caption. Не подделывай воспроизведение или проверку ссылки.
## Оформление
- editorFormatting только для сложных возможностей, явная пара {plain,html}, поле равно plain точно. HTML не должен менять основной текст (форматирование меняет представление). Допустимые ключи: content, teacherNote; item prompt, expected (только Matching), option:N (нулевые исходные индексы), bank (Gap Fill), tile text (parts через пробел), columns title, zone bank, block distractor:N. Не помещай кнопки, спойлеры или ссылки внутрь плиток. Ключи обычный текст.
- Грамматические схемы: span data-grammar-role="question|auxiliary|subject|verb|object|other"; data-grammar-box="true" по необходимости; обычные пробелы между частями. Не придумывай CSS рамки/размеры.
- Свободные ответы: Text / Reading с editorFormatting.content, plain содержит □, HTML — span data-answer-field с уникальным UUID и data-answer-size="short|long|multiline" вокруг □. Форматированный пример в homework.example.json. Для учительских заметок не добавляй поля ответа или изображения.
- Лимиты исходного пакета: JSON 32 МиБ; gallery <=30, media <=20, label <=1 файл. Этот профиль не генерирует вложенный Base64; файлы прикрепляются отдельно.
