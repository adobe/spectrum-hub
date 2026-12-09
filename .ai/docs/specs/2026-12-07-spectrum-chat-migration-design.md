# Spectrum chat migration

Related research: [History, context management, deterministic answers, and Slack
escalation](./2026-12-09-chat-history-context-tools-research.md) records the
2026-12-09 findings, conditional effort estimates, and new decisions. These are
recommendations, not approval to expand retention or enable external actions.

Status: The user approved starting the header-to-chat UI implementation on
`algolia-chat`. Production engine selection, agent access, and persistence remain
unresolved. The right-aligned, non-modal panel direction and nearly full-width
mobile presentation were confirmed on 2026-12-08 and are implemented in the
disconnected shell.

## First implementation slice

The first slice wires the existing auto-blocked action-button widget to one
`se-dialog` from `deps/se/se.js`, reusing
the current shared SWC AI Toolkit bundle. It loads only on activation and reads
welcome content from `/fragments/private/ai-chat`, with locale
prefixes. Missing or invalid content produces a non-blocking notice and retry.

Development pages use existing `header-path` metadata with
`/fragments/nav/ai-chat-header`. The normal header default is unchanged. Chat is
created on activation and is never authored as a block on a page.

This feature follows existing private-content audience rules, including private
visibility off CDN in local, authoring, and preview environments. The server
owns authorization and private-path protection. Public-documentation retrieval
does not make the chat feature public.

This slice is explicitly disconnected. SWC suggestion buttons preview the
selected question in the disabled composer. No agent requests or simulated
answers are shipped. Sending messages, streamed answers, citations, feedback,
and same-tab conversation retention still belong to the later engine integration.

The code does not add a header link or publish the welcome fragment in DA.
See the [implementation plan](../plans/2026-12-08-header-chat-flow.md) and
[chat block documentation](../../../blocks/chat/README.md).

## Goal and confirmed decisions

- Bring useful functionality from the sibling `spectrum-chat` proof of concept
  into Spectrum Hub.
- The first release retrieves public documentation only.
- The first release uses a site-wide launcher, not placement limited to an
  authored chat page or selected pages. Exact page exclusions remain undecided.
- The launcher is a shared header action, not a floating control.
- The launcher is the `/tools/widgets/action-button#chat` widget. Chat itself
  is never page-authored. Use `/fragments/nav/ai-chat-header` through existing
  `header-path` metadata during development.
- Chat is available only under existing private-content access rules, not a
  separate IMS profile, email-domain, or group check.
- Generated follow-up suggestions are the only POC extra selected for launch.
  The proposed basic controls remain the working baseline.
- Keep the conversation across navigation and reloads within the same tab.
  Cross-browser-session history is not required. Verify actual engine retention
  behavior before selecting storage or making privacy claims.
- Authors can edit the greeting and sample prompts through one shared DA
  fragment. This decision does not authorize publishing or changing DA content.
- The shared `/fragments/private/ai-chat` fragment uses an H1 welcome message,
  an EDS section divider, and a bulleted list of suggested prompts in the next
  section. Each question's text is its label and submitted prompt.
- Recommend three concise sample questions to authors, but display all authored
  questions in order without silently truncating the list.
- If welcome content cannot load or is invalid, keep chat usable, show a
  non-blocking notice, and omit the unavailable welcome content.
- Load the chat on first launcher activation, not automatically after page
  content. Keep initial launcher rendering lightweight.
- Reuse existing elements and behavior where practical. Prefer simple code over
  new frameworks, generic adapter systems, or unnecessary configuration.
- Plan in this checkout. Do not switch to or modify the AI Toolkit worktree.
- The user authorized the first UI implementation slice after this discovery.
  Deployment, content publication, and commits have not been authorized.

## Controlled connected preview

The user selected a controlled connected preview as the next milestone on
2026-12-08, followed by completion of the selected release requirements.
The disconnected header-to-panel shell is already implemented. Do not rebuild
it or treat the preview as release-ready.

### Scope and ownership

- Reuse the current header action, private-content rules, non-modal `se-dialog`,
  activation-only loading, shared SWC bundle, and authored welcome fragment.
- The user confirmed vendored SWC `2.0.0-beta.8` as the integration target.
  At that confirmation, this checkout's manifest, lockfile, and installed package
  still reported `2.0.0-beta.6`. Local feasibility results against the current
  shared bundle are not beta.8 compatibility evidence. The user subsequently
  directed leaving the dependency update to automation and will correct the
  pin later. Do not upgrade or regenerate the vendor build in this slice.
- Prefer one supported POC engine for sending, conversation context, streaming,
  cancellation, retry, and reset. Do not add a Hub-owned conversation controller,
  backend, or indexer.
- Include sending a question, streaming its answer, citations, Stop, retry,
  New chat, and explicit unavailable/error states.
- Suggested questions still prefill the composer. They never submit immediately.
- Closing the panel hides it without stopping an active response on the current
  page. Reopening shows the current response. Stop explicitly cancels generation.
  Full-page navigation may interrupt generation; uninterrupted stream resumption
  is not a requirement.
- The user selected draft editing while an answer streams. Keep the built-in
  Stop action usable, prevent Enter from submitting during generation, and
  preserve the draft when generation stops. Do not disable the entire prompt
  field merely because a response is streaming.
- Defer generated follow-up suggestions, feedback collection, and broader
  enablement to later slices. They remain part of the selected release scope.
- Same-tab message and conversation-context restoration remains an engine-selection
  and release requirement. A preview without restoration must disclose that
  limitation. Do not substitute transcript HTML, private runtime state, or
  replayed requests for a supported restoration API.
- Keep trackers, proactive engagement, specialist handoffs, confidence scoring,
  attachments, and tool forms out of this milestone.

### Sequence and checkpoints

1. **Confirm the integration contract.** Establish the approved runtime version,
   redistribution and update ownership, supported restoration, agent ownership,
   browser-safe access, public-only retrieval, data handling, and usage limits.
   The existing Algolia-contact questions remain unanswered.
2. **Prove embedding without live requests.** Verify that one inline engine can
   own the conversation inside the existing dialog. Use deterministic mocked
   transport only in tests. Preserve focus, page styles, suggestion prefilling,
   and the shared component bundle. Require supported actions and bindings,
   not private-state access or a second conversation controller.
3. **Connect an approved agent.** Only after access and data-handling approval,
   verify a real question and a context-dependent follow-up, citation destinations,
   and explicit handling of denied access, rate limits, offline failures, and
   interrupted responses. Do not read `.env` or reuse an admin key.
4. **Accept the controlled preview.** Check safe generated-content and link
   rendering, accessible streaming announcements, mobile interactions, usable
   recovery, and no chat requests before activation. Evaluate a small agreed
   question set, including an unsupported question. Record what was actually
   verified separately from release requirements.

The supplied POC bundle contains a `default-open-mode="inline"` branch.
The local feasibility suite verifies this route inside Hub's real dialog with
the current shared SWC bundle and mocked transport. This is not a production
support guarantee or beta.8 compatibility evidence.
Its public `stop()` method and template-bound `reset` action are
different contracts; do not assume a public `reset()` method exists.
The official Algolia widget is the fallback to compare if POC support,
restoration, or embedding is unsuitable. A custom client is a last resort,
not part of this milestone.

### Unresolved implementation gates

- The user authorized local-only feasibility using the sibling runtime on
  2026-12-08. Runtime redistribution has not been approved. Do not copy the
  bundle into Hub merely because the preview scope is approved.
  The [feasibility plan](../plans/2026-12-08-chat-engine-feasibility.md)
  isolates the external runtime and mock transport in opt-in browser tests.
- Live requests remain gated on approved agent access and prompt-data handling.
  Frontend audience gating is not backend authorization or abuse protection.
- Interrupted-answer presentation, retry semantics, unavailable-storage behavior,
  and concrete live-evaluation questions still need agreement or verification
  against the supported engine contract.
- Rerun compatibility checks when the automated beta.8 update and pin correction
  reach this checkout. Current checks and beta.6-specific observations are not
  final beta.8 evidence.
- No DA publication, deployment, push, or commit is authorized by this milestone.

### Approved localhost live integration (2026-12-09)

The user clarified that a real live connection, not just mocked feasibility,
is the next deliverable. Connecting a local Hub checkout to the live Algolia
application is distinct from releasing chat on the deployed Hub site.
Restoration and long-term runtime distribution do not block this local demo.

The user approved loading the existing engine from a locally running
`spectrum-chat` server, with an ignored local configuration file holding a
browser-safe search key. Do not copy the engine into Hub, read the POC's `.env`,
upgrade SWC dependencies, or enable this connection on remote preview URLs.
Keep the existing panel, authored welcome, and engine-owned conversation.
No mocked service transport or fallback answers belong in this integration.

The user requested these five indices as sources for the existing agent:

- `spectrum-docs-public`
- `crawled-react-spectrum-docs`
- `crawled-react-aria-docs`
- `crawled-design-data`
- `crawled-spectrum-web-components`

Configure the agent's retrieval sources in Agent Studio. The browser widget's
`index-name` is not proof of the agent's retrieval configuration. Check source
permissions, record/citation fields, and public-only content before live use.
Changing the shared agent also affects clients such as the working POC.

For local credentials, the user approved `npm run chat:configure` to load
`ALGOLIA_SEARCH_API_KEY` from Hub's ignored `.env` and generate ignored
`blocks/chat/chat.local.json`. Non-secret defaults live in the generator;
there is no example JSON dependency. Both local JSON paths are ignored. Do not
commit either the environment key or the earlier documentation-supplied key.
Missing or blank credentials fail configuration explicitly. The browser
receives the search key for direct Algolia requests; `.env` is not a
server-side credential boundary.

Acceptance requires a real completion request to the intended application and
agent, verified source configuration, and retrieval evidence for each intended
index. A successful answer alone does not demonstrate five-index coverage.
Local connection code and deterministic tests are not live verification.

Live evidence on 2026-12-09 confirms search access to all five indices and a
real agent answer rendered through Hub's header fixture. The agent's
five-source configuration has not been changed or verified. Returned citation
paths were relative and still need correct origin/title mapping. See the
[live access evidence](../plans/2026-12-08-chat-engine-feasibility.md#live-access-evidence-2026-12-09)
for the distinction between actual service requests and deterministic tests.

### Local feasibility evidence (2026-12-08)

The opt-in suite uses the external `spectrum-chat` runtime without modifying or
vendoring it. Fourteen desktop/mobile cases passed in the final run. They cover
one inline engine, prompt prefilling, streaming and absolute citation links,
engine-owned follow-up context, close/reopen without cancellation, preserved
drafts, Stop, reset during generation, service-error retry, host styles, and
scoped Escape/focus behavior. Shipped JavaScript and dependencies are unchanged.

Earlier runs also exposed intermittent mobile action timeouts around citation
expansion and the next send. Five traced repetitions and the final full run
passed, but no root cause or fix was established. Keep this as an open stability
risk and re-evaluate with beta.8. Do not mask it with forced clicks or automatic
retries.

See the [feasibility plan](../plans/2026-12-08-chat-engine-feasibility.md#results)
for exact commands, runtime provenance, and limits. Supported restoration,
relative citation mapping, real retrieval, final connected accessibility,
complete generated-content safety, and production access remain unverified.

## DA behavior reference and panel design

The user selected DA's simpler chat as a behavior reference and supplied a
rough visual design on 2026-12-08. Borrow its interactions, not its backend,
editor context, panel registry, or controller stack.

The source comparison used `adobe/da-nx` revision
`74ba803a91d2f73420a88d8bfa380063469d5940`:

- [Chat UI](https://github.com/adobe/da-nx/blob/74ba803a91d2f73420a88d8bfa380063469d5940/nx2/blocks/chat/chat.js):
  prompt prefilling, near-bottom scrolling, clear/stop behavior, and separation
  between presentation and conversation state.
- [Chat controller](https://github.com/adobe/da-nx/blob/74ba803a91d2f73420a88d8bfa380063469d5940/nx2/blocks/chat/chat-controller.js):
  a DA-specific service protocol, not an interchangeable Algolia client.
- [Persistence](https://github.com/adobe/da-nx/blob/74ba803a91d2f73420a88d8bfa380063469d5940/nx2/blocks/chat/utils/persistence.js):
  IndexedDB history outlives the selected same-tab requirement. Do not copy it.
- `chat-ao` adds episodes, artifacts, permissions, plan approvals, and
  Coworker/CMA integrations. These remain outside Hub's selected scope.

### Presentation

- Keep `deps/se/se.js`'s `se-dialog`, opened non-modally through its public API.
  The page stays interactive and scrollable. Do not add a backdrop, focus trap,
  docked app-frame layout, or resizable-panel infrastructure.
- Position the panel over the right side of the page, below the site header,
  with a bounded desktop width and viewport gutters. It does not reflow the
  documentation.
- On narrow screens, use the same panel nearly full-width below the header.
  Do not introduce a full-screen view or bottom-sheet interaction.
- Keep the panel's header and composer in place while the conversation scrolls.
  Follow the mock's assistant title, Beta badge, New chat action, and close
  control. Do not reproduce its simulated responses or test-scenario controls.
- Use a short slide/fade from the right when opening and closing. Honor
  `prefers-reduced-motion` by removing the motion.
- Opening moves focus into chat. Closing restores focus to the launcher when
  focus belongs to chat, without pulling focus from someone using the page.
  Escape within the panel closes it; unrelated page interactions keep their
  own keyboard behavior.
- Closing hides the panel without destroying its conversation or draft.
  Reopening reuses the same instance and does not automatically send a prompt.

### Connected conversation behavior

- Use the [SWC conversational playground](https://spectrum-web-components.adobe.com/?path=/story/patterns-ai-toolkit-conversational-pattern-playground--playground)
  as the component-composition and event reference: one suggestion group,
  a heading slot, and suggestion items emitting `swc-suggestion` with
  `detail.label`. The user confirmed prefilling rather than the playground's
  immediate-submit behavior.
- Selecting a suggested prompt fills the composer for review, rather than
  submitting immediately. The disconnected shell can already preview the
  selection, but its composer remains disabled and it cannot send.
- New chat stops any active generation and resets the conversation through
  the engine's supported API, returning to the authored welcome content.
- Stop interrupts generation through the engine. Streamed messages follow
  incoming content only while the visitor is near the bottom of the transcript.
- Keep message history, streaming, cancellation, and reset in one Algolia
  conversation engine. Add only the UI connection it actually requires.
- Sending, reset, stop, and streaming remain gated on the engine integration.
  The current shell must not enable nonfunctional engine controls, send real
  requests, or simulate answers to imitate the mock.

### Integration constraints

Existing private-content rules, header metadata, the action-button widget,
private welcome fragment, and activation-only loading remain unchanged.
Same-tab continuity must not become cross-session IndexedDB history.

The generated toolkit stylesheet includes document-root defaults. Chat imports
it through a block-owned cascade layer and resets those defaults within that
layer, preserving tokens and registered properties without changing the
generated bundle. Opening and closing chat must preserve the page's root font
sizing, color scheme, and background. Browser regressions cover that invariant
alongside non-modal interaction, focus, reduced motion, and narrow viewports.

The production guideline destination and other privacy requirements remain
under Q10. Do not infer a production policy URL from the mock.

## Evidence from the initial inspection

The sibling repository was inspected at revision `b121c0b`. These observations
describe local source, not a verified production service.

| Source | Finding | Reuse direction |
| --- | --- | --- |
| `spectrum-chat/index.html`, `#spectrum-chat-template` | Holds agent references, sample prompts, Spectrum regions, theme, and optional extensions. | Extract the needed chat markup, not the demo site. |
| `spectrum-chat/public/widget-bundles/` | Contains the chat engine and optional confidence, follow-up, tracker, and context bundles. The five files total 583,376 uncompressed bytes. | Choose only required runtime files and load them where needed. |
| `spectrum-chat/src/chat/mountSpectrumChat.ts` | Configures an off-DOM clone before insertion, waits for Spectrum definitions, and mounts one instance. Also contains demo hash-navigation behavior. | Preserve initialization ordering. Replace Vite configuration and omit demo navigation. |
| `spectrum-chat/src/adapter/spectrum-elements.js` | Registers Spectrum components and bridges feedback, citations, tool fields, and toggle behavior. | Keep only adapters required by the chosen features. |
| `spectrum-chat/public/adapter/spectrum.adapter.css` | Maps Algolia styling to Spectrum tokens and styles the supplied regions. | Adapt to Hub tokens and schemes. Do not copy global demo styles. |
| `spectrum-chat/proof.html`, mock transport, and verification scripts | Exercise bindings and UI states without live agents. | Port relevant cases into Hub's existing test infrastructure. |
| `spectrum-chat/scripts/sync-adapter.mjs` | Copies built files from a separate `algolia-chat` checkout. | Establish upstream revision, permission to distribute, and update ownership before treating copied bundles as a supported dependency. |
| `spectrum-chat/README.md` | Warns that the development setup used an admin key. Agent configuration is referenced by hosted IDs. | Do not copy `.env`. Verify browser-safe access and hosted configuration separately. |
| Hub `package.json` | Pins Spectrum WC to `2.0.0-beta.6`; the POC declares `^2.0.0-beta.7`. | Resolve compatibility deliberately. Do not assume the existing imports are sufficient. |
| Initial Hub AI Toolkit checkpoint `c0fc6cc5` | This historical checkpoint recorded duplicate registration and shared-dependency identity failures. | Do not treat those historical failures as the current shared bundle's status. |
| Current Hub `deps/components/dist/patterns/ai-toolkit/index.js` | The user's new branch provides a shared AI Toolkit entry and combined-import regression tests. | Reuse this bundle rather than the earlier individual toolkit bundles. |
| Hub `blocks/search/search.js` | References the same Algolia application and `spectrum-docs-public` index as the POC. | Verify existing retrieval before proposing another indexer. |
| Hub `docs/ARCHITECTURE.md` | Blocks load on demand from document-authored content. | Keep chat behavior in its feature boundary and decide authored versus shared placement explicitly. |

The initial inspection did not validate hosted agents, key permissions, live
retrieval quality, service reliability, licensing, or production readiness.

## Working recommendation

Adapt the existing engine and Spectrum template into a Hub block. Start with
questions, streamed answers, citations, stop/retry, reset, feedback, sample
prompts, and generated follow-up suggestions. The user selected generated
follow-up suggestions as the only required POC extra.

Defer proactive greetings, browsing tracking, specialist handoffs, confidence
judges, tool forms, and attachments. Inspect the follow-up extension's supported
modes before choosing one. The supplied bundle supports `mode="prompts"`, which
selects prompt generation without the consent/specialist path. This is the
candidate for the first release, pending a focused integration check. Do not
create a new backend or indexer without evidence that one is needed.

## Technical findings after scope decisions

The user identified `spectrum-chat/public/widget-bundles/algolia-chat.js` as the
engine artifact to inspect. Continue using the supplied POC artifacts; a separate
engine checkout has not been inspected.

- **Follow-up suggestions:** `algolia-chat-followup.js` supports `prompts`,
  `consent`, `consent-prompts`, `agent`, and `off` modes. In `prompts` mode,
  settled answers route directly to prompt generation. Reuse this extension
  rather than building a suggestion service. Its configuration resolves an
  orchestrator agent and defaults to three prompts. Verify generation with the
  chosen hosted agent before calling the behavior complete.
- **Conversation persistence:** the supplied `algolia-chat` element exposes
  `open()`, `ask()`, `stop()`, engagement methods, and a state-change event. The
  inspected element interface does not expose transcript export/import or a
  conversation restore method. Storage references in the core include panel
  preferences and search-library caches; these do not demonstrate transcript
  persistence.
- **Tracker is not a persistence solution:** the tracker bundle stores profile,
  events, and session data. Its `storage="session"` setting alone is not evidence
  that the conversation survives navigation.
- **Persistence remains a dependency question:** confirm a supported transcript
  restore contract with the engine owner or documentation before proposing a
  small tab-session adapter. Do not persist rendered HTML, replay old questions
  as new agent calls, or reach into private runtime state to simulate continuity.
- **Runtime scope:** core plus follow-up totals 509,440 uncompressed bytes in
  the supplied files. Tracker, context, and confidence are not required by the
  selected feature scope on current evidence. Transfer cost and compression have
  not been measured.

### Official Algolia documentation

The user supplied the [Agent Studio documentation](https://www.algolia.com/doc/guides/algolia-ai/agent-studio).
The following pages were read on 2026-12-07:

- [Integrate Agent Studio](https://www.algolia.com/doc/guides/algolia-ai/agent-studio/how-to/integration):
  published agents accept completion requests with a search-only key. Previous
  messages are included in each request to continue a conversation. Application
  restrictions and the chosen agent still need verification.
- [InstantSearch.js chat reference](https://www.algolia.com/doc/api-reference/widgets/chat/js):
  the official `chat()` widget documents `persistence`, enabled by default,
  which saves messages and panel-open state in `sessionStorage`. It also
  supports persisting messages without restoring the open panel.
- That reference distinguishes `resume` for an in-flight generation from
  restoring a conversation. Stream resumption is not part of the confirmed
  first-release requirement.
- Updated research on 2026-12-09 found that current documentation describes
  automatic server-side storage even without supplied conversation/message IDs.
  Browser persistence and service retention are separate. Verify the actual
  application's retention policy; do not assume prompts are unretained just
  because Hub does not restore history. See the
  [research correction](./2026-12-09-chat-history-context-tools-research.md#important-correction-service-side-retention).

These are contracts of the current official API and InstantSearch widget, not
proof that the supplied POC's custom `<algolia-chat>` wrapper exposes them.
The supplied bundle must be checked against its own supported contract and
version. Do not copy a `persistence` attribute onto it without evidence that the
wrapper implements that option.

Next technical step: identify whether the POC wrapper can use the documented
persistence capability through a supported interface or upstream update.
Compare adopting the official widget only if that route is unavailable.
Prefer built-in persistence over implementing storage and restoration in Hub.

## Questions for the POC's Algolia contact

These questions are logged for external follow-up. They have not been answered
or sent to a contact. Continue planning independent Hub decisions while they
remain open; do not treat the engine choice as approved.

1. **Conversation restoration:** Does the `<algolia-chat>` widget used in
   `spectrum-chat` support restoring a conversation after navigation or reload
   within the same tab? If so, which version and configuration enable it?
   We need the messages and conversation context restored, not just panel size
   or browsing history. Cross-session history and uninterrupted streaming during
   navigation are not required.
2. **Production support and distribution:** Is this widget supported for
   production use, and where do we obtain versioned releases and updates?
   Confirm who owns support and whether Hub may redistribute the runtime files.

Both questions belong to Q5. No custom persistence implementation should be
planned as a workaround before the supported options are understood.

## Questions, in decision order

Resolve user-facing scope first. Answer technical questions from source and
focused checks wherever possible instead of asking the user to guess.

| ID | Question | How to resolve | Status |
| --- | --- | --- | --- |
| Q1 | Should the first release retrieve public documentation only, or private content too? | User decision. | Confirmed: public documentation only. |
| Q2 | Where should visitors encounter chat: a dedicated page, selected authored pages, or a site-wide launcher? | User decision. This determines placement and loading scope. | Confirmed: site-wide launcher. |
| Q3 | Is the proposed basic feature set sufficient, and are any deferred features essential for launch? | User decision after placement. | Selected extra: generated follow-up suggestions only. |
| Q4 | Does the first release need conversation continuity across page navigation or reloads? | User decision. Inspect engine storage behavior before proposing persistence code. | Confirmed: same-tab continuity. Same-day recovery after closing a tab is a new research question, not an approved scope change. |
| Q5 | Who owns the upstream engine, which revision can Hub distribute, and how should updates arrive? | Use supplied POC artifacts and official docs. Confirm provenance, distribution terms, update ownership, and wrapper compatibility with documented persistence. | Owner unknown to user. Official widget supports tab persistence; supplied wrapper support remains unresolved. |
| Q6 | Can the existing hosted agent be used for production, with a browser-safe restricted key and acceptable usage limits? | Verify agent configuration, ownership, permissions, quotas, and origin restrictions with the service owner. Do not read or copy secret values. | Official integration docs specify search-only authentication. Actual agent and key restrictions remain unverified. |
| Q7 | Does the existing public index provide suitable coverage and complete citation fields? | Inspect record and agent contracts, then use an authorized, focused live evaluation. Do not rebuild or publish the index during discovery. | Open. |
| Q8 | What is the smallest reliable Spectrum dependency build for the selected template? | Inspect beta.6/beta.7 compatibility and shared dependency registration. Reuse viable checkpoint work without importing its known failures. | Open. |
| Q9 | What should authors configure, and what should remain fixed in code? | Derive the minimum contract from Q2 and Q3. Avoid an author-facing agent or theme configuration system by default. | Confirmed: `/fragments/private/ai-chat`, H1 welcome message, section divider, and three suggested prompts. Display all authored questions. Content failure shows a non-blocking notice. |
| Q10 | What privacy notice, feedback destination, transcript retention, and usage controls are required? | Inspect engine behavior and existing site policy; obtain product/service-owner decisions where needed. Public retrieval does not make visitor prompts non-sensitive. | Open. |
| Q11 | What evidence is required before rollout, and who enables it on the site? | Agree on acceptance cases, preview placement, production approval, and a simple disable path. | Open. |

## Approach choices to compare after scope is clear

1. **Adapt the existing engine and Spectrum template.** Recommended starting
   point. Reuses conversation behavior while replacing demo-specific integration.
   Depends on a supportable engine distribution and hosted-agent setup.
2. **Implement a smaller Hub-owned client against the agent API.** Consider only
   if the engine cannot be supported or has material integration constraints.
   Gives more control but makes Hub responsible for streaming, state, citations,
   cancellation, and recovery.
3. **Embed a separately hosted POC.** Potentially quick for a disposable
   demonstration, but creates separate deployment, focus, styling, and navigation
   boundaries. Not the preferred production integration.

## Planning sequence

1. Resolve Q2 through Q4 one decision at a time.
2. Investigate engine distribution, agent access, retrieval, and component
   compatibility. Record blockers separately from optional enhancements.
3. Agree on the authoring contract, privacy requirements, and acceptance cases.
4. Present the smallest viable architecture and its trade-offs for approval.
5. Update this document into the approved design, review it, and obtain written
   design approval before creating the implementation plan.

## Shared fragment contract

Status: Content format and non-blocking failure behavior confirmed.

### Existing patterns

- `blocks/fragment/fragment.js` fetches full fragment HTML, parses it, inserts
  it into a hidden container, and calls `loadArea()` to decorate its contents.
  This is appropriate for rendered page fragments, but unnecessary for reading
  a greeting and prompt strings.
- `blocks/search/nav-areas.js` already uses a focused `fetch` plus `DOMParser`
  approach for reading fragment data without decorating other blocks. Follow
  this approach, not its silent empty-result fallback.
- `blocks/header/header.js` shows how shared fragment paths use the configured
  locale prefix and already supports `header-path` metadata.
- `scripts/ak.js` exposes `removeForAudience()`. Reuse it for launcher and
  chat-entry gating without changing the existing private-content rules.
- `deps/se/se.js` supplies `se-dialog`. Use its native-dialog behavior rather
  than owning a second dialog implementation. Manual activation, an accessible
  label, and CSS parts let the mounted chat reuse it without private shadow-DOM
  access. Existing auto-opening consumers retain their behavior.

### Confirmed format

One shared DA document at `/fragments/private/ai-chat` containing two sections:

- An H1 containing the welcome message in the first section.
- An EDS section divider.
- An unordered list containing three suggested prompts in the next section.

For example:

```text
# Ask me about Spectrum components, foundations, and accessibility.

---

- What states does the Slider support?
- How is the Spectrum typography scale defined?
- How do React Spectrum and Spectrum Web Components differ?
```

Each question's visible text is also the text submitted when selected. Read
plain text rather than inserting authored HTML into the widget. Do not require
JSON, a configuration table, categories, separate labels, agent IDs, or theme
markup. Use the existing engine's sample-prompt contract after verifying that
it supports this ungrouped presentation.

Keep generated follow-up suggestions separate: those come from the agent
extension, not this authored list. The greeting is welcome UI copy, not agent
instructions or an automatic question.

An alternative is a two-row authored configuration block, but that adds a
block-specific format without an identified need. Grouped prompts are another
option only if the first release needs categories or distinct display labels.

Recommend three concise questions, but display all authored questions in order.
Set the engine's per-group count from the parsed list rather than exposing a
configurable cap. Handle an empty list without setting a zero-valued count,
which the supplied engine rejects.

Localized requests use the configured prefix and `.plain.html`, for example
`/fr/fragments/private/ai-chat.plain.html`. Its two top-level section wrappers
represent the EDS section divider. Extract the H1 and list as plain text. Do not
render denied response bodies or substitute a `/public/` fragment.

The user confirmed that unavailable or invalid welcome content does not block
chat. On fetch or validation failure, show a non-blocking notice and omit the
unavailable content. Log the failure explicitly and keep the composer available.
Do not silently substitute hard-coded authored copy.

An engine load or agent failure is separate from a fragment failure. Do not
present a working composer as a substitute for a failed chat runtime.

### Compatibility with the supplied engine

The supplied bundle and POC template support the selected content structure
without a new adapter framework:

- The engine accepts `sample-questions` as a JSON array of groups with `section`
  and `questions`. Convert the authored list into one group with an empty
  section label. The POC's sample-question template already hides headings when
  `hasSection` is false.
- The engine accepts welcome copy through its `strings` configuration. Its
  welcome payload reads `strings.empty.helper`, which the POC template renders
  with `data-algolia-text="helper"`. Map the authored H1 text to this existing
  field and render that binding as the welcome heading in Hub's template,
  rather than inventing a greeting API or calling `engage()`.
- These JSON values are implementation details built from parsed plain text.
  Authors still edit an H1 and a list in separate sections, not JSON.
- Configure the clone before insertion, preserving the POC's initialization
  order. On content failure, omit authored copy and sample questions rather
  than accidentally retaining the POC's example content.
- The engine defaults to three groups and one question per group for welcome
  chips. A single unnamed group would show only one chip with those defaults.
  Set the per-group count to the nonempty authored list's length to show all
  questions as selected by the user. The sample-question popover's group
  rendering uses all questions, so both surfaces must preserve the authored
  order without truncation.

These findings come from source inspection, not a browser integration test.

## Launcher integration options

Status: Shared header action selected. The development header is
`/fragments/nav/ai-chat-header`, selected through `header-path` metadata.
Its chat link is `/tools/widgets/action-button#chat`. DA placement remains
unpublished by this implementation.

`blocks/action-button/action-button.js` already defines a `chat` action, but
its `handleAi()` only logged a placeholder message at initial inspection.
The first UI slice replaces it with a lazy import. Its search action demonstrates
loading a feature module on interaction. Reuse the existing action mechanism
if the launcher belongs in shared navigation.

Do not copy the search action's three-second prefetch timer for chat: it would
violate the confirmed activation-only loading requirement.

1. **Shared header action:** use the existing chat action mechanism from the
   shared header content. Recommended if a header entry point meets the desired
   discoverability. This avoids creating another floating control and shared
   initialization path. The actual header content has not been inspected for
   a deployed chat action; code support alone does not make it appear.
2. **Floating launcher:** initialize a lightweight, viewport-anchored control
   through a shared deferred entry point such as `scripts/lazy.js`. Import the
   chat runtime only on activation. Check header/footer, mobile, and authoring
   tool overlap before choosing its position.

Keep the chat runtime and mount logic in the feature module. Shared site code
should only create or connect the launcher, not own conversation behavior.
Any selected change to the core lifecycle needs the repository's performance
review before implementation. Do not mount both the POC launcher and a Hub
launcher unintentionally.

### Current planning step

Q2 through Q4 and the author-editable scope of Q9 are recorded. Q5 needs
external clarification, but independent Hub decisions can proceed.

The user selected one shared DA fragment for the greeting and sample prompts.
Recommend keeping the engine configuration and UI template in code, with a
straightforward enable/disable setting. Do not require authors to add a chat
block anywhere or expose agent IDs, extension selection, and theme JSON
as content controls. Reuse Hub's fragment fetching and parsing patterns before
introducing a new content format.

The user selected loading on first launcher activation. Plan a lightweight
launcher and defer the chat runtime and shared greeting/prompts until activation.
Whether to reopen a retained conversation after navigation is a separate
decision from retaining its messages. The implementation needs to inspect Hub's
shared composition patterns before selecting its exact loading location.

The shared fragment format and non-blocking content failure behavior are
confirmed. The engine's sample-prompt and welcome bindings have been inspected.
The user selected a shared header action. Reuse the existing action-button
mechanism rather than adding a floating launcher or deferred global initializer.
The user selected a recommendation of three questions with all authored
questions displayed. Next define panel behavior across full-page navigation
without weakening activation-only loading or assuming unresolved persistence
support.
Code-owned settings remain a recommendation, not approved design.
External-agent readiness, component compatibility, and privacy
requirements remain separate open items.

## Proposed acceptance areas

- One chat instance with explicit loading and unavailable/error states.
- Basic question, streamed answer, citation, stop, retry, reset, and feedback
  behavior appropriate to the approved scope.
- Generated follow-up suggestions without specialist handoffs.
- Conversation continuity across navigation and reloads within the same tab,
  with reset clearing retained conversation and explicit handling of unavailable
  browser storage. This does not imply uninterrupted streaming across navigation.
- Correct source links and a clear statement of answer limitations.
- Keyboard operation, focus behavior, streaming announcements, mobile layout,
  and light/dark styling.
- No duplicate custom-element registration when chat loads alongside existing
  Hub components.
- Mocked unit/integration cases and Hub axe/ARIA coverage. A small authorized
  live evaluation verifies retrieval separately from UI bindings.
- Runtime loading does not block unrelated page content. Measure integration
  cost before claiming performance improvement.
- Do not load the chat runtime or greeting/prompts fragment before launcher
  activation. Show an explicit loading state and a recoverable load failure.
- Missing or invalid greeting/prompts content shows a non-blocking notice and
  does not disable otherwise functioning chat.
- Preview rollout and an explicit production enablement decision. Code alone
  does not publish the authored placement.
