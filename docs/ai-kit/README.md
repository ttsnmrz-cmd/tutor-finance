# ProfiProfit AI Generation Kit

Исходники подготовлены на основе ProfiProfit-AI-Generation-Kit.zip. В комплекте [начальная инструкция](START-HERE.md), [методика](TEACHING-RULES.md), [справочник](EXERCISE-REFERENCE.md), [схема генерации](exchange-v1.ai.schema.json), [валидатор](validate.py) и семь эталонов.

| Файл | Назначение | --purpose |
|---|---|---|
| [Spot the difference](spot-differences.example.json) | «Найди отличия», единая картинка A/B | exercises |
| [Word Puzzle](word-puzzle.example.json) | Новогодние подарки, шесть карточек и ребус | lesson |
| [lesson](lesson.example.json) | Урок | lesson |
| [exercise-types](exercise-types.example.json) | 22 варианта конструктора | exercises |
| [matching-pictures](matching-pictures.example.json) | Текст → картинка, три пары с запросами изображений | exercises |
| [exercises](exercises.example.json) | Резерв, включая Build an answer | reserve |
| [homework](homework.example.json) | Домашнее задание | homework |

Один блок также передаётся в массиве blocks. Разметка изображений и прикрепление медиа отмечены PENDING. Автоматическая проверка необязательна для внешнего ИИ. Если среда выполнения недоступна, достаточно ручной проверки из AI-INSTRUCTIONS.md. Для дополнительной проверки разработчиком используйте Python 3.11+ с jsonschema 4.18+ и команду `python validate.py --purpose lesson lesson.example.json`.

Из корня репозитория запустите `python scripts/build-ai-kit.py /tmp/ai-kit` с Python и Node 24. Скрипт проверяет обе схемы, валидатор, соответствие меню и реальный parseExchange. Он формирует AI-INSTRUCTIONS.md внутри ZIP и идентичный lesson-instructions.md. Компактный MD включает START-HERE и основную часть справочника. Два встроенных примера проходят валидатор и импортёр при каждой сборке. Подробная методика, полная схема, семь эталонов и Python-валидатор доступны в ZIP. Не редактируйте артефакты вручную. Отчёт проверок генерируется при сборке. Примеры должны содержать только синтетические данные. Внутренние материалы аудита, исходная схема совместимости и документация диагностики не входят в публичный архив.

На staging процесс Refresh staging AI kit ежечасно сверяет SHA ветки feat/ai-kit-staging с pp416/ai/source.txt. Для немедленного обновления доступен workflow_dispatch. Только после успешной сборки оба файла попадают в один коммит Pages. При ошибке исходные файлы исправляются в этой ветке, повторный запуск проверяет их заново.

На production процесс Refresh validated AI instructions запускается при изменении исходников в refactor-modules. Обе загрузки в ai/ обновляются одним коммитом после успешной проверки.
