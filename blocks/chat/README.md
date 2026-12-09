# Chat

Chat is a click-created widget, not a page-authored block. It opens from the
shared header and reuses the vendored SWC AI Toolkit. Deployed pages remain
disconnected. On localhost, an optional configuration enables the
[live Algolia connection](#localhost-live-connection). Chat does not collect
feedback or restore conversations across navigation.

## Header entry point

For development pages, set the existing `header-path` metadata to
`/fragments/nav/ai-chat-header`. The normal `/fragments/nav/header` default stays
unchanged.

Add a link to `/tools/widgets/action-button#chat` in that header fragment.
Use descriptive link text, such as **Ask Spectrum AI**. The existing
action-button decoration converts it into a button.

No chat module, toolkit bundle, stylesheet, or welcome fragment is loaded until
the first activation. Do not author a chat block on a page. Repeated activations
reuse one mounted `se-dialog` from `deps/se/se.js`. Closing it, including with
Escape inside the panel, returns focus to the launcher. Escape elsewhere on
the page does not close chat. Closing programmatically while focus is on the
page does not move that focus.

The dialog uses `manual` and the public `show()` method to open non-modally.
It overlays the right side below the site header without reflowing or disabling
the page. Narrow screens use the same nearly full-width panel. Its header and
composer stay in place while the conversation region scrolls. A short slide
and fade respect reduced-motion preferences.

The `accessible-label` names the native dialog. Its `dialog` and `content` CSS
parts provide responsive sizing without private shadow-DOM access. Existing
`se-dialog` callers still open automatically.

The block stylesheet imports the generated toolkit CSS into its own cascade
layer. A root reset inside that layer discards vendor document defaults but
preserves toolkit tokens and registered properties. Opening chat must not change
the page's fonts, color scheme, background, or rem-based layout. The shared
generated toolkit bundle and other consumers' loading behavior are unchanged.

The launcher and chat entry point reuse Hub's private-content audience rules.
Anonymous CDN visitors do not get the launcher. Local, authoring, and preview
environments show private content, matching existing behavior. The server
remains responsible for authorization and protecting the private fragment.

This code change does not add or publish a link in DA.

## Shared welcome content

The content path is `/fragments/private/ai-chat`. Localized pages use the
resolved locale prefix, for example `/fr/fragments/private/ai-chat`.

Author the welcome message as an H1, insert an EDS section divider, and put an
unordered list of three suggested prompts in the next section. The fragment's
HTML has two section wrappers, not a literal horizontal rule. All authored
questions are displayed in order if more are added. Text is read as plain text,
not inserted as authored HTML.

The block fetches the fragment's `.plain.html` representation directly. It does
not decorate a second page or execute blocks from the fragment. Missing or
invalid content produces a non-blocking notice and a **Retry welcome content**
button. Authorization failures never render the response body or fetch a
public fallback. It does not insert fallback example copy.

Questions use one `swc-suggestion-group` containing `swc-suggestion-item`
buttons, following the [SWC conversational playground](https://spectrum-web-components.adobe.com/?path=/story/patterns-ai-toolkit-conversational-pattern-playground--playground).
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

## Local-only engine feasibility

The opt-in suite exercises the actual localhost connector and real sibling POC
engine inside this panel in isolated test pages. Its transport is mocked. It
does not copy or modify the Algolia runtime or connect to a live agent.

From the repository root, provide the external runtime explicitly:

```sh
SPECTRUM_CHAT_RUNTIME=../spectrum-chat/public/widget-bundles/algolia-chat.js \
  npx playwright test --config=test/chat-poc/playwright.config.js
```

The suite uses the existing raw header fixture, real Hub modules, and shared
vendored SWC bundle. Playwright fulfills local resources from disk and mocks
search and streaming completion responses. Known external font requests are
blocked; other unexpected external requests fail the suite. No development
server, `.env`, or real credentials are needed. A missing runtime path fails
explicitly. This suite is separate from normal CI because it requires the
unvendored sibling artifact.

Coverage includes inline embedding, prompt prefilling, streamed answers,
absolute citation links, conversation context, hidden-panel continuation, draft
preservation, Stop, reset, service-error retry, host styles, and focus/Escape.
It also checks optional configuration, invalid configuration, runtime failure,
and isolation on remote hosts. The runtime SHA-256 is recorded in test annotations.

The target component version is beta.8. The dependency pin and vendor build
remain unchanged for the automated dependency update; rerun the suite against
that build before claiming beta.8 compatibility. These tests do not establish
runtime distribution rights, supported restoration, real retrieval quality,
production authorization, complete generated-content safety, or accessibility
of the final connected design. Relative citation URL/title mapping still needs
evaluation against real public-index records.

See the [feasibility plan](../../.ai/docs/plans/2026-12-08-chat-engine-feasibility.md)
for scope, implementation steps, and recorded results.

## Localhost live connection

This is a real connection, separate from the mocked tests above. The browser
loads the existing engine from a local `spectrum-chat` server and sends prompts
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
4. Run your existing `spectrum-chat` development server. Its checked-in Vite
   configuration prefers port 5199 but can select another port if occupied.
   Set `runtimeUrl` to the actual local
   `/widget-bundles/algolia-chat.js` URL. No bundle copy or build is needed.
5. Run Hub locally with `npx aem up --no-open`. Open a page with the development
   header configured as described above, then activate **Ask Spectrum AI**.
   The composer identifies this as a live Algolia preview. After configuration
   changes, reload the page.

Run `npm run chat:configure` again after changing the key. It replaces the local
configuration with the generator's defaults and the current search key, so reapply
any local runtime or agent overrides afterward. Node's `--env-file` gives an
already exported `ALGOLIA_SEARCH_API_KEY` precedence over the `.env` value.
The browser must receive the search key to call Algolia directly. Using `.env`
keeps it out of Git; it does not make the browser key secret.

Only exact loopback hostnames (`localhost`, `127.0.0.1`, and `[::1]`) load the
local connector. Remote previews and deployed pages do not request the local
configuration or engine. `runtimeUrl` must also use a loopback host. Do not
expose either local server through a tunnel or public network.

An absent configuration leaves the disconnected shell intact. Invalid JSON,
missing fields, configuration-service errors, and unavailable runtime scripts
produce the existing visible load error. Diagnostic messages in the console
name the failed step without printing the configuration or key.

Closing hides the panel without stopping generation. Stop cancels explicitly;
draft editing remains available during generation, but Enter does not submit
another question. New chat clears the current engine conversation.
No messages are restored after navigation or reload.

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
