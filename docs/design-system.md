# ProfiProfit Design System

**Initial visual contract — 5 December 2026.** This document records the approved palette and established UI conventions, not a claim that every legacy component already conforms. Apply across the product, including administration and System Health. New patterns and changes to approved standards require product-owner approval.

## Typography (approved 11 December 2026)

- Use self-hosted **Source Sans 3** as the default UI and learning-content font across teacher and student surfaces, landing page, materials, calendar, Classroom, authoring, homework and administration. Keep the existing logo assets and wordmark typography unchanged. Use the shared `--pp-ui-font` token.
- The variable regular and italic faces supply weights 200–900 and support Latin and Cyrillic. Retain the approved semibold italic (600 + italic) using the native italic face. Preserve monospace for code and fallback for unsupported glyphs, including IPA as needed.
- Keep existing font sizes, reading scale, line heights and control dimensions. Verify real font loading, RU/EN/PL, IPA, both themes, and wrapping at narrow widths before release. The SIL OFL 1.1 license is stored alongside the font.

### Materials library

Use one collapsible tree for section navigation and keep the current folder visible in the content heading when the tree is collapsed. Reuse LibraryTools for section actions. The violet creation button, folder and import icons, search, display options and contextual menu share the heading row where space permits. Wrap controls within the available width on small screens. Keep search collapsed by default and mark active search or filters in violet. Keep lesson tags, dates and status visible. Diagnostic exercises use one compact title line.

LibraryNode owns the background of the entire row. Keep idle rows transparent and use a neutral hover. A selected row retains its pale violet fill and violet folder icon on hover. Use an inset line for insertion and a violet outline for a drop inside a folder. Show title tooltips only for clipped names. Game selectors use BuilderDropdown with matching outline icons. Align settings and help with the 38 px toolbar controls.

Use GameFilters for age, level and content source in that order. GameSelect uses BuilderDropdown for the same keyboard controls and selection mark across games and Vocabulary Sets. Let controls wrap on narrow screens. Keep board size, card count and other game rules below the source. Keep the vocabulary name and properties toggle on one line when space permits.
Keep the rainbow border on the shared import action in Lessons and Diagnostics in both themes, including on hover.

Reuse ImageUpload for vocabulary pictures. The row action opens a compact dialog with paste and drop support. Only its file button opens the system chooser.

The desktop teacher rail and Materials tree share a viewport height. Empty space on each rail toggles it independently, with a focusable transparent button and no arrows. Pin Trash below the scrolling tree. Keep section icons and labels on hover and keyboard focus when collapsed. On narrow screens retain a panel button. Import comes first. Use 36×36 px controls with 20×20 px icons. Separate import and creation from search, filters and more with a thin divider. Keep the utility buttons borderless with a subtle hover background. Highlight active search and filters with the icon color. Reserve solid purple for primary actions. Vocabulary Sets opens on the list. Reuse the same filters and editor in the multi-select game picker. Separate Bingo settings from source selection, show active choices in violet and reserve the solid violet action for starting the round.

## 1. Color and semantic use

| Role | Value | Use |
| --- | --- | --- |
| Brand violet | `#4E2A84` | Existing violet actions, brand identity |
| Mustard action | `#A66B00` | Approved mustard buttons |
| Mustard action text | `#FFFFFF` | White text in both themes |
| Mustard hover | `#8C5900` | Hover on enabled mustard actions |
| Mustard active | `#754A00` | Existing pressed-state pattern |
| Mustard action border | `#8C5900` | Existing shared action pattern; hover border #754A00, active border #643F00 |
| Gold accent | `#D99B26` | Decorative accents and warning/progress indicators where already used; not the mustard action background |
| Light mustard highlight | `#F3DFAB` | Highlighted/selected content, not a primary button |
| Classroom text marker | Light `#DDF4A5`, dark `#3E5428` | Background only. Preserve the existing text color. |
| Charcoal | `#1F242D` | Ordinary dark text on light surfaces |

Use existing semantic theme variables for surfaces, text, borders, hover/active states and focus rings. Do not turn the examples into a new palette for each feature. Retain the established dark and light surfaces and background/wallpaper behavior. Red and green have semantic status meanings; do not mark ordinary metric growth as an error. Verify text contrast, including hover/disabled and both themes; do not rely on color alone.

## 2. Buttons and controls

- Start with the existing equivalent action/component. Preserve its role and visual hierarchy. The existing violet Save and mustard Edit choices patterns are both valid; System Health's daily snapshot action is intentionally mustard.
- Approved mustard buttons use white text (not charcoal), #A66B00 normal, #8C5900 hover and existing pressed/border behavior above. Do not use a lighter yellow hover with white text.
- Secondary buttons use existing neutral/theme-aware control styles. Destructive actions use existing destructive styling and appropriate confirmation; don't repurpose an accent color.
- Builder and its local Preview share the 12px `--pp-ui-radius-control` for text actions, matching the white JSON validation button. Compact icons, menus, answer choices and live Classroom keep their own shapes.
- Match the surrounding control family's height, padding, font, corner radius, icon size and disabled/focus/loading states. Compact toolbar controls can differ in size from full-size dialog actions, but should not invent another palette.
- Reuse shared shadow tokens (including the existing pp-gold-rest-shadow, pp-gold-hover-shadow and pp-gold-active-shadow) and focus tokens. Do not introduce heavy drop shadows or apply one-off global overrides.
- Give Exchange import errors a red-tinted background. Keep the copy action outside the tinted message. In lesson content, the text color control also gives the selected text bold weight in both themes.
- Import validation errors must explain what went wrong and what to do next, preserving the original technical diagnostic. For malformed Exchange JSON, offer a copyable ChatGPT repair request containing the diagnostic only (not the uploaded lesson). For wrong import mode, package limits, private fields, file-read, upload or save errors, give the appropriate local remedy instead of suggesting regeneration. Never copy or transmit the full material automatically.
- Prefer concise button labels; explanations belong in accessible contextual help, tooltips or a disclosure. Important errors and actual status must remain available, not only on hover. Avoid claiming a file was persisted when only its download was requested.

## 3. Layout and interaction

- Use established header, navigation, panels, controls and spacing. Minimize redundant headings and empty containers; no unnecessary scroll when content fits. Header/footer and service messages should not cause unexpected layout shifts.
- Keep related actions on a consistent row when space permits; allow responsive wrapping instead of clipping or horizontal overflow. Reuse existing responsive behavior.
- In builder and preview navigation show only Dashboard, Students and Materials. Keep administrative links and alerts in the main sidebar. Material actions must stay visible above scroll containers and open upwards when space below is insufficient. Use an opaque menu surface, white in light mode. Show copy-link feedback over the library for three seconds without moving the list.
- Menus and popovers close on outside interaction, Escape and action selection as applicable. Preserve focus and keyboard navigation. Provide accessible names for icon-only buttons; hover-only help needs a keyboard/touch alternative where needed.
- All exercise text editors (main passage and Add text) must offer the same full formatting capabilities, including tables, column and table resizing, spoilers and inline media. In rendered lists, the marker aligns with the first line of a wrapped spoiler in both concealed and revealed states; ordinary inline spoilers keep their text baseline. Reuse shared formatting logic; do not make exceptions based on the exercise type. Intentionally plain interactive answer items are not rich text editors. Test both direct and collapsible editors, including tables with inline images.
- Keep teacher/student shared exercise presentation aligned. Do not add a separate student-only visual implementation merely to fix a shared layout issue.
- Support RU/EN and light/dark themes. Test labels with longer Russian text, narrow screens and wallpaper backgrounds. Avoid hard-coded colors that bypass theme variables.

### Tabs over wallpaper and formatting fields

[Interactive UI Kit examples](https://ttsnmrz-cmd.github.io/profiprofit-staging/ui-kit/fields/) cover light and dark surfaces, three wallpapers and RU, EN and PL labels.

- Settings shares the Students workspace surface, shell border and blur on the outer section. Keep the heading, tab rail and nested panels transparent. Do not layer wallpaper filters. Match the computed Students surface with and without wallpaper.
- Use .native-detail-tabs with role=tablist and content-sized buttons. Synchronize .is-active and aria-selected. Share Students metrics, violet selection tokens and the 2 px bottom stroke. Keep the row scrollable and keyboard focus visible.
- Use data-plan-attention on the avatar, mobile menu, Settings item and Plan tab. The absolute dot never changes layout. Critical takes precedence over warning. Keep an accessible description and explain the cause in the panel. Viewing a tab never acknowledges a warning.
- A formatting toolbar and editable body form one field. Keep the label outside. Use `:focus-within` to highlight the rounded outer frame without changing layout. Suppress the inner outline only when an equivalent outer indicator exists. Preserve `:focus-visible` on tools, nested controls, links and selectable media. Notes with toolbar controls in their heading use their common notebook panel.
- Verify with mouse and keyboard. Compare dimensions before and after focus. Tab between tools and text, then leave the field and confirm that the frame clears. Check both themes on light, dark and busy wallpapers.

### Compactness and efficient use of space

**Default: give the working content priority over interface chrome.** A control, short label or small metric must not consume an entire row or a large card merely because space is available. Compactness means eliminating wasted space, not shrinking readable text or usable hit targets.

- Size elements to their content and purpose. Avoid unconditional full-width inputs, oversized summary cards, unnecessary minimum heights, empty wrappers, excessive padding and vertical gaps. Give search and short filter fields sensible preferred and maximum widths; reserve full width for content that genuinely benefits from it.
- Combine related controls into a single compact toolbar when the available container width permits. Put navigation/list selectors on the left and search, filters, sorting and export on the right where appropriate. Place page actions alongside the page title or header information rather than in a separate row below. Align controls and adjacent information consistently; use shared heights, gaps and alignment.
- Keep small informational blocks beside each other where practical. Do not sacrifice space for the calendar, lesson exercises, tables or other primary content to oversized metrics or secondary controls. Avoid repeated labels and redundant headings.
- Prefer content-aware flex/grid sizing with bounded widths and wrapping based on available container space, not fixed desktop coordinates. Wrap coherent groups only when necessary; on narrow screens use additional rows or stacked layout rather than clipping, squeezing or horizontal scrolling.
- Preserve readable text, comfortable pointer/touch targets, accessible labels and focus, visible errors, and long RU/EN labels. Do not conceal essential information to achieve compactness. Keep service messages from moving unrelated content unnecessarily.
- Before accepting a layout, inspect the real available width (including expanded/collapsed sidebar), light/dark themes and both languages. If a row has a single small element or an unnecessarily stretched control, check whether it can share the adjacent row. Test wide and narrow containers and verify that primary content gains space without loss of functionality.

Examples: Administration list tabs and filters share one row when they fit; System Health history actions sit beside Refresh in the heading, while alerts and Fair Use remain below; one compact 24 h / 7 d / 30 d selector in Usage & Quotas controls history comparisons across all metrics, with no duplicate per-card period controls; dashboard summary cards stay compact to leave room for the calendar. These are applications of the same layout rule, not separate design systems.

### Loading states — shared skeleton contract

- Across teacher and student workspaces, keep authenticated header, navigation, and unaffected content visible. A spinning branded loader (coins) is reserved for explicit sign-in, not session restoration. On F5, returning to a saved route, or opening a student cabinet link, show one neutral skeleton shell immediately and keep that exact shell until the requested initial content is ready; never replace it with a second skeleton inside the authenticated shell. Both initial and local skeletons must use a complete light/dark palette even outside the portal root. Never show coins followed by skeletons in one startup. The neutral shell contains no account names, roles, private data or interactive navigation.
- First load: use the shared themed skeleton in the actual content region, approximating the final cards, calendar, list or exercise layout. Never show fake numeric values, empty-state messages or disabled-looking fake controls as real data.
- Refresh: keep valid existing content where safe, show a local busy state, and replace only the requested region. Never discard drafts or block unrelated navigation.
- Use `aria-busy` for mounted regions and an accessible localized loading status; skeleton shapes are decorative and noninteractive. Honor reduced motion; use one subtle pulse and shared theme/surface/radius tokens. Remove the loading state on success, empty results, error or cancellation; show a real retry/error state if needed.
- Reuse the shared primitive (`legacy/js/content-skeleton.js`, shared CSS) or its React equivalent. No additional polling, requests or arbitrary minimum display duration. Add regression tests for first load, refresh and failure. Roll out by component family without replacing working local loaders blindly.

### Overlay behavior — one shared contract

| Component | Open | Close |
| --- | --- | --- |
| Informational tooltip | Pointer hover or keyboard focus; tap/click for touch access | Pointer leaves trigger and tooltip, focus leaves, outside click, Escape, route change |
| Action menu / dropdown | Click/tap or keyboard activation | Outside click, Escape, action selection, focus leaves, route change |
| Interactive popover | Explicit activation; not hover-only | Outside click, Escape, explicit close or completed action as appropriate |
| Modal dialog | Explicit activation | Existing cancel/close semantics, Escape where safe; never lose unsaved work silently |

A hover tooltip must not stay pinned on screen after pointer exit. Allow the pointer to move onto the tooltip without flicker; use noninteractive content, theme-aware surface, readable contrast and existing shadow. No layout shift. Keep it inside the viewport. Only one informational tooltip per local control group should be open at a time. Keyboard focus and touch must still expose information; do not make tooltips the sole location of essential errors. Remove listeners when the owning component is destroyed. Prefer shared primitives rather than separate handlers for every feature; test actual dismissal, not only markup.

## 4. Implementation sources

Inspect these before adding UI styles:

- [Shared design system CSS](../legacy/css/design-system.css) — shared controls, theme tokens, administration and System Health; existing gold shadow tokens and examples of approved mustard action states.
- [Classroom redesign CSS](../legacy/css/classroom-redesign.css) — legacy Classroom and student surfaces; contains older local overrides which are not automatically authoritative.
- [Classroom shared preview styles](../classroom-app/src/builder/preview-shared.css) and [shared layout](../classroom-app/src/builder/preview-layout.css) — reusable exercise presentation.
- [System Health renderer](../legacy/js/system-health.js) — compact history controls from #307; use the approved action palette.

The desired end state is one shared semantic token/component implementation per visual role, reused from legacy and React sources. Some current styles still contain duplicated hex values and inconsistent hover rules. Treat these as technical debt, not alternative standards. Consolidate gradually in scoped PRs with visual regression tests; do not perform a broad CSS rewrite as part of this document.

## 5. UI acceptance checklist

- [ ] Existing equivalent component/pattern inspected; reuse explained.
- [ ] No unapproved palette, radius, shadow or spacing variant.
- [ ] Light and dark themes; RU and EN; desktop and narrow layout.
- [ ] Hover, active, focus, disabled, loading; keyboard and menu dismissal where relevant.
- [ ] No unexpected layout shifts, clipped content or unnecessary scroll.
- [ ] Compact, content-sized controls; no unnecessarily full-width field or single-control row; related actions aligned together when they fit; primary content gets maximum practical space. Verify responsive wrapping and accessible target sizes.
- [ ] Existing teacher/student behavior and access boundaries preserved.
- [ ] Targeted regression and actual visual review reported; unverified cases identified.
- [ ] Cache versions updated where required; latest base and exact commit CI verified before release.

## 6. Changes to the standard

Update this document in the PR whenever an explicitly approved design decision changes it. Add a reusable implementation or a scoped follow-up, and update the applicable regression tests. This is the single written visual contract; rollout documents describe releases, not competing style rules. Historical chat screenshots explain past decisions but do not override the approved current contract.

**Implementation roadmap:** first inventory existing button, tooltip, menu and dialog primitives; identify the approved implementation and migrate consumers by component family with regression tests. Then provide a local interactive style-guide page (buttons, menus, tooltips, forms, cards, alerts and states), shared semantic color token consolidation across legacy/React, and an audit of existing deviations. These are separate improvements, not a reason to block every unrelated PR.


### Markdown as the default formatting standard

Live Notes paste is a plain-text exception. Keep nonempty lines and literal punctuation, discard clipboard styles and blank lines. Manual formatting and stored notes retain their formatting.

Markdown is the default wherever authored rich text is accepted, without a separate enable checkbox, mode switch, or additional toolbar row. Ordinary paste uses the existing shared Markdown parser when the clipboard is plain text; rich clipboard content retains precedence. Ctrl/Cmd+Shift+V is the literal paste path in supported rich-text editors. Bulk Edit recognizes formatting automatically while keeping exercise-specific answer grammars and answer identity (e.g. `**answer**` in gap exercises, `[b]text[/b]` for surrounding bold text, and `[option | *correct | option]` in Inline Choice). Unchanged saved content must not be reinterpreted on open or tab switch; preserve existing rich content during plain edits and require explicit confirmation before an unsupported rich replacement. Reuse shared parsing, sanitation and formatting storage. This is the target for all relevant editors; unsupported contexts require individual compatibility tests before rollout. Exchange v1 remains unchanged.

**Compact exercise items (owner correction, 6 December 2026).** Never render a persistent formatting toolbar or an Aa toggle for individual exercise labels, options, cards or tiles. Markdown formatting is intended for ordinary rich-text areas: Text / Reading, instructions, supplementary text, notes, and the continuous-text Inline Choice editor (the owner did not exclude that type). Image / Gallery was not excluded. The exercise-specific authoring fields in Build a Sentence, Build a Word, Drag into gaps, Image Gap Fill, Image Labeling, Matching, Multiple Choice, Ordering, Sort into Columns, True / False, Type in gaps and Vocabulary List must remain plain, including their Bulk Edit paths. The gap text editor retains gap creation, image tools and the `**answer**` answer syntax, not general Markdown formatting. Do not generate decorative Markdown in the listed fields. Preserve existing explicit rich HTML and answer identities on open and unchanged edits; previews may continue to render previously saved formatting. Exchange v1 compatibility remains unchanged; do not generate marked-up item strings for new imports in plain-only exercise types. This rule supersedes the earlier all-editor rollout target for these contexts.

### Bulk / Manual editing
- Switching to Manual Input must never be blocked. Apply valid edits with existing formatting where possible; if only visual formatting cannot be retained, apply the valid content and answer metadata without a confirmation step, with a prominent non-blocking notice next to the mode controls. If syntax is invalid or embedded images/answer fields would be lost, open the last valid manual version and retain the bulk draft for this editing session. Do not silently discard a draft or require an impossible action. Explicit Cancel discards it.

- Compact icon-only controls must keep the glyph readable: prefer 24px pictograms with a clear stroke in 34–38px buttons. Enlarge the glyph, not the button or spacing, when readability is the issue.

- Authored italic text uses semibold weight (600) in rich editors and teacher/student/homework previews, including callouts. Explicit bold + italic remains bold (700). Keep semantic Markdown/HTML and answer data unchanged; do not apply this rule to interface icons.
- Add section defaults to the selected methodology; Custom shows a short list of common stages. Other methodology sections are opt-in via a collapsed Show all sections control. Custom section and Homework stay available; existing material structure is unchanged.
- Private Teacher note cards use the same dedicated lilac surface in Builder and teacher Preview (including live lessons wherever teacher notes are available). Light: #EEE6F8; dark: #493B59. Ordinary exercise content remains neutral. Preview shows a compact full-width disclosure, closed by default, with the original violet teacher-note SVG icon followed directly by a one-line ellipsized summary, no visible label or chevron (localized accessible label and tooltip retained). Expanded text starts beside the same icon. Clicking anywhere on the card expands/collapses the static sanitized note, preserving bold, underline and semantic lists; never render interactive links, answer controls or shared answer state. Use 16px note text independent of exercise reading scale. Empty notes have no Preview card. Keep stored rich formatting and editing behavior unchanged in Builder. Student visibility and private-data projection must remain unchanged.

### Teacher view of a student

The five tabs share Source Sans 3, a stable header and navigation, and rem-based UI sizes for the heading, section labels, controls and captions. These tokens apply to the card UI only. Keep the S/M/L reading scale inside materials independent.

Keep the list selector, sort settings and add action together. Use the same compact identity and balance header on every detail tab. Keep the lesson count, latest report link and filters in a single toolbar. On narrow screens the report can wrap below the count and filters. Keep history column headings aligned with the rows and account for their height when scrolling to the last lesson.

Use a flexible homework title and aligned columns for the optional stopwatch and interval, assignment date, status column sized to the longest translated label in the current language (even when absent from the list) and separate menu button. Use the same badge geometry and type for lesson and homework statuses (26px minimum height at default scale, 8px radius, semibold caption). Size translucent, borderless badges to their labels and align their left edges. Lesson rows share one amount column so prices of different lengths cannot shift the status. On hover, use the shared control brightness across the entire homework row, keeping the menu and review as separate focus targets. Use a shared minimum row height of 44px including the separator for the student list, Homework, Lessons and Payments. Allow rows to grow for wrapped text. Use 8px vertical padding and retain the desktop homework grid gap of 14px. Give spare width to the semibold title and keep separators subtle. On narrow cards place the title above a single line of date, optional duration, status and menu. Hide unknown durations on narrow cards and use a dash on desktop. Allow just the tab strip to scroll horizontally and keep the selected tab visible.

### Material selection and homework history (approved 11 December 2026)

- Material selection for calendar lessons and assigning homework uses the same searchable, scroll-bounded folder tree, library order and material numbers. The assignment variant exposes only materials with eligible homework sections and preserves separate section identity and exercise selection. Never substitute a device-native flat list for this hierarchy.
- In the student homework list, Show completed is off by default. Only reviewed assignments are hidden; submitted work awaiting review and returned work remain visible. Toggling displays all fetched assignments without another network request or a status/data mutation.



- Staging acceptance 11 December: teacher homework review uses a definite full-width flex chain, including the inline-size-contained preview root; only the exercise body is a scrollport. Explicit 👾 Noun / 👾 Verb column headers use bundled original vectors rather than device emoji; all other existing authored labels and answer IDs are unchanged.
- Staging acceptance 11 December: teacher homework review fills the available viewport between heading and feedback; both navigation bars remain visible and only the exercise scrolls. Show completed checkbox and text form a compact horizontal control. Teacher note authoring uses a compact five-button toolbar (bold, underline, bulleted list, numbered list, IPA), retaining previously stored rich content.

- Form validation: keep primary Save/Submit actions clickable when editable input is incomplete or invalid. On activation, validate before any write, show a specific localized message, identify and focus the first invalid field, preserve entered values, and clear the error when corrected. Explain known length/format limits explicitly; do not invent limits. Reserve disabled actions for actual loading, in-flight operations, permissions or genuinely unavailable prerequisites, with an understandable reason. Do not remove authorization, duplicate-submit or server-side validation guards. Apply to feedback first; migrate other forms incrementally with regression tests.

- Exercise import into a material without sections offers the section name directly in the existing dialog. Existing materials can also choose Add section beside the destination selector. Create the section with the shared builder command in the same plan update as the imported exercises, never before Import; preserve validated JSON and media selections and do not duplicate the section or exercises on save retry. Cancel before Import creates nothing.

- Student card → Payments uses a 1px solid themed input border for Amount and Date, with an outer focus ring that preserves field dimensions. Keep both borders visible with and without the Tailwind reset.
- Student card → Homework → More uses the shared homework dialog, control typography and themed comment field. Preview, exercise editing and close use neutral actions, saves use the violet primary action and Unassign uses the destructive treatment with confirmation. Keep close beside the title and let text actions wrap on narrow screens.
- Teacher homework review: Close, Return for correction and Mark as reviewed share the header (respect existing status permissions). No permanent feedback footer. Return opens a modal with an optional comment and a single contextual send action; cancellation does not write, errors preserve input, duplicate submissions are guarded.

- Homework review: the exercise scrollport must stretch inside symmetric horizontal insets, including the reading-scale selector. Review and return-dialog action buttons share font family, size and weight without changing their action roles. The student list shows a compact decorative success illustration only when all existing assignments are reviewed, not for an empty assignment history.


- Authored exercise lists: reserve an internal 1.8em marker gutter with outside-positioned markers across reading, instructions, typed/inline gaps and teacher notes. Callout icon gutters remain independent; answer field sizing unchanged. Owner accepted marker alignment in #488; split release requires CI.

- Shared exercise hierarchy in Builder and Preview/Classroom: authored title first (in Preview, aligned with the A/A/A reading-size row for the first exercise in the group), then optional teacher-only note, then authored Add Text/instructions, then exercise content and controls. Applies to every exercise type, including Vocabulary List and media. Joined exercises retain their own titles and notes in order. Never fabricate missing titles; titleless blocks retain safe clearance for reading-size controls. Teacher notes remain hidden from students. No duplicated title or authored data rewrite. (#519)

- Teacher Note expanded preview renders semantic lists and nesting from matching sanitized saved HTML, including ChatGPT clipboard lists; no artificial blank lines from nested paragraph wrappers. Legacy literal numbered lists with standalone marker lines are recovered for display. Existing notes are projected without rewriting storage; plain-only notes retain their line breaks. Builder note/join row has equal 8px spacing above and below. (#519)

- Shared exercise title spacing: use an 18px gap after the title to the next visible block (private Teacher Note, instructions or exercise content), with no placeholder for an absent note. Embedded planned Bingo has no additional top padding from its standalone Fillers wrapper. Keep reading-size control clearance, standalone Fillers, authored paragraph rhythm and existing note-to-content spacing unchanged.

- Expanded Builder Teacher Note: compact toolbar starts 4px below its heading; the private rich-field wrapper has no outer vertical margins. Keep the 8px outer spacing around the note row and leave the input and toolbar control sizes unchanged.

- Build a Sentence and Build a Word: unplaced draggable bank tiles retain a visible 1px solid boundary in dark mode (#82738F). Preserve the shared tile height, empty dashed slots, selected/placed answer and correctness styling; applies in teacher and student Preview/Classroom.

- Completed lessons hide both Bring here and Follow me; neither may send navigation after completion or during the finish transaction. Active lesson and ordinary material Preview behavior is unchanged outside that state.
- Vocabulary List actions appear together on the right, Add to My Vocabulary then Practise words, with compact spacing and wrapping on narrow screens. Newest/oldest vocabulary sorting preserves stored order inside a batch with the same known addition timestamp; explicit alphabetical sorting remains available.

- Calendar New/Edit lesson: apply the same inline validation contract as lesson feedback. Keep Save clickable; show a localized error directly below each invalid required student/group, date or duration field, focus the first invalid control and clear individual errors on correction. No toast behind the modal; no request before valid input. Clear validation on reopening, and support both themes.

- Explicit teacher Finish lesson: preserve the safety confirmation and existing answer/notes flush and revision checks. After confirmation use a non-dismissible modal loader across the whole screen instead of an inline Finishing label. On confirmed completion open the existing Lesson Feedback dialog directly; Save feedback and Write later both return to the calendar, with no feedback write for Write later. Failures before completion unlock the screen for retry; feedback failures after completion must not imply the lesson failed or require finishing again. Historical feedback entry keeps its existing behavior.

- Import exercises → Add Section: use the same standard methodology choices as Builder, including Homework, and a separate Custom section option. Ask for a name only for Custom; pass the homework flag explicitly from the selected type, not from its translated label or user-entered name. Existing sections retain their stored flag. Homework is excluded from regular lesson navigation and eligible for homework assignment. Validate the choice before import; cancellation and save retry remain non-duplicating.

- Import lesson and Import exercises share four compact numbered headings in one dialog: 1 upload file or paste JSON, 2 validate, 3 attach media (optional), 4 import (destination section belongs here for exercise import). Before validation show the media hint; when no extra media is needed say so. Existing validation, optional media deferral, cancellation and save retry behavior remain unchanged.

- Import visual hierarchy: filled violet step number chips, prominent violet Validate action, compact green validation result, amber missing-media count and warnings, distinct highlighted media deferral. After successful validation with no missing external attachments omit the media step and renumber Import to 3. If attachments were required, retain their controls even after selection so files can be replaced. Both themes, same layout for lessons and exercises.

- Finish toolbar visual polish: use the existing filled brand violet (#4E2A84) with white text, existing dark-violet hover and compact toolbar geometry. In completed snapshot views, preserve the Saved lesson caption and show a distinct lilac Read only pill with a lock icon (light #EEE6F8, dark #493B59), also in collapsed teacher headers. Keep warning/draft recovery text and existing read-only restrictions. RU/EN/PL label; no lifecycle or SQL changes.
- Teacher saved-lesson status sits directly after the focus-mode logo on the teaching-tools row, also when expanded. No separate lifecycle toolbar row for a normal read-only lesson. Local unsaved-draft warnings and download actions retain their own visible space; student status placement is unchanged. Responsive wrapping remains available.
- Student Classroom uses the same compact heading for live and saved lessons. The back arrow and brand rings precede the wrapping plan title. Show the calendar clock and sync state below it during a lesson, or the lock and Read only pill with any draft warnings for saved work. Vocabulary and notebook keep their localized names when reduced to icons.

- Teacher calendar create/edit dialog: consistent 12px gap between visible rows, no extra footer gap; keep control dimensions and date/time columns.
- Text / Reading: click a free-answer field to open the existing floating SelectionPopup with three size icons, active state and accessible labels. Resize in place with stable ID; outside click/Escape dismisses, no extra toolbar row or layout shift.
- Lesson timing: collapsed core section headings show an amber warning icon for missing timing or mismatched exercise totals. Tooltip explains the problem and actual/planned totals where applicable. Excluded homework, reserve-only and hidden-only sections do not receive warnings.

- Weekly teacher calendar: time, full-width left-aligned name, price and status on three rows, compact short cards, muted time and subdued completed state without disabling clicks. Highlight today's column/header in teacher timezone; hidden optional source icon slot for future verified Google Calendar linkage. Preserve slot geometry and status logic.
- Shared material picker: amber open/closed folder icon replaces redundant chevron, alignment and aria-expanded preserved.

- Candidate #527: after Check, unchanged evaluated answers retain their correct/incorrect colors; edited units return to neutral until explicitly checked again. Hide stale overall score; Reset removes feedback. Preserve historical review and teacher hints.

- Copy/Move exercise destination dialog uses the same compact searchable folder/document tree styles as Start lesson and homework selection. Open/closed amber folder icons, aligned document icons, material numbers and violet selected row; no separate chevrons or primary-colored material cards. Keep destination section and final action unchanged.

- Copy/Move destination rows use the dialog foreground in dark and light themes. Add section is a compact secondary action beside Destination section; choose a method stage or custom title, without a second modal. Save the new section with the copied/moved exercise only on final confirmation; Cancel makes no changes.

**[#467 · production 2026-12-13](pp467-release.md)** In live source editing, the existing two-row header and footer each use Cancel and the primary Save and return to lesson action. Pending or unconfirmed saves disable Cancel. Regular Builder actions stay unchanged.

- Candidate #518 local teacher preview: reserve exercise body uses a neutral theme-derived muted surface and strong but readable dimming of all exercise content (title, teacher note, text, tiles, columns and controls) at 52% opacity with reduced saturation. The compact Reserve · minutes label, navigation and approved filled mustard Show to student action remain at full opacity. The action reuses the same outline puzzle icon as Material Structure. The tooltip explains the local simulation in Builder Preview: no student access or source changes. Included reserve returns to ordinary styling. Real live Show to student is a separate server-backed phase.

- #518 Material structure: three mutually exclusive states. Visible has ordinary styling; Hidden has muted text and eye-off; Reserve has muted text and an amber outline puzzle-piece icon. Visibility menu rows align icon, label and selected check on one line where space permits. Right-align compact state icon before actions; active row remains readable. No reserve option in homework. Hidden is absent from teacher lesson preview; explicit Reserve only receives dashed navigation and the simulated Show to student action.

- Personal vocabulary: transient Save is a content-width text action, not an icon-size button. Keep Save and Close together on the right, and wrap the header when necessary; title/status and translated labels must not overflow on narrow windows. Preserve both themes and the existing dirty-only Save behaviour.

- Personal vocabulary: search, sort, group/collapse and add controls sit together on the left; the selected-word practice action sits on the right, aligned with the right edge of per-group practice actions including the table scrollbar. On narrow screens the command row may wrap. Keep the contextual Back action on the left and preserve keyboard order and selection scope.

- Live planned and Filler Bingo exposes a compact teacher-only student readiness dot and localized text, gray until the student's Start game action and green after it. Readiness travels with the existing position heartbeat, is scoped to the current participant, snapshot and exercise group, expires with presence, and is never persisted as an answer. Do not treat it as proof of audible sound or disable the teacher's draw button. Hide it in ordinary Preview and read-only review.

- During a live lesson, both planned and filler Bingo display the student's exact board and marks to the teacher, not a separately shuffled teacher board. The teacher controls draws and rounds, but the mirrored board is noninteractive and retains full contrast. Solo preview keeps its own playable board. A speech engine that fails to start or reports an error must expose an explicit retry; never infer audible sound from Start game alone.

- Builder lesson and exercise titles retain heading typography and baseline during editing. Show a pencil on hover and a one-pixel purple underline on focus. Truncate long titles within their column and keep actions available.
- Keep the lesson title above the visible breadcrumb and metadata at all widths, including phones. In Preview use a static heading. Only actual navigation links and actions have a pointer cursor.

## List states

`classroom-app/src/ui/ListState.tsx` uses the shared list skeleton during loading and an optional icon, title, description and button for empty, filtered and error states. The host supplies localized text and actions, sets aria-busy and distinguishes an empty successful response from an empty filtered view. Learning progress is the first consumer. Retry reloads only the failed list. Reset clears the local filter.

Diagnostic materials also use ListState. Only a successfully loaded empty catalog with edit access offers the first import. The button and the toolbar use the same dialog. The centered hint has no enclosing card. Search reset is local and never creates content.

- Classroom desktop video layout (owner-approved mockup, 27 December): the teacher header is a single two-row surface over the exercise, one thin vertical divider. Brand/menu and compact teaching tools on the left; one-line title with full title on hover, existing metadata, theme/edit and right-aligned session actions on the right. Navigation remains inside the exercise card, with the pace track lowered to fit its snail and trophy within arrow height. Student header stays compact over the exercise; the resizable right column starts with video at header height, then notes. During the video-enabled student lesson notes have no title/copy toolbar. Before T−5 show the static approved headphones-and-tea snail without a device permission request or provider room. Preserve current responsive layouts and all call/access/lifecycle contracts.

- Classroom video/layout pilot: the unified desktop teacher brand stacks the existing rings above the wordmark; student live vocabulary (book with Aa) and notebook are icon-only 36px controls with localized accessible labels. Video admission uses a green lifted handset; leaving remains red. The student call exposes its local self-view as an eye icon beside the camera; closed eye = hidden, open eye = shown. Reuse the existing local mini-preview, without changing the remote frame or camera state. The teacher controls remain unchanged. Video icon hints reuse the rounded, theme-aware lesson tooltip style, placed to the left when space permits, with viewport-safe fallback. Camera-off and settings surfaces, material switching and mark-sync warnings follow the active light/dark theme. No change to calling, lesson admission or homework behavior.
- Classroom visual follow-up: the snail and camera-check preview use one responsive 16:9 media box with the same minimum/maximum heights. The desktop wordmark reserves its full intrinsic width; presence precedes Material and Finish, whose control corners match. Classroom icon/button hints share one delegated localized, theme-aware tooltip; native titles are restored after interaction, and existing selection-mark hints retain their placement.
- Classroom control tooltips use compact, contrasting violet/light-lavender speech labels (not button-like outlines). Video tooltips stay centered to the left of the icon, wrapping within the available space; other Classroom control tooltips prefer above, with below fallback. All are non-interactive and open by mouse hover or keyboard focus. The dark ring logo uses a stylesheet-relative asset URL, including deployments under a subpath. Materials rail tooltips remain a separate change. Answer gaps do not display hover or focus tooltips; preserve their accessible names. Drag feedback uses the existing lilac fill (light #EEE6F8, dark #514160), with a continuous inset outline inside the captured tile. Keep the exercise title-to-content margin at 10 px and leave the reading-size clearance intact.
- Classroom Check/Reset and Sort into Columns tokens use the shared 8px control radius; outer sorting containers retain 12px. Homework and editor geometry are unchanged.

Use `classroom-app/src/ui/ExerciseProgress.tsx` for exercise navigation in lesson previews, Classroom, homework and diagnostics. Keep the line thin and the clickable area vertically expanded without extending it into an adjacent step. Preserve the teacher pace marker and each surface's progress states.

Classroom control hints are opt-in. Teachers see hints on Prompts, Hints, Follow/Bring here, Fillers, Timer, Switch material, progress segments and Transcription. Students see them on Vocabulary and Notebook. Both roles retain video icon hints. Keep accessible names on all other controls without added hover or keyboard-focus labels. Exercise answer hints and the Materials rail are independent.

### Настройки видео в Classroom

Настройки камеры открываются по шестерёнке. В боковой панели преподавателя кадр собеседника сохраняет пропорции 16:9 при изменении ширины заметок. Высота кадра ограничена 170 CSS-пикселями. В карточке занятия проверка устройств открывается в отдельном диалоге. Предпросмотр фона показывает изображение или подписанный пример размытия до подтверждения. После успешного применения панель настроек закрывается, фокус возвращается на шестерёнку. При ошибке панель остаётся открытой. Отмена сохраняет предыдущий выбор. Подпись участника использует фон панели и цвет текста текущей темы.

### Прокрутка личного словаря

В «Моём словаре» прокручивается область со словами и группами. Поиск, кнопки и заголовки столбцов остаются видимыми. На границе списка прокрутка не передаётся странице под диалогом. В режиме групп двойные стрелки справа от сортировки сворачивают или разворачивают все группы, сохраняя выбор слов.

### Personal vocabulary groups

Use flat homework-style rows with a thin separator, a bold 17px borderless title that toggles the section, a draggable title area, practice action and trailing ellipsis. Keep the practice label on one line. Use a single divider between sections and a subtle tint on even word rows. Word labels become editable on activation, with a visible focus outline. Keep keyboard focus visible. The title accepts Up/Down. Use Ordering drag feedback with a text-only color change at the source, translucent title and insertion line. No hover underline or movement commands in the menu. Place a borderless Add word action after the last word of each expanded group. Replace the action with an aligned entry row and Enter and Esc hints during input. Stack the fields on narrow screens. Disable reordering during search. The scroll area contains the groups only.

In My Vocabulary, show each group’s total word count in parentheses after its title, including collapsed and empty groups. Count words once per group regardless of their meanings, selection or search filter.

### Lesson cover

Use the existing cover editor and live preview. Goal cards use the theme card surface, outline symbols and violet accents. Speech bubbles are optional authored content. Tilt them gently on covers at least 680px wide. For 521–1100px slide widths use 14–16px phrases, compact padding and a maximum tilt of 1.5 degrees. Round the visible image using the panel radius. Preserve imported alt text without a description input. With artwork, place the phrases beneath the introduction. Without artwork, use the right column for phrases. On multi-column covers, top-align the title and introduction and fit the entire illustration within the space above the goals. The gold stroke marks the chosen title text and has no button semantics. Keep the student slide free of editor controls. Stack the hero and goals when the available container narrows.

Slide zero fills the available page between navigation bars. Decorative day and night backgrounds follow the active theme, behind the title, optional teacher image and goal cards. Long content can extend the page.
In light mode, goal cards and speech bubbles use solid white surfaces. In dark mode they keep the theme card surface. Bubble tails inherit the same fill.
