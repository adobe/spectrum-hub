# Algolia chat feature flag implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task with user checkpoints. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merge the chat code without making chat available in production, including to authorized users.

**Architecture:** Add one synchronous, default-off availability check shared by the chat launcher and panel entry point. Allow a URL opt-in only on explicitly recognized non-production hosts. Keep existing audience checks and the localhost-only Algolia connector independent.

**Tech stack:** Browser JavaScript modules, URLSearchParams, Web Test Runner, Chai, Sinon, and Playwright.

---

## Status and working agreement

This is a plan for review. No feature implementation or test execution is recorded here.
Work in the existing checkout, currently on `algolia-chat`. Before implementation,
recheck the branch and working tree. Do not switch branches, commit, push, publish
DA content, or deploy unless the user explicitly requests that operation.

Follow [test-driven development](../../skills/test-driven-development/SKILL.md)
and [documentation standards](../../skills/write-documentation/SKILL.md).
Complete one task at a time and pause at the user checkpoints below. Update
checkboxes only after completing their actions. Record actual commands and results,
not expected results presented as evidence.

## Confirmed requirements

- Production must not show a chat launcher, initialize chat, or issue chat requests,
  even for authorized users.
- A URL override must not enable chat in production.
- Chat JavaScript files may remain downloadable. This is a release flag, not
  server-side access control or an asset-exclusion mechanism.
- Authorization remains independent. Enabling the flag must not bypass existing
  audience filtering or expand access to private content.
- Preserve the current chat behavior when enabled in a supported test environment.
- Document implementation steps here so the user can follow along.

## Proposed testing policy

Review this allowlist with the user before changing runtime code:

| Environment | No parameter | `?algoliaChat=true` |
| --- | --- | --- |
| `localhost`, `127.0.0.1`, `[::1]` | Off | On, subject to existing audience behavior |
| `<branch>--spectrum-hub--adobe.aem.page`, including `main` | Off | On, subject to existing audience behavior |
| `preview.spectrum.adobe.com` | Off | On, subject to existing authorization |
| `spectrum.adobe.com` and production aliases | Off | Off |
| All `.aem.live` hosts, including branch hosts | Off | Off |
| Unknown hosts and hostname lookalikes | Off | Off |

Only the exact, case-sensitive value `true` enables the flag. Missing, empty,
duplicate, or other values leave it off. Removing the parameter and reloading
disables the feature again. There is no local-storage persistence or settings UI.
This plan does not add in-place shutdown of an already open conversation.

Use the actual page hostname, not `getConfig().env` or `cdnEnv`. The current
`scripts/scripts.js` environment classification groups custom domains together
and is not a sufficiently precise production boundary for this feature.
Do not change the core loader to add this flag.

## Deployment is separate from release

The production proxy constructs a `main--<site>--<org>.aem.live` upstream in
`workers/website-lambda/index.js`, in `formatRequest()`. Treat code merged to
`main` as production-deliverable, with caching affecting when clients receive it.
The flag prevents activation after clients receive that code. It does not remove
downloadable source, stop manually modified browser code, or disable an Algolia
service for someone who already has service access.

The current connector remains localhost-only. Enabling the shell on a preview
must not enable real messaging there. Production release and production
Algolia authorization require a separate, explicit change.

## File responsibilities

| File | Planned change |
| --- | --- |
| `scripts/utils/features.js` | New side-effect-free module exporting `isAlgoliaChatEnabled()` |
| `test/scripts/features.test.js` | New table-driven hostname and parameter tests |
| `blocks/action-button/action-button.js` | Remove disabled chat anchors before shared SWC loading; guard activation before importing chat |
| `test/blocks/action-button.test.js` | Test off behavior and opt existing enabled-chat tests in explicitly |
| `blocks/chat/chat.js` | Guard `openChat()` before creating DOM, checking audience, loading styles, or initializing components |
| `test/blocks/chat.test.js` | Test direct-call off behavior and preserve enabled behavior |
| `test/a11y/blocks/chat.spec.js` | Opt enabled tests in; add disabled DOM and network assertions |
| `test/chat-poc/chat-poc.spec.js` | Opt localhost tests in; distinguish allowed preview shells from blocked production hosts |
| `blocks/chat/README.md` | Document flag policy, test URLs, and authorization boundaries |

Keep the raw fixture `test/a11y/fixtures/chat.html` neutral. Do not silently enable
the feature inside it. Tests must choose whether to enable it through their URL.
No new dependency, CSS change, feature-management service, or generated bundle
change is needed. Leave shared component demos available independently of chat.

## Task 1: Define and test the availability decision

**Files:** Create `test/scripts/features.test.js` and `scripts/utils/features.js`.

- [ ] Confirm the proposed testing-host allowlist with the user.
- [ ] Write helper tests covering every row of the policy table. Include all
  three loopback forms, `main` and named branch previews, production with
  `algoliaChat=true`, a production alias such as `s2.spectrum.adobe.com`,
  unknown hosts, and lookalikes such as `preview.spectrum.adobe.com.example.org`.
  Test absent, `false`, `TRUE`, empty, and duplicate parameter values. Preserve
  unrelated URL parameters.
- [ ] Run `npm run test:file -- test/scripts/features.test.js`. First confirm
  the missing-module failure. Then verify behavioral failures with an off-only
  stub before implementing the complete policy.
- [ ] Implement the resolver without fetching configuration or reading storage:

```js
export function isAlgoliaChatEnabled(location = window.location) {
  const { hostname, search } = location;
  const allowed = ['localhost', '127.0.0.1', '[::1]', 'preview.spectrum.adobe.com']
    .includes(hostname)
    || /^[a-z0-9-]+--spectrum-hub--adobe\.aem\.page$/.test(hostname);
  if (!allowed) { return false; }
  const values = new URLSearchParams(search).getAll('algoliaChat');
  return values.length === 1 && values[0] === 'true';
}
```

Test with location-shaped objects to cover remote hosts without changing the
browser origin. For example:

```js
expect(isAlgoliaChatEnabled({
  hostname: 'spectrum.adobe.com',
  search: '?algoliaChat=true',
})).to.be.false;
```

- [ ] Rerun the same helper command. Expected: every policy case passes.

**Checkpoint:** Explain that the function produces a Boolean. The hostname
allowlist is what prevents a testing parameter from enabling production.

## Task 2: Gate the launcher and direct panel entry

**Files:** Modify `blocks/action-button/action-button.js`,
`blocks/chat/chat.js`, `test/blocks/action-button.test.js`, and
`test/blocks/chat.test.js`.

- [ ] In existing enabled-chat unit tests, save the original URL, add
  `algoliaChat=true` with `history.replaceState()`, and restore the exact original
  URL after each case. Scope this setup to chat tests. Preserve any unrelated
  parameters. Keep anonymous-CDN tests opted in so they still exercise audience
  filtering rather than passing only because the feature is off.
- [ ] Add failing tests: disabled chat decoration removes its anchor and does not
  create an SWC launcher; unrelated action buttons still work. A direct disabled
  `openChat(opener)` call must create no `.chat` container, add no chat stylesheet,
  make no welcome/configuration fetches, and leave the opener's ARIA state and
  focus unchanged. Add an activation case where the parameter is removed after
  decoration, proving the click handler also respects the current flag.
- [ ] Run the focused unit tests and confirm failures at the new assertions:
  `npm run test:unit -- --files test/scripts/features.test.js test/blocks/action-button.test.js test/blocks/chat.test.js --concurrency 1`.
- [ ] Import the resolver in both runtime files. In `actionButton()`, at the
  start of the existing `if (chat)` branch, use:

```js
if (!isAlgoliaChatEnabled()) {
  a.remove();
  return;
}
```

In `handleAi()`, return immediately when the flag is off, before the dynamic
chat import. At the very beginning of `openChat()`, use:

```js
if (!isAlgoliaChatEnabled()) { return; }
```

Leave audience checks, error handling, focus management, shared bundle ownership,
and the localhost connector unchanged. An intentionally disabled feature is not
an error and should not produce a launch-error notice.

- [ ] Rerun the focused command. Expected: off-state assertions and existing
  opted-in behavior pass, including the anonymous audience cases.

**Checkpoint:** Inspect the two runtime diffs together. The same small helper
guards launcher decoration, launcher activation, and direct panel activation.

## Task 3: Prove the disabled state in a real browser

**Files:** Modify `test/a11y/blocks/chat.spec.js` and
`test/chat-poc/chat-poc.spec.js`.

- [ ] Read `test/a11y/README.md` before editing the browser specs. Add
  `?algoliaChat=true` to the accessibility block's normal fixture URL and the
  localhost POC fixture navigation. Preserve existing `cdn` query options when
  composing test URLs. Keep the fixture itself unchanged.
- [ ] Add a fresh-page default-off test to the chat accessibility spec. Wait for
  `body[data-ready="true"]`, then assert no chat anchor, launcher, or `.chat`
  container. Collect requests from before navigation and assert no chat module,
  stylesheet, welcome fragment, local configuration, connector, or Algolia runtime
  requests. In this isolated fixture, also assert that launcher-only loading did
  not request the SWC bundle or compatibility stylesheet. Do not prohibit those
  shared assets on unrelated pages that need them.
- [ ] Adapt the POC remote-origin cases. On allowlisted `.aem.page` hosts with
  the parameter, retain the disconnected-shell checks and prove that neither
  local configuration nor the engine is requested. Add
  `preview.spectrum.adobe.com` to these checks.
- [ ] On production, its alias, and `.aem.live` origins with
  `algoliaChat=true`, assert no launcher and no chat-specific requests instead
  of calling `openPoc()`. Exercise the production case with a synthetic
  authorized session using the repository's existing session-cookie test
  conventions. It must remain off independently of authorization. Add a direct
  `openChat()` call on that production-like origin and assert no additional
  chat initialization or requests after the explicit module import.
- [ ] Confirm the new browser assertions fail before the runtime guards are
  applied. When executing task-by-task, add these cases during Task 2's red phase,
  then finish their verification here. Network assertions must use fresh pages,
  not previously loaded module state or fetch spies that cannot see imports.
- [ ] Run `npx playwright test test/a11y/blocks/chat.spec.js` and
  `npm run test:chat`. Expected: enabled accessibility, keyboard/focus,
  mocked-engine behavior, remote-shell isolation, and disabled-network cases
  all pass. Retain the suites' existing external-request blocking. Do not use
  real credentials or contact a live Algolia agent.

**Checkpoint:** Review the production-like test evidence together. An authorized
viewer plus the override still gets no feature. These tests simulate origins;
they are not evidence of a production deployment.

## Task 4: Document usage and finish the change

**Files:** Modify `blocks/chat/README.md` and update this plan's progress.

- [ ] Document the default-off behavior and allowlist near the header-entry
  instructions. Show a localhost URL with `?algoliaChat=true`, explain how to
  append `&algoliaChat=true` to an existing query, and explain removal plus reload.
  State that an eligible header link is still required. The flag does not create
  DA content or automatically select the alternate header.
- [ ] State explicitly that production ignores the parameter, including for
  signed-in users. Document that preview opt-in does not connect to Algolia,
  and localhost still needs its separate optional connection configuration.
- [ ] Run the focused unit command from Task 2, the two browser commands from
  Task 3, and `npx eslint scripts/utils/features.js blocks/action-button/action-button.js blocks/chat/chat.js test/scripts/features.test.js test/blocks/action-button.test.js test/blocks/chat.test.js test/a11y/blocks/chat.spec.js test/chat-poc/chat-poc.spec.js`.
  Record actual results. Do not install dependencies unless a chosen command
  fails because they are missing. Check Node against `package.json` first.
  If starting a local service requires approval, obtain it before running
  Playwright's configured server.
- [ ] Review the net diff for unrelated changes, credentials, generated files,
  and accidentally enabled defaults. Do not change `scripts/scripts.js`,
  `scripts/ak.js`, edge authorization, or deployment configuration.
- [ ] Update the completed checkboxes and report the changed behavior and any
  unresolved failures. Leave commit, merge, and deployment decisions to the user.

## Future production release

Do not implement production enablement in this change. A later reviewed change
must deliberately amend the production policy and tests, configure browser-safe
service access, and satisfy the existing chat release requirements. A remote
flag service or rollout UI can be evaluated then if operational needs justify it.
