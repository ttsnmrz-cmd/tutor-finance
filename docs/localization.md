# ProfiProfit Internationalization — Phase 1 pilot

Issue #333. This is an incremental migration, not full multilingual support.

## Source and build contract
- `localization/locales.json` describes planned locales and the English fallback. Polish is explicitly unreleased. Runtime language selection and storage remain RU/EN for now.
- `localization/{en,ru,pl}.json` are the source of truth for migrated **system UI** messages. Use stable semantic keys, not display text. A key must exist and have a nonempty value in every pilot catalog.
- Run `node scripts/generate-localization.cjs` after editing catalogs. The generator updates the marked region in the existing legacy i18n script and the generated React TypeScript catalog. Do not hand-edit generated output.
- Run `node scripts/generate-localization.cjs --check` and `node --test tests/shared-localization.test.cjs`. CI checks parity and generated output.
- Build-time embedding uses existing scripts and bundles, no new HTTP requests or external service. No database or business changes in this pilot.
- Pilot: Legacy Dashboard/Students/Materials navigation controls and React Materials root/breadcrumb/dialog labels. React uses `t('navigation.materials')`; legacy resolves the stable ID only in the matching navigation control, using known labels during the transition. Existing text-based dictionaries remain unchanged elsewhere, except for the guide migration below.

## Migration inventory / next phases
| Surface | Known source | Remaining work |
| --- | --- | --- |
| Legacy navigation/settings/guide | legacy/js/i18n.js, root/legacy HTML | migrate text substitution and special maps to IDs, dynamic text and attributes |
| React Classroom and materials | classroom-app/src/i18n.ts, i18n/translations.ts, component ternaries | migrate ui() and hardcoded bilingual strings, dynamic and accessibility copy |
| Preferences | legacy/js/app.js, 20261129_teacher_appearance.sql, student appearance RPCs | audit actual constraints and secure RPCs; expand supported language without disturbing RU/EN or access controls |
| Date, number, currency and counts | legacy/js/app.js and React dateLocale/count helpers | shared locale formatters, parameters and plural rules (Polish one/few/many/other) |
| Landing, admin, student cabinet, homework, lesson, errors, notifications | HTML, Legacy/React renderers, backend notification templates | inventory each producer, translate and review Polish; keep authored text and canonical data unchanged |

The inventory is preliminary, not a complete count of strings. Keep the current RU/EN defaults and switching behavior until a dedicated selector and persistence PR. Add Polish only after full coverage, actual staging review, and explicit release approval. A complete third-language release requires independent teacher/student language, refresh and login persistence, both themes, responsive layouts, no lost answers/notes, and existing security checks. Currency and time zone remain independent. Do not auto-translate material titles, lesson contents, tags, answers, notes or names. Do not add a per-string network call.

Future phases should introduce interpolation and plural-aware messages with automated placeholder and missing-key checks; do not treat the pilot as their implementation.

## Phase 1b — Teacher Guide
All four existing guide routes carry explicit `data-guide-message` keys on visible text spans and `data-guide-aria` for the close label. Translations are read from the same catalogs as navigation; the former guide-specific phrase map is removed. Canonical Russian text remains in HTML as the pre-JavaScript fallback. Existing English/Russian approved copy, inline formatting, links, section order and charge notice placement are preserved. Polish copy is draft and not selectable; terminology must be checked against the future Polish UI. The example retains BYN to preserve existing guide content; market-specific examples can be addressed separately. Automated coverage checks every guide node and locale roundtrips; actual browser review remains required.

## Phase 1c — Settings and Profile
50 shared message IDs cover teacher Settings and the existing profile menu labels, including time zone names, lesson timer, Telegram system copy and common connection status. The exact-match adapter is scoped to those UI containers and retains the old exact-label fallback for unmigrated copy. No form values, storage, handlers, currency conversion or Telegram behavior changes. This is a transitional adapter, not complete migration to explicit markup IDs; further dynamic messages and student preferences need a separate inventory. Polish copy is draft and remains disabled. The branch incorporates current Markdown changes and the staged Classroom bundle reference without modifying Markdown source.

## Phase 1d — Dashboard and Calendar pilot
36 additional IDs cover metric labels, greetings, low-balance labels, calendar heading/actions, summary-dialog labels and five stored lesson status display labels. Dynamic renderers call the shared translation accessor with the existing RU/EN fallback for compatibility; static headings use explicit scoped message IDs. Status codes, lesson arithmetic, time-zone calculations, dates, recurrence, feedback permissions and user-authored names/comments remain unchanged. Remaining dates/numbers/plurals, legacy low-balance count sentence, lesson creation/edit form, student calendar and other dynamic copy are separate work. Polish remains disabled and requires terminology review.

## Phase 1e — Students & Payments pilot
43 student-interface IDs and 21 payment feedback IDs. Explicit scoped student label keys and direct calls cover the list, core detail tabs, metrics, history filters, attendance labels and payment save/recovery warnings. Existing paymentText fallback remains for compatibility; no changes to payment validation, locks, operation IDs, RPC calls, canonical statuses, balance arithmetic, group operations, or user content. The rest of student/group forms, homework, notes, portal and dynamic copy is not fully migrated. Polish translations are draft, not publicly selectable.

## Phase 1f — Materials & Lesson Builder pilot
51 new keys for system controls and messages in MaterialsLibraryPreview, FolderDialog and MaterialBuilder, plus four reused keys. These use explicit typed React t() IDs. Existing RU/EN copy is retained where available; previously untranslated labels (Leave lesson, Change material, Connected to ProfiProfit, CEFR level, Ready, Custom section, Enter section name) get Russian system translations. Polish is a draft and disabled. Authored titles, exercise data, saved default section/copy naming behavior, Markdown parser, answer checking, save/publish and recovery behavior remain untouched. Dynamic label factories, settings panels, filters, exercise editors and remaining classroom components require a later migration. Tests check call-site coverage and unchanged authored defaults; visual QA remains pending.

## Phase 1g — Live Classroom pilot
62 shared keys for existing LiveWorkspace and PreviewWorkspaceTools system labels: navigation, timer, editing ownership, note recovery, notes and pronunciation controls, accessible tool labels, and formatting. Stable typed t() calls replace selected literal ui() calls; reused keys retain their source wording. Previously untranslated toolbar labels gain draft Russian translations. User-authored notes, lesson titles, answers, pronunciation entries, persisted state codes, data flows, realtime navigation, pointer behavior, session creation, timer and save/recovery logic are unchanged. Locale switching remains RU/EN only. Dynamic status messages, additional classroom components, error handling text, student portal and language selector remain separate work. Preserves Markdown #340. Automated and visual QA required before release.

## Phase 1h — Student workspace pilot
84 new shared IDs for notebook, personal vocabulary, homework and selected cabinet quick actions, with exact bilingual copy and draft Polish. Explicit typed React IDs and scoped legacy lookups with existing RU/EN fallback. Existing dynamic formatting labels, remaining cabinet sections, teacher homework and vocabulary practice components are not fully migrated. No changes to notebook queues, vocabulary parsing/merging, payment logic, homework status codes, RPCs, student content, submission, recovery or storage. Polish remains disabled, native language review and browser QA pending.

## Phase 1i — Exercise controls pilot
87 new shared keys, plus reused IDs, in ExerciseEditor, MultipleChoiceExercise, TrueFalseExercise, MatchingExercise, ColumnsExercise, ImageLabelingExercise and InlineChoiceExercise. System labels, authoring guidance, accessible control names, confirmation messages and displayed grading labels use explicit typed t() calls. Existing RU/EN dictionary text is retained where available; five previously untranslated system phrases gain Russian translations. No changes to exercise data, answer keys, grading conditions, choice IDs, Markdown, HTML sanitization, parsing, drag/drop, persistence or user-authored text. Dynamic text, other exercise types and remaining controls are deferred. Polish remains disabled, native language and visual QA pending.

## Phase 1j — Remaining builder controls and bulk messages
67 additional shared keys for Ordering, TypedGap, ExerciseTypeSelect, MaterialSettings, MaterialStructure, SectionOverview, TypedGapBulkEditor and InlineChoiceBulkDialog. Explicit system messages only; existing source wording is retained where available. New Russian translations for previously untranslated system labels. Markdown syntax, parsing, formatting, recovery, authored text and teaching examples are not modified. Polish remains disabled. Remaining dynamic labels, rich-text toolbar, media and game components, cabinet/forms, public/Telegram copy and locale selection require follow-up. Administration and System Health remain RU/EN for now; plan English fallback under a future Polish locale rather than translating internal admin copy.

### Exercise type label correction
All system exercise type names (including legacy variants) share explicit localized display labels in the guided picker, type selector, overview, material structure, timing and preview navigation. Internal exercise codes, recommendation ordering, authored titles and English teaching examples remain unchanged. RU and draft PL display names are defined in the common catalog.

## Phase 1k — Media, formatting and game control pilot
76 additional shared keys for RichTextField, MediaExercise, GalleryExercise, FillersPanel, LettersExercise, SentenceExercise and ExerciseResetButton. Only literal system UI calls migrated; dynamic formatting labels, game-specific settings and other messages remain follow-up work. Existing teaching prompts, word pools, media captions, answer keys, Markdown, file limits, sync and storage logic untouched. Previously untranslated labels gain Russian translations. Polish disabled; native language review and browser QA pending.
