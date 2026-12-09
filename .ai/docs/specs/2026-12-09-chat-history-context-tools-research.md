# Chat history, context, deterministic answers, and Slack escalation

Research date: 2026-12-09.

Status: Recommendations for review, not an approved implementation design.
Baseline: Hub commit `5c99a28c` and the existing external `spectrum-chat` runtime.
This research does not change the shared agent, install tools, send Slack
messages, or enable history or context management in Hub.

## Recommendations

| Area | Recommendation |
| --- | --- |
| Refresh recovery | Use supported `sessionStorage` persistence first. Refresh does not require `localStorage`. |
| Same-day history after closing a tab | Treat this as a separate scope/privacy decision. If required, use expiring local history with explicit resume, not automatic merging across tabs. |
| Long conversations | Maintain a bounded request context separately from the visible transcript. Use Algolia compaction plus a validated trimming fallback through a supported pre-request hook. |
| Exact answers | Resolve facts from versioned structured data and render the authoritative result directly. LLM-selected tools alone do not make the entire answer deterministic. |
| Design-data reuse | Evaluate the existing public design-data lookup tooling before building a token resolver. Its documented local MCP transport is not directly compatible with Agent Studio's remote MCP connection. |
| Human escalation | Begin with user-reviewed copy/open-in-Slack, or an authenticated, explicitly confirmed one-way post if in-chat sending is required. Defer two-way reply synchronization. |

These recommendations preserve the existing decisions to retrieve public
documentation only, reuse the engine, avoid vendoring its runtime, and keep
same-tab continuity. Same-day recovery after tab closure is newly proposed,
not an already approved expansion.

## 1. History: storage is not model memory

### Which browser storage fits?

`sessionStorage` survives refresh and same-origin navigation in the same tab.
`localStorage` persists across browser sessions and is shared by same-origin
tabs. Neither provides an application-level expiration policy automatically.
In particular, `localStorage` has no built-in "same day" expiry. [S1][S2]

| Requirement | Appropriate starting point | Trade-off |
| --- | --- | --- |
| Refresh or navigate in the same tab | `sessionStorage` | Matches the current requirement without deliberately retaining history after tab closure. |
| Close and reopen a tab/browser that day | `localStorage` with explicit expiration | More retention, shared-device/account concerns, and cross-tab coordination. |
| Cross-device history | Authenticated server-side history | Substantially larger identity, authorization, retention, and deletion scope. Not recommended just for refresh recovery. |

Browser restore behavior can restore a page session, so tab closure should not
be presented as a guaranteed privacy deletion mechanism. Storage can also be
blocked or unavailable. Both storage types are accessible to same-origin
JavaScript and are not protection against XSS.

**Recommendation:** Implement the already selected same-tab requirement first.
Only adopt `localStorage` if returning after closing the tab is genuinely
required. If adopted, prefer a clearly stated fixed 24-hour maximum lifetime
from conversation creation over an indefinitely renewed inactivity timer.
"Until local midnight" and "for 24 hours" are different policies; product must
choose one. Do not silently interpret "at least same day" as either.

### How restoration would work

Use the engine's supported structured-message persistence, not saved transcript
HTML. Persist a versioned envelope containing the conversation identifier,
messages with stable IDs/roles/tool relationships, creation/expiry timestamps,
agent/application identity, and dataset/configuration compatibility information.
Keep the display transcript and the bounded model context distinguishable.
Do not store the API key, Slack credentials, or authorization tokens there.

On chat activation, validate the envelope, enforce expiry and size limits, and
restore through a supported engine API. Offer a clear Resume/New chat choice
for older local history. Isolate conversations by authenticated user when that
identity is available, clear on account changes/sign-out, and never merge
different tabs' active conversations automatically. Otherwise prefer the
same-tab option over retaining unscoped history on a shared browser.

Expiry should be enforced on load, before reuse, and while the UI remains open.
A closed website cannot promise to physically delete local data at midnight;
describe expired data as unusable and remove it when execution resumes.
New chat must clear the relevant transcript and compacted request context.
Blocked/corrupt/full storage should show that recovery is unavailable, rather
than silently claiming that history is saved.

Do not automatically repeat unresolved tool actions after a refresh. A previous
Slack post may have completed even if its response was lost. The official
InstantSearch widget explicitly documents this interrupted-tool concern. [S3]

### Would this confuse the model?

The model does not see browser storage. It sees the messages sent in the next
request. Restoring those messages once, in order, preserves ordinary
conversation context without replaying old questions as new submissions.

Confusion comes from duplicate/out-of-order messages, restoring a transcript
without its request context, missing tool results, mixing conversations or
users, stale page context, or lossy summaries. A restored conversation should
not silently treat yesterday's component status as current. Re-run factual
lookups when a fresh answer depends on them.

If page URL, implementation, or locale is supplied as situational context,
refresh it per turn. Algolia's `turnContext` is scoped to the latest user turn
and is not a trusted authorization signal. [S10]

### Supported capability versus our wrapper

The official InstantSearch `chat()` widget documents message/open-state
persistence in `sessionStorage`, enabled by default, including
`persistence: { messages: true }` to avoid reopening its panel automatically.
That is not proof the external custom `<algolia-chat>` wrapper exposes it. [S3]

Hub's `blocks/chat/engine.js` currently configures that wrapper and explicitly
discloses that navigation does not restore history. The supplied POC mount
configures an off-DOM element and uses `open()`/`ask()`; no supported restore
contract was established by this inspection. Do not add a guessed persistence
attribute or a second conversation controller.

### Important correction: service-side retention

Current Algolia documentation says completion requests containing messages are
stored automatically, even without caller-supplied conversation IDs. Browser
storage is a separate policy. Removing local history does not delete service
history, and not implementing local history does not mean prompts are
unretained. [S4][S5]

The docs describe application retention settings of 0, 30, 60, or 90 days.
The configuration guide says privacy mode at 0 retains metadata but not
message content; the conversations guide describes it as not storing
conversations. Confirm the precise metadata behavior with the service owner.
The application's actual retention setting has not been inspected or changed.

Do not expose a `logs`-ACL key to retrieve history. Algolia describes
authenticated, user-scoped retrieval using a search key plus a server-issued
secure user token; unauthenticated history retrieval requires the broader
`logs` ACL. [S4]

## 2. Context-window management

### Verified Algolia capabilities

The linked guide provides two request-preparation APIs, not a single dashboard
switch that automatically manages our wrapper's requests. Both require the
`search` ACL and are beta endpoints under `/agent-studio/1/unstable/context/`.
AI SDK v4 and v5 message formats are supported, but must not be mixed. [S6-S8]

| Endpoint | Behavior | Important limitation |
| --- | --- | --- |
| `POST /trim` | Deterministically drops older messages and optionally tool parts. Can estimate size without trimming when no limits are supplied. | Token counts are heuristic. Dropped information is lost. |
| `POST /compact` | Summarizes older messages, keeping a recent suffix unchanged. | Requires an approved `providerID` and model. Adds LLM calls/cost and can lose or distort details. |

Trim accepts `keepLastMessages`, `dropToolParts`, and `maxTokensEstimate`.
Compact accepts `providerID`, `model`, `keepLastMessages`, summary
`instructions`, and `targetTokensEstimate`. Its target is best effort, not a
hard size cap. A summary is returned as a user-role message followed by the
retained tail. Preserve that supported representation rather than promoting
summary text to a trusted system instruction. [S6-S8]

`thread_depth.max_messages` rejects overlong conversations. It is an optional
guardrail, not summarization or a context-window solution. `max_tokens` caps
output per model call; it does not cap all input or total multi-tool cost. [S5]

### Proposed setup

1. Establish a supported engine hook that can prepare messages asynchronously
   before **every** completion, including tool-result continuations and retry,
   while leaving the visible transcript intact.
2. Obtain the actual completion model/context capacity, existing agent
   instructions/tool overhead, retrieval allowance, output reserve, and an
   approved summarizer provider/model. Derive a history budget with a safety
   margin. Do not copy the guide's illustrative 20,000-token threshold as a
   production default.
3. Keep recent complete exchanges and the pending question verbatim. Compact
   older completed exchanges when approaching the budget. Preserve explicit
   user constraints, implementation/version choices, resolved component/token
   identifiers, unresolved questions, and supporting source references.
4. Validate the returned message format, IDs, roles, and tool-call/result
   relationships. Enforce an estimated budget after compaction. Preserve whole
   tool exchanges, and retain agent instructions separately through the normal
   agent contract. A raw `slice(-N)` is not a sufficient production fallback.
5. If compaction fails, use a bounded, validated recent-turn fallback and
   explicitly disclose that older context may be unavailable. Do not send an
   unbounded full transcript, silently lose context, or report compaction
   success. If even the latest question plus required overhead will not fit,
   ask for a shorter question or a new conversation.
6. Preserve cancellation and pending drafts. Prevent stale compaction results
   from being applied after New chat, Stop, or a later conversation revision.
7. Record counts, estimates, duration, fallback reason, and actual provider
   usage where available, without logging prompt/transcript content.

Bound tool output at its source too: explicit result counts and selected fields
reduce context growth before summarization. Old data in a summary is historical
context, not an authoritative replacement for a fresh lookup.

### What was actually exercised

Using only the ignored local search key and synthetic text, the live trim
endpoint returned HTTP 200. A five-message payload reduced to the expected
three-message suffix. The v5 probe verified the retained IDs, roles, and text
parts. No real user conversation was sent by these probes.

An initial v4 comparison incorrectly expected byte-identical JSON. Inspection
showed the endpoint adds normalized null/empty fields; the message content and
ordering were retained. Consumers must validate the supported schema instead
of relying on JSON property layout.

Compaction was not called: the approved summarizer provider/model and cost
policy are unknown. No context configuration was published to the shared agent.
The probe establishes endpoint access, not automatic management in Hub.

### What blocks wiring it into Hub?

The external runtime exposes public tool/extension registration, but this
inspection did not establish a supported mutable-message restoration or
asynchronous pre-completion transformation contract. The extension's
`onBeforeTurn` callback alone is not evidence that it can transform and await
the completion payload. Prepared-request subscription/replay surfaces observed
under `window.algoliaChat.internals` are not acceptable integration contracts.

For comparison, current upstream InstantSearch source has a custom transport
`prepareSendMessagesRequest` hook. This is a concrete supported-library route to
evaluate, not a feature verified in our supplied bundle. Do not import its
internals, intercept global `fetch`, fork the runtime, or replace the engine
without a separate decision. [S9]

**Next implementation gate:** Ask the runtime owner for supported restore and
async request-preparation APIs together. If unavailable, compare a supported
upstream update with the official widget. Changing the engine affects our SWC
bindings and confirmed streaming UX, not just storage.

## 3. Deterministic answers and tools

### Define the guarantee

Retrieval-augmented text is still LLM-generated. A correct tool response does
not guarantee the model will call it, interpret ambiguous input correctly, or
repeat its fields accurately.

For these exact-answer scenarios, validate a typed lookup request, resolve
authoritative versioned data, and render a fixed result card from the returned
fields. If a fully deterministic answer is required, do not let an LLM rewrite
that answer. LLM intent routing may remain probabilistic; explicit quick
actions or a validated form can provide an end-to-end deterministic path.
Any surrounding generated explanation must be visually distinct and cannot
override the authoritative result.

Algolia supports client-side functions with JSON schemas and custom result UI.
Register the schema in Agent Studio and implement execution/rendering in the
client or backend. Strict schemas help constrain input shape, but code still
must validate values, permissions, and source URLs. [S11]

The supplied runtime has `window.algoliaChat.registerTool`, so there is a reuse
candidate. Its full callback/result-rendering contract still needs a focused
integration check; do not assume InstantSearch's `onToolCall` API is identical.

### Availability and status: "Is Combobox available in SWC?"

Use Hub's generated status data rather than asking the model to infer absence
from a documentation search. Reuse component-name aliases and the unified
status vocabulary.

Local evidence:

- `deps/status/combo-box.json` explicitly contains
  `web.swc.status: "not-available"` in the inspected committed snapshot.
- `scripts/utils/status-model.js` defines status meanings.
- `deps/docs/DATA-CONTRACT.md` documents the normalization, overrides, and
  upstream limitations.
- `scripts/utils/component-slice.js` and `go-to-impl.js` contain existing
  alias/slice and documentation-link resolution behavior.

This supports a deterministic answer **about that snapshot**, not an unqualified
claim about all SWC versions. Include source revision/version where available.
Normalize "Combobox", "Combo box", and "ComboBox" to a validated canonical
component, and ask when the implementation/version is ambiguous.

Do not equate failed fetch, missing component, or unknown raw status with an
explicit "not available" fact. Some existing UI helpers collapse missing data
to null or a display default; a factual chat lookup must distinguish
`unknown`, `not_found`, `unavailable`, and an explicit status. Return only the
permitted public implementation fields, not private Figma/design information
merely because it shares a JSON slice.

### Token values: "What's the spacing token for 16px?"

Prefer a structured token resolver and reverse lookup, not arithmetic on token
names or a prose crawl. A numeric suffix is not a pixel measurement. Resolve
aliases, units, scale/platform, token family/version, and lifecycle information.
Return matching candidates instead of inventing a unique semantic choice.
For usage guidance, the same numeric value does not make all semantic tokens
interchangeable.

Public research found existing Adobe tooling:

- `@adobe/design-data-mcp` supplies read-only token/component/guideline lookups
  from an embedded versioned dataset.
- Its documented resolver accepts context such as scale and scheme, and can
  report ambiguity.
- The project distinguishes currently shipping token data from its draft
  successor specification. Do not build against the draft as if it were the
  production data contract. [S12-S14]

Evaluate that maintained resolver with the design-data team before writing a
new one. No existing internal tool, maintainer commitment, or hosted endpoint
has been verified.

The documented MCP install uses a local Node process. Agent Studio MCP requires
remote Streamable HTTP, not STDIO or SSE. Installing a local Copilot plugin
would not connect the Hub agent. Reuse a supported hosted gateway if one
exists; otherwise estimate hosting/adaptation, authentication, deployment, and
dataset refresh ownership separately. A narrow client-side lookup may be
simpler if the same resolver has a supported browser-compatible API. [S12][S15]

### Bug filing and component requests

Use a small owner-approved routing table keyed by request kind and
implementation, rendered as fixed links/instructions. Ask for the missing
platform or bug-versus-feature distinction. Exact internal destinations and
their ownership have not been verified.

Start with guidance and links, not automatic ticket creation. Ticket creation
adds authentication, required field validation, confirmation, duplicate
prevention, and tracking. It is a different scope.

### Page lookup: "Is there a page for SWC Button?"

For recognized component/implementation pairs, reuse the canonical registry and
URL resolver before fuzzy search. The inspected snapshot marks SWC Button
available, `deps/swc/components.json` maps `button` to `components/button`, and
`scripts/utils/go-to-impl.js` builds the current SWC docs destination.

The resolver can construct a URL for arbitrary text, so construction alone
does not prove a page exists. Require registry membership and a verified link
source. Do not introduce a second guessed URL pattern.

For general page discovery, use existing Algolia records to render a result
list without generated page names/URLs. Search ranking can change with index
data; it is not an immutable answer guarantee. Missing hits mean "not found in
this search", not "this page does not exist".

## 4. Slack escalation

Sending a user-approved question to a fixed channel is feasible. A human
response, a staffed support queue, and replies appearing inside Hub are three
separate commitments.

Confirm the workspace/channel IDs and access policies for the proposed
destinations. The requested second name was `#spetrum-design`; do not silently
assume a corrected spelling. No channel existence or app permission has been
verified.

| Option | What the user gets | Infrastructure and limits |
| --- | --- | --- |
| Preview, copy, open Slack | User pastes and sends under their own identity. | No Slack secret or posting backend. Official deep links open channels; no supported draft-text prefill parameter was established. |
| Incoming webhook | App posts to a fixed channel after confirmation. | Authenticated backend; one secret webhook per channel. No channel override, returned message timestamp, or automatic permalink. |
| Bot `chat.postMessage` | App posts and can return a link to the posted message. | Authenticated backend, bot token, `chat:write`, membership in approved channels, and `chat.getPermalink`. |
| Two-way relay | Slack thread replies appear in the right Hub conversation. | Bot plus event ingestion, verification, queueing, deduplication, identity/access mapping, durable thread/session records, and browser delivery. |

These options are supported by Slack's deep-linking, webhook, messaging, and
Events API documentation. The availability of an internal approved app,
authentication service, or webhook is unknown. [S16-S21]

### Recommended one-way flow if posting is required

Show an editable preview, destination, optional selected context, and an
explicit **Send to Slack** action. Default to the user's question and chosen
public links, not the full conversation. A model's suggestion/tool call must
never itself count as consent. Mark generated summaries as drafts.

Use an authenticated, authorized server endpoint with a server-side allowlist
of destination IDs. The browser must not receive the Slack token/webhook, choose
an arbitrary destination URL, or authorize itself using a boolean
`confirmed: true`. Bind any confirmation/deduplication record to the
authenticated user, destination, and approved payload. Existing launcher
visibility rules are not backend authorization.

Escape message formatting, avoid unintended mentions, cap payload size, show
potentially sensitive content for review, and do not claim automated redaction
finds every secret. Minimize logs and retained escalation data.

Use per-user/global rate limits, disable duplicate submits, and store an
operation ID before sending. A timeout can mean "Slack accepted the post but
the acknowledgment was lost"; report that uncertain outcome and do not
blindly retry it. Honor Slack's `Retry-After` on rate limiting. Report "posted"
only on a confirmed successful Slack response.

Prefer a webhook only if "posted" without a message link is sufficient.
Prefer a bot if a reliable link/thread reference is part of the desired UX.
Avoid broader `chat:write.public` access when inviting the bot to the two
approved channels is sufficient. [S17-S19]

Two-way replies add a new data boundary: channel membership alone does not
authorize showing all channel messages to every Hub visitor. Correlate only
the permitted thread with the requesting user. Verify Slack events, acknowledge
quickly, process asynchronously, deduplicate deliveries, and decide how to
handle edits, deletions, app/bot loops, retention, and sign-out. Exact event
subscriptions/scopes depend on whether channels are public or private and must
be verified before implementation. [S20][S21]

## 5. Rough level of effort

Ranges below are engineering person-days for one engineer familiar with Hub,
including focused tests, error handling, and documentation. They are estimates,
not commitments or elapsed calendar time. They exclude app/security/privacy
approval queues, external owner responses, upstream runtime delivery, and
production rollout. Several rows share prerequisites and are not additive.

| Work | Estimate | Assumptions and exclusions |
| --- | ---: | --- |
| Runtime contract spike | 1-3 days | Verify restore, async pre-request transformation, and tool result rendering. Upstream changes cannot be estimated from current evidence. |
| Same-tab structured history | 2-4 days | Supported restore/persist contract exists. Include reset, refresh, corruption, and blocked-storage cases. |
| Expiring local history | Add 1-3 days | Supported history above; approved retention/account-isolation policy. Includes expiry and cross-tab handling, not cross-device history. |
| Context trim/budget integration | 2-4 days | Supported request hook exists; model capacity and reserves are known. Includes continuation/cancel/fallback tests. |
| Compaction | Add 2-4 days | Approved provider/model and cost policy. Includes semantic regression cases and failure behavior. |
| Shared deterministic-tool/result UI plumbing | 2-4 days | Supported engine tool callback and structured rendering are confirmed. Reused across the following scenarios. |
| Component availability/status | 1-2 days | Reuse committed public status data and aliases; freshness and unknown states included. |
| Token lookup/reverse lookup | 2-5 days | Supported resolver/data contract available; include ambiguity and unit/alias handling. |
| Hosted design-data bridge | Add 3-6 days if needed | Existing deploy/auth platform is usable. Not needed if a suitable supported HTTP service already exists. |
| Bug/request routing guidance | 1-2 days | Approved destinations and concise instructions supplied. No ticket creation. |
| Exact component-page lookup | 1-2 days | Reuse canonical registry and existing URL resolver. General fuzzy discovery adds roughly 1-3 days. |
| Manual Slack handoff | 1-3 days | Preview, copy, accessible channel link, and clear manual-send behavior. No app installation. |
| One-way webhook posting | 4-8 days | Reusable backend authentication, hosting, secret store, and deduplication store exist. Includes confirmation and failures. |
| One-way bot with permalink | 5-10 days | Same assumptions plus approved bot/channel membership. |
| Two-way Slack relay | 15-30 days | Broader integration with event ingestion, thread mapping, delivery, access, edits/deletions, and retention. Requires a separate design. |

If no reusable authenticated backend exists, the one-way posting and hosted
bridge estimates do not cover creating that platform from scratch. Re-estimate
after an environment/identity spike rather than hiding that work in a small
frontend estimate. Likewise, replacing the engine is not included in the
history/context estimates.

## 6. Decisions and implementation gates

1. **Recovery scope:** Keep the existing same-tab requirement, or also restore
   after tab/browser closure? If the latter, choose retention, explicit resume,
   user isolation, and expiry wording.
2. **Runtime contract:** Obtain supported restoration and asynchronous
   pre-request APIs before changing Hub's conversation state.
3. **Context policy:** Confirm model capacity, summary provider/model, budget,
   acceptable summary loss, visible fallback copy, and actual service retention.
4. **Exact-answer authority:** Approve dataset/version ownership and deterministic
   result-card behavior. Verify design-data reuse and bug/request destinations.
5. **Escalation UX:** Copy/open, confirmed one-way post, or two-way reply relay?
   Confirm channel IDs, app ownership, moderation/staffing expectations, allowed
   payload, authentication, retention, and whether a permalink is required.

The endpoint probe and this document complete research preparation, not feature
setup. Context management is not yet attached to the chat request path.
No browser history, deterministic tools, Slack app, or shared-agent settings
were changed.

## Sources

Official documentation was retrieved on 2026-12-09. Current public capabilities
do not establish the version or enabled settings of our supplied runtime/app.

- **S1:** [MDN: sessionStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage)
- **S2:** [MDN: localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
- **S3:** [InstantSearch chat: persistence, tools, and transport](https://www.algolia.com/doc/api-reference/widgets/chat/js)
- **S4:** [Algolia conversations and retention](https://www.algolia.com/doc/guides/algolia-ai/agent-studio/how-to/conversations)
- **S5:** [Algolia agent/app configuration and cost controls](https://www.algolia.com/doc/guides/algolia-ai/agent-studio/how-to/agent-configuration)
- **S6:** [Algolia context management](https://www.algolia.com/doc/guides/algolia-ai/agent-studio/how-to/context-management)
- **S7:** [Trim API](https://www.algolia.com/doc/rest-api/agent-studio/trim-context)
- **S8:** [Compact API](https://www.algolia.com/doc/rest-api/agent-studio/compact-context)
- **S9:** [Upstream InstantSearch custom transport handling](https://github.com/algolia/instantsearch/blob/9b3307f39ed0c0d4e01fe6f43543c4bbfa94742e/packages/instantsearch.js/src/connectors/chat/connectChat.ts#L946-L976)
- **S10:** [Algolia per-turn context](https://www.algolia.com/doc/guides/algolia-ai/agent-studio/how-to/turn-context)
- **S11:** [Algolia client-side tools](https://www.algolia.com/doc/guides/algolia-ai/agent-studio/how-to/tools/client-side-tools)
- **S12:** [Spectrum Design Data: Using AI](https://opensource.adobe.com/spectrum-design-data/ai/)
- **S13:** [Understanding Spectrum tokens](https://opensource.adobe.com/spectrum-design-data/articles/understanding-spectrum-tokens/)
- **S14:** [Design Data token format, draft specification](https://opensource.adobe.com/spectrum-design-data/spec/token-format/)
- **S15:** [Algolia MCP tools and supported transports](https://www.algolia.com/doc/guides/algolia-ai/agent-studio/how-to/tools/mcp-tools)
- **S16:** [Slack deep linking](https://docs.slack.dev/interactivity/deep-linking)
- **S17:** [Slack incoming webhooks](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)
- **S18:** [Slack chat.postMessage](https://docs.slack.dev/reference/methods/chat.postMessage)
- **S19:** [Slack chat.getPermalink](https://docs.slack.dev/reference/methods/chat.getPermalink)
- **S20:** [Slack Events API](https://docs.slack.dev/apis/events-api/)
- **S21:** [Verifying Slack requests](https://docs.slack.dev/authentication/verifying-requests-from-slack)
