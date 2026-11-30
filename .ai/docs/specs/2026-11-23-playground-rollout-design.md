# Incremental playground rollout

Updated: November 30, 2026. Tracking ticket: SPDOCS-680.

## Source and branch policy

Preserve [#178](https://github.com/adobe/spectrum-hub/pull/178) and the
`refactor-playground` branch as the implementation source. The repaired local
source is commit `26ea9c7821026e54ba611008684b40dc8be70cfa`. The PR last referenced
an older head; verify its live state before PR-dependent work. Do not overwrite
either source while extracting work.

Phases 1 and 2, the snippet-state fix, and phase 3 are merged into `main`
through [#230](https://github.com/adobe/spectrum-hub/pull/230),
[#231](https://github.com/adobe/spectrum-hub/pull/231),
[#232](https://github.com/adobe/spectrum-hub/pull/232), and
[#233](https://github.com/adobe/spectrum-hub/pull/233). Phase 3's merge commit
is `f4a33f6f`. Its shell and coordinator remain unused by production parents.

Phase 4 is implemented locally on `pg-adapters`, rebased onto `main` at
`f4a33f6f`. It retains the merged phase 3 work and adds unused SWC and RSP S2/AI
adapters. Phases 5 through 8 remain planned. Confirm the next branch base
before continuing; this design does not choose bases for later slices.

Source commits combine production changes and tests. Extract only the work
owned by each rollout phase rather than applying the entire refactor commit.
This design does not authorize publication. Do not push or open PRs until
requested.

## Release boundaries

| Phase | Scope | Production effect |
| --- | --- | --- |
| 1 | Control-parity tests and rollout contract | None |
| 2 | Runtime manifest generation and compatible package pins | No runtime activation |
| 3 | New preview shell and coordinator at distinct URLs | Published but unused |
| 4 | SWC and RSP S2/AI adapters | Published but unused |
| 5 | Parent pipeline and SWC activation | RSP retains its legacy path |
| 6 | RSP S2/AI activation | S2 always; AI only on exact `patterns` page segments |
| 7 | Sandbox activation and preview-specific policy | Isolate previews after browser, deployment, and interaction gates pass |
| 8 | Cache-gated legacy cleanup | Remove only retired compatibility contracts |

Split an adapter stage further if it is not independently reviewable. Keep the
tests and owning documentation with each implementation change.

RSP AI activation remains planned for phase 6. Introduce it with the new RSP
runtime rather than implement it twice on both renderers. S2 and AI must share
compatible S2 and React versions and the same S2 contexts within a frame.

Native/mobile image playgrounds are no longer required. Do not introduce an
image adapter or activate native routes on the new shell. Keep existing legacy
image URLs and their compatibility tests until phase 8's retirement gates pass.
Images and illustrations inside SWC or RSP components remain supported content.

### Phase 2: additive runtime tooling

Add the runtime-manifest builder, generator, fixed S2/AI source configuration,
version file, generated manifest, and contract tests. The manifest records
concrete package and React versions, export entries, selected stylesheet graphs, and AI's S2
support imports. Keep the source branch's pins when regenerating this slice.

Do not change component discovery, prop extraction, daily workflows, catalogs,
or preview consumers in this phase. Nothing imports the manifest in production.
The existing extraction and legacy previews retain their current version
selection. Wiring extraction to the manifest is a later activation prerequisite,
not part of phase 2. Phase 6 owns that work before RSP S2/AI activation.

`deps/rsp/version.json` owns the phase 2 pins: S2 `1.8.2`, AI `0.5.2`, and
React/ReactDOM `19.3.1`. The manifest keeps self-contained version metadata
derived from the same resolved pins; it is not the version authority.

Regenerate with `node deps/rsp/generate-playground-runtime-manifest.js --locked`
to retain the version-file pins and write only the manifest. Use `--check` to
verify byte-for-byte reproducibility without writing either artifact. Both modes
read published package files at exact versions and reject missing or floating
pins, mismatched package metadata, an incompatible AI S2 dependency, and React
peer incompatibility. Missing graphs or required CSS also fail generation.

Unlocked generation resolves compatible versions once and builds the graph
before staging and publishing both artifacts. On publication errors, restore
any replaced artifact; report retained recovery backups if rollback also fails.
This guards command failures, not process crashes or concurrent generator runs.
Use locked generation for this slice. No discovery, extraction, daily workflow,
catalog, or preview consumer reads the new version file in phase 2.

### Before phase 3: SWC snippet-state parity

Keep the shared snippet-state helper, its legacy-preview integration, copied
HTML updates, and dependent tests together in a separate fix on `pg-runtime`.
The tests import the helper and assert its script-free output, so they do not
belong on the independently runnable `pg-tests` branch.

Conversation-turn and response-status use the same state updates in the live
preview and before code serialization. Copied HTML represents the selected
state without playground-only scripts. This fix changes the legacy SWC path,
not the inactive runtime manifest or the new shell.

The user confirmed these snippet changes are not live yet. Do not retain inline
script fallbacks for cached previews for this slice. The general compatibility
requirements for the later runtime rollout still apply.

### Phase 3: unused shell and coordinator

Use the [sandbox implementation plan](../plans/2026-11-24-playground-sandbox.md)
for the detailed tasks. Its task numbers are not rollout phase numbers.

The new shell is `blocks/playground/preview/index.html`. Its bootstrap requires
the parent window, exact deployment origin, registered frame ID, protocol
version, and one transferred port before it imports an adapter. Adapter paths
come from the shell's local implementation allow-list, not initialization URLs.
The page coordinator is a factory with no import-time singleton or observer.
It owns representation-aware resource caching, registration, queued typed
updates, theme broadcasts, errors, and a 30-second startup deadline.

Initialization is one-time. Subsequent iframe loads retire the connection
instead of reinitializing a navigated document. Removal, explicit unregister,
and teardown release registrations and ports. Retired callbacks cannot affect
a replacement registration.

The unit suites cover both endpoints and asynchronous lifecycle failures.
`test/a11y/blocks/playground-shell.spec.js` exercises the real shell and
coordinator with test adapters, including sibling/foreign-parent rejection,
frame isolation, navigation, visible errors, axe, and the accessibility tree.
This proves transport behavior, not real SWC/RSP loading or opaque-origin
compatibility. The [owning contract](../../../deps/docs/PLAYGROUND-CONTRACT.md#unused-shared-shell-phase-3)
documents the API and same-origin deployment assumption.

Production parents, legacy frame URLs, routing, and manifest consumers are
unchanged. No real adapter or sandbox is introduced in this phase.

### Phase 4: unused adapters

The unused SWC adapter reuses `deps/swc/playground/snippet-state.js` for
conversation-turn and response-status and owns observer setup and cleanup.
Snippet scripts and executable event attributes are removed. The existing
popover dismiss interaction uses an explicit listener, not inline evaluation.
Relative snippet assets resolve against the SWC module directory.

The unused RSP adapter receives prepared runtime descriptors from the pure
`buildRspRuntime(model, manifest)` helper. It preserves nested AI targets,
native and mixed children, overlays, typed props, themes, and cleanup.
Legacy composition helpers stay unchanged. S2 exports and support contexts
share one pinned bundle; AI externalizes S2 imports to that exact instance.
Illustration bundles externalize only their S2 context module, avoiding both
duplicate contexts and raw CSS imports in browser JavaScript. No live/latest
version fallback is introduced.

Adapter unit tests and real-frame tests cover these contracts. The frame tests
replace remote packages, not application handlers, and do not establish
real-library styling or interaction parity. A separate local Chromium probe
rendered real SWC, S2, AI, and S2 illustration examples, including opaque-origin
frames. Local AEM module responses returned `Access-Control-Allow-Origin: *`;
opaque S2/AI frames denied parent-DOM and local-storage access with
`SecurityError`. This is limited localhost evidence, not deployment approval,
complete interaction coverage, or Firefox/WebKit proof.

These preparations leave production parents on legacy frames and do not
enable sandboxing outside the test harness. Route inventory, package-level
interaction checks, deployment headers, and request/loading budgets remain
activation gates.

Initialization errors distinguish `fragment-parse`, `runtime-import`, and
`mount`. The shell preserves the adapter's phase in its visible alert and
parent notification. Untagged initialization failures still use `mount`.
Adapter errors retain the original exception as their `cause`; the first
reported failure remains authoritative.

### Phase 6 prerequisite: RSP extraction and runtime pin alignment

Phase 6 owns connecting RSP discovery, extraction, and their daily workflow to
the committed manifest's S2/AI package pins before production previews consume
that manifest. Regenerate affected catalogs and export data from those same
package versions. Verify that the runtime's S2, AI, and React pins remain
compatible. A mismatch blocks RSP activation; do not fall back to floating or
latest package versions.

Phase 4's unused adapters do not satisfy this gate. Phase 5 retains legacy RSP
frames and does not activate the RSP manifest. Preserve legacy consumer
compatibility while preparing the phase 6 pipeline.

### Phase 7: sandbox activation

After phases 5 and 6 activate the new runtime, isolate its previews with
`sandbox="allow-scripts"` without `allow-same-origin`. Use the prepared,
authenticated message channel for initialization, properties, themes, and
explicitly approved actions. Keep controls, code copying, and ordinary site
navigation in the parent.

Before enabling isolation, prove real SWC and RSP S2/AI loading in
Chromium, Firefox, and WebKit. Verify required CORS and preview-specific CSP
through the actual deployment layer. Confirm the intended link, form, download,
and clipboard behavior with the user; those permissions are not approved by
this plan.

Gate activation on denied parent-DOM and site-storage access, preserved allowed
interactions and accessibility, navigation/teardown cleanup, and measured loading
budgets. Record baselines and agree on limits before activation; no numeric
performance threshold or deployment-header configuration has been selected.
Stop if deployment requirements cannot be met. Do not silently add same-origin
permission or an automatic unsandboxed fallback.

Phase 7 does not remove legacy URLs or compatibility contracts. Phase 8 remains
separately gated on cache, open-tab retirement, and an agreed rollback window.
No cache duration or rollback window has been selected.

## Compatibility boundaries

Legacy frames use `preview-ready`, `markup-request`, `markup-response`, and
unidentified property/theme messages. New frames use `shell-ready`,
`preview-init`, and frame-identified messages. Do not connect incompatible parent
and frame versions.

Keep legacy frame URLs, routing fields, and imported exports usable while cached
parents can request them. Publish incompatible modules at distinct URLs. A fresh
routing module must not redirect a cached legacy parent to a new-protocol frame.

Before activation, exercise supported old/fresh parent, routing, helper, and
frame combinations. Before cleanup, confirm browser/CDN freshness and stale
windows, open-tab retirement, and the rollback window. A timer alone does not
prove that running legacy consumers are retired.

## Parity gates

The phase 1 tests exercise the existing parent, real legacy frame documents,
and their production property-application code. Mock external package responses,
not the frame documents or the application's message handlers.

Canaries cover isolated frame updates, boolean values, freeform text, numeric
RSP props, overlay-trigger ownership, SWC attribute removal, native image
variants, and themes. RSP package stand-ins expose the tree passed to
`createRoot().render()`; this checks prop delivery, not real-library styling or
context behavior.

Native variant changes use the controls; native `staticColor` sorting and unset
removal use explicit legacy messages. The legacy picker exposes only "None"
without a catalog, even when the workbook curates colors. This is an existing
control-resolution limitation, not passing UI coverage. Native image previews
are now retired from future rollout scope, so retain these only as legacy
compatibility canaries rather than planning new native controls.

AI rendering is not a passing production-baseline claim in stage 1. Carry its
nested target, parent/sibling composition, PixelLoader, shared-context, and
copied-code expectations into the RSP adapter and activation stages.

Before each activation, inventory the authored playground routes and controls,
verify their expected export/prop owner, run real-package browser checks, and
check accessibility and request budgets. Transport canaries alone do not prove
that every published component renders correctly.
