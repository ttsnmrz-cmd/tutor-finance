# Vocabulary V1 — data audit (no AI)

Tracking: https://trello.com/c/gRIodd66. This is the first implementation milestone, not a feature release. Existing dictionary, token RPCs, RLS, revisions and source grouping remain unchanged.

## Sources and license
- English Wiktionary raw Wiktextract JSONL: https://kaikki.org/dictionary/rawdata.html. On 15 December 2026 the source page reported 24.8 GB expanded / 2.9 GB compressed, all languages; the English-only postprocessed index was approximately 3.2 GB. Do not copy the full dump into the repository, browser or Supabase.
- Wiktionary contributors: https://en.wiktionary.org/wiki/Wiktionary:Copyrights ; CC BY-SA 4.0 or GFDL, subject to exceptions. Extracted by Wiktextract, Tatu Ylonen. Before redistribution review third-party material, attribution, source links and share-alike requirements. No external quotations/audio/examples copied by this compiler.
- CEFR-J Vocabulary Profile 1.5 (Yukio Tono, TUFS) and Octanove Vocabulary Profile C1/C2 1.0: https://github.com/openlanguageprofiles/olp-en-cefrj. CEFR-J allows commercial use with citation; Octanove CC BY-SA 4.0. Levels refer to headword/part of speech, not individual meanings.
- Raw schema: https://github.com/tatuylonen/wiktextract#format-of-the-extracted-word-entries.

## Candidate generation
Run Python 3 (standard library only). Download the gz and two CSV files locally, then:
```sh
python3 scripts/compile-vocabulary-reference.py --source source.jsonl.gz --profile cefr.csv --profile advanced.csv --extra 'take off' --extra issue --out vocabulary-candidate
python3 -m unittest discover -s tests -p test_vocabulary_reference.py
```
The input is streamed; only exact headwords from the two profiles and explicit extra expressions are held in memory. Output must be a new directory. No network calls from the compiler, no AI, no writes to the app or database. Data shards are keyed by the first three hex digits of SHA-256 of NFC/casefolded normalized word. Manifest measures actual byte sizes, headword/POS coverage by level, RU and PL translation coverage, explicitly British IPA coverage and ambiguous/unlinked translations. Non-headword forms, alternative spellings separated by slash in the profiles, and arbitrary free phrases are not yet indexed. Empty and ambiguous results are not guessed.

Translations explicitly nested under a sense are accepted. Root translations are linked only if the sense label exactly matches a unique gloss or if the entry has exactly one sense and the label is empty. All other RU/PL links are counted and preserved as separate translation suggestions in format 2: `translation_context` with the source's free-text English heading, or `translation_only` when no heading exists. Neither is assigned a full dictionary definition (`definition` remains empty). The UI must label context as source context, never present it as a matched definition. The learner may edit/add the definition. See the [Wiktextract data format](https://github.com/tatuylonen/wiktextract#translations): sense labels may not match glosses exactly. Exact-definition, context-inclusive and any-translation coverage are measured separately. Different etymologies/definitions have separate source IDs; these are snapshot-derived and must not serve as durable personal-card IDs across source updates. UK IPA is taken only from explicitly tagged pronunciation records. No fallback to US or fabricated IPA. Examples are not extracted pending license/quality review; student-authored examples remain a planned field.

## Actual format-1 audit (15 December)
Run [49580503787](https://github.com/ttsnmrz-cmd/tutor-finance/actions/runs/49580503787), head `fcefa9d`: 8,390 words, 74,197 definitions, 16,146,785 JSON bytes, 42,956 largest shard, 5,280,770-byte ZIP. Exact gloss alignment was insufficient: only 44 RU and 45 PL headword/POS matches summed across levels; 71,372 translations unlinked. Those counts can overlap across levels. Format 2 therefore retains explicitly labelled translation contexts separately rather than guessing a definition. Re-audit on the revised candidate; do not claim new coverage until it completes. [Artifact](https://github.com/ttsnmrz-cmd/tutor-finance/actions/runs/49580503787/artifacts/16901350865) expires 22 December.

## Next milestones (not implemented)
1. Run actual full dump audit, inspect coverage and representative polysemes, expressions and inflections; decide storage/egress from measured output. The manual workflow can create an expiring audit artifact once its definition is available on the default branch. The current connector cannot launch workflow_dispatch; a narrowly scoped same-repository PR run may be opted in once using the [full audit] title marker. Remove that marker after the run is queued to avoid repeated downloads. The runner has a 30-minute cap and compressed source is capped at 4 GB.
2. Design versioned personal sense schema and backwards-compatible RPC/migration. Existing save and grouping code deduplicates by word and sends only word/IPA/translation; do not smuggle definitions into translation or risk silent data loss. Preserve existing cards, source attribution and revision guards.
3. Implement editable word/IPA/translation/definition/POS/example, multi-select translation rows, own variant always available, 500–700ms debounce, stale response protection, Enter saves only current ready draft. No student text sent to third-party services. Trainer and grouped views then extend by sense.
4. Isolated SQL and real browser staging, localization RU/EN/PL, both themes, mobile, data migration and rollback checks. Owner acceptance and production smoke before release.

No production data, infrastructure or UI changes in this milestone.
