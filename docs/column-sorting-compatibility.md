# Unified Sort into Columns

The teacher sees one Sort into Columns type, with a Free sorting checkbox. Ordering uses the same compact checkbox toolbar. Existing free sorting exercises automatically open with the checkbox enabled; opening an exercise does not write to storage. Toggling the checkbox preserves the exercise, columns, items, IDs and existing answer keys. Words lacking a valid key are shown explicitly for assignment when grading is enabled. Free mode never grades placements or shows answer hints.

Persisted blocks continue to use `type: "text", choiceMode: "columns"` or `choiceMode: "free_columns"`. This deliberately preserves compatibility with existing server-side homework grading, live answers and immutable lesson snapshots. No bulk SQL rewrite, migration or answer-key rewrite is needed. The future exchange format may expose a single type plus a free-mode flag; the importer/exporter must translate the flag to/from these persisted modes rather than assume a new database discriminator.

CI regression: the existing p1 exercise browser fixture tests the legacy editor mapping, toggles, retained IDs and keys, unassigned words, free-mode bulk input and no free-mode grading/hints. Verify desktop/narrow viewport, both themes, and saved free sorting in a real lesson before publishing.
