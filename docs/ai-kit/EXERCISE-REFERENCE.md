# Закрытый технический справочник — 17 типов / 19 вариантов
Во всех строках «—» означает отсутствие поля choiceMode (не null и не пустая строка). Для каждого режима есть отдельный рабочий блок в exercise-types.example.json. Не создавай questions без single, writing, discussion, speaking, roleplay, quiz, pronunciation или произвольные типы. Для свободной устной и письменной практики используй text без choiceMode.

| Тип | type | choiceMode | Данные |
|---|---|---|---|
| Text / Reading | text | — | content; items=[] |
| Matching | matching | — | items: prompt, expected |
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
| Game / Bingo | text | game | items=[], game={kind:bingo,pairs,size,mode,goal,listenOnly,lives?} |

## Общие поля
Каждый блок: id, stage, title, type, instructions="", content, items, objectives, role (presentation/practice/assessment), scope (lesson/homework/reserve), minutes. Неприменимые поля опускай. Никаких данных владельца, ученика, прогресса, publication, typeConversionBackups, storagePath, подписанных ссылок, токенов, Base64.
Все ID не пустые, уникальные в соответствующей коллекции. Для lesson stage и objectives — существующие ссылки. Для exercises — stage="target", objectives=[].
Reserve требует трёх полей одновременно; не использовать в Homework.
## Ключи и маркеры
- Inline Choice: используй простые ID a1, a2, a3… (только строчные a–f, цифры и дефисы). Каждый маркер ⟦choice:a1⟧ ровно один раз, ID items в порядке маркеров и совпадает 1:1, включая HTML при наличии. expected=prompt=options[choiceAnswerIndex]. Никаких синтетических ID с t, x, пробелами или другими буквами. Не используй синтаксис Bulk Edit.
- Multiple Choice: исходные индексы с нуля. Один ответ: choiceAnswerIndices=[i], choiceAnswerIndex=i, expected=options[i]. Несколько: только choiceAnswerIndices и ясная инструкция выбрать все подходящие. Не путай с диагностикой, где можно выбрать один из нескольких допустимых.
- Gap Fill/Typed Gap: один ____ на каждый expected, в том же порядке. prompt="", без options. **answer** — только Bulk Edit, никогда не в Exchange JSON вместо пропуска. Не добавляй отдельный банк, он формируется из ключей.
- Build a Sentence: sentenceTiles в правильном порядке, каждый tile={id,parts:[...]}; текст плитки=parts через пробел. options — тексты плиток в том же порядке, prompt=expected=options через пробел. Не записывай отдельный вопрос в prompt (это канонический ответ, не подсказка). Для Build an answer задай вопрос или подсказку в items[].sentenceHint. Для Build a Sentence опусти sentenceHint. Формат Bulk Edit «ответ | подсказка» в JSON не используется. Не используй готовый ответ в content. Платформа перемешивает плитки. hintIcon — максимум один Unicode emoji на item (также для Build a Word).
- Ordering: не перемешивай исходные элементы, ключом служит их порядок. Free Ordering не оценивается. Для Columns не вставляй название колонки вместо ID в expected.
- Bingo: game.kind="bingo", size=3/4/5, mode="words" или "pictures", goal="line"/"full", listenOnly boolean, lives boolean при необходимости. pairs — массив [word,picture] по два строковых значения, >=size² уникальных слов, <=100 строк. Для words вторая строка ""; pictures — только если предоставлены реальные поддерживаемые источники, иначе words. Не выдумывай новый вид игры.
## Медиа
- mediaRequests: id, kind (image/audio/video), target (gallery/label/inline для image; media для audio/video), name, опционально caption, source с textbook и известными unit/lesson/page/track, widthPercent=30..100 только для gallery.
- Image zones: если реальная картинка неизвестна, labelZones=[], labelPendingAnswers с известными подписями. Не угадывай координаты. После загрузки разметь зоны. Если геометрия известна: id, answer, x,y,w,h в процентах, w/h>0, x+w и y+h <=100; shape rectangle/oval. Image Gap альтернативы через |. Для перетаскивания используй Image Labeling. Для Image Gap Fill задавай imageGapMode="type".
- Inline изображение: совпадающий UUID mediaRequests.id и data-mec-image в HTML. Не используй img, raw HTML в Markdown, GIPHY/временные ссылки без реального источника.
- mediaLinks: id, videoId (реальный YouTube ID 11 символов), caption. externalMedia: id, url (HTTPS без credentials), kind audio/video, caption. Не подделывай воспроизведение или проверку ссылки.
## Оформление
- editorFormatting только для сложных возможностей, явная пара {plain,html}, поле равно plain точно. HTML не должен менять основной текст (форматирование меняет представление). Допустимые ключи: content, teacherNote; item prompt, expected (только Matching), option:N (нулевые исходные индексы), bank (Gap Fill), tile text (parts через пробел), columns title, zone bank, block distractor:N. Не помещай кнопки, спойлеры или ссылки внутрь плиток. Ключи обычный текст.
- Грамматические схемы: span data-grammar-role="question|auxiliary|subject|verb|object|other"; data-grammar-box="true" по необходимости; обычные пробелы между частями. Не придумывай CSS рамки/размеры.
- Свободные ответы: Text / Reading с editorFormatting.content, plain содержит □, HTML — span data-answer-field с уникальным UUID и data-answer-size="short|long|multiline" вокруг □. Форматированный пример в homework.example.json. Для учительских заметок не добавляй поля ответа или изображения.
- Лимиты исходного пакета: JSON 32 МиБ; gallery <=30, media <=20, label <=1 файл. Этот профиль не генерирует вложенный Base64; файлы прикрепляются отдельно.
