# Конструктор, материалы и обмен

Преподаватель находит урок в библиотеке, открывает черновик, редактирует структуру и упражнения, проверяет предпросмотр, импортирует или экспортирует материал. Из открытого занятия исходник можно редактировать с последующим явным добавлением новых упражнений по [правилам Classroom](classroom.md).
В Builder и Preview преподаватель видит ближайшее занятие за 10 минут до начала. Таймер использует загруженное расписание. По клику календарь сверяет запись и открывает выбор материала с текущим планом. Запуск требует подтверждения.

Перед первым импортом урока или упражнений и перед первой загрузкой файла в материал показывается одна общая [подсказка](../../legacy/js/material-tips.js). Создание пустого урока её не вызывает. «Понятно, продолжить» возвращает преподавателя к исходному действию и сохраняет отметку. Escape и клик снаружи пропускают подсказку до перезагрузки. Повторный просмотр доступен в [профиле](access.md) на вкладке «План и лимиты».

В Text / Reading обычная вставка HTML распознаёт пары `||ответ||` внутри одного абзаца, пункта списка или ячейки. Оформление берётся из HTML, границы спойлеров определяет парсер Exchange. Ссылки, код и готовые спойлеры пропускаются. Ctrl+Shift+V оставляет текст буквальным. Пустые блоки на краях HTML из буфера убираются; внутренние пустые абзацы сохраняются. При вставке готового абзаца в начало существующего текста редактор не склеивает их в одну строку.


## Точки входа и данные

[Перенос изображений](../../classroom-app/src/builder/conversionImages.ts) работает в обе стороны между Gallery, Image Labeling, Image Gap Fill и Spot the difference. Первая картинка становится основной, остальные остаются в Add text. При возврате в галерею сохраняется порядок. В типах без отдельного поля для картинок изображения показываются в тексте. Переносятся и незаполненные запросы на изображения. При возврате к Bingo и Word Puzzle восстанавливаются карточки со своими картинками.

При смене типа сохраняйте исходный Add text с форматированием и Teacher notes. Не переносите в него ответы из пар и колонок. При переходе к пропускам и Inline Choice текст с буквальными маркерами хранится отдельно от интерактивного задания.

[Смена типа упражнения](../../classroom-app/src/builder/typeConversion.ts) между Media и Text / Reading сохраняет текст, форматирование и заметку преподавателя. Требования к файлам прежнего типа снимаются, запросы на встроенные картинки остаются. Загруженные файлы доступны при возврате в Media и не включаются в экспорт Reading.

[Дерево Materials](../../classroom-app/src/materials/LibraryTree.tsx) объединяет недавно изменённые уроки, Lessons, Vocabulary Sets, Fillers, Diagnostics и корзину. Узел LibraryNode используется и для разделов уроков, и для папок диагностики. Навигация хранит выбранный раздел, папку, раскрытые узлы, видимость и ширину в localStorage с ключом преподавателя. Явная ссылка на урок имеет приоритет. Разделитель можно перетаскивать или менять ширину стрелками. На узком экране панель можно открыть над списком.

[Панель раздела](../../classroom-app/src/materials/LibraryTools.tsx) показывает доступные для него действия. В уроках слева от разделителя находятся импорт, создание материала и новая папка. Справа находятся поиск, фильтры и меню действий. Лупа раскрывает поле, повторное нажатие скрывает его с сохранением запроса. Для уроков фильтры, сортировка, вид и сброс собраны в одном меню. Поиск использует проекции и теги без загрузки тел уроков. Перетаскивание в центр папки уроков вызывает существующие moveFolder или moveMaterial с проверкой получателя. Края строки папки меняют порядок, он сохраняется в браузере.

В Diagnostics раскройте папку языка и выберите Tests или Exercises.

На компьютере щелчок по свободному месту сворачивает и раскрывает соответствующую панель. Корзина закреплена внизу дерева, список папок прокручивается отдельно. В свёрнутом дереве доступны иконки разделов. На узком экране кнопка панели открывает дерево над списком. Наведение и фокус с клавиатуры показывают название. Настройка дерева независима от общей панели преподавателя. Общая панель на компьютере использует [sidebar-toggle.js](../../legacy/js/sidebar-toggle.js), сохраняет состояние в профиле.

В разделе «Наборы слов» открывается [список VocabularySets](../../classroom-app/src/builder/VocabularySets.tsx). Путь «Наборы слов › Название» возвращает к списку с прежними фильтрами и запрашивает подтверждение при несохранённых изменениях. Кнопка + и редактирование из меню открывают [общий редактор](../../classroom-app/src/builder/VocabularyFields.tsx). Незавершённый локальный черновик доступен из списка. Массовый ввод принимает слово и перевод через вертикальную черту или табуляцию. Картинка сохраняется при совпадении слова. PNG, JPEG и WebP преобразуются в миниатюру WebP до 128 пикселей по длинной стороне.

Перед клиентом примените [миграцию свойств](../../legacy/supabase/migrations/20261224100000_vocabulary_properties.sql). В таблице vocabulary_sets поле properties хранит аудиторию, несколько уровней A1–C2, языки и темы. Поле updated_at обновляется триггером при сохранении содержимого. Для старых записей сортировка использует created_at. Первые две позиции пары остаются словом и картинкой, третья содержит перевод. Права владельца и корзина сохраняются. Фильтры и сортировка работают по загруженному списку в библиотеке и играх.

[GameFilters](../../classroom-app/src/builder/GameFilters.tsx) задаёт возраст и уровень для библиотеки и игр. [WordSource](../../classroom-app/src/builder/WordSource.tsx) открывает тот же список с фильтром и передаёт выбранные строки игре. Наборы для всех возрастов и наборы без уровня остаются доступны. В редакторе языки, возраст, уровни и темы открываются через «Свойства». Кнопка изображения открывает [окно загрузки из уроков](../../classroom-app/src/builder/GalleryExercise.tsx) для одной картинки PNG, JPEG или WebP до 10 МБ. Можно перетащить файл, вставить из буфера или открыть системный выбор файла. Вставка прямо в строку слова также доступна.

[FillersPanel](../../classroom-app/src/builder/FillersPanel.tsx) использует общий BuilderDropdown. В «Моих наборах» выбор не зависит от фильтров. Кнопка «Использовать» объединяет строки в памяти и исключает точные совпадения. Запись происходит только при сохранении в редакторе. Выбор наборов в Memory, What’s Missing?, Бинго и Crack the Code выполняется через WordSource. Фильтры открываются внутри выбора. Крестик исключает источник из игры. Для Memory нужна картинка или перевод, для What’s Missing? нужна картинка, для Crack the Code подходят слова из 1–24 латинских букв A–Z. При совпадении слов учитывается первая подходящая запись без учёта регистра. Уже начатый раунд использует зафиксированный список. В Bingo преподаватель выбирает параметры и источник до запуска раунда. Каждое произносимое слово занимает одну позицию в розыгрыше. Для режима переводов или картинок нужны соответствующие данные. В Random Question несохранённый текст каждой категории и уровня хранится до закрытия панели игры.

- [embed.tsx](../../classroom-app/src/embed.tsx) монтирует библиотеку. [MaterialsLibraryPreview](../../classroom-app/src/materials/MaterialsLibraryPreview.tsx) отвечает за поиск и выбор, [LessonStudio](../../classroom-app/src/planning/LessonStudio.tsx) за план, [MaterialBuilder](../../classroom-app/src/builder/MaterialBuilder.tsx) и [ExerciseEditor](../../classroom-app/src/builder/ExerciseEditor.tsx) за редактирование. [ExercisePreview](../../classroom-app/src/builder/ExercisePreview.tsx) используется и при показе ученику.
- [productionRepository.ts](../../classroom-app/src/materials/productionRepository.ts) работает с `teaching_lesson_plans`, `teaching_lesson_versions`, `material_sections`, `teacher_material_numbers`. Доступ к авторским материалам ограничивает область преподавателя. Для проверки доступа см. [права клиента](../../legacy/supabase/migrations/20261129_material_client_privileges.sql) и [хранилище Classroom](../../legacy/supabase/migrations/029_classroom_media_storage.sql). Границы API просмотра учеником описаны в [Classroom](classroom.md).
- [ExchangeDialogs](../../classroom-app/src/exchange/ExchangeDialogs.tsx), [model.ts](../../classroom-app/src/exchange/model.ts) и [packageMedia.ts](../../classroom-app/src/exchange/packageMedia.ts) ведут обмен, валидацию и упаковку медиа. Формат и совместимость описаны в [контракте импорта и экспорта](../full-lesson-import-export.md). [student-material-image](../../legacy/supabase/functions/student-material-image) обслуживает ученический доступ к закрытому медиа.

## Эмодзи в панели форматирования

[Кнопка «Эмодзи»](../../classroom-app/src/builder/TextEmojiTool.tsx) рядом со стикерами открывает небольшой встроенный набор. Эмодзи вставляется в позицию курсора или заменяет выделенный текст; браузер поддерживает обычную отмену. В Preview, сохранении и обмене это обычный Unicode-текст, без медиафайлов или изменения формата. Для 24 символов палитры используется собственный небольшой поднабор [Noto Color Emoji](https://github.com/google/fonts/tree/d50d12f162efc7bde4ce60f64b03949c56c9f317/ofl/notocoloremoji) ([OFL](../../legacy/licenses/noto-color-emoji-OFL.txt), COLRv1 и OpenType SVG) из сборки. Палитра, редактор и общий просмотр урока используют тот же шрифт. Остальные символы и браузеры без поддержки цветных таблиц используют системный шрифт. Внешний запрос к Google Fonts не нужен.

## Автозамена при наборе

В текстовых редакторах упражнений [Builder](../../classroom-app/src/builder/MaterialBuilder.tsx) [обработчик ввода](../../classroom-app/src/builder/typingShortcuts.ts) заменяет только что набранные `->` и отдельную пару `--` на `→` и `—` перед пробелом или Enter. Вставка из буфера, загрузка готового текста, ссылки и код пропускаются. Браузер обрабатывает пробел, перенос строки и отмену через Ctrl+Z. Сохранение и Preview используют обычный текст упражнения. [Проверка с клавиатуры](../../classroom-app/tests/typing-shortcuts-browser.py) работает с локальным Builder и тестовым хранилищем.

## Обложка урока

[Редактор и ученический вид](../../classroom-app/src/builder/LessonCover.tsx) используют необязательную [обложку полного урока](../full-lesson-import-export.md#обложка-урока). Слайд 0 не добавляется в этапы и упражнения. На обеих шкалах отдельная кнопка с книгой открывает обложку. Follow me и Bring here передают позицию обложки через канал навигации. В текущей вкладке она восстанавливается после обновления страницы. В сохранённом прогрессе остаётся идентификатор упражнения. При отсутствии поля отображаются название, уровень и продолжительность. После Validate в окне импорта можно раскрыть текстовый предпросмотр. Импорт изображения использует штатный загрузчик только для выбранного файла. Замена урока очищает прежнюю привязку, экспорт исключает закрытый путь. После сохранения черновика обложка доступна в обычном Preview.

## Импорт урока и исправлений

Из библиотеки полный ProfiProfit Exchange v1 с `kind: lesson` открывается в Builder для редактирования и обычного Preview. До первого явного сохранения материал имеет локальный UUID и ревизию 0. [DraftController](../../classroom-app/src/builder/draftController.ts) использует этот UUID и выбранную папку при создании, в том числе при повторе запроса. При выходе без сохранения запись в библиотеке не появляется.

Меню импорта, статуса материала и типа упражнения используют общий [BuilderDropdown](../../classroom-app/src/builder/BuilderDropdown.tsx). Стрелки перемещают фокус, Enter выбирает пункт, Escape закрывает список. В предпросмотре и на занятии у преподавателя есть две панели навигации по упражнениям, над содержимым и под ним. Обе показывают текущий шаг. В длинном упражнении нижняя панель доступна в конце прокручиваемой карточки.

В открытом уроке меню импорта разделяет два действия.

- «Импорт исправленного урока» проверяет полный JSON и заменяет весь текущий черновик, включая несохранённые правки. Отмена в диалоге и ошибка проверки оставляют черновик прежним. Для возврата к сохранённому уроку после импорта выйдите без сохранения. Сохранение проверяет исходную ревизию и обновляет тело материала с тем же ID. Папка, владелец, снимки занятий и назначенные домашние задания сохраняются.
- «Импорт упражнений» принимает `kind: exercises` и добавляет блоки в выбранную секцию. Если полный импорт ещё не сохранён, дополнения также остаются локальными. В редакторе текущего занятия доступно только добавление упражнений.

[Сопоставление медиа](../../classroom-app/src/exchange/lessonMedia.ts) ищет однозначное совпадение в черновике, затем в сохранённом уроке по типу, назначению, идентификатору или названию с источником. Для вложенных файлов проверяется SHA-256 содержимого. Старые вложения без хеша можно использовать по запросу без файла. Неразрешённые запросы можно отложить. Существующие файлы остаются в хранилище.

На шаге «Прикрепить медиа» запрос на аудио можно заполнить файлом, прямой HTTPS-ссылкой на аудио или ссылкой на файл Google Диска, доступный ученикам. Ссылка сохраняется как внешний источник, без загрузки в Storage. Временные подписанные ссылки не принимаются. В карточке аудио/видео Builder показывает кликабельный сохранённый внешний URL (для YouTube — ссылку на ролик по сохранённому ID); длинный адрес занимает одну строку. У загруженных файлов внутренний Storage-адрес не показывается. Preview и Classroom не получают эту строку. Закрытие системного выбора файла не закрывает импорт и не сбрасывает проверенный JSON, секцию или вложения.

Проверки охватывают [черновик](../../classroom-app/tests/imported-lesson-draft.test.mjs), [повторное использование медиа](../../classroom-app/tests/lesson-media-reuse.test.mjs), [диалоги и Builder](../../classroom-app/tests/staging/full-lesson-exchange.fixture.tsx) и [неизменность снимков](../../legacy/supabase/tests/lesson_import_revision.sql).

Общий [обработчик Callout](../../classroom-app/src/builder/calloutSelection.ts) в Text / Reading, Add text, Inline Choice и редакторах пропусков включает в выделение полностью захваченные границы списка. При оформлении заголовка со списком или всего списка пустая строка с маркером за рамкой не создаётся. При выделении полных строк нумерация невыделенных пунктов сохраняется. Существующие намеренно пустые пункты вне выделения, форматирование и маркеры ответов сохраняются. Проверки: [редакторы](../../classroom-app/tests/staging/p1-exercises.fixture.html), [Callout в браузере](../../classroom-app/tests/staging/callout-list-browser.py).

В текстовом редакторе «Убрать форматирование» снимает спойлер только с выделенного текста и убирает пустые метки спойлера из текущего текстового поля, сохраняя переносы. Для одного спойлера на несколько строк можно вставить обычный текст, обрамлённый одной парой `||`, без пробела или переноса сразу после открывающего и перед закрывающим разделителем.


## Правила, сохранение и проверки

См. [справочник типов упражнений](exercise-types.md) для связки идентификаторов, редакторов, рендереров, форматов ответов и проверок.

Основной список использует метаданные и подгружает полное тело по ID. Восстановление черновика ограничено открываемым планом. См. [ленивую загрузку](../material-library-lazy-loading.md), [draftController](../../classroom-app/src/builder/draftController.ts) и [useDraftAutosave](../../classroom-app/src/builder/useDraftAutosave.ts). Авторские материалы и используемый в занятии снимок имеют отдельные версии. При изменении данных упражнений учитывайте старые форматы и стабильность идентификаторов. Для массового редактирования см. [Inline Choice](../inline-choice-bulk-edit.md), для старых сортировок — [совместимость колонок](../column-sorting-compatibility.md).

- Один запрос Audio / Video принимает одно поддерживаемое аудио или видео; при переоткрытии ранее прикреплённая однозначная замена снимает предупреждение без новой загрузки.
- Проверки: [полный обмен](../../classroom-app/tests/full-lesson-exchange.test.mjs), [старые пакеты](../../classroom-app/tests/legacy-lesson-package.test.mjs), [Inline Choice](../../classroom-app/tests/inline-choice-bulk.test.mjs), [история](../../classroom-app/tests/staging/material-history.fixture.html), [обновление медиа](../../classroom-app/tests/staging/media-renew.fixture.html).
- Проверьте повторный импорт после экспорта, закрытые медиа, восстановление после ошибки сохранения и открытие ранее сохранённого материала. Соседи: Classroom и его синхронизация, домашнее задание, выбор материала из календаря. Ограничения переносимости файлов и примеры ошибок перечислены в [документации обмена](../full-lesson-import-export.md).

Staging #502: при копировании упражнения в другую секцию/материал назначение `scope` определяется целевой секцией (Homework или Lesson), копия получает новый ID, `joinPrevious` сбрасывается, исходное упражнение не изменяется. Проверка в браузерной фикстуре. Обновление уже добавленного упражнения в текущем снимке требует отдельного защищённого контракта.

- После успешного импорта упражнений Builder открывает первое добавленное упражнение по его новому ID, раскрывает целевую секцию и синхронизирует навигацию. То же поведение при редактировании исходника из Classroom. При ошибке сохранения сохраняются те же ID для повтора без дублирования; переход происходит только после подтверждения сохранения.

- Lesson timing section headers expose missing-time/budget mismatch alerts using the existing core timing calculation. No change to stored timing or expansion state.

- Copy/Move exercise: use the calendar-style searchable destination tree with material numbers and expanded current-folder ancestors. Selection loads the destination stages through the existing repository; no changes to copy/move save semantics or access.

- Copy/Move exercise supports creating the destination section inline (including a material with no stages). Standard methodology choices/custom name; Homework sets homework scope. New section and transferred exercise are prepared as one destination revision; stable IDs prevent duplicates on retry; cross-material Move still saves the destination before removing the source. Existing-section transfer remains unchanged.

**[#467 · production 2026-12-13](../pp467-release.md)** During a lesson, edits and imported blocks stay in a local snapshot-scoped draft. Cancel discards it. Save and return to lesson commits one revision. Normal Builder autosave and the current Copy/Move picker remain available in their existing contexts.

- #518 Builder Preview: local teacher Builder Preview includes explicit reserve exercises at authored positions (never inferred from title). Each reserve is its own preview step. The Show to student action in Builder Preview only projects timing in memory; no library write, live visibility or homework change. Reopening resets simulated inclusion.

- Owner clarification (#518): Visible, Hidden and Reserve are mutually exclusive authoring states. Hidden stays out of both lesson previews; Reserve alone appears in teacher Preview. New reserve uses explicit `reserveForLesson:true`, `scope:'reserve'`, and `hiddenFromStudent:true` so older readers still exclude it. No migration of older hidden blocks, including historical hidden scope-reserve blocks. Homework has only Visible/Hidden; transfer into homework clears reserve marker but keeps hidden protection. Existing unmarked scope-reserve blocks retain legacy visibility until explicitly reclassified.

## Library panels — drag without visible grips (draft)

Material and folder numbers are no longer rendered in the library list or card view. The permanent material number still drives the existing numeric sorting and is not changed in storage. The whole panel (except its action menu and other independent controls) is the drag surface: mouse/pen movement of 8 px starts reorder; a 350 ms touch hold enables drag, whereas movement before the hold leaves native scrolling intact. Releasing without a valid same-type target cancels; drop uses the existing per-folder manual order, and the click after drag is suppressed. Search and metadata-filter results cannot be reordered. Alt+Up/Down on the material/folder open button reorders within the same type; Enter/Space still opens it. No repository, schema, material ID, or cross-folder move semantics change. [Browser regression](../../classroom-app/tests/staging/material-order.fixture.html) covers order, click suppression, touch hold/swipe, keyboard reorder, filters and card layout. Real mobile acceptance remains required.


Dragging lessons by the row works in the Lessons list, card view and Recents. A folder centre (list or tree) moves the original material or folder using the existing repository; list/card edges preserve sibling ordering. A drop on the shared Trash button uses the existing soft-delete/Undo path; non-empty folders retain the existing confirmation. Escape cancels the gesture. Search/filter reordering stays disabled. [Regression fixture](../../classroom-app/tests/staging/material-drag-destinations.fixture.html).

### Compact mobile Materials browsing (draft)

In a library workspace up to 550 CSS px, keep the application brand header, library/folder title, new lesson, import and a secondary-tools disclosure. The original new folder action, tabs, folder breadcrumbs/actions, search, filters, list/card toggle and sort remain available when expanded; an active search/filter marker stays visible while collapsed. Escape closes the disclosure; navigating folders or tabs resets it. Other library sections retain their original navigation. Narrow lesson-list rows retain the type icon, title, CEFR and saved tags, plus the existing per-item actions menu; dates, readiness badges and folder counts are hidden visually. Search paths remain visible to distinguish results. Wide layout and card-view metadata are unchanged; no storage or query changes. The existing material-order browser fixture checks compact and wide layouts.

## Builder structure: scrolling during authoring

In the two-column Builder, Material Structure remains visible beside a long exercise and scrolls independently. Selecting an exercise already visible in the list does not reposition the list; an offscreen selection still scrolls into view. The editor keeps its existing navigation behavior. The narrow, stacked layout and student preview are unchanged.

## Builder structure — whole-panel reorder (draft)

Exercise and section rows no longer show separate drag grips; exercise sequence numbers and section counts stay visible. The same gesture binder used by the library handles mouse/pen movement (8px) and touch long press (350ms); ordinary taps and swipes remain selection and native scrolling. Chevron, warning and action menu controls are excluded from drag initiation. Existing section/exercise insertion targets, cross-section moves, homework/reserve transfer semantics and autosave are retained via the existing `onDrop` callback. Alt+Up/Down on the row's selection button reorders within the current section (exercises) or the section list. Escape, invalid drops and cancelled gestures do not modify the plan. [Browser regression](../../classroom-app/tests/staging/material-structure-drag.fixture.html) covers whole-row reorder, menu/collapse, touch and keyboard. Staging and real device acceptance pending.

Section Overview's existing exercise cards also support whole-card drag and Alt+Up/Down within the selected section. Reorder uses the existing moveExercise command without opening an exercise or changing the selected section. Suggested exercise types remain add buttons. The browser fixture checks the overview drag, keyboard reorder and ordinary selection.

## Личные правила для ИИ в аккаунте преподавателя

Настройки → «Мои правила для ИИ» сохраняет текст в отдельной записи `teacher_ai_rules` с доступом только владельцу. При первом обращении из настроек или при экспорте сохранённый в этом браузере текст переносится, если записи ещё нет. Существующая запись не перезаписывается старой копией; сохранённое пустое поле отключает дополнение на всех устройствах. Чтение по действию, без таймера и Realtime. «Скачать инструкцию» и «Скопировать текст» используют одни и те же актуальные правила; «Скопировать ссылку» по-прежнему даёт публичную инструкцию без персонального текста. Диагностический экспорт и формат Exchange не меняются.

### Корзина Materials (#587)

[Общее окно](../../classroom-app/src/materials/MaterialTrash.tsx) открывается из дерева даже при пустой корзине. Начальное отображение не требует material_trash_expiry. Строка показывает срок автоудаления, а меню «…» содержит окончательное удаление с подтверждением. После удаления вверху по центру окна браузера появляется плавающая плашка с действием «Отменить». Она не затемняет страницу, не блокирует взаимодействие и не сдвигает список. Закрывается по таймеру, Escape или нажатию за её пределами. Отмена и восстановление из корзины показывают в том же месте «Материал восстановлен» без кнопки. Корзина закрывается после восстановления последнего материала. Если в ней остались строки, уведомление показывается на три секунды после закрытия корзины. [Клиент](../../classroom-app/src/materials/trash.ts) вызывает `material_trash` с действием `list`, `move`, `restore` или `purge`. Список запрашивается при открытии и содержит только метаданные. Изменения обновляют открытые списки и выбор материалов через BroadcastChannel без опроса. Удалять можно свои уроки, словарные наборы, сохранённые банки вопросов Fillers и [диагностики](diagnostics.md). Встроенные игры и локальные карточки PuzzleEditor остаются как раньше.

[Миграция](../../legacy/supabase/migrations/20261222234000_material_trash.sql) устанавливается до клиента. Старые клиенты теряют право физического удаления. RLS скрывает строки с `deleted_at`. Номер и исходная папка сохраняются, при удалении папки действуют FK и нумерация корня. До восстановления или очистки сохраняется место банка Fillers (игра, категория, уровень) и квота урока. Для отмены и окончательного удаления клиент передаёт точную метку удаления. При конфликте PT409 нужно обновить список.

[Расширение корзины](../../legacy/supabase/migrations/20261224090000_unified_material_trash.sql) устанавливается после diagnostic_catalog и до обновления клиента. В material_trash добавлен необязательный p_payload. Для folder сервер помечает исходную папку, её активные подпапки и уроки одним trash_folder_id в транзакции. В списке одна строка. Восстановление возвращает эту группу без ранее удалённых элементов. Если родитель отдельно восстановленного объекта недоступен, объект попадает в корень. RLS скрывает папки группы и триггер защищает от помещения активного материала в скрытую папку. Для exercise и diagnostic_folder передаются язык, название и ключи каталога. Группы принадлежат преподавателю, закрыты от прямого доступа и проверяются через RPC. При непустой папке клиент запрашивает подтверждение. [Проверка на синтетических данных](../../classroom-app/tests/unified-material-trash-sql.test.mjs).

Срок восстановления заканчивается через 168 часов по серверным часам. Задание pg_cron `materials-trash-daily` ежедневно в 03:17 по часовому поясу cron блокирует до 100 строк каждого типа с SKIP LOCKED. Уроки с версиями, занятиями, снимками или домашними заданиями и тесты с назначениями остаются скрытыми с `purged_at`. Остальные строки удаляются. После очистки или истечения срока скрытые записи папок и ключи каталога остаются в БД для сохранения связей и предотвращения повторного появления. Файлы Storage не удаляются. Новые назначения и публикации проверяются сервером. [SQL-проверка](../../legacy/supabase/tests/material_trash.sql) использует только синтетические записи и откат.

### Редактирование заголовков

В Builder [InlineTitle](../../classroom-app/src/builder/InlineTitle.tsx) редактирует название урока и упражнения на месте. Enter или уход из поля оставляет правку в черновике. Escape восстанавливает значение на момент фокуса, сохраняя другие несохранённые изменения. Запись урока по-прежнему выполняет общая кнопка сохранения. В Preview заголовок статичен. На любой ширине под названием остаётся строка навигации и параметров урока. Переход по ссылке папки сохраняется. Клики по фону и тексту не скрывают инструменты, прежняя настройка сворачивания игнорируется.

The Materials tree and content share the shell surface, blur, border and corner radius. Nested lessons show a path from Lessons to the current folder. Ancestors use the existing folder navigation and leave a collapsed tree collapsed.

### Games in Builder
The exercise picker and Add exercise dialog group Bingo, Word Puzzle and Spot the difference under Games. The submenu only changes the editor choice. Switching between cards in a puzzle keeps the current exercise. The existing Bingo config and saved blocks remain valid.

Spot the difference uses one composite A/B picture. The editor keeps existing zones and distractors while hiding authoring controls for graded labels. The numbered bank appended to labelDistractors supplies 100 placement slots for the existing Classroom protocol. Switching back to Image Labelling removes those slots. No zones are required in this game. The [Exchange example](../ai-kit/spot-differences.example.json) uses text with image_labeling, spotDifferences=true and one label image request. Import restores the 100 placement slots once.

Word Puzzle stores an ordered `puzzle.cards` snapshot. PuzzleEditor copies a Fillers deck or edits individual cards. The editor shows a live card preview and supports missing letters and rebus clues. SVG input uses the gallery validator and stores a WebP thumbnail. See [the Lesson Exchange example](../ai-kit/word-puzzle.example.json) for the item keys, masks and rebus clues.

## Примеры для нового преподавателя

[Первое приглашение](access.md) создаёт обычные личные материалы без назначений. В уроках появляется черновик Demo · Saturday Plans: Rain or Shine? (A2), в словарях — Demo · Everyday English, в диагностике — Demo · English Grammar Check — A2–B1. Ключи диагностики помечены как созданные ИИ и требуют проверки преподавателем. В игре Would You Rather выберите General English → A2. Банк задаётся игрой, категорией и уровнем, отдельного поля названия у него нет. После удаления банка игра использует встроенные вопросы.

Данные хранятся в миграции `20261226000300_teacher_starter_pack.sql`. Проверка импорта и форматов — `classroom-app/tests/starter-pack.test.mjs`. Обновления примеров не должны перезаписывать или восстанавливать материалы преподавателей.

### Письменное задание в стартовом уроке

После миграции `20261227000100_starter_writing_answer.sql` новые приглашения получают полную инструкцию в видимом тексте пятого задания и одно многострочное поле ответа. В шаблоне `editorFormatting.content.plain` должен совпадать с `content`. Штатное поле сохраняет ответ в снимке урока. Для проверки откройте проведённое занятие в календаре ученика и сравните текст и переносы строк в режиме просмотра. Ранее выданные уроки и снимки не обновляются.


### PP150 — Lesson Cover UI review

In the ordinary Builder, Lesson Cover is the fixed first row of Material Structure, outside the sortable exercise/section list, and opens the existing cover editor. Its old Settings entry is hidden only in the ordinary Builder. Builder Preview displays slide 0 using the existing previous/next arrows, without an extra cover button or exercise number. The live Classroom, homework, plan schema, timing, exercise grouping and existing lesson cover storage are unchanged. The shared cover presentation shows the lesson title, optional introductory question, optional image and goals, without the CEFR or duration label; those metadata remain available elsewhere and unchanged in storage. Owner approved the visual design on 27 December 2026; release verification is recorded separately.

Редактор обложки урока: на широком экране поля слева и живой предпросмотр справа в широком диалоге (до 1120 px), включая встроенный legacy-shell; при ширине окна до 820 px — последовательно. Подсказки типов упражнений с картинкой доступны при наведении, не увеличивая высоту строк. Изображение можно выбрать файлом или вставить из буфера обмена; отмена системного выбора файла не закрывает редактор. Описание необязательно в UI: пустое описание не сохраняется. Exchange v1 принимает изображение с обязательными id и name и необязательным alt; старые обложки совместимы. Показ слайда 0 и старт занятия не меняются.

### Первые шаги преподавателя

В основном кабинете [teacher-onboarding.js](../../legacy/js/teacher-onboarding.js) показывает приветствие после успешной загрузки пустой главной страницы (нет учеников, групп, занятий и платежей). Повторный запуск и инструкция по импорту доступны через FAQ. Для приветствия и импорта урока хранятся разные отметки в localStorage с ID преподавателя, при недоступности хранилища — в памяти страницы. Выход закрывает окно и отменяет ожидающий переход.

[MaterialsLibraryPreview](../../classroom-app/src/materials/MaterialsLibraryPreview.tsx) принимает одноразовый переход после загрузки библиотеки. Вкладки, создание черновика и импорт используют штатные действия. Первый импорт урока из списка открывает краткую инструкцию. Продолжение открывает форму с выбранной папкой, без автоматического импорта. Импорт отдельных упражнений не меняется. Файл инструкции загружается по нажатию с учётом правил преподавателя. Иллюстрации и текстовые примеры не создают записей. Новых RPC, подписок, миграций и периодических запросов нет. Проверки — [teacher-onboarding.test.cjs](../../tests/teacher-onboarding.test.cjs).

### Optional cover styling

With a loaded image the phrases sit below the introduction, otherwise they use the right column. The image width control persists 20–45 percent in lessonCover.image.width (default 33). The waiting slide requires 20261229_pp150_cover_width.sql after the design migration.

The fixed Lesson Cover row opens the existing editor. Select title text to underline its first occurrence, add up to three short speech bubbles and choose one of twenty symbols, automatic styling or no icon per goal. Clearing a goal drops its associated symbol. The student slide has no editing controls. Existing images, timing and slide navigation are unchanged. The portable fields are documented in [lesson exchange](../full-lesson-import-export.md). The live student projection requires [the incremental PP150 migration](../../legacy/supabase/drafts/20261229_pp150_cover_design.sql) after the original PP150 migration. Until applied, the old projection omits these optional additions.

The editor scales the shared slide to the available preview area using the teacher notes width. Short screens use compact spacing and a two-by-two arrangement for four goals at intermediate widths. Text fields grow with their content. Longer lessons retain scrolling when necessary.

### Free Board

Номер внутри карточки соответствует порядку в редакторе. Сначала идут непустые текстовые карточки, затем изображения без фона. Перемешивание и перемещение сохраняют номера. Проверка порядка по-прежнему учитывает расположение на доске. Если порядок в редакторе задаёт ответ, номера служат подсказкой.
