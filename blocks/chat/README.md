# Chat

Chat is a disconnected, click-created widget, not a page-authored block.
It opens from the shared header and
reuses the vendored SWC AI Toolkit. It does not send questions, generate answers,
collect feedback, or store conversations.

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

In this disconnected slice, selecting a question previews its text in the
disabled composer. Reopening retains that selection. Sending messages and
**New chat** remain disabled, and no responses are simulated.

No DA content has been created or published by this implementation.

## Remaining integration

Confirm the POC runtime's release and redistribution contract, supported
same-tab conversation restoration, and production browser-safe agent access
before connecting the engine. Reuse its controller rather than adding a second
one here. The selected full-release scope still includes streamed answers,
citations, stop/retry, reset, feedback, and generated follow-up suggestions.

The shell displays an error if its module, component bundle, or styles cannot
load. Reload the page to retry failed JavaScript module loads. Welcome content
can be retried without reloading the page.

See the [migration design](../../.ai/docs/specs/2026-12-07-spectrum-chat-migration-design.md)
for the confirmed release requirements and unresolved external questions.

## Local-only engine feasibility

The opt-in suite mounts the real sibling POC engine inside this panel in isolated
test pages. It does not change the shipped disconnected widget, copy or modify
the Algolia runtime, or connect to a live agent.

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
The runtime SHA-256 is recorded in test annotations.

The target component version is beta.8. The dependency pin and vendor build
remain unchanged for the automated dependency update; rerun the suite against
that build before claiming beta.8 compatibility. These tests do not establish
runtime distribution rights, supported restoration, real retrieval quality,
production authorization, complete generated-content safety, or accessibility
of the final connected design. Relative citation URL/title mapping still needs
evaluation against real public-index records.

See the [feasibility plan](../../.ai/docs/plans/2026-12-08-chat-engine-feasibility.md)
for scope, implementation steps, and recorded results.
