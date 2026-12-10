# Playground contract

How [`blocks/playground/`](../../blocks/playground/) turns a catalog row into a control, and the naming rules the whole pipeline is keyed on.

This covers the **consumer** side. The row shape itself is documented once, in [DATA-CONTRACT.md](./DATA-CONTRACT.md), and per-implementation extraction in [deps/rsp/README.md](../rsp/README.md) and [deps/swc/README.md](../swc/README.md). Where a file is the authority on an override or alias, see [STATUS-FILES.md](./STATUS-FILES.md).

## Where each answer comes from

Four independent sources, merged in `init()`:

| Source | Answers |
| --- | --- |
| Block metadata on the authored page | which `implementation` and which `component` |
| AEM workbook (`?sheet=components`, `?sheet=controls`) | **which** props appear, in what order, and which widget each uses |
| `deps/<impl>/data/*.json` | **what kind** each prop is and **what values** it offers |
| `deps/<impl>/playground/snippets/<slug>.*` | what the preview renders |

The division matters: **the workbook is the allow-list, the catalog is the vocabulary.** Button's RSP catalog holds 42 props; its page shows 8. Letting the catalog decide which controls exist would put every `aria-*` and `onKeyDown` on the page, and would leave ios/android — which have no catalog at all — with nothing.

Legacy preview shells request snippet markup only from a same-origin parent and accept
markup responses and property updates only from that parent window with a matching
origin (protocol, hostname, and port). Cross-origin embedding cannot supply markup
or property updates. SWC snippets can execute
JavaScript, so their checked-in scripts are trusted site code, not user content.
Fresh SWC parents instead send prepared markup through the authenticated shared
shell channel below. Its adapter removes scripts and executable event attributes.

Conversation-turn and response-status share their state updates through
[`snippet-state.js`](../swc/playground/snippet-state.js). The preview observes
changes to the root's `type` and `status` attributes. The code builder applies the
same updates before serialization, so displayed and copied HTML reflects the
selected message, labels, descriptions, and steps without playground-only scripts.
Both the parent and SWC preview dynamically import the helper only for these two
SWC examples, which
[`stateful-components.js`](../shared/playground/stateful-components.js) names once
for both sides — the parent reads it by component slug, the adapter by element tag.
The parent loads it alongside the playground inputs and passes
its updater factory into `buildSwcSnippet()`, keeping serialization synchronous.
Other SWC examples and RSP/native playgrounds do not request the helper.

### Prepared runtime manifest, not active input

[`rsp/playground/runtime-manifest.json`](../rsp/playground/runtime-manifest.json)
is generated for the later shared runtime. It records exact S2/AI/React pins,
export module descriptors, styles, and AI support imports. It is not a fifth
input to the current block, and legacy frames do not read it. Discovery,
extraction, and daily workflows remain unchanged in this additive phase.

[`rsp/version.json`](../rsp/version.json) is the version authority for this
prepared runtime only. Locked regeneration and check mode use its exact package
pins, validate metadata and compatibility, and derive the manifest's
self-contained version metadata from them. Check mode writes neither artifact.
Unlocked generation builds successfully before publishing both artifacts, with
rollback on publication errors. Existing catalogs and previews retain their
current version selection until Phase 6 activation.

The unused adapter shares S2 contexts across S2 and AI; pinned URLs alone
do not establish that identity. Phase 6 connects discovery and extraction to
the manifest's package pins and activates fresh RSP parents through the shared
shell. Runtime activation and mixed-cache compatibility checks remain separate
from sandbox activation in Phase 7.
Regeneration and check commands are in the
[RSP README](../rsp/README.md#additive-playground-runtime-manifest).

## Shared shell (phases 3 and 5)

[`preview/index.html`](../../blocks/playground/preview/index.html) was added
unused in phase 3. The local phase 5 implementation selects it for fresh SWC
parents only. RSP and native frames retain the legacy documents and messages;
the RSP manifest remains inactive. No sandbox attributes or deployment policies
are activated.

### Activating parent

`playground.js` creates one page-owned coordinator on first use and shares its
representation-aware reads across SWC, RSP, and native parent inputs.
`buildPlaygroundModel()` retains the existing control and serialization policies
and resolves titles, descriptors, snippet markup, and scalar initial values.
Freeform `"yes"`/`"no"` remains text; other boolean controls send booleans.
Absent values are omitted rather than sent as `undefined`.

Only SWC registers a disconnected iframe, assigns its frame-identified shell
URL, and attaches it before awaiting inputs. A visible loading status spans the
reserved layout while the iframe loads without being shown. The parent reveals
the iframe only after it has added or removed the controls column, so previews
without controls first appear at full width. Initialization sends the prepared
model once. Parent controls send typed channel updates; no markup-request
round trip or arbitrary adapter URL is involved. Parent errors include the
failure phase, remove the failed iframe, and preserve available controls and
copied code.

Copy code stays disabled until the initial snippet is populated. Input failures
leave it disabled; preview-only failures still allow copying available code.

The implementation registry's legacy `shell` fields remain unchanged.
Fresh SWC parents choose the new URL locally, so cached legacy parents importing
a fresh registry still receive their expected protocol. Keep legacy URLs and
exports until phase 8's cache, open-tab, and rollback gates pass.

`playground-data.js` retains the legacy `cachedFetch()` and `clearFetchCache()`
exports and the one-argument `fetchPlaygroundSheets(url)` call for cached parents.
That path shares normalized sheets and evicts failed reads so callers can retry.
Fresh parents pass the coordinator as the second argument and bypass the legacy
cache. They share normalized rows for each cached worksheet response; fresh
responses are normalized separately. Weak keys do not keep workbook objects alive.
Phase-8 TODOs mark the compatibility cache and direct-fetch path for removal.

### Coordinator ownership

[`createPlaygroundCoordinator()`](../../blocks/playground/playground-coordinator.js)
creates one coordinator per owning page. Importing the module creates no
singleton, listener, or observer. The caller owns its lifetime.

| API | Contract |
| --- | --- |
| `json(url)`, `text(url)` | Share concurrent reads by URL and representation. Reject failed HTTP, parsing, and network operations; evict failures so the next call can retry. |
| `register(iframe, options)` | Require a unique iframe and string `frameId`. Accept `initPromise` or `init`, plus optional `onMounted`, `onError`, and `onDiagnostic` callbacks. Return a registration-scoped unregister function. |
| `update(iframe, { property, attribute, value, controlType })` | Queue updates until connected. Preserve booleans, finite numbers, strings, and `null`; normalize `"yes"`/`"no"` to booleans except for `textfield` and `slider`. Ignore absent values or retired frames; throw on malformed active updates. |
| `broadcastTheme()` | Send `"dark"`, `"light"`, or `null` from the theme root's forced-scheme classes. One observer also broadcasts root class changes and prunes removed frames. |
| `size` | Count active registrations. |
| `destroy()` | Unregister all frames, close ports, clear timers/cache, and disconnect the page listener and observers. Repeated calls are safe. |

Successful JSON reads reuse the same parsed value, including object identity,
for each URL until the coordinator is destroyed. Treat shared JSON as read-only.

Register a disconnected iframe before starting its initial navigation and
appending it. Its URL must include `?frame=<encoded-frame-id>`. Do not attach
the coordinator to an already-loaded document: the first `load` is its initial
shell load, and a subsequent `load` retires the connection with a navigation
error. To restart, create and register a new frame rather than reconnecting
the navigated document.

Registration starts a 30-second mount deadline for non-lazy frames. For lazy
frames, the deadline starts at first intersection, initial document load, or
authenticated readiness, rather than while waiting below the viewport. One
coordinator-owned intersection observer tracks pending lazy frames and stops
observing them when their deadline starts or registration retires.
Successful mounting cancels the deadline.
Initialization rejection, connection failure, navigation, and startup
timeout reach `onError({ type, frameId, phase, message })`; without `onError`,
the coordinator logs the diagnostic through `console.error`. The activating
parent must provide visible error handling. Explicit unregister removes the
parent connection, not the iframe itself. The caller owns frame removal;
the shell releases its adapter on nonpersisted `pagehide` or explicit destruction.
The activating parent also destroys its page coordinator on nonpersisted
`pagehide`. Both retain their state for persisted back-forward-cache navigation.

### Bootstrap and port messages

The current deployment contract requires the parent and shell document URLs
to share an exact origin: protocol, hostname, and port. The shell derives its
trusted parent origin from its own URL, not a message field or referrer.
Preview and production deployment assumptions must still be confirmed before
activation. This is not an allow-list of all Adobe or AEM hosts.

The shell sends `{ type: "shell-ready", frameId, protocolVersion: 1 }`.
The coordinator matches the registered `iframe.contentWindow`, frame ID,
version, and expected origin before transferring one port in
`{ type: "preview-connect", frameId, protocolVersion: 1 }`. The shell accepts
that bootstrap only from `window.parent` with its exact trusted origin,
matching ID/version, and exactly one port. It then removes its window-message
listener. A frame ID routes messages; it is not a secret.

Ongoing commands and notifications use only the transferred port. Every
message carries its registered `frameId`:

| Direction | Message | Payload |
| --- | --- | --- |
| Parent to shell | `preview-init` | Once only: `model` with nonempty `component` and allow-listed `implementation`; optional `runtime` object or `null`. Adapter-specific fields are documented below. |
| Parent to shell | `prop-update` | A nonempty `property` and/or `attribute`, plus scalar `value` or `null`. |
| Parent to shell | `theme-update` | `scheme`: `"light"`, `"dark"`, or `null`. |
| Shell to parent | `preview-mounted` | Initialization and queued updates completed without failure. |
| Shell to parent | `preview-size` | Shared-shell SWC/RSP only. Positive safe-integer `height` in CSS pixels, measured from mounted content and shell padding. The parent applies it only to that registered iframe; existing CSS keeps its 300px minimum. |
| Shell to parent | `preview-error` | `phase` and `message` strings. The parent retires the failed registration. |
| Shell to parent | `preview-diagnostic` | A `message` string and optional diagnostic fields. |

Duplicate initialization cannot remount the adapter. Invalid in-session
initialization or commands produce a visible shell alert and an error notification.
Properties queue through asynchronous adapter loading and initialization;
themes retain the latest requested scheme. Failures stop mounting rather than
overwriting an adapter-reported error or announcing success.
A later initialization result or rejection does not replace an error the
adapter already reported or send another failure notification.

[`preview-message-contract.js`](../../blocks/playground/preview/preview-message-contract.js) owns adapter
selection: `swc` resolves to `deps/swc/playground/swc-preview.js`, `rsp` to
`deps/rsp/playground/rsp-preview.js`, relative to the shell's deployment base.
Native/mobile image playgrounds are no longer required; the new shell rejects
`ios` and `android`. Legacy image URLs remain available until cache-gated
retirement. Initialization must not contain `adapterUrl`, including inside `model`.
The shell never imports an adapter URL supplied by a message. The parent
exposes no generic fetch, evaluation, storage, navigation, or action commands.

### Adapter lifecycle and remaining gates

An adapter exports `init(context)`, which may resolve asynchronously to an
object with synchronous `update(message)`, `updateTheme(scheme)`, and `destroy()`
methods. Context contains `model`, `runtime`, `mount`,
`ownerDocument` (also named `document`), `reportError(phase, error)`, and
`reportDiagnostic({ message, ...fields })`. The shell destroys an instance
that finishes after teardown or failure. It also calls a usable `destroy()`
when rejecting an instance for missing lifecycle methods. Cleanup failures
are visible and logged rather than swallowed.

The coordinator prepares an opaque-origin bootstrap exception only for an
explicitly sandboxed registered frame without `allow-same-origin`. It accepts
that frame's `"null"` origin and uses `"*"` only for its port transfer.
Ordinary frames reject `"null"`. No sandbox is enabled by production parents.
The test harness can opt into it before navigation for loading probes.
Coordinator unit tests cover this exception and reject opaque readiness from
ordinary frames, frames with `allow-same-origin`, and foreign deployment URLs.

Real-frame tests use the actual shell and coordinator with deterministic
test adapters. They cover message boundaries and accessibility, not actual
SWC/RSP packages, deployed CORS/CSP, or storage/parent-DOM isolation.
Those remain gates in the [rollout design](../../.ai/docs/specs/2026-11-23-playground-rollout-design.md)
and [sandbox plan](../../.ai/docs/plans/2026-11-24-playground-sandbox.md).

## Component adapters (phases 4 and 5)

Phase 4 supplies both adapters; phase 5 selects only SWC outside the harness.
Both adapters receive `model.component`, `model.implementation`, and authored
`model.snippetMarkup`. SWC requires nonempty markup; RSP can render the selected
export without a fragment. `model.values` holds initial property values. The shell
owns queued updates and errors; adapters own their DOM, styles, theme listeners,
and component-specific lifecycle. Initialization failure releases acquired
resources before rejecting. Stylesheet load errors and React render errors
reach the visible shell and parent; secondary SWC definition failures and
recoverable React errors are diagnostics.

Initialization failures carry a phase that the shell preserves in its alert
and `preview-error` notification:

| Phase | Failure |
| --- | --- |
| `fragment-parse` | Missing or empty SWC markup, invalid RSP XML, a missing RSP target, or invalid selected-target property data. |
| `runtime-import` | SWC primary-component definition failure, missing or invalid prepared RSP runtime, failed module import, or a missing declared RSP export. |
| `mount` | Other initialization failures while applying values, attaching styles, or constructing/rendering the preview. Untagged adapter initialization failures also use this phase. |

Tagged adapter exceptions preserve the original error as `cause`. Secondary
SWC definition diagnostics also identify `runtime-import`. Asynchronous
stylesheet and React failures retain `stylesheet-load` and `render`;
adapter-module import failures retain `adapter-load`. These phases do not
replace a failure already reported by the adapter.

### SWC

[`swc-preview.js`](../swc/playground/swc-preview.js) defines snippet families
through the existing generated SWC component map and committed version.
Optional `model.descriptors` entries carry `property` and `attribute` names
used to apply initial `model.values` with the same helper as later updates.
The primary component must define successfully.
Stylesheet loading starts before definitions complete. The new shell uses the
system foreground color for readable loading/errors before SWC tokens arrive.

The adapter removes snippet scripts and inline event attributes before mounting.
It preserves the checked-in popover dismiss interaction with an explicit
listener and rebases relative `src` values against its SWC module directory.
Repository snippets remain trusted input; this is not a general HTML sanitizer.
Only native popovers receive native `showPopover()` calls, not custom elements
merely carrying an `open` attribute.

Conversation-turn and response-status dynamically import the existing shared
state updater; other SWC examples do not download it.
The adapter applies initial state, observes root `type`/`status` changes, and
disconnects that observer on destruction. Copied HTML uses the same updater.
SWC-specific divider sizing lives in
[`swc-preview.css`](../swc/playground/swc-preview.css), not legacy/global CSS.

### RSP S2/AI

[`rsp-preview.js`](../rsp/playground/rsp-preview.js) additionally requires the
resolved `model.componentTitle` and a prepared runtime. `model.runtimeSource`
selects `s2` or `ai` in the builder; `model.hasRealLabelProp` distinguishes a
real label prop from the label-to-children alias. `model.propsTitle` records
the catalog owner. The existing overlay metadata still determines which
configuration belongs on a trigger rather than the visible component.

The parent selects the AI runtime when the export-keyed RSP roster identifies
the component's package as `ai`, regardless of the page route. AI components
such as `AIButton` therefore use the same pinned runtime on component and
pattern pages. Other components retain the S2 runtime.

[`buildRspRuntime(model, manifest)`](../rsp/playground/build-preview-runtime.js)
is a pure helper for the future parent and current harness. It returns
`{ imports: { react, reactDom }, modules, styles, importMap? }`.
Each module descriptor has a pinned `url` plus either
`exports: [{ name, exportName }]` or a single `name`/`exportName`. The adapter
installs the import map before importing modules and validates requested
exports. It does not discover packages, fetch the manifest, or fall back to
latest versions.

S2 components and support exports share a bundle. AI externalizes its S2
imports to that exact bundle through the import map; PixelLoader retains its
loader entry point. S2 illustration bundles externalize only
`@react-spectrum/s2/icons/Icon.mjs`, mapped to the same bundle's
`IllustrationContext` and `createIllustration`. This keeps SVG modules bundled
without duplicating their context or importing raw CSS as JavaScript.
Illustrations are component content, not the canceled mobile image adapter.

The additive tree builder preserves PascalCase, nested update targets,
ancestors/siblings, mixed native/text children, and authored composite children
when no content override is supplied. Explicit label/children controls replace
target content; toggling an icon alone retains its authored children.
The parent reads initial control defaults from that same nested target using
the adapter's typed attribute decoder, including quoted `"{true}"` and `"{false}"`.
It imports the existing `findPreviewTarget` and `previewProps` exports so a
cached pre-activation `build-preview-element.js` remains compatible.
Copied RSP snippets retain its required parents and siblings while applying controls
to the selected component.
Explicit control values override authored attributes in copied code. Turning a
boolean off removes the SWC attribute but emits an explicit RSP `prop={false}`,
so omission cannot restore a component's true default. Clearing a control or
selecting an unset option removes its authored attribute; an undefined value
leaves it unchanged. Freeform `"yes"` and `"no"` remain strings.
Quoted numeric, boolean, and JSON expressions become typed props. Unset
sentinels are omitted, and icon/label aliases are resolved before initial render.
The adapter unmounts React and releases styles, the import map, sizing hooks,
and theme listeners on destruction. Existing legacy helpers remain unchanged.

`playground-adapters.spec.js` exercises the real shell and adapters with
deterministic remote-package responses. It establishes control delivery,
copied-state parity, and context URL mapping, not real-library interaction or
styling. The sandbox plan records separate localhost real-package probes;
deployed CORS/CSP, full route inventory, cross-browser accessibility and
interaction, measured loading review, and production activation remain pending.
The opt-in phase 5 tests separately exercise actual SWC packages locally for
eight representative snippets. They do not establish complete authored-route
coverage: the live workbook inventory request returned HTTP 401.
The [rollout design](../../.ai/docs/specs/2026-11-23-playground-rollout-design.md#phase-5-parent-pipeline-and-swc-activation)
records local loading measurements and the remaining activation gates.

## Rules the consumer follows

**Exactly one catalog is fetched: the page's own.** `fetchPlaygroundInputs` gates on
`implementation`, preventing one implementation's catalog values from being applied to
another.

**Options come from `values`, never from `type`.** `type` is a display string for [`blocks/table/table.js`](../../blocks/table/table.js) and nothing may branch on it. This is not stylistic: 72 rows across the two catalogs have a `type` containing quoted literals but no fixed option set, and `DisclosurePanel.labelElementType` carries 178 of them. A consumer that parsed `type` offered a picker of HTML tag names. `kind` decides booleans for the same reason.

Component-specific option overrides cover documented presets for an otherwise open-ended
type. RSP Avatar accepts arbitrary numbers and `<number>lh` strings, so its catalog has
no closed `values` list, but the playground picker offers the documented numeric sizes.
Keep these overrides scoped by implementation, component, and property so they cannot
leak into unrelated controls that share a property name.

**RSP snippet fragments use quoted JSX expressions.** The snippets must remain valid XML so the browser can preserve PascalCase names. Write numeric props as quoted expressions in the source, such as `size="{24}"`. The preview parser converts the expression to a number, and the code disclosure emits standard JSX as `size={24}`. A numeric-looking string without braces remains a string. Write boolean shorthand as an empty XML attribute, such as `isIndeterminate=""`; the preview treats it as `true`, and the disclosure emits `isIndeterminate`.

**`attribute` never crosses implementations.** Only SWC rows carry a DOM attribute. RSP
props are not attributes, so an RSP control's `attribute` is `null` and the apply path
uses the property name.

**A shell's CSS hook is derived, never read from the row.** Both shells share
[`preview-shell.css`](../../blocks/playground/preview-shell.css), whose `static-color`
rules give a `staticColor` preview its contrasting backdrop and clear the wrapper's
opaque background. `applySwcProp` reflects the SWC value onto the live element. RSP has
no attribute to reflect, so its shell mirrors the value onto `#mount` under a name
`mountAttributeName()` derives from the property. Content props
(`text`/`label`/`children`) are not mirrored, matching SWC, which sets `textContent`
rather than an attribute.

**The existence gate applies only to an implementation that ships a catalog.** `CATALOG_IMPLEMENTATIONS` is `{rsp, swc}`. A property absent from the catalog of an implementation that *has* one is a real gap and warns; ios/android are authored entirely from the workbook, so a missing row there is normal.

**An "unset" choice is derived from `optional`, which only SWC emits.** SWC declares attributes required by default, so `optional` is its rare, informative signal. TypeScript props are optional by default, so the same rule on RSP would put a spurious unset choice on 97% of controls. RSP's cases therefore name themselves explicitly in `playground-data.js` — a deliberate exception, not an oversight. See [deps/rsp/README.md](../rsp/README.md#required-not-optional).

**There are two unset labels and one meaning.** `NONE_OPTION` is a property that is simply off when absent; `DEFAULT_OPTION` is one the component works out for itself. Both lead their option list, so both land as the control's default, and every apply and serialize path omits the property rather than reflecting the sentinel. Compare with `isUnsetOption()`, never against one constant.

**An unset sentinel's value is opaque; only its label is readable.** The sentinels are
`__unset_none__` and `__unset_default__`, and they must not resemble real values.
`"default"` is a genuine enum member for seven RSP props
(`ColorSwatch.rounding`, `ColorSwatchPicker.rounding`,
`ContextualHelpPopover.padding`, `CustomDialog.padding`, `Popover.padding`,
`Slider.thumbStyle`, `RangeSlider.thumbStyle`), so it cannot serve as a sentinel.

Two rules follow. A control renders `optionLabel(value)`, never the value itself, so the sentinel is never shown; and the sentinel must never reach a URL — the generic image shell drops unset props from both its filename and its `alt` text, which is also what "absent" should mean there. `test/extractions/playground-data.node.test.js` guards the collision against the real catalogs, so a future upstream enum member that matches a sentinel fails a test rather than a page.

ColorArea's `xChannel` and `yChannel` must default to unset. The component derives both
from its value's color space and re-derives them when that space changes. Selecting the
first concrete option for each can produce an invalid pair and an empty preview.

**A required property gets a safe default instead, not an unset choice.** ColorSlider's `channel` looks like the same bug and is not: it is `required`, and unlike ColorArea's channels it is not inferred, so omitting it renders nothing too — an unset choice would trade one blank preview for another. `DEFAULT_OVERRIDES` in `playground-data.js` starts it on a value that suits `colorSpace`'s own default instead, ahead of any catalog `default`, because the constraint is between two properties and a per-prop `default` cannot express one. A reader can still select an invalid pair by hand; only filtering the channel options by the selected color space would prevent that, and the playground has no cross-control dependency today.

**A route may declare that its props live on another export.** RSP splits Tooltip's API in two: `Tooltip` renders the bubble, but `placement`, `trigger`, `delay`, `isDisabled`, `shouldFlip`, `containerPadding`, `crossOffset` and `shouldCloseOnPress` are all declared on `TooltipTrigger`. Reading the route's own catalog there gives six props, none of them a control, so every authored property was rejected and the page rendered no controls at all.

`propsOnTrigger` on the route's `OVERLAY_TRIGGERS` entry moves two things together, and they have to move together: which catalog is read (`propsOwner()`, used by `resolveComponentMeta`'s `propsTitle` and by the shell) **and** which element the props are applied to — the wrapper rather than the route's own element, in the live preview and the code disclosure alike. Reading the right catalog without moving the apply target would render controls that silently do nothing.

Text and children stay on the route's own element regardless: they are its content, not its configuration. `tooltip` is the only route that needs this — every dialog declares its own props.

**A component with no controls gets no controls panel.** Two mechanisms produce this,
and both are normal. Either the `playground-data` workbook in DA yields no properties for the page (an empty
`properties` cell or no row covering the implementation) or properties are authored and
the existence gate rejects every one because that implementation ships no catalog file
for the component. Current examples of the second case are SWC's `link`, which is utility
CSS classes rather than a component API and is absent from `components.json`, and RSP's
`field-label`, `help-text`, `color-handle`, and `color-loupe`, none of which are S2
exports.

A third route is possible but currently unexercised: a component whose catalog rows are
all `unknown` or `text` with no options would skip every control even with properties
authored. RSP's `SideNav` is one row set away from this route, with 16 such props and an empty
`properties` cell. `buildControlsPanel` returns `null` when nothing rendered, and the
layout appends only what exists—otherwise an empty panel keeps its fixed column and
labels a region containing nothing. No CSS is involved: `.playground-controls` is
`flex: 0 0 <fixed>` and `.playground-preview` is `flex: 1 1 auto`, so with the panel gone
the preview is the sole flex child and fills the row.

The exact number of no-controls pages is live content data, not a repository contract.
It changes with the AEM workbook, page metadata, and committed extraction catalogs, so
do not preserve a point-in-time total here unless an automated check also maintains it.

## Naming: the authored name is the thread

**Every lookup is keyed by the authored slug** — the snippet file, `OVERLAY_TRIGGERS`, the preview shell's sizing sets, and the workbook's `components` sheet. An implementation's own export name is resolved only where the export itself is needed:

- the esm.sh import and the code disclosure's tag name (RSP);
- the `deps/rsp/data/{Component}.json` filename.

The `export` field in generated
[`deps/impl-component-names.js`](../impl-component-names.js) records a name only
when the RSP export differs from the canonical name. Examples include
`action-group` mapping to `ActionButtonGroup` and `table` mapping to `TableView`.

Keying route-owned resources by the export name creates two keys that must remain in
sync. Keep snippets, trigger metadata, shell sizing, and workbook rows keyed by the
authored slug.

Three naming questions look alike and have three different homes — see [STATUS-FILES.md](./STATUS-FILES.md) for the full map:

| Question | Home |
| --- | --- |
| What does Figma call this? | `deps/component-aliases.json` |
| What do I import and render? | `export`, in `deps/impl-component-names.js` |
| Where does the public doc page live? | `upstreamName`, in the alias and override files — surfaced as `docs` in `deps/impl-component-names.js` |

## Canonical property names

**Canonical names use the `is`/`has` boolean prefix** (`isDisabled`, `isQuiet`, `isPending`). This is the hub's vocabulary, which happens to match RSP's spelling, and a large minority of the controls sheet's rows already use it. It is not "RSP's convention leaking" — there is no cross-implementation standard to be wrong against, since SwiftUI also prefixes and Compose uses `enabled`.

Each implementation's own spelling stays in its catalog row (`property`), and the bridge between the two is `propertyNameCandidates` in `playground-data.js`: it walks both directions of the prefix so the workbook's `isDisabled` finds SWC's `disabled` row.

That bridge is a **runtime walk only until SWC's extractor writes a canonical name onto each row.** It is the last thing keeping `normalizePropertyName` and `propertyNameCandidates` alive; when that lands, `findProp` becomes a plain lookup. Until then, a new controls-sheet row must use the `is`/`has` form — the bridge would absorb either spelling silently, so the inconsistency would never surface as an error.

## What enforces this

| Rule | Test |
| --- | --- |
| Row contract over both committed catalogs, plus each pipeline's own canary | `test/extractions/data-contract.node.test.js` |
| `values` in declared order, membership never changing when reordered | `test/extractions/prop-contract.node.test.js` |
| Options from `values` and never from `type`; the existence gate; the name bridge | `test/extractions/playground-data.node.test.js` |
| One catalog fetched; authored-slug snippet and shell routing; no panel when there are no controls | `test/blocks/playground.test.js` |
| Overlay routes keyed by authored slug; which export owns a route's props | `test/extractions/overlay-triggers.node.test.js` |

## Known gaps

- **Four SWC rows carry `attribute` with no `property`** (`aria-haspopup`, `aria-expanded`, `aria-disabled`, and accordion's `allowMultiple`), so `findProp` can never match them and they cannot back a control.
- **Slots are not extracted.** SWC's CEM records them explicitly, which beats the `TEXT_KEYS` name heuristic the consumer uses today. Three SWC components (`conversation-thread`, `suggestion-item`, `system-message`) have zero attributes and only slots, so the catalog describes none of their API.
- **The two catalogs still differ in filename and wrapper.** `Accordion.json` with `{ props, status }` versus `swc-accordion-item.json` as a bare array. `scripts/utils/extraction-status.js` normalizes it in Node and `d.props ?? d` in the browser, so the cost is two small readers rather than a consumer-visible difference.
- **No-controls pages warn rather than failing silently**, so a page that should have controls and does not is traceable from the console. The total is intentionally not fixed here because it is derived from live authored content.
