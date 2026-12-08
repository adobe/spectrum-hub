# Spectrum chat migration

Status: Discovery. This records questions and recommendations, not an approved
design or implementation plan.

## Goal and confirmed decisions

- Bring useful functionality from the sibling `spectrum-chat` proof of concept
  into Spectrum Hub.
- The first release retrieves public documentation only.
- The first release uses a site-wide launcher, not placement limited to an
  authored chat page or selected pages. Exact page exclusions remain undecided.
- The launcher is a shared header action, not a floating control.
- Generated follow-up suggestions are the only POC extra selected for launch.
  The proposed basic controls remain the working baseline.
- Keep the conversation across navigation and reloads within the same tab.
  Cross-browser-session history is not required. Verify actual engine retention
  behavior before selecting storage or making privacy claims.
- Authors can edit the greeting and sample prompts through one shared DA
  fragment. This decision does not authorize publishing or changing DA content.
- The shared fragment uses a greeting paragraph followed by bulleted sample
  questions. Each question's text is its label and submitted prompt.
- Recommend three concise sample questions to authors, but display all authored
  questions in order without silently truncating the list.
- If welcome content cannot load or is invalid, keep chat usable, show a
  non-blocking notice, and omit the unavailable welcome content.
- Load the chat on first launcher activation, not automatically after page
  content. Keep initial launcher rendering lightweight.
- Reuse existing elements and behavior where practical. Prefer simple code over
  new frameworks, generic adapter systems, or unnecessary configuration.
- Plan in this checkout. Do not switch to or modify the AI Toolkit worktree.
- No implementation, deployment, content publication, or commits are authorized
  by this discovery document.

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
| Hub `deps/components/build.js` and AI Toolkit checkpoint `c0fc6cc5` | The checkpoint adds component imports and tests, but records unresolved duplicate registration and shared-dependency identity failures. | Treat it as reusable groundwork, not a finished prerequisite. |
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
- The integration guide separately documents server-side conversation storage
  when conversation and message IDs are supplied. Do not enable that additional
  retention merely to satisfy tab-session continuity.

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
| Q4 | Does the first release need conversation continuity across page navigation or reloads? | User decision. Inspect engine storage behavior before proposing persistence code. | Confirmed: continuity within the same tab across navigation and reloads, not cross-session history. |
| Q5 | Who owns the upstream engine, which revision can Hub distribute, and how should updates arrive? | Use supplied POC artifacts and official docs. Confirm provenance, distribution terms, update ownership, and wrapper compatibility with documented persistence. | Owner unknown to user. Official widget supports tab persistence; supplied wrapper support remains unresolved. |
| Q6 | Can the existing hosted agent be used for production, with a browser-safe restricted key and acceptable usage limits? | Verify agent configuration, ownership, permissions, quotas, and origin restrictions with the service owner. Do not read or copy secret values. | Official integration docs specify search-only authentication. Actual agent and key restrictions remain unverified. |
| Q7 | Does the existing public index provide suitable coverage and complete citation fields? | Inspect record and agent contracts, then use an authorized, focused live evaluation. Do not rebuild or publish the index during discovery. | Open. |
| Q8 | What is the smallest reliable Spectrum dependency build for the selected template? | Inspect beta.6/beta.7 compatibility and shared dependency registration. Reuse viable checkpoint work without importing its known failures. | Open. |
| Q9 | What should authors configure, and what should remain fixed in code? | Derive the minimum contract from Q2 and Q3. Avoid an author-facing agent or theme configuration system by default. | Confirmed: greeting paragraph and bulleted questions; content failure shows a notice without blocking chat. Path remains open. |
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
  locale prefix. Confirm the chat fragment's actual path and locale policy
  before implementing it.

### Confirmed format

One shared DA document containing a single content section:

- One paragraph containing the welcome greeting.
- One unordered list containing the sample questions, in display order.

For example:

```text
Ask me about Spectrum components, foundations, and accessibility.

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

Fragment path and rich-text handling are not yet approved.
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
  with `data-algolia-text="helper"`. Map the authored paragraph to this existing
  field rather than inventing a greeting API or calling `engage()`.
- These JSON values are implementation details built from parsed plain text.
  Authors still edit a paragraph and list, not JSON.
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

Status: Shared header action selected. Exact authored link and header content
changes still need verification.

`blocks/action-button/action-button.js` already defines a `chat` action, but
its `handleAi()` only logs a placeholder message. Its search action demonstrates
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
block on every page or expose agent IDs, extension selection, and theme JSON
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
External-agent readiness, component compatibility, fragment path, and privacy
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
