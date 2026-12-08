# Accessibility tests

This suite uses [Playwright](https://playwright.dev/) to run [axe-core](https://github.com/dequelabs/axe-core) WCAG 2.2 AA scans and [`toMatchAriaSnapshot()`](https://playwright.dev/docs/aria-snapshots) accessibility-tree checks against covered blocks, shared custom elements, and the homepage. Tests run on every pull request via [`.github/workflows/a11y.yml`](../../.github/workflows/a11y.yml).

## What we're testing for

Each block gets three checks:

- **Light/default mode** — a full WCAG 2.2 A/AA scan (`wcag2a`, `wcag2aa`, `wcag22aa` tags), covering ARIA usage, semantic structure, labeling, keyboard/focus concerns, target size, and more.
- **Accessibility tree** — a `toMatchAriaSnapshot()` assertion against the block's root element, asserting its accessible roles/names/structure match a committed baseline. Axe only flags known WCAG rule violations; it won't notice a heading silently demoted to a `div`, a landmark losing its name, or a role getting clobbered, as long as nothing technically violates a rule. This test normally runs once, gated to the `chromium` project (the tree is browser/viewport-agnostic — see the gotcha below). `sitenav` and `status-table` also have `Mobile Chrome` snapshots because their responsive layouts reshape the accessibility tree.
- **Dark mode** — a focused color-contrast scan only. Dark mode reuses the same tokens and markup as light mode, so re-running the full ruleset (or the tree snapshot) would just repeat checks that don't vary by color scheme; contrast is the one thing that does.

`accessibility.homepage.spec.js` runs the same axe scans against the real homepage (proxied through a local [`aem up`](https://github.com/adobe/helix-cli) dev server — see [Running the tests](#running-the-tests)), rather than an isolated fixture.

### Accessibility-tree snapshots

```js
test(`${block.name} block matches its expected accessibility tree`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'ARIA tree is browser/viewport-agnostic; only the chromium project needs to run it');
  await gotoBlock(page, block);
  await expect(page.locator(block.ariaRoot ?? `.${block.name}`)).toMatchAriaSnapshot(`
    - ...
  `);
});
```

- **Gate by `testInfo.project.name`, not the `browserName` fixture.** `Mobile Chrome` also runs on the Chromium *engine*, so `browserName !== 'chromium'` alone lets it slip through as a redundant second run of a check that's supposed to be identical everywhere.
- **`ariaRoot`** is an optional field on the `block` config object giving the root locator selector; defaults to `` `.${block.name}` ``. Override it when the block replaces its root with something else on init — a custom element (`profile` → `se-profile`, `search` → `sh-search`, `video` → `.block-content .video`, since the fixture also holds a link-authored instance) or an id instead of a class (`sitenav` → `#sitenav`, since `getSiteNav()` builds `<div id="sitenav">`).
- **Snapshots are inline template-literal strings**, not external `.aria.yml` files — this keeps the expected tree visible directly in the PR diff instead of a separate baseline file to review.
- **Generate or update** a snapshot with:
  ```bash
  npx playwright test test/a11y/blocks/<name>.spec.js --project=chromium -g "accessibility tree" --update-snapshots
  ```
  This writes `test-results/rebaselines.patch` rather than patching the spec file in place — review the diff, then `git apply test-results/rebaselines.patch` and delete `test-results/`.
- Treat the snapshot as living documentation: update it when a tree change is intentional, fix the block when it isn't.

## Fixture markup requirements

A fixture must reproduce the **raw markup a real page would have before EDS decorates it** — not the block's own decorated output, and not hand-simplified markup. Getting this wrong tends to fail silently (the block finds no content and quietly does nothing) rather than throwing an error, so it's worth understanding why each rule exists.

### Use raw table-row/cell shape, not decorated output

EDS block markup starts as nested `<div>`s mirroring a table (row → cell → content), which each block's `init()` reads by walking `:scope > div`. Author fixtures in that raw shape:

```html
<!-- Correct: row > cell(div) > content -->
<div class="card">
  <div>
    <div><picture>...</picture></div>
    <div><h3>Title</h3><p>Body copy</p></div>
  </div>
</div>
```

Skipping the cell-level `<div>` (e.g. putting `<picture>`/`<h3>`/`<p>` directly inside the row) means `row.querySelectorAll(':scope > div')` finds nothing — the block extracts no content and often removes the row, with no error to point at the problem.

### Wrap the block in a `.section` div

`styles.css` hides any `<div>` that's a **direct** child of `<main>` (EDS's flash-of-undecorated-content guard) — a block placed straight under `<main>` renders with zero size, and `page.waitForSelector` (which checks visibility) times out even though the element exists. Always wrap the block:

```html
<main id="main-content">
  <div class="section">
    <div class="card">...</div>
  </div>
</main>
```

### Self-executing blocks need a side-effect import

Most blocks export a default `init(el)` function and get initialized with:

```html
<script type="module">
  import init from '/blocks/my-block/my-block.js';
  document.querySelectorAll('.my-block').forEach(init);
</script>
```

A few blocks (`page-nav`, `sitenav`) are self-executing IIFEs with no default export — they build their own DOM by scanning the current document. Importing them with a default import throws a module-link error that prevents the whole module graph from evaluating. Use a bare side-effect import instead:

```html
<script type="module">
  import '/blocks/sitenav/sitenav.js';
</script>
```

### Author pre-parsed data attributes, not authoring shorthand

Full-page decoration (`decorateLinks`) parses authoring shorthand like `title="style:primary"` into `dataset.style` before a block ever sees it. Isolated fixtures skip that pipeline entirely, so a block reading `el.dataset.style` directly (e.g. `action-button`) never sees a value if the fixture only sets the authoring shorthand. Author the parsed form directly:

```html
<!-- Wrong in a fixture: never gets parsed -->
<a title="style:primary" href="#">Click me</a>

<!-- Right: pre-parsed, as ak.js's decorateLink would leave it -->
<a data-style="primary" href="#">Click me</a>
```

### Declare shared dependencies real pages inherit for free

Any block importing `deps/se/se.js` (or `lit` transitively) needs its own import map, since isolated fixtures don't inherit the one `head.html` provides on real pages:

```html
<script type="importmap">{"imports":{"lit":"/deps/lit/dist/index.js"}}</script>
```

### Avoid 404s on images

Use a `data:` URI placeholder for any authored image so fixtures don't depend on real assets:

```html
<picture><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBTAA7" alt=""></picture>
```

### Fixtures that load nested blocks need `setConfig`

Some blocks, such as `page-hero`, call `loadBlock()` for nested blocks during
`init()`. Because isolated fixtures do not run `scripts.js`, initialize the
configuration those calls read before invoking `init()`:

```js
setConfig({ components: [], hostnames: [], linkBlocks: [] });
```

## When you change a block or shared custom element

| What changed | What to update |
| --- | --- |
| A WCAG violation is introduced | Fix the accessibility issue in the block |
| The init-produced DOM structure changes | Update `readySelector` in `test/a11y/blocks/<name>.spec.js`, and regenerate the accessibility-tree snapshot if the change was intentional |
| A fetch URL or response format changes | Update the `routes` mock in `test/a11y/blocks/<name>.spec.js` (and/or `test/a11y/mocks.js`) |

## Shared custom elements (`test/a11y/custom-components/`)

`deps/se/se.js` registers shared form/UI web components (`se-button`, `se-input`, `se-textarea`, `se-checkbox`, `se-switch`, `se-select`, `se-segmentedcontrol`, `se-dialog`) used across several blocks. Rather than rely on whichever block happens to exercise them — which misses states like `disabled`/`error`/`checked` and, in a couple of cases, missed the element entirely — each gets its own fixture and spec, parallel to the block convention:

- `test/a11y/fixtures/custom-components/<name>.html` imports `/deps/se/se.js` directly (a bare side-effect import registers every element) and lays out the element's meaningful states side-by-side inside `<main class="test-container">`, so one axe pass and one aria-snapshot cover all of them. It has to be a `<main>`: `styles.css` makes `body` a named-area grid, and only `main` is assigned a grid area — a plain `<div>` auto-places into the sitenav track, which collapses to `0` below 900px and gives the component no width. Keep direct `<div>` children out of it too, since `main > div` is `display: none`.
- `test/a11y/custom-components/<name>.spec.js` is identical in shape to a block spec, with `ariaRoot: '.test-container'` (there's no single `.${name}` class to default to, since a fixture holds multiple instances).
- `test/a11y/coverage.spec.js` parses `customElements.define(...)` calls out of `deps/se/se.js` and fails if a registered element has no matching spec — a new element can't ship without a11y coverage.

## CI policy

`a11y.yml` fails the job on any violation, but it isn't a required check yet — merges aren't blocked.

## Running the tests

Playwright's `webServer` config starts a local [`aem up`](https://github.com/adobe/helix-cli) dev server automatically — you don't need to start anything yourself. It serves fixture files (and any other local file) directly, and proxies real page content from the linked preview environment for everything else (e.g. the homepage spec).

```bash
# Full suite, all projects (chromium desktop + Mobile Chrome)
npm run test:a11y

# One block, all browsers
npx playwright test test/a11y/blocks/card.spec.js

# One block, one browser
npx playwright test test/a11y/blocks/card.spec.js --project=chromium

# One custom element, all browsers
npx playwright test test/a11y/custom-components/se-button.spec.js

# Filter by test name
npx playwright test -g "sitenav"
```

> **Windows/PowerShell:** always use forward slashes in file-path arguments, even on Windows — `test/a11y/blocks/card.spec.js`, not `.\test\a11y\blocks\card.spec.js`. Playwright treats the argument as a regex matched against forward-slash paths; backslashes get parsed as regex escapes (`\t`, `\s`, etc.) and silently match nothing.

This suite is **not** part of `npm test`, which runs the unit, extraction,
indexer, and link-check unit suites. Accessibility tests stay separate because
they need their own browser installation and development server. Run them with
`npm run test:a11y`, or via the dedicated
[`a11y.yml`](../../.github/workflows/a11y.yml) workflow in CI.

### Playground rollout parity

`blocks/playground-parity.spec.js` exercises the phase 5 parent, real SWC shared
shell, and legacy RSP/native documents with deterministic workbook, catalog,
image, and CDN responses:

```bash
npm run test:a11y -- test/a11y/blocks/playground-parity.spec.js
```

The tests interact with the controls and inspect the props passed to the RSP
render boundary, the SWC element's attributes/content, or the native image's
URL/alt text. They cover frame isolation, typed values, overlay prop ownership,
unset removal, themes, and controls changed before preview readiness. They do
not replace the application's frame documents, message listeners, or apply
helpers.

Conversation-turn and response-status use their checked-in SWC snippets and
catalogs. Their tests change the parent controls and verify that the real frame's
attribute observer updates the message, label, description, and timeline while
the copied markup stays aligned. Repeated state transitions check that messages
and timeline steps are not duplicated or left behind.

The native variant checks use the controls. Native `staticColor` updates use
explicit legacy `prop-update` messages to check sorting and unset removal at
the frame boundary. On `main`, that picker exposes only "None" because the
unset-option branch does not use curated workbook options without a catalog.
This baseline does not claim that selecting white or black through the native
picker works. Native/mobile image playgrounds are no longer in future rollout
scope. Retain these legacy checks until their cache-gated retirement; do not
add native activation work to the new shell.

The React/RSP stand-ins expose the final render tree, and the SWC stand-ins are
custom elements. These tests do not validate real-package styles, contexts,
or component-specific interaction. They supplement the existing axe and ARIA
checks; they do not replace them. AI is not active in this production baseline.
Its real-package and nested-target checks belong to the adapter/activation
stages of the [rollout design](../../.ai/docs/specs/2026-11-23-playground-rollout-design.md).

The activation checks also cover early shell loading, visible parent errors
with usable controls/copied code, removal/navigation cleanup, and cached
legacy SWC and RSP parents using fresh helpers and their real legacy documents.
The reverse cache combination loads a fresh parent with the frozen pre-activation
RSP helper, checking initialization and typed controls without requiring new exports
at the helper's existing URL.
The RSP compatibility canary checks boolean, text, and numeric controls plus
theme updates. Runtime-preparation failures are checked against the original
fetch or missing-export message in the parent alert.
`playground.spec.js` uses the real shared shell and adapter with package
stand-ins, including a dark-mode contrast check while snippet inputs are pending.

For actual SWC packages with committed snippets/catalogs, run:

```bash
PLAYGROUND_REAL_PACKAGES=1 npx playwright test \
  test/a11y/blocks/playground-parity.spec.js --project=chromium \
  -g 'real SWC packages' --workers=1
```

This opt-in check covers button, conversation-turn, response-status, prompt-field,
message-sources, popover, tooltip, and link. Its workbook rows are deterministic
fixtures, not an inventory of live authored pages.

Record local loading evidence separately, with no concurrent validation jobs:

```bash
PLAYGROUND_BENCHMARK_OUTPUT=/tmp/playground-loading.json \
PLAYGROUND_BENCHMARK_LABEL=after npx playwright test \
  test/a11y/blocks/playground-parity.spec.js --project=chromium \
  -g 'SWC activation loading measurements' --workers=1
```

The probe uses actual SWC packages for button/badge, one warm-up, five fresh
contexts, disabled browser network cache, and deterministic workbook/catalog/
snippet responses. It excludes AEM live-reload resources. The JSON includes
the HEAD revision, measured-diff fingerprint, per-request timings/status/errors,
request/encoded-byte totals, and first observable ready preview time. Readiness
means an upgraded root and loaded linked stylesheets, not first paint or LCP.
Font-transfer deduplication and CDN variability affect comparisons. Phase 5
uses measurements and review, not an inherited numerical pass/fail budget.
This is not a deployed performance or all-routes acceptance check.

### Shared playground shell harness

`blocks/playground-shell.spec.js` uses `fixtures/playground-shell.html` to
register real iframe documents at `/blocks/playground/preview/index.html`.
It imports the actual coordinator and leaves both endpoints' message handlers
intact. This fixture is a protocol harness, not an EDS block fixture, so it
does not run page decoration or import global site styles.

Only the SWC adapter module and remote font stylesheet are replaced.
The test adapter makes property values, types, themes, mount counts, and
failures observable in the real frame. Raw-shell tests wait for readiness
before sending bootstrap messages; a parsed loading status alone does not
prove that the module's listener is installed.

```bash
npm run test:a11y -- test/a11y/blocks/playground-shell.spec.js
```

Coverage includes queued isolated updates, same-origin sibling and
different-origin parent rejection, arbitrary adapter-URL rejection, duplicate
initialization, navigation invalidation, visible errors, axe, and the shell's
ARIA tree. The outside-origin case uses `127.0.0.1` for the parent and
`localhost` for the shell. These tests do not activate the new parent path or
prove real-package loading, deployed CORS/CSP, or sandbox isolation. Those
remain separate adapter and activation gates.

### Unused playground adapters

`blocks/playground-adapters.spec.js` reuses the shell fixture with explicit
models and prepared pinned runtimes. It imports the actual adapters, shared
state updater, runtime builder, and both message endpoints. Only remote
package/stylesheet responses are replaced by `playground-adapter-mocks.js`.

Coverage includes SWC conversation/response-state updates and exact copied-HTML
parity, isolated typed RSP controls, AI nested targets and shared-context
mapping, themes, visible stylesheet failures, axe, and a frame-content ARIA
snapshot. The lightweight package stand-ins do not prove vendor rendering,
styling, context internals, or component interaction.

```bash
npm run test:a11y -- test/a11y/blocks/playground-adapters.spec.js
```

For a disposable real-package loading probe, open
`fixtures/playground-shell.html` without package routes and call its
`window.playgroundHarness.add(id, { model, runtime, sandbox: 'allow-scripts' })`.
Prepare RSP runtime data with `buildRspRuntime(model, manifest)` in the parent;
SWC needs authored markup but no runtime descriptor. The fixture applies the
optional sandbox before `src`. Observe visible rendered content as well as
`mounted`, `errors`, and browser resource failures. A mounted notification alone
does not prove an asynchronous React render completed.

Local Chromium probes loaded real packages, including S2 illustrations, and
verified parent-DOM/local-storage denial in opaque S2/AI frames. They do not
approve deployed CORS/CSP, Firefox/WebKit, full route/interaction coverage,
or production sandbox activation. The
[sandbox plan](../../.ai/docs/plans/2026-11-24-playground-sandbox.md#task-2-prove-that-the-opaque-origin-sandbox-can-load-the-real-runtime)
records their evidence and outstanding gates.

## File structure

| Path | Purpose |
| --- | --- |
| [`axe-test.js`](./axe-test.js) | Shared Playwright `test`/`expect`, extended with a `makeAxeBuilder` fixture (consistent WCAG 2.2 tags). |
| [`block-a11y.js`](./block-a11y.js) | Shared `gotoBlock()` and `formatViolations()` utilities used by every block spec. |
| [`mocks.js`](./mocks.js) | Reusable mock HTML/JSON for blocks that fetch remote data at runtime. |
| [`blocks/<name>.spec.js`](./blocks/) | One file per block — the light-mode, accessibility-tree, and dark-mode tests. |
| [`fixtures/<name>.html`](./fixtures/) | One fixture per covered block — the isolated page each spec loads. |
| [`custom-components/<name>.spec.js`](./custom-components/) | One file per shared `deps/se/se.js` element. |
| [`fixtures/custom-components/<name>.html`](./fixtures/custom-components/) | One fixture per shared custom element. |
| [`coverage.spec.js`](./coverage.spec.js) | Fails if a block under `blocks/` (repo root), or a `deps/se/se.js` custom element, has no matching spec file, unless explicitly exempted. |
| [`accessibility.homepage.spec.js`](./accessibility.homepage.spec.js) | Scans the real, live-proxied homepage rather than an isolated fixture. |

## Adding a new block

See the [`create-new-block`](../../.ai/skills/create-new-block/SKILL.md) skill's "Accessibility tests" step for the full walkthrough — fixture template, spec template, and route-mocking example.
