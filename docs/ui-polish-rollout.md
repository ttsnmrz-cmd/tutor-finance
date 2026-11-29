# UI polish rollout

Apply `legacy/supabase/migrations/20261129_ui_wallpapers.sql` before publishing the new JavaScript. It expands the existing `student_appearance_wallpaper_check` constraint while preserving every currently valid wallpaper value. Both Student Appearance RPC paths continue to write into the same table. No notebook, lesson, homework, or payment data migration is required.

The existing `default` value continues to mean no wallpaper. `automatic` is used when a device has no preference and resolves to Lavender Ribbons in light mode and Blue Waves — Dark in dark mode. Teacher settings previously saved as `lavender` or `dark` still resolve to their previous assets. Do not rewrite these preferences during rollout.

After the Classroom build publishes, verify the new version of Classroom JS/CSS plus the updated `app.js`, `students.js` and `classroom-redesign.css` query versions. Open both galleries and confirm selection, Esc, and backdrop dismissal. Verify that previous preferences persist on reload. Check the notebook, lesson history, grouped students, and the read-only Homework Review spoiler with synthetic accounts.

For rollback, restore the previous frontend build and keep the widened wallpaper constraint so new choices are retained in storage. The older frontend may temporarily show no background for choices it cannot display. Reinstating the old constraint would require a separately approved data change wherever a new wallpaper value has already been saved.

## Verification

- TypeScript and Vite build. Run notebook queue, student-link and Inline Choice regressions with Node.
- Run `classroom-app/tests/staging/student-notebook-browser.mjs` on the isolated Supabase stage after the notebook gateway test. It covers the student dashboard, live lesson and homework notebook, search, closing during save, conflict, deletion, EN/light wide and RU/dark narrow.
- The browser exercise fixture in `classroom-app/tests/staging/exercise-ui.fixture.tsx` is a Vite entry. Serve it from a page with `#target` and `#result`. It uses the real editor and preview components to exercise table creation/paste, gaps in cells, reopening, saved read-only answers, spoilers without response writes, next exercise, and touch-pointer handlers. It dispatches synthetic touch pointer events and does not represent a physical tablet.
- The wallpaper migration was rehearsed on the isolated Supabase database in a rolled-back transaction with old and new values and an invalid-value check. The new public PNGs returned HTTP 200. The complete cross-device wallpaper save path, physical touch devices, full live sessions, and complete homework submission and review lifecycle require an additional release smoke test.

## Acceptance follow-up

The student appearance browser suite uses the current production RPC definitions on the isolated Supabase database. Run the existing student notebook browser runner with a fourth argument, `appearance`, after applying the wallpaper constraint migration on that database. It uses separate browser profiles for token and UUID entry, checks automatic/explicit backgrounds, backdrop and Escape, and simulates a failed write before reconnect. A successful write clears only the matching pending preference, while an initialize-only request leaves any pending preference available to retry.

### Teacher appearance

Apply the separate `legacy/supabase/migrations/20261129_teacher_appearance.sql` in SQL Editor before publishing the new frontend. The table starts empty. Its RLS permits authenticated clients to select, insert and update only their own account row. Anonymous clients have no table grant. The first authenticated browser seeds an absent row from its legacy preferences, including existing Auth language metadata. It does not overwrite a row already created by another browser. A per-account cache holds edits during outages and submits only changed fields after reconnection.

To roll back, restore the previous frontend. Leave the teacher appearance table and the widened student wallpaper constraint in place so preferences are available for a later rollout. Do not drop the table or remap student preferences as part of an emergency rollback.
