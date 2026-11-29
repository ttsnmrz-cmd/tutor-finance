# Inline Choice Bulk Edit

Open **Bulk Edit** in the Inline Choice editor. Paste the complete exercise, including paragraphs and punctuation. Each choice stays on one line, contains at least two options separated by `|`, and has exactly one correct option prefixed with `*`. The correct option can appear in any position. Leading and trailing whitespace around options is ignored.

```text
1. A: I think we should postpone the meeting until Friday.
B: [Same here | *Sounds good | No kidding]. That gives us more time to prepare.

2. A: This project is taking longer than expected.
B: [*No kidding | Of course | Same here]. We've been working on it for three months!
```

Escape literal brackets as `\[` and `\]`. Inside a choice, use `\|` for a literal separator and `\*` for a literal leading star. Use `\\` for a literal backslash. Preview is interactive. Apply updates the exercise as one edit, and Cancel leaves it as it was.

Reopening Bulk Edit restores the text and answer keys. Identical choices retain their identifiers and metadata. Identical duplicates are matched in occurrence order. Changing a choice's ordered options or correct answer creates a new identifier so an earlier answer index cannot point to a different answer. Existing inline styling and embedded elements are retained where the edit can be mapped to the original rich text. Use the manual editor for structural changes such as removing a formatted list item or table row.

For release verification, try creating and re-opening an exercise in Builder, then check Teacher Preview, Live Lesson as both roles, and student Homework and teacher Homework Review. Verify old assignments and restored answers through the existing paths.
