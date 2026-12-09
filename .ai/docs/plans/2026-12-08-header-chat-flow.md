# Header chat flow implementation plan

> **For agentic workers:** Execute inline with the executing-plans skill, test-first, in the user's existing `algolia-chat` checkout. Do not create a worktree, commit, publish content, or deploy.

**Goal:** Open a single accessible Spectrum chat panel from the existing header action, with lazy loading and shared welcome-content coverage.

**Architecture:** Keep header dispatch in the auto-blocked action-button widget and chat ownership in a click-created feature module, never a page-authored block. Reuse the vendored shared SWC bundle and `deps/se/se.js`'s non-modal `se-dialog`, with panel-local Escape and focus handling. This slice is an explicitly disconnected shell, not a replacement chat engine. Defer copying the POC runtime until distribution and persistence contracts are confirmed. Do not ship simulated answers.

**Tech Stack:** EDS JavaScript, shared `se-dialog`, vendored SWC AI Toolkit, Web Test Runner, Playwright, axe-core.

---

## Boundaries

- The user approved starting implementation on 2026-12-08.
- No changes to scripts.js, ak.js, global loading, or component vendor builds.
- No production credentials, live agent calls, or DA writes.
- No claim of tab-session restoration. It remains an upstream dependency.
- Keep the panel closed until activated on each document.
- Use `header-path: /fragments/nav/ai-chat-header` for development pages,
  preserving the normal header default.
- Read `/fragments/private/ai-chat`: H1, EDS section divider, and three suggested
  prompts. Display all authored prompts without truncation.
- Reuse existing private-content rules for the launcher and chat entry point.
  Preserve local/preview visibility and server-owned authorization.
- Keep existing dialog callers' default auto-opening behavior. Chat needs
  manual activation, an accessible label, and public sizing parts.
- Production engine distribution remains unresolved. Do not vendor it in this slice.

## Next milestone: controlled connected preview

The header-shell tasks below describe the completed disconnected slice.
On 2026-12-08, the user selected a controlled connected preview next, followed
by the remaining release requirements. The
[migration design](../specs/2026-12-07-spectrum-chat-migration-design.md#controlled-connected-preview)
records its scope, checkpoints, and unresolved gates.

- Keep the existing shell. Prove a single inline POC engine inside `se-dialog`
  with mocked transport before connecting an approved hosted agent.
- Target sending, streaming, citations, Stop, retry, New chat, and explicit
  failures. Keep state and request ownership in the engine.
- Closing only hides the panel: generation continues on the current page and
  reopening shows the current response. Stop explicitly cancels generation.
- Defer generated follow-ups, feedback collection, and broader enablement.
  Supported same-tab restoration remains required for release and engine
  selection, even if not demonstrated in the first connected preview.
- Do not vendor an unapproved runtime, use credentials, or make live requests.
  Confirm the permitted local feasibility or approved-release route before
  defining executable engine-integration tasks.
- This continuation does not authorize commits, pushes, DA publication,
  deployment, or changes to the excluded separate engine checkout.

The user subsequently authorized local-only feasibility with the sibling runtime,
without vendoring it. Continue with the
[chat engine feasibility plan](./2026-12-08-chat-engine-feasibility.md).

## Files and responsibilities

- `blocks/action-button/action-button.js`: replace the chat logging placeholder with interaction-only import, busy/error status, and retryable activation.
- `blocks/chat/chat.js`: single dialog, close/focus, welcome fetch/parse, explicit disconnected state.
- `blocks/chat/chat.css`: scoped responsive dialog and region styles, loading shared SWC styles only when chat opens.
- `test/blocks/action-button.test.js`, `test/blocks/chat.test.js`: activation and fragment contracts.
- `test/a11y/fixtures/chat.html`, `test/a11y/blocks/chat.spec.js`: header flow, keyboard, accessibility, load/content errors.
- `deps/se/se.js`, `test/deps/se-dialog.test.js`: shared manual activation,
  accessible label, public open-state mirroring, and CSS sizing parts.
- `test/blocks/header.test.js`: exact development header override and unchanged
  default behavior.
- `blocks/chat/README.md`: header link, content format, incomplete production gates.

## Task 1: Define activation and content contracts

- [x] Replace logging assertions with a test that clicking the chat action opens one dialog.
- [x] Add cases for repeated activation, close/reopen, and focus restoration.
- [x] Add fragment parsing cases for ordered plain-text content and invalid structures.
- [x] Run `npm run test:file -- --files test/blocks/action-button.test.js test/blocks/chat.test.js` and observe missing-feature failures.

## Task 2: Implement the smallest integration

- [x] Wire activation without a timer or prefetch.
- [x] Implement native-dialog lifecycle and fragment parsing/fetching.
- [x] Render an SWC welcome message, a text question list, and a disabled composer with an explicit disconnected notice.
- [x] Show loading errors explicitly; retry welcome fetches in place and recover failed module loads by reloading the page.
- [x] Run the focused unit tests until green.

## Task 3: Exercise the real UI

- [x] Add a header-action fixture using the real shared vendor bundle.
- [x] Route welcome fragment responses in Playwright. Never ship fetch patches in runtime code.
- [x] Verify no runtime/fragment/backend request before activation, including after advancing the clock past five seconds.
- [x] Verify welcome questions, disconnected controls, close/reopen, Escape/focus, and unavailable welcome content.
- [x] Verify toolkit load failure is visible and reloading recovers after the failed request is restored.
- [x] Run light/dark axe and inline ARIA snapshot checks on desktop/mobile.

## Task 4: Document and verify

- [x] Document the header and provisional DA path, with no production enablement claim.
- [x] Run focused ESLint/Stylelint and the selected unit/accessibility suites.
- [x] Inspect final diff for unrelated edits, mock leakage, credentials, and eager loading.
- [x] Report the working slice and remaining production/persistence dependencies.

## Initial-slice verification

These results predate the user's private-fragment and shared-dialog revisions.

- `npm run test:file -- --files test/blocks/action-button.test.js test/blocks/chat.test.js test/deps/ai-toolkit.test.js`: 38 passed.
- `npx playwright test test/a11y/blocks/chat.spec.js test/a11y/coverage.spec.js --workers=2`: 23 passed, one intentional mobile ARIA-snapshot skip.
- `npx eslint blocks/action-button/action-button.js blocks/chat/chat.js test/blocks/action-button.test.js test/blocks/chat.test.js test/a11y/blocks/chat.spec.js`: passed.
- `npx stylelint blocks/chat/chat.css`: passed.
- `git diff --check`: passed.
- The unit runner still reports existing search-fixture missing assets and a
  mixed-Lit warning when the existing search graph and toolkit graph load in
  the same unit-test document. The shared vendor registration tests pass; the
  chat browser fixture loads alongside tooltip without page errors.
- The Playwright fixture serves its own HTML through a route because AEM
  ignores `test/`. It imports the real block and vendor files and uses the
  production `setScheme(document.body)` call. The dark test additionally
  asserts the dialog's computed scheme before scanning contrast.
- Focus restoration is exercised in real desktop/mobile Playwright
  interactions. Unit tests cover initialization reuse without depending on
  native dialog close-event scheduling in background test documents.
- Read-only code review identified the original dark-fixture scheme mismatch.
  The computed-scheme regression assertion failed before the fixture fix.
- Desktop light and mobile dark screenshots were inspected. No production
  agent, DA edit, content publication, or conversation persistence was tested
  or claimed.

## Confirmed integration revisions

- [x] Reuse existing header metadata for the exact development path. Exercise
  the real header-fragment and widget auto-blocking pipeline in the fixture.
- [x] Gate the launcher and direct chat entry with `removeForAudience()`.
  Keep the approved off-CDN private-content behavior.
- [x] Use one mounted `se-dialog` with manual activation, an accessible native
  name, public sizing parts, and mirrored open state. Preserve default consumers.
- [x] Read the H1 and following-section prompt list from the private fragment.
  Reject malformed content and denied responses without a public fallback.
- [x] Observe failing shared-dialog tests before implementation. Run the
  updated unit and browser interaction suites.
- [x] Complete final lint and verification after the revisions.

## Approved non-modal panel revision

The user approved the updated migration spec and UI-only implementation scope
on 2026-12-08. Execute inline in the current checkout. Do not copy DA's panel
registry or controller. Leave the user's action-button CSS edits untouched.
The user subsequently retained SWC suggestion buttons and selected prefilling,
not immediate submission. Preview the selected text in the disabled composer;
keep real sending and engine controls gated on integration.

### Task 5: Preserve the host page's styles

**Files:** `blocks/chat/chat.css`, `blocks/chat/chat.js`,
`test/a11y/blocks/chat.spec.js`.

- [x] Add a browser regression comparing root font size, family, background,
  color scheme, and an existing rem-sized element before opening and after
  closing chat. Also cover failure to load the toolkit stylesheet.
- [x] Run `npx playwright test test/a11y/blocks/chat.spec.js --project=chromium
  -g "page styles|toolkit stylesheet" --workers=1`. Observe the root-style
  regression before changing implementation.
- [x] Import the existing generated toolkit CSS into a block-owned cascade
  layer from `chat.css`. In that layer, use `:root { all: revert-layer; }` to
  discard document defaults while preserving custom properties and property
  registrations. Stop inserting the vendor stylesheet as an unlayered link.
- [x] Verify explicit stylesheet failures still surface at the launcher or
  panel. Do not silently accept a failed nested import.
- [x] Rerun the regression and existing light/dark checks. Do not edit generated
  dependency outputs or alter other consumers' stylesheet loading.

### Task 6: Use the shared dialog non-modally

**Files:** `blocks/chat/chat.js`, `blocks/action-button/action-button.js`,
`test/blocks/chat.test.js`, `test/a11y/blocks/chat.spec.js`.

- [x] Replace the modal focus-trap assertion with failing tests for actual
  background pointer/keyboard interaction, Escape only inside chat, launcher
  expanded state, and focus preservation when the visitor is using the page.
- [x] Run `npx playwright test test/a11y/blocks/chat.spec.js --project=chromium
  -g "non-modal|Escape|focus|pending" --workers=1` and observe failures.
- [x] Await panel styling before showing it to avoid a centered-dialog flash.
  Keep the toolkit and welcome loading states inside the styled panel.
- [x] Use `se-dialog.show()` rather than `showModal()`. Handle panel-local
  Escape and close without global key interception, background inerting, or
  focus trapping. Keep closed controls inert through the exit transition.
- [x] Mirror open/closed state on the launcher and keep the existing singleton,
  pending-load reopen behavior, private audience checks, and error handling.
- [x] Rerun targeted tests and shared-dialog compatibility checks.

### Task 7: Match the approved shell layout and motion

**Files:** `blocks/chat/chat.css`, `blocks/chat/chat.js`,
`test/a11y/blocks/chat.spec.js`, `blocks/chat/README.md`.

- [x] Add failing desktop/mobile assertions for right alignment, a panel below
  the header, no page reflow, independent conversation scrolling, persistent
  header/composer visibility, and reduced-motion behavior.
- [x] Position the existing dialog as a fixed right-side overlay with token
  gutters, bounded desktop width, and nearly full-width narrow-screen layout.
- [x] Add a short slide/fade with a reduced-motion override. Use the existing
  public dialog parts, not private shadow-DOM mutations or a new dialog.
- [x] Render the assistant heading, Beta badge, and an honestly disabled New
  chat action. Keep the composer disabled and do not render simulated answers
  or test-scenario controls.
- [x] Update the inline accessibility tree, unit assertions, and README.
- [x] Run the focused chat/action-button/header/shared-dialog/toolkit unit
  suites, desktop/mobile chat/shared-dialog/coverage Playwright suites, ESLint,
  Stylelint, and `git diff --check`.
- [x] Inspect desktop-light and mobile-dark screenshots. Record actual results
  below. No commits, pushes, DA changes, or deployment.

## Non-modal revision verification

- `npm run test:file -- --files test/deps/se-dialog.test.js test/blocks/chat.test.js test/blocks/action-button.test.js test/blocks/header.test.js test/deps/ai-toolkit.test.js`: 67 passed, 4 skipped.
- `npx playwright test test/a11y/blocks/chat.spec.js test/a11y/custom-components/se-dialog.spec.js test/a11y/coverage.spec.js --workers=2`: 71 passed, 5 intentional mobile ARIA-snapshot skips.
- `npx eslint blocks/action-button/action-button.js blocks/chat/chat.js test/blocks/chat.test.js test/blocks/action-button.test.js test/blocks/header.test.js test/a11y/blocks/chat.spec.js`: passed.
- `npx eslint --no-ignore test/deps/se-dialog.test.js`: passed.
- `npx stylelint blocks/chat/chat.css`: passed.
- `git diff --check`: passed.
- The root-style regression first reproduced the font change from 16px to 14px
  and a rem-sized element shrinking from 448px to 392px. The revised tests
  preserve root styles and rem sizing before, during, and after activation,
  while checking that toolkit tokens and registered properties remain available.
- Browser checks cover actual background navigation and keyboard focus,
  scoped Escape, close/reopen during loading, preserved prompt selections,
  retry focus without stealing page focus, duplicate launch failures, narrow
  content, anchored regions, and reduced motion.
- Accessibility scans wait for the entrance transition to settle. Intermediate
  fade opacity is not the final text contrast.
- The unit runner retains existing search-fixture missing-asset notices and
  Lit's development-mode notice.
- Inspected desktop-light and mobile-dark screenshots of the final shell.
  The user's action-button CSS is unchanged by this revision.
- The engine remains disconnected. No commits, pushes, DA changes, content
  publication, dependency regeneration, or deployment.
