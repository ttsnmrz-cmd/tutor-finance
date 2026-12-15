# Personal vocabulary V1 — grouped view and trainer

Stacked on #575 and #574; #572 and #573 remain independent. This is an isolated candidate, not an activated replacement of the current personal dictionary. Test fixture: `classroom-app/tests/staging/personal-vocabulary-v2.fixture.html`.

- Personal meaning IDs identify practice cards; legacy rows have a synthetic stable word key and no invented definition. A word can occur under multiple lesson sources, but the selected training deck deduplicates by ID. Search and selection work across all meanings. Source metadata remains word-level as in the existing SQL. V2 and grouping readers must agree on revision and projected rows; mismatch is retried once, authorization failure is never bypassed.
- Reuse the existing flashcard trainer with explicit opt-in meaningMode. Four modes: EN→translation, translation→EN, definition→EN, EN→definition. Filter by field availability for each mode. Definition/translation cues distinguish ambiguous forward prompts when available. Reverse modes hide pronunciation before reveal. The two-mode lesson trainer and existing batch/repeat behavior remain unchanged. Practice is local only, no grade or persistence changes.
- Grouped list has per-meaning selection, source grouping, search, chronological/alphabetic sorting, edit callback and new-word callback. Callback routing to the quick editor, actual reference assets, full dictionary bulk input and explicit deletion, real isolated SQL/API integration and mobile/theme acceptance remain open. No real student entry point yet.

Tests: `node --test classroom-app/tests/vocabulary-meaning-practice.test.mjs` and browser fixture; existing trainer regression remains part of CI. No production or database activation.
