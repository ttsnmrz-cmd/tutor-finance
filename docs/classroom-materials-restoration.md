# Classroom Materials restoration — scope and compatibility contract

Source reviewed: `ttsnmrz-cmd/classroom-web` deployed bundle `assets/index-Cf2gzXwX.js`, and current `legacy/js/app.js` / `index.html`.

## Keep unchanged
- Root ProfiProfit app, dashboard, weekly calendar, student details, financial cards, four student tabs, payments, auth, and Supabase data.
- Do not replace root `index.html` with Classroom React app or embed a separate full app iframe.
- Do not copy Classroom's test notes into the student records.

## Existing Classroom implementation
- Materials listing: `learning_materials` (`id,title,folder_id,revision,updated_at,body`) and `learning_folders` (`id,title,parent_id,position`), filtered by `teacher_id`.
- Save: RPC `learning_save_material` with `p_id,p_title,p_body,p_revision,p_folder_id`.
- Publish: RPC `learning_publish_material` with `p_material_id`.
- Folder operations: RPC `learning_folder_action` with `p_action,p_id,p_title,p_parent`.
- The bundle also contains a legacy material-section API (`material_section_action`, `save_builder_material`), which must not be silently substituted for the current learning_* contract.
- Lesson Builder supports exercise types, stages, editing and preview.
- Student preview includes Pointer and Follow Me teacher/student navigation. These require session and real-time coordination, not only UI buttons.

## Architecture and publication

- Root `index.html` and `404.html` load Classroom JS and CSS from `/legacy/classroom-assets/`. The Vite library entry is `classroom-app/src/embed.tsx`. The host mounts the React Materials library in `#tab-materials` with its existing authenticated session. If the bundle fails to load or mount, the host can show the reserve library through `loadNativeMaterials()`.
- [Stage compiled Classroom assets](../.github/workflows/stage-classroom-assets.yml) builds from `classroom-app/`, verifies the embed, and commits the JS, CSS and matching asset versions in both root HTML files. GitHub Pages publishes the resulting `refactor-modules` commit to `profiprofit.com`.
- The historical `publish-unified-site.yml` workflow imported a prebuilt archive and replaced the site tree. Its configuration was retired after the repository-based release path was verified. The rollout steps below document the original restoration.

## Standalone Classroom retirement

- The former local entry `classroom-app/index.html` pointed to the missing `src/main.tsx`. Its disconnected sign-in, teacher shell, iframe panels and supporting styles can be removed as one group. The live Vite entry remains `classroom-app/src/embed.tsx`.
- `classroom.profiprofit.com` is published separately from [`classroom-web`](https://github.com/ttsnmrz-cmd/classroom-web). Its sign-in page still responds. Its compiled bundles include an iframe integration with `profiprofit.com/classroom.html?widget=…`. That URL already returns the ProfiProfit route fallback with HTTP 404. Treat the widget URL and its message protocol as a legacy contract. A redirect to a page inside that iframe would leave the old parent expecting a widget response.
- Keep `legacy/classroom.html`, `legacy/js/classroom-widget.js`, `legacy/js/classroom-lesson-entry.js` and `legacy/css/classroom-widget.css` together during the transition. The HTML still has a public URL and is listed by the payment entry-point test. Verify old links and revise that test's entry-point list when retiring the public page.
- Before retiring the separate site, inventory links issued to teachers and students. Check sign-in return URLs and access-link formats using teacher and student test accounts. Route confirmed links to the equivalent ProfiProfit screen and offer a clear recovery path for links that require reissue. Preserve the old hostname as a transition entry point until those checks pass. Avoid forwarding unverified credentials across hosts. Remove the external app and the ProfiProfit widget files in follow-up changes after the transition is confirmed.
- The active lesson-content iframe, media embeds, and the reserve materials library stay in the ProfiProfit runtime.

## Acceptance criteria
1. Material library and folders open inside current ProfiProfit shell.
2. Existing material body can be opened and edited without schema loss; new materials can be created and saved using correct revision.
3. All exercise types in the source are preserved, not reduced to a generic text editor.
4. Teacher/student preview works with Pointer and Follow Me; verify actual cross-session delivery.
5. Existing students, calendar, finance, and approved UI remain unchanged.
6. Test in browser and confirm publication only after feature verification.

This file is a migration checklist, not a claim that the feature has been restored.


## Verified source integration — 2026-11-22

Source repository: `ttsnmrz-cmd/my-english-classroom`, branch `source/latest-classroom-2026-11-22`, path `source/app/`.

- Vite + React 19 + TypeScript app: `source/app/package.json`.
- Real editor: `src/builder/MaterialBuilder.tsx`, `ExerciseEditor.tsx`, `ExercisePreview.tsx`.
- Library UI: `src/materials/MaterialsLibraryPreview.tsx`; currently imports **mockRepository** (localStorage), not production persistence.
- Existing `src/blocks/MaterialsLibrary.tsx` also uses localStorage for folders/text drafts.
- Main entry `src/main.tsx` checks `teacher_accounts` and `student_access_links` for authorization; this is incompatible with production teacher auth until adapted.
- `src/planning/api.ts` calls `save_teaching_plan`, `publish_teaching_plan`, and `create_planned_live_session` RPCs. These were NOT created by the five-table production SQL migration.
- Classroom migration `source/app/supabase/migrations/006_teaching_lesson_plans.sql` references Classroom-specific `teacher_accounts`, `live_sessions` and other functions. **Do not run it unmodified against ProfiProfit**.

### Safe integration gates

1. Preserve production Dashboard, Students, Calendar, Payments and existing Supabase Auth.
2. Copy the existing React builder source into an isolated build target, rather than copying the public compiled JS.
3. Replace mockRepository with a real production repository using `material_sections`, `teaching_lesson_plans` and `teaching_lesson_versions`, scoped by the existing authenticated user. Never seed sample content into production.
4. Implement and test revision-aware save and publish with matching database functions or equivalent secure repository methods. Enforce teacher ownership and revision conflicts.
5. Mount the built UI only inside the Materials section, reusing the parent session. Do not introduce a second sign-in, replace the main entrypoint, or change the finance tables.
6. Validate build, folder nesting, edit/save/reload, publish/preview, and permissions in a staging deployment before changing production.

This branch is staging only; the Builder is **not** integrated or published by this document.
