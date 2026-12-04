# Formatting & Exchange QA — 47 cases (not a teaching lesson)

The expanded fixture preserves the original 27 probes supplied by the teacher and appends 20 zero-minute cases. Keep the existing small `profiprofit-exchange-v1.fixture.json` as a separate stable baseline. Use a disposable teacher/student pair on staging, not a real lesson or production account.

## Expected coverage

| Cases | What to verify |
|---|---|
| 01–06 | Independent instructions, Markdown/HTML styles, list nesting, table cells and spoilers, standalone TSV. Case 03 intentionally includes unsupported H1, MARK and arbitrary font size: these are legacy sanitizer probes, not promised authoring syntax. |
| 07–17 | Original interactive modes and answer identities. |
| 18–22 | Vocabulary, gallery, missing media prompts, pending image labels, audio/video requests. These original requests are intentionally not packaged. Attach suitable sample media or choose later. |
| 23–27 | Speaking, spoilers, teacher-only visibility, explicit Teacher Notes, wrap-up and homework. |
| 28–29 | Quotes, separators, literal code, static checklist, typographic indices, alignment and safe highlight. |
| 30–31 | Six callout variants; three free answer sizes; answer inside a table; hidden borders and 40/60 column widths; joined blocks. |
| 32 | Packaged inline images in left, right and block layouts with source metadata. |
| 33–40 | Multiple correct choices and duplicate labels, two inline tokens, styled word bank, all gap sizes, free ordering, column titles, grouped sentence tiles and spelling hint. |
| 41–44 | Packaged vertical gallery with PNG/GIF and width metadata, image labeling with two synthetic shapes, drag and typed image gaps with alternate answers. |
| 45 | YouTube and external HTTPS media-link metadata. The example.com URLs are deliberately non-playable placeholders; not an audio/video playback test. |
| 46–47 | Persisted speaking/discussion mode; homework multiline answer field and private teacher note. |

The PNG depicts a violet rectangle and gold oval at the declared coordinates. The tiny GIF is a file import probe, not an animation playback test. All media is synthetic except the YouTube ID used to exercise the link representation.

## Before release

- Import as a full lesson and selected exercises; inspect each case in Builder and Preview, both themes, then a disposable Live Classroom and Homework.
- For media use the packaged files or the intentional missing-media path. Validate real audio/video playback separately with permitted local files.
- Verify answer state, drag/drop, grading, teacher-only visibility and note privacy. Apply and verify the SQL protection on staging before any production release.
- Export with and without files, reimport; compare formatting, timing, metadata, keys and geometry, allowing remapped IDs. Verify manual editing and saved state, not just JSON parsing.
- Inspect unsupported tags and unsafe markup as sanitizer probes. Do not treat them as generation recommendations.

The fixture is a QA suite, not a clean model for ChatGPT-generated teaching content. The generation reference and updated schema/documentation are separate deliverables.
