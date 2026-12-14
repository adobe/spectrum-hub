# Incremental playground rollout

Updated: December 14, 2026. Tracking ticket: SPDOCS-680.

## Current cleanup decision

Phase 8 cleanup is implemented on this branch, rebased onto `main`, before the
deferred phase 7 sandbox work. This records repository state, not deployment.
The user confirmed that native image routes are unused and the CDN has been
invalidated. On December 8, they explicitly accepted breaking already-open
legacy tabs. A reload may be required; old-tab compatibility is no longer a
retention gate. No rollback duration was specified. A legacy rollback must
restore the matching deleted files, routing fields, and exports together.

SWC and RSP already use the shared shell on this branch's `main` base.
The phase-specific sections below record earlier rollout boundaries and evidence,
not the current presence of legacy files. Phase 8 does not merge the sandbox
proof branch, enable isolation, or resolve its browser/deployment gates.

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
is `f4a33f6f`. That slice leaves its shell and coordinator unused by production parents.

Phase 4 is merged into `main` through
[#234](https://github.com/adobe/spectrum-hub/pull/234) at `af898e5b`.
Phase 5 merged through [#235](https://github.com/adobe/spectrum-hub/pull/235)
at `f065a690`, and phase 6 through
[#236](https://github.com/adobe/spectrum-hub/pull/236) at `61157b1c`.
Both are included in this branch's `main` base. SWC and RSP use the shared
shell; phase 8 removes native previews and legacy routing.
The later [#250](https://github.com/adobe/spectrum-hub/pull/250) selects AI
from the export-keyed RSP roster regardless of page route.
Sandbox permissions remain unchanged. Phase 7 remains deferred.

Source commits combine production changes and tests. Extract only the work
owned by each rollout phase rather than applying the entire refactor commit.
This design does not authorize publication. Do not push or open PRs until
requested.

## Release boundaries

The table and phase-specific implementation sections record each slice's
original boundary. The current cleanup decision and source status above take
precedence over historical references to unused modules or retained legacy paths.

| Phase | Scope | Production effect |
| --- | --- | --- |
| 1 | Control-parity tests and rollout contract | None |
| 2 | Runtime manifest generation and compatible package pins | No runtime activation |
| 3 | New preview shell and coordinator at distinct URLs | Published but unused |
| 4 | SWC and RSP S2/AI adapters | Published but unused |
| 5 | Parent pipeline and SWC activation | RSP retains its legacy path |
| 6 | RSP S2/AI activation | S2 always; AI selected by the export-keyed RSP roster |
| 7 | Sandbox activation and preview-specific policy | Isolate previews after browser, deployment, and interaction gates pass |
| 8 | Legacy cleanup before phase 7 | Remove retired contracts; old tabs may require reload |

Split an adapter stage further if it is not independently reviewable. Keep the
tests and owning documentation with each implementation change.

Phase 6 activated RSP AI with the shared RSP runtime, not the legacy renderer.
S2 and AI share compatible S2 and React versions and the same S2 contexts
within a frame.

Native/mobile image playgrounds are no longer required. Do not introduce an
image adapter or activate native routes on the new shell. Phase 8 removes their
legacy viewer and compatibility tests under the retirement decision above.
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
compatibility. The [owning contract](../../../deps/docs/PLAYGROUND-CONTRACT.md#shared-shell)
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
interaction checks, deployment headers, and measured loading review remain
activation gates.

Initialization errors distinguish `fragment-parse`, `runtime-import`, and
`mount`. The shell preserves the adapter's phase in its visible alert and
parent notification. Untagged initialization failures still use `mount`.
Adapter errors retain the original exception as their `cause`; the first
reported failure remains authoritative.

### Phase 5: parent pipeline and SWC activation

The parent builds a cloneable model from the existing workbook, catalog,
snippet, and control policies. One lazily created, page-owned coordinator
shares parent JSON/text reads across all implementations. Only SWC registers
frames and uses its authenticated channel for initialization and updates.

Fresh SWC parents select `blocks/playground/preview/index.html` locally.
The implementation registry keeps its legacy `shell` fields, so a cached
legacy parent using a fresh registry still selects its compatible document.
RSP and native frames retain their legacy URLs and messages. The RSP runtime
manifest is not requested.

Registration precedes navigation and attachment. The shell can load while
inputs are pending; controls and copied code stay in the parent. Failures
retire and remove the frame, show a parent alert with the failure phase, and
leave available controls and copied code usable. The SWC adapter starts styles
before waiting for component definitions and loads snippet-state only for
conversation-turn and response-status.

Lazy frames do not spend their startup deadline waiting below the viewport.
The deadline starts when a lazy frame intersects, loads, or authenticates,
whichever occurs first. Non-lazy frames retain the registration-time deadline.
Nonpersisted `pagehide` releases the page coordinator and shell adapter;
persisted `pagehide` retains both for back-forward-cache restoration.

Local Chromium checks exercise actual SWC packages for button,
conversation-turn, response-status, prompt-field, message-sources, popover,
tooltip, and link. Deterministic desktop/mobile tests cover typed and early
updates, frame isolation, errors, removal/navigation, dark loading contrast,
copied-state parity, and a cached legacy SWC document with the unchanged registry.
These checks do not prove every authored route or deployed cache combination.

**Loading evidence:** Use measurements and human review, not the inherited
request-reduction and 5% timing budget. That budget was not justified for this
SWC-only slice. The local two-frame button/badge probe uses actual SWC packages,
one warm-up, five fresh contexts, disabled browser network cache, deterministic
input data, and no concurrent validation jobs:

| Metric | Legacy baseline | Latest phase 5 sample |
| --- | --- | --- |
| Requests, median | 219 | 225 |
| Encoded bytes, median | 868,233 | 453,587 |
| First observable ready preview, median | 315 ms | 257.5 ms |
| First observable ready preview, range | 293.3–380 ms | 255.2–324.8 ms |

The additional six requests reflect the shared shell/adapter module graph
replacing legacy transport. Do not interpret the byte or timing differences
as established gains: repeated clean phase 5 samples also measured a 541.5 ms
median, and repeated font transfers vary from zero to about 214 KB each.
The latest trace contains no failed requests or HTTP errors. Readiness means
an upgraded root and loaded linked stylesheets, not paint or LCP. The opt-in
probe records per-request timings/status and a measured-diff fingerprint;
commands and limits are in the [test guide](../../../test/a11y/README.md#playground-rollout-parity).

**Remaining activation gates:** The live components workbook returned HTTP 401
during inventory. Obtain an authorized authored-route inventory, confirm
same-origin deployment behavior and supported old/fresh cache combinations,
and review real-page loading and interactions before publication. No deployment
or sandbox isolation is claimed by this local implementation.

### Phase 6 prerequisite: RSP extraction and runtime pin alignment

Phase 6 owns connecting RSP discovery, extraction, and their daily workflow to
the committed manifest's S2/AI package pins before production previews consume
that manifest. Regenerate affected catalogs and export data from those same
package versions. Verify that the runtime's S2, AI, and React pins remain
compatible. A mismatch blocks RSP activation; do not fall back to floating or
latest package versions.

This prerequisite is implemented: the daily workflow resolves compatible pins,
discovers the roster, generates the locked manifest, and strictly extracts
catalogs from those pins. Phases 5 and 6 are merged; the following compatibility
notes describe their historical rollout boundary, not a current legacy fallback.

Phase 6 implementation is based on the preserved `refactor-playground` source
at `26ea9c7821026e54ba611008684b40dc8be70cfa`, following the phase-specific
source boundaries in this document. Fresh RSP parents use the shared preview
shell and receive the pinned runtime descriptor. Native frames remain legacy.
AI runtime source is selected when the export-keyed RSP roster identifies the
component as AI-owned, regardless of the page route.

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

Phase 7 does not own legacy deletion. Phase 8 now proceeds first under the
explicit old-tab breakage decision above. Sandbox activation remains independently
gated on real-package browser behavior, permissions, and deployment headers.

### Phase 8: legacy cleanup

The following cleanup is implemented on this branch. Retained-runtime and
parity checks were rerun after the rebase on December 14. This is not a
production publication or sandbox-acceptance claim.

Remove `deps/swc/playground/index.html`, `deps/rsp/playground/index.html`, and the
native image viewer at `blocks/playground/index.html`. Remove their exclusive
window-message, theme, query-parameter, and unpinned stylesheet helpers.
Remove registry `shell` fields, legacy parent messaging/fallback branches,
the compatibility fetch cache and its exports, the one-argument sheet reader,
and the native catalog exemption. Retired or unsupported implementations are
logged and removed before any input fetch or iframe creation.

Keep the shared shell, coordinator, adapters, pinned manifest pipeline,
snippet-state updater, shared CSS, and composition/property helpers still
imported by the active runtime. Remove only the legacy renderer and import
specifier exports from the shared RSP tree utility.

Delete compatibility-only tests and frozen cached-consumer fixtures. Preserve
shared-shell interaction, typed-value, copied-code, theme, failure, accessibility,
navigation, and teardown coverage. Check that supported parents do not request
retired runtime paths. This phase makes no production deployment or isolation claim.

## Compatibility boundaries

Before phase 8, legacy frames used `preview-ready`, `markup-request`, `markup-response`, and
unidentified property/theme messages. New frames use `shell-ready`,
`preview-init`, and frame-identified messages. Do not connect incompatible parent
and frame versions.

Earlier phases retained legacy URLs, routing fields, and exports for cached
parents and exercised mixed-version combinations. Phase 8 intentionally ends
that compatibility under the user-approved retirement decision. Do not redirect
a legacy frame URL to a new-protocol document or silently restore a legacy fallback.
Rollback requires a coherent legacy revision, not a parent-only rollback.

## Parity gates

The phase 1 tests originally exercised legacy frames and their property-application
code. Current parity tests exercise the shared parent, shell, and adapters.
Mock external package responses, not application frames or message handlers.

Canaries cover isolated frame updates, boolean values, freeform text, numeric
RSP props, overlay-trigger ownership, SWC attribute removal, and themes.
RSP package stand-ins expose the tree passed to
`createRoot().render()`; this checks prop delivery, not real-library styling or
context behavior.

Phase 8 removes the retired native image canaries and replaces native parent
fallback coverage with rejection before input loading or frame creation.

AI rendering is not a passing production-baseline claim in stage 1. Carry its
nested target, parent/sibling composition, PixelLoader, shared-context, and
copied-code expectations into the RSP adapter and activation stages.

Before each activation, inventory the authored playground routes and controls,
verify their expected export/prop owner, run real-package browser checks, and
check accessibility and measured loading evidence. Transport canaries alone do not prove
that every published component renders correctly.
