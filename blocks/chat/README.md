# Chat

Chat is a click-created widget, not a page-authored block. It opens from the
shared header and reuses the vendored SWC AI Toolkit. Deployed pages remain
disconnected. On localhost, an optional configuration enables the
[live Algolia connection](#localhost-live-connection), using the engine now
self-hosted in Hub. No separate `spectrum-chat` server is needed. Chat does not collect
feedback or restore conversations across navigation.

## Header entry point

For development pages, set the existing `header-path` metadata to
`/fragments/nav/ai-chat-header`. The normal `/fragments/nav/header` default stays
unchanged.

Add a link to `/tools/widgets/action-button#chat` in that header fragment.
Use descriptive link text, such as **Ask Spectrum AI**. The existing
action-button decoration converts it into an `swc-ai-button` with the built-in
AI icon. Other action-button widgets keep their native buttons.

The visible launcher loads the shared SWC bundle and compatibility stylesheet
after the private-audience check. The chat module, panel stylesheet, welcome
fragment, and Algolia engine still wait until the first activation. Do not author
a chat block on a page. Repeated activations
reuse one mounted `se-dialog` from `deps/se/se.js`. Closing it, including with
Escape inside the panel, returns focus to the launcher. Escape elsewhere on
the page does not close chat. Closing programmatically while focus is on the
page does not move that focus.

SWC beta.8 does not forward dialog ARIA attributes from the AI Button host.
The launcher sets those attributes on its native shadow button and uses
`ariaControlsElements` to associate it with the panel across the shadow boundary.

The dialog uses `manual` and the public `show()` method to open non-modally.
At widths of 800px and above, the dialog is 392px wide with 16px content padding,
24px corners, and the SWC elevated drop shadow. It sits 16px from the bottom
and right viewport edges, retaining its viewport-based height below the site header
without reflowing or disabling the page. Narrower screens use a full-screen
panel above the site header. On mobile, the panel follows the visual viewport
as the on-screen keyboard changes the available space. Safe-area padding keeps
controls away from screen cutouts. Its header and composer stay in place while
the conversation region scrolls. A short slide and fade respect reduced-motion
preferences. Dragging and minimizing are not implemented.

Inside the panel, an icon-only `swc-action-button` with the AI Chat Conversation
icon starts a new conversation. An `swc-close-button` closes the panel. Their
accessible names are **New chat** and **Close chat**. The former title and Beta
badge are not displayed. The site-header launcher remains an `swc-ai-button`.

The `accessible-label` names the native dialog. Its `dialog` and `content` CSS
parts provide responsive sizing without private shadow-DOM access. Existing
`se-dialog` callers still open automatically.

The launcher and panel share `deps/swc/components/styles.css`, which imports the
generated toolkit CSS into a cascade layer. A root reset inside that layer
discards vendor document defaults but preserves toolkit tokens and registered
properties. Opening chat must not change the page's fonts, color scheme,
background, or rem-based layout. The shared
generated toolkit bundle and other consumers' loading behavior are unchanged.

The launcher and chat entry point reuse Hub's private-content audience rules.
Anonymous CDN visitors do not get the launcher. Local, authoring, and preview
environments show private content, matching existing behavior. The server
remains responsible for authorization and protecting the private fragment.

This code change does not add or publish a link in DA.

## Shared welcome content

The content path is `/fragments/private/ai-chat`. Localized pages use the
resolved locale prefix, for example `/fr/fragments/private/ai-chat`.

Author the welcome message as an H2, insert an EDS section divider, and add a
level-3 heading followed by an unordered list of three suggested prompts in the
next section. For example, the H3 can say **What would you like to do next?**
Keep it outside the list. The fragment's
HTML has two section wrappers, not a literal horizontal rule. All authored
questions are displayed in order if more are added. Text is read as plain text,
not inserted as authored HTML.

The existing `/img/icons/s2-icon-aimark-20-n.svg` appears decoratively above the
centered heading. Chat-only CSS applies the supplied coral-to-magenta gradient
as a mask without changing the shared SVG. The asset remains in DA and must be
previewed or published for the corresponding environment. Do not add a mark image
to the fragment.

The block fetches the fragment's `.plain.html` representation directly. It does
not decorate a second page or execute blocks from the fragment. Missing or
invalid content produces a non-blocking notice and a **Retry welcome content**
button. Authorization failures never render the response body or fetch a
public fallback. It does not insert fallback example copy.

Questions use one `swc-suggestion-group` containing `swc-suggestion-item`
buttons, following the [SWC conversational playground](https://spectrum-web-components.adobe.com/?path=/story/patterns-ai-toolkit-conversational-pattern-playground--playground).
The group uses the authored H3 as its label and sits directly above the
bottom-anchored prompt without a separator border. It appears only on the welcome screen,
disappears when a conversation starts, and returns after **New chat**.
The panel uses the gray-25 surface token and keeps the existing preview
disclosure beneath the prompt. All interface text uses the site's Adobe Clean
Spectrum VF font stack, including the shared SWC controls and connected engine.
The prompt fills the dialog's content width. The engine's supported theme slot
removes the extra inline padding around its composer slot, retaining the dialog's
16px content inset.
Attachments are deferred. A temporary chat-only override hides SWC's upload
control and rejects file drops without changing the vendored toolkit.
The block handles the component's `swc-suggestion` event and prefills the
composer from `detail.label`. Unlike the playground's immediate-submit demo,
Hub requires reviewing the prompt and using **Send** once the engine is
connected.

Without local connection configuration, selecting a question previews its text in the
disabled composer. Reopening retains that selection. Sending messages and
**New chat** remain disabled, and no responses are simulated.

No DA content has been created or published by this implementation.

## Remaining integration

Confirm the POC runtime's release and redistribution contract, supported
same-tab conversation restoration, and production browser-safe agent access
before enabling the engine on deployed pages. These release requirements do
not block the separately approved localhost live demonstration.
Reuse its controller rather than adding a second
one here. The selected full-release scope still includes streamed answers,
citations, stop/retry, reset, feedback, and generated follow-up suggestions.

The shell displays an error if its module, component bundle, or styles cannot
load. Reload the page to retry failed JavaScript module loads. Welcome content
can be retried without reloading the page.

See the [migration design](../../.ai/docs/specs/2026-12-07-spectrum-chat-migration-design.md)
for the confirmed release requirements and unresolved external questions.

## Self-hosted engine tests

The suite exercises the actual localhost connector and self-hosted POC
engine inside this panel in isolated test pages. Its transport is mocked. It
does not modify the Algolia runtime or connect to a live agent.

From the repository root:

```sh
npm run test:chat
```

The suite uses the existing raw header fixture, real Hub modules, and shared
vendored SWC bundle. Playwright fulfills local resources from disk and mocks
search and streaming completion responses. Known external font requests are
blocked; other unexpected external requests fail the suite. No development
server, sibling checkout, `.env`, or real credentials are needed. The suite reads
the checked-in `deps/algolia-chat/algolia-chat.js` directly.

Coverage includes inline embedding, prompt prefilling, streamed answers,
absolute citation links, conversation context, hidden-panel continuation, draft
preservation, Stop, reset, service-error retry, host styles, and focus/Escape.
It also checks optional configuration, invalid configuration, runtime failure,
and isolation on remote hosts. The runtime SHA-256 is recorded in test annotations.

The shared component bundle uses SWC beta.8. These tests do not establish
runtime distribution rights, supported restoration, real retrieval quality,
production authorization, complete generated-content safety, or accessibility
of the final connected design. Relative citation URL/title mapping still needs
evaluation against real public-index records.

See the [feasibility plan](../../.ai/docs/plans/2026-12-08-chat-engine-feasibility.md)
for scope, implementation steps, and recorded results.

## Localhost live connection

This is a real connection, separate from the mocked tests above. The browser
loads `/deps/algolia-chat/algolia-chat.js` from Hub and sends prompts
directly to the configured live Algolia agent. There is no mock fallback.

1. Set `ALGOLIA_SEARCH_API_KEY` in the repository's ignored `.env` file to
   your browser-safe search key. Do not use an admin or write-capable key.
2. From the repository root, run `npm run chat:configure`. It reads the key
   from the local environment and writes `blocks/chat/chat.local.json`,
   which is ignored by Git. Non-secret defaults live in `tools/chat/configure.js`;
   no example JSON file is needed.
   The command fails if `.env` is absent or the search key is empty.
   It does not print the key or include other environment variables in the
   generated configuration. Never commit that file or capture the key in
   screenshots, recordings, or network exports.
3. Confirm `appId`, `agentId`, and `indexName` against the working POC.
   The generator uses its checked-in primary agent, also confirmed by the
   integration snippet supplied on 2026-12-09.
4. Run Hub locally with `npx aem up --no-open`. Open a page with the development
   header configured as described above, then activate **Ask Spectrum AI**.
   The composer identifies this as a live Algolia preview. After configuration
   changes, reload the page.

Run `npm run chat:configure` again after changing the key. It replaces the local
configuration with the generator's defaults and the current search key, so reapply
any local agent overrides afterward. Older local files may still contain
`runtimeUrl`; that field is ignored because the engine path is now fixed.
Node's `--env-file` gives an
already exported `ALGOLIA_SEARCH_API_KEY` precedence over the `.env` value.
The browser must receive the search key to call Algolia directly. Using `.env`
keeps it out of Git; it does not make the browser key secret.

Only exact loopback hostnames (`localhost`, `127.0.0.1`, and `[::1]`) load the
local connector. Remote previews and deployed pages do not request the local
configuration or engine. Do not expose the local configuration through a tunnel
or public network.

An absent configuration leaves the disconnected shell intact. Invalid JSON,
missing fields, configuration-service errors, and unavailable runtime scripts
produce the existing visible load error. Diagnostic messages in the console
name the failed step without printing the configuration or key.

Closing hides the panel without stopping generation. Stop cancels explicitly;
draft editing remains available during generation, but Enter does not submit
another question. New chat clears the current engine conversation.
The connected header uses the engine's header slot so its reset action remains
engine-owned. Welcome visibility follows the engine's state-change event;
the authored welcome is not inserted as a conversation turn.
While an answer is generating, `swc-response-status` displays the engine's real
response steps with SWC's built-in animated loader. Steps are not simulated.
The status remains above the answer throughout streaming, then collapses to a
**Response complete** summary that can be expanded again. Stop leaves a stopped
summary. Errors use the engine's alert and retry action instead of a completion
summary. New chat removes the previous response statuses.
No messages are restored after navigation or reload.

### What is needed for a shared branch preview

Self-hosting removes the second local server. It does not enable live chat on
deployed pages. Main, production, and branch previews still show the disconnected
shell where a launcher is authored.

Before sharing a working preview:

1. **Confirm the agent works with browser-safe access.** On 2026-12-17, a completion
   request using Hub's existing public search key reached the configured agent.
   The HTTP response was 200, but the stream contained an error:
   `Authentication failed for the model provider. Please check your API credentials.`
   Its error type was `AuthorizationError`, with status code 401. No answer was
   returned. A second live check confirmed the stream uses an `error` frame
   with an `errorText` field. The original runtime ignored that field and showed
   **Answered** for the empty result. Hub's
   [stream-parser patch](../../deps/algolia-chat/README.md#hub-patch) now surfaces
   the provider error through the engine's existing alert and retry action.
   This makes the failure visible; it does not fix the agent's credentials.
   The status UI alone cannot establish successful retrieval.
   Ask Algolia to check the agent's model-provider credentials and
   confirm the correct published agent/version and browser-key permissions.
   This response does not establish that republishing or changing the browser
   key will fix it. Model-provider credentials must never go in Hub.
2. **Choose preview configuration.** Supply the approved browser-safe key,
   application, index, and agent through a configuration available to preview
   visitors. The ignored `chat.local.json` does not deploy with a Git push.
   Keep admin and write-capable keys out of browser configuration.
3. **Enable only the intended branch preview.** Extend the localhost-only
   connection gate for the exact
   `algolia-chat--spectrum-hub--adobe.aem.page` hostname. Keep main, other
   branches, branch `.aem.live` URLs, and production disabled.
4. **Verify the entry point and real answers.** Make the development header and
   private welcome fragment available to authorized preview visitors. Configure
   the preview page's `header-path` or a branch-only default. Unauthenticated
   checks of the preview homepage and development header returned HTTP 401.
   Their content and access to the private welcome fragment remain unverified.
   Then verify a real answer, a context-dependent
   follow-up, citation destinations, and error recovery in a browser.

The source and checksum of the copied engine are recorded in
[`deps/algolia-chat/README.md`](../../deps/algolia-chat/README.md).
Production support, redistribution terms, and update ownership remain questions
for Algolia. No production deployment or DA publication is performed here.

### Agent sources and live proof

Use the existing primary agent
`b951d96f-46a1-471e-8e14-77b8b0bd381f` in application `464UXSQJQC`.
The intended sources are:

- `spectrum-docs-public`
- `crawled-react-spectrum-docs`
- `crawled-react-aria-docs`
- `crawled-design-data`
- `crawled-spectrum-web-components`

In Agent Studio, configure the existing agent's Algolia search tool with these
sources and confirm its published configuration. This also affects the working
POC. Confirm public-only contents and that the browser key permits the required
searches. The front-end `indexName` field configures the engine's ordinary
search index; adding names there does not configure the agent's retrieval.
See [Algolia's explanation of agent retrieval indices](https://docsearch.algolia.com/docs/agent-studio/dynamic-indices/).
Do not assume this wrapper supports DocSearch's per-request `askAi.indices` API.

For the demonstration, inspect a real completion request to application
`464UXSQJQC` and the intended primary agent. Verify actual retrieved records or
tool outputs for each intended index using questions whose answers are present
there. Merely receiving generated text or a successful initial search request
is not proof of five-index retrieval.

The supplied integration example's `ask_specialist` callback returns the
placeholder text `result`. Do not copy that as a working specialist or use it
as evidence of retrieval. If the live agent requires client-side tools, verify
their real handling rather than manufacturing tool outputs.

On 2026-12-09, direct live searches returned records from all five indices and
the local Hub header fixture displayed a real answer from the primary agent.
Its retrieved citation paths were relative and still need origin/title mapping.
This does not verify or change the agent's five-source configuration. See the
[recorded live evidence](../../.ai/docs/plans/2026-12-08-chat-engine-feasibility.md#live-access-evidence-2026-12-09).

No live request or agent-source change is established by the automated tests.
Keep credentials out of saved network exports and Playwright traces.
