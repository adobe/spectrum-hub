# Chat engine feasibility implementation plan

> **For agentic workers:** Execute inline with the executing-plans skill,
> test-first, in the existing checkout. Do not vendor the POC runtime, create a
> worktree, commit, push, publish content, or deploy.

**Goal:** Verify the supplied POC engine inside Hub's existing chat panel without
shipping the engine or making live service requests.

**Architecture:** An opt-in Playwright suite serves Hub files and the explicitly
supplied sibling runtime through browser route interception. It opens the real
header-to-dialog flow, then loads a test-only inline-engine mounting module.
The real engine owns requests and state; a test-only streaming transport supplies
deterministic responses. Production modules remain unchanged.

**Tech Stack:** Existing Playwright, EDS chat shell, shared SWC AI Toolkit,
`se-dialog`, the external POC bundle, browser `ReadableStream`.

---

## Confirmed authorization and limits

- On 2026-12-08, the user authorized local-only feasibility using the sibling
  runtime and explicitly selected not to vendor it.
- Read only the provided runtime artifact in `../spectrum-chat`. Do not inspect
  the separate engine checkout, read `.env`, or use real credentials.
- Use an explicit `SPECTRUM_CHAT_RUNTIME` path. Missing runtime input must fail
  clearly, not silently skip.
- Fulfill local browser resources from disk through Playwright routes. Abort
  unexpected external requests. No development server or live backend is needed.
- Only the opt-in fixture loads the mounting module and fake transport. Do not
  add experimental configuration, controls, or mock behavior to shipped code.
- Closing hides the dialog while generation continues in the current document.
  Stop explicitly cancels the engine request.
- The user selected an editable draft during streaming with the built-in Stop
  action usable and Enter prevented from submitting. Preserve the draft on Stop.
- The user confirmed vendored SWC `2.0.0-beta.8` as the target. The current
  manifest, lockfile, and installed package still report beta.6. The user
  directed leaving that update to automation and will correct the pin later.
  Do not upgrade dependencies or rebuild the vendor outputs in this slice.
  Rerun compatibility checks after that update.
- This is feasibility evidence, not release readiness, authorization testing,
  actual retrieval evaluation, or supported same-tab restoration.

## Files and responsibilities

- `test/chat-poc/playwright.config.js`: isolated desktop/mobile test selection,
  separate from normal CI and accessibility suites.
- `test/chat-poc/chat-poc.spec.js`: local route isolation, fake streaming
  transport, real-engine behavioral assertions, and runtime fingerprint evidence.
- `test/chat-poc/mount.js`: original test-only inline mounting module. The
  approved localhost milestone below moves it to `blocks/chat/engine.js`.
- `blocks/chat/README.md`: opt-in command, required artifact, and limitations.
- `.ai/docs/specs/2026-12-07-spectrum-chat-migration-design.md`: confirmed
  decisions and observed results, separate from unverified requirements.

## Task 1: Define and observe the embedding failure

- [x] Add the isolated configuration and route the existing raw header fixture,
  header fragment, and welcome fragment. Serve local files without a proxy.
- [x] Install the mock transport only in the test browser. Record the engine's
  outgoing message bodies and honor abort signals.
- [x] Add a test requiring an enabled composer in one inline engine, with no
  nested dialog or eager runtime request.
- [x] Run the selected embedding test against an empty mounting function and
  confirm the composer remains disabled.

Run:

```sh
SPECTRUM_CHAT_RUNTIME=../spectrum-chat/public/widget-bundles/algolia-chat.js \
  npx playwright test --config=test/chat-poc/playwright.config.js \
  --project=chromium -g "embeds"
```

## Task 2: Prove the selected conversation interactions

- [x] Load the external script only after header activation and configure one
  inline engine before insertion. Use the existing shared SWC definitions.
- [x] Keep Hub's dialog header/close behavior. Bind engine-owned composer,
  reset, welcome, messages, citations, and retry through supported templates.
- [x] Verify prompt selection prefills without requesting an answer.
- [x] Observe failing tests before implementing streaming answer/source bindings,
  hidden-panel continuation, cancellation, reset, and error/retry behavior.
- [x] Verify the actual rendered answer, citation destination, composer state,
  and engine-generated follow-up request context. Do not substitute a fake engine.
- [x] Keep synthetic answers, fake credentials, and transport control in tests.
  Never persist rendered HTML or access private runtime state.
- [x] If the supported contracts cannot satisfy a case, record the blocker
  rather than building a second controller or changing upstream files.

## Task 3: Verify isolation and record evidence

- [x] Run the isolated desktop/mobile suite.
- [x] Verify page styles and existing dialog focus/Escape behavior remain intact.
- [x] Run the existing chat accessibility suite to confirm the shipped shell
  remains disconnected and unchanged.
- [x] Run ESLint on the new JavaScript and `git diff --check`.
- [x] Record the runtime revision/hash and actual results. Keep open questions,
  including redistribution, supported restoration, and live access, explicit.

Run:

```sh
SPECTRUM_CHAT_RUNTIME=../spectrum-chat/public/widget-bundles/algolia-chat.js \
  npx playwright test --config=test/chat-poc/playwright.config.js
npx playwright test test/a11y/blocks/chat.spec.js --workers=2
npx eslint test/chat-poc/*.js
git diff --check
```

## Results

The isolated real-engine suite passed 14 desktop/mobile cases against the
current shared bundle in the final run. These are preliminary results, not
beta.8 evidence. The dependency update is assigned to automation; rerun against
that build after the pin is corrected.

Runtime provenance:

- Sibling revision: `b121c0b9c873c7b790424f037a799b78604965da`.
- Artifact: `spectrum-chat/public/widget-bundles/algolia-chat.js`.
- SHA-256: `9818d7015e438743ba3fa5a9938a9f27ead0dbb47c114bb4f841de65d22e6490`.
- The artifact is read directly from the supplied local path, not copied into
  Hub or changed.

| Command | Observed result |
| --- | --- |
| `SPECTRUM_CHAT_RUNTIME=../spectrum-chat/public/widget-bundles/algolia-chat.js npx playwright test --config=test/chat-poc/playwright.config.js` | Final run: 14 passed. |
| `npx playwright test test/a11y/blocks/chat.spec.js --workers=2` | 47 passed, one intentional mobile ARIA-snapshot skip. This covers the shipped disconnected shell, not final connected accessibility. |
| `npx eslint test/chat-poc/*.js` | Passed after using a browser-evaluated path for the test-only dynamic import. |
| `git diff --check` | Passed. |

Earlier complete and repeated mobile runs had intermittent action timeouts
around source expansion or the following send. The focused run with
`--project="Mobile Chrome" -g "prefills" --repeat-each=5 --trace=on` passed five
times, followed by the passing complete run above. No root cause or corrective
change was established for those timeouts. They remain an open stability risk,
not a resolved defect. No forced clicks, automatic retries, timeout increases,
or skipped interaction tests were added.

The current beta.6 component makes Stop unclickable when the whole prompt field
is disabled during streaming. The local mounting module projects the engine's
public state event into `disabled = isInputBlocked && !isStreaming`; generating
and send/stop actions remain engine-bound. Recheck whether this projection is
necessary against beta.8 rather than carrying a version-specific workaround
forward without evidence.

The original fixture used an intercepted HTTPS origin because the engine
requires secure-context `crypto.randomUUID()`. The localhost suite now uses
intercepted HTTP loopback, which is also a secure context. No test server,
certificate bypass, development proxy, or live backend is used by this suite.
Known Typekit font requests are blocked and use fallback fonts. Unexpected
external requests fail the suite.

## Remaining work outside this slice

- The [2026-12-09 research](../specs/2026-12-09-chat-history-context-tools-research.md)
  documents history/context options, deterministic tools, Slack escalation, and
  conditional effort estimates. A synthetic live trim probe succeeded, but
  context management is not attached to the chat request path. Supported
  restore/pre-request contracts and product/privacy decisions remain gates.
- The user approved a separate localhost live integration on 2026-12-09.
  The steps below extend this plan; the feasibility results above remain
  historical mocked-transport evidence.
- Rerun compatibility and interaction stability after the automated beta.8
  dependency update. Keep the approved editable-draft behavior even if the
  component implementation changes.
- Confirm runtime distribution/update ownership and supported restoration
  before selecting a production runtime.
- Confirm hosted-agent access, public-only retrieval, data handling, and usage
  limits before live requests.
- Evaluate relative citation URL/title mappings against actual public-index
  records. The local test uses a complete absolute URL, not an assumed docs base.
- Complete generated-content safety, connected accessibility, error-state copy,
  live-answer evaluation, and the remaining controlled-preview acceptance work.

## Next milestone: localhost live connection

**Goal:** Send real prompts from Hub's existing panel to the working POC's
Algolia application and primary agent without deploying Hub or vendoring the
engine.

**Files and responsibilities:**

- `blocks/chat/chat.js`: invoke the local connector only after activation and
  only on loopback hostnames.
- `blocks/chat/local.js`: fetch and validate optional
  `/blocks/chat/chat.local.json`; report malformed configuration or load failures.
- `blocks/chat/engine.js`: configure the external engine and reuse the supported
  template bindings already exercised by feasibility tests.
- `tools/chat/configure.js` and `.gitignore`: generate the ignored local
  configuration without committing a key.
- `test/chat-poc/chat-poc.spec.js`: exercise the actual shell-to-engine route,
  configuration failures, remote-host isolation, and conversation behavior.
- `test/a11y/blocks/chat.spec.js`: isolate disconnected-shell checks from any
  developer's live configuration.
- `blocks/chat/README.md`: local setup and manual live-proof procedure.

**Execution:**

- [x] Change the opt-in behavioral suite to use the real localhost connector.
  First observe the enabled-composer assertion fail without an explicit test
  mounting function.
- [x] Add checks for missing/invalid configuration, a failed runtime load, and
  no configuration or runtime requests on a remote hostname.
- [x] Extract the tested templates into the real adapter. The local connector
  must use the configured application, key, primary agent, index, and local
  runtime URL. Missing configuration leaves the existing disconnected shell.
  Invalid configuration must produce a visible error, never a mocked answer.
- [x] Run the opt-in suite, disconnected-shell accessibility checks, ESLint,
  and whitespace validation. Do not claim these establish live retrieval.
- [x] Use the user-supplied, confirmed search key only in ignored local
  configuration. Verify the local runtime URL. Never inspect `.env` or print keys.
- [ ] Configure the existing agent's retrieval tool for the five indices listed
  in the design. Verify key access and public-only contents.
- [ ] Verify a real completion request and source evidence for each intended
  index. Do not capture credentials in screenshots, traces, or committed files.

Use the existing verification commands above. There is no authorization to
commit, push, publish DA content, or deploy this new milestone.

### Live access evidence (2026-12-09)

The user supplied the generated integration snippet and confirmed its key is
the search API key. That key was used only in ignored local configuration for
the initial demonstration, not in tracked files.

The user subsequently approved sourcing the local key from the repository's
`.env` variable `ALGOLIA_SEARCH_API_KEY` instead of the integration snippet.
`npm run chat:configure` uses Node's built-in environment-file support to
generate ignored `blocks/chat/chat.local.json` using non-secret defaults in the
generator. The example JSON was removed at the user's request; both local JSON
paths are ignored to prevent accidental additions if the example is recreated.
It rejects a missing or blank search key and includes no other environment
variables. Tests use dummy credentials and temporary files. Neither actual key
belongs in documentation, tests, or commits. The browser still receives the
search key for direct requests. This does not authorize an admin key or reading
the sibling POC's `.env`.

The generator's three Node tests passed, including missing/blank-key rejection
without overwriting an existing configuration and credential-free output.
Run them with `node --test test/chat-poc/configure.node.test.js`.
ESLint also passed for the generator, its tests, and the chat integration files.
After the user corrected Hub's `.env`, configuration generation succeeded.
The ignored local configuration now uses `ALGOLIA_SEARCH_API_KEY` rather than
the earlier documentation-supplied key. Both values were checked against all
pending tracked changes and nonignored new files without printing either key.
The `.env` file and generated configuration remain ignored and untracked.
The replacement key has not yet been verified in a live conversation.

A real read-only multi-index search against application `464UXSQJQC` returned
HTTP 200, with records from all five requested indices:

| Index | Matches in the observed empty-query response |
| --- | ---: |
| `spectrum-docs-public` | 205 |
| `crawled-react-spectrum-docs` | 1182 |
| `crawled-react-aria-docs` | 852 |
| `crawled-design-data` | 3543 |
| `crawled-spectrum-web-components` | 53 |

These are observed counts, not fixed expectations or answer-quality metrics.
This confirms live index access, not that the chat agent currently retrieves
from all five. No agent configuration was changed.

The existing runtime URL on localhost port 5199 returned HTTP 200.
Unauthenticated shell requests to the Hub root and authored fragments returned
HTTP 401. The browser canvas also initially displayed `401 Unauthorized` at the
Hub root. This does not establish that the normal homepage is usable.

The browser then successfully opened the existing static header fixture at
`http://localhost:3000/test/a11y/fixtures/chat.html`, displayed the real header
and authored welcome content, and opened the panel through **Ask AI**. No
Playwright routes, fetch overrides, mock transport, or fallback content were
installed for this browser session.

Submitting “What are Spectrum design tokens, and which documentation pages
explain them? Cite your sources.” produced a live answer in Hub's panel.
Browser resource timing recorded the completion endpoint on
`464uxsqjqc.algolia.net` for agent
`b951d96f-46a1-471e-8e14-77b8b0bd381f`. The response described design tokens and
the rendered source component contained 12 documentation paths.

Those paths are relative, such as
`/foundations/design-data/design-tokens#design-tokens`. Citation URL/title
mapping is now an observed integration issue, not just an untested risk:
raw relative links resolve against localhost. Do not assume one docs origin
for all five indices without verifying their record contracts.

### Local connector verification

- The first selected run failed because the real shell kept Send disabled
  and did not report invalid connection configuration.
- Cloning the welcome region into an engine template lost its direct retry
  listener. A focused regression test reproduced the failure. Retry handling
  now delegates from the existing dialog and refreshes the authored template
  for subsequent New chat resets.
- A native welcome-slot experiment did not work within the engine's composite
  thread template. The implementation uses the verified template route, not
  private rendering state or mutation observers.
- `SPECTRUM_CHAT_RUNTIME=../spectrum-chat/public/widget-bundles/algolia-chat.js npx playwright test --config=test/chat-poc/playwright.config.js`:
  final run, 30 passed across desktop/mobile.
- `npx playwright test test/a11y/blocks/chat.spec.js --workers=2`:
  final run after the welcome-retry adjustment, 47 passed with one intentional
  mobile snapshot skip.
- `npx eslint blocks/chat/*.js test/chat-poc/*.js test/a11y/blocks/chat.spec.js`
  and `git diff --check`: passed.

Beta.8 compatibility, final connected accessibility, correct multi-index
citation mapping, published agent source configuration, and demonstrated chat
retrieval from each of the five sources remain outstanding.
