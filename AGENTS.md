# ProfiProfit — repository working instructions

These instructions apply to human and AI contributors working in this repository. Read the relevant source files and current approved specification before making changes.

## Project map and Definition of Done

Before starting a task, use the [ProfiProfit project map](docs/project-map/README.md) to identify affected modules and their boundaries. Read the relevant sections, applicable source, tests and approved specifications. Check the mapped baseline against the target environment when release status matters.

For all agents and contributors, the Definition of Done for every functional PR includes keeping the relevant documentation current in that PR. Cover changes to functionality, business rules, architecture, contracts, entry points, RPCs, database schema, synchronization, security and performance. Check neighboring map sections, the [Design System](docs/design-system.md) and the [Localization Contract](docs/localization.md) for impact.

Use the [shared PR template](.github/pull_request_template.md), including when opening a PR through the API. In **Documentation Impact**, name the relevant map sections and link the documents updated, or provide a concrete reason why the existing documentation remains accurate. A small fix can use a one-line reason. Do not edit Markdown solely to satisfy CI.

For every bug fix, add or extend a regression test, or state the concrete reason why an automated test is unavailable. Where feasible, verify that the test fails against the old behavior and passes with the fix. For functional changes, exercise the affected user flows through their normal entry points. Report the checks actually run, outcomes, environment type and limitations. Distinguish static checks and mocked tests from observed user behavior.

Complete documentation review before merging a functional PR. Reviewers check that the map matches the implemented behavior and that any no-change reason is sound.

## GitHub hygiene

- Open a PR when it has a clear scope and target branch. Use draft status while implementation or acceptance work remains. Link the tracking issue, dependent PRs and any branches needed after merge. Keep stacked and staging dependencies explicit, and record whether a head branch can be retired after merge or should be retained.
- Before closing a delivered or superseded PR, compare its acceptance criteria and remaining changes with the current base. Account for work delivered through squash, cherry-pick or a combined release. Preserve active work and any unique changes. Add a closing comment linking to the replacement or evidence. Report repository and production status separately.
- When completing a task, verify every acceptance criterion and update the linked issue with the evidence and current status. Keep partially implemented issues open and record the remaining requirements. For a combined release, update every related issue and PR with what shipped and what remains. Close an issue only after confirming that all its acceptance criteria are met.
- Before retiring a remote branch, confirm that no active PR, task, release or recovery process relies on it. Preserve default, protected, active staging, release and recovery refs. For an approved cleanup, record the exact branch name and HEAD SHA, related PR, reason, and recovery command in the internal manifest. Verify the commit is reachable from the current base and use an explicit expected-HEAD lease. Work in small batches, skip ambiguous or changed refs, and verify the resulting refs and unchanged base after each batch.
- Keep sensitive working notes and recovery manifests in internal documentation. Use public issue and PR descriptions for scope, dependencies and verified outcomes.

## UI changes

Before changing any interface, read [ProfiProfit Design System](docs/design-system.md). Treat it as the shared visual contract for the teacher dashboard, student cabinet, Classroom, lesson builder, homework, administration and System Health.

- Inspect existing equivalent components, CSS variables and interaction patterns first. Reuse shared components and semantic tokens where available; do not introduce independent palettes, button styles, shadows or spacing systems.
- The approved mustard action is #A66B00 with white text, hover #8C5900. Do not substitute the older #D99B26 accent as a primary action background.
- Respect the existing role of each action; not every Save button is mustard. Follow the design-system guidance and existing approved analogue.
- Apply the compactness rules in the design system: size controls to their purpose, group related actions in one row when they fit, align them with adjacent information, avoid wasted full-width rows and oversized cards, and prioritize working content. Wrap when necessary without sacrificing readability or accessibility.
- Verify light/dark, RU/EN, desktop and narrow/mobile layouts, and relevant hover, focus, active, disabled and loading states. Preserve existing behavior and keyboard access. Menus must dismiss on outside interaction and Escape where appropriate.
- If the code and the documented design disagree, identify the discrepancy. Do not silently redefine the visual standard or expand a scoped change into a site-wide refactor. Ask for owner approval for a genuinely new design pattern or change to the standard.
- In the PR, state which existing style/component was reused, include targeted regression coverage and report visual checks actually performed. A green build alone does not establish visual approval.
- Keep documentation and shared styles aligned. Approved design changes belong in the design-system document and reusable implementation, not just in a chat.

## Localization

Follow [the shared localization migration contract](docs/localization.md). Use stable IDs and shared catalogs for migrated system copy; regenerate and validate generated artifacts. Do not auto-translate authored content or activate an incomplete locale. Run the diagnostic localization audit for changed user-facing code and review new candidates; use shared IDs for new system messages. Existing debt warnings are not automatic translation instructions.

## Release discipline

- Keep PRs scoped. Recheck the latest base and exact head commit; preserve parallel changes.
- Use isolated fixtures/staging, and do not claim tests or deployments that have not been verified.
- Do not publish production changes, grant new access or modify production data/credentials without explicit owner approval.
- Never commit secrets, personal data or production backup content. Keep security checks server-side.


- A successful GitHub Pages deployment is provisional. Record the release as verified only after the [production smoke test](docs/project-map/regression-testing.md#после-публикации-github-pages) passes for that deployment SHA. On failure, stop further releases and notify the owner. Any rollback requires the applicable approval.

## Agent delegation & Usage efficiency

1. Use GPT-6.2 Sol with Medium reasoning as the default main model.
2. Handle simple, self-contained tasks with a suitable efficient model in the main session, without spawning agents.
3. Delegate only bounded, independent tasks when the added model usage is justified. Give each agent a precise scope and expected result.
4. Keep at most two subagents open concurrently. Never launch every role together or allow nested delegation.
5. Reuse the project map, previous findings, test results, and checkpoints. Repeat checks only when a change or an evidence gap warrants it.
6. Return compact reports with relevant file references, commit SHA, results, and limitations.
7. Use Max, Ultra, or Fast only when the task warrants the extra usage.
8. Follow existing testing, security, and Definition of Done requirements.
9. Keep production, migrations, secrets, issue closure, and releases under the main agent's control and follow existing approval rules.
10. When less than 15% of the weekly Codex allowance remains, obtain approval before starting a large task. Use the actual usage reading when available.

The main agent assesses task complexity, decides whether delegation is worthwhile, and selects roles automatically. The user does not need to choose roles. Handle simple tasks directly. For complex work, delegate suitable independent subtasks to specialized agents based on task fit and model cost, within the limits above.

Use the subagents' findings and test results, verify their quality, and integrate them into the final result. Avoid repeating equivalent work unless a finding needs confirmation or the underlying change invalidates prior evidence.

Role selection within these limits needs no separate approval. Obtain approval before using higher-cost modes such as Max, Ultra, or Fast, or exceeding an agreed usage limit. Existing security and operation approvals still apply.

If a configured model is unavailable, report the affected role and wait for an explicit choice before substituting a model. Use the existing Codex subscription and approval settings.
