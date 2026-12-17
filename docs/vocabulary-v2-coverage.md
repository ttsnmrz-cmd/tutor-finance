# English reference V2 • 17 December 2026

Run `python3 scripts/check-vocabulary-coverage.py /path/to/vocabulary-reference-audit.zip`. The read-only test checks the SHA256 of artifact 16901184699. The sample is fixed independently of hits, with approximate teaching bands. It includes the three daily routine expressions from full-lesson.example.json, project and workplace terms from profiprofit-exchange-v1.teaching.example.json and five user checks. It is a small diagnostic sample, not a population estimate or an official CEFR classification.

Each row has 15 exact keys. A hit means at least one entry. Translation counts include labelled contexts. IPA requires a nonempty value in at least one record. All hits had definitions. Linked means a translation and definition on the same row.

| Band | Hits | RU | PL | UK IPA | Linked RU | Linked PL |
|---|---:|---:|---:|---:|---:|---:|
| A1 |12|12|12|12|0|0|
| A2 |15|15|15|11|0|0|
| B1 |15|15|15|9|1|1|
| B2 |15|15|15|8|0|0|
| C1 |11|11|10|7|0|0|
| Total |68|68|67|47|1|1|

Across all 8,397 headwords, 4,957 have IPA and 168 have multiple distinct transcriptions. Just 46 have at least one linked Russian translation and 51 have a linked Polish one. Do not copy IPA across homographs or use TTS as transcription.

[Compiler at the audit revision](https://github.com/ttsnmrz-cmd/tutor-finance/blob/3120bec935c152ac6744c5f0ac83b0f2e2df34e4/scripts/compile-vocabulary-reference.py#L119-L136) restricts English entries to exact normalized profile headwords and extras. The indexed CEFR-J and Octanove files have no exact matches for reliability or congestion. Reliable is present. The original CSVs are represented by checksums only in the ZIP, so this is evidence for an inclusion filter issue, not proof of what raw Wiktextract contained. No derivation or phrase expansion is performed. POS affects levels, not admission. Form-of, alt-of and missing glosses are filtered. The audited job added issue, take off and pick up only.

For a future approved offline pass, test the existing --extra option with reliability, congestion, allocate, feasible, get up, have breakfast and go to work. Review missing phrase entries separately. Test the original UK-tag filter on retained raw pronunciation data if available. The archive has no rejected sounds. The existing network IPA helper is not a licensed offline dataset. Keep vocabulary lookup offline and review language, variant and provenance before adding data.

[Rights and attribution](vocabulary-sources.md) remain a release gate. A text screen found 15 records with copyright, fair use or URL markers, including two containing external URLs. These are review leads only. The lack of source revision and exception metadata prevents a rights determination from string matching. Keep the original ZIP private. Review the referenced histories, resolve or omit exceptions, retain credits, and review the resulting distribution before publishing.

Suggested acceptance on this fixed list: at least 72/75 exact hits and 68/75 translations per language, 60/75 verified UK IPA, all five user words with both translations, no inferred translation-definition associations, no external lookup, and successful save/reopen from homework and a real classroom session.

## English staging candidate en-v2-01

Use the original audit ZIP privately and the official [Princeton WordNet 3.0 tarball](https://wordnetcode.princeton.edu/3.0/WordNet-3.0.tar.gz). The offline filter verifies both digests before writing a fresh directory. It does not retrieve the Wiktextract dump. Run from repository root with input files outside Git.

```sh
python3 scripts/prepare-vocabulary-english.py "$AUDIT_ZIP" "$WORDNET_TGZ" "$OUT/en-v2-01"
python3 scripts/check-vocabulary-coverage.py "$OUT/en-v2-01"
```

Deploy this directory and docs/vocabulary-sources.html as sources.html under the vocabulary staging prefix only. Never copy the audit archive, extracted raw shards, or the input source files. A new dataset needs a new path and matching lookup path to avoid mixing caches. The Polish study-language sample retains its own path. The original loopback launcher remains pinned to the original audit. Staging uses the V2 opt-in and existing lazy same-origin lookup. The live base includes #578. Build the classroom embed with the flag only on staging, and use current JS assets for the dated staging slots. Production activation and a compatible CRM schema rollout are separate decisions.

The inclusion set now combines the audit headwords, individually sourced additions, lesson extras (repeat --extra for exact WordNet lemmas), and WordNet lemmas with at least 20 semantic tags. WordNet definitions are independent. RU/PL lexical equivalents are not associated with individual senses. General English and British IPA count towards IPA coverage. Missing, ambiguous and multiword pronunciations must not be reconstructed from fragments. Targeted Wiktionary additions are documented in the offline filter. No online pronunciation API.

| Band | Entries | RU | PL | IPA | Independent definitions |
|---|---:|---:|---:|---:|---:|
| A1 |14|14|13|12|13|
| A2 |15|15|15|15|15|
| B1 |15|15|15|15|15|
| B2 |15|15|15|14|15|
| C1 |15|15|14|14|15|
| All |74|74|72|70|73|

This is a monitored set used for corrections, not a held-out sample. The complete candidate contains 8,492 keys in 3,569 shards, 7,579 RU, 7,125 PL, 4,929 IPA and 8,287 with definitions. Missing on the sample are have breakfast, PL for go to work and implication, and IPA for five entries. No inferred matches. See [user credits](vocabulary-sources.html).
