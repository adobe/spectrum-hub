# Algolia chat runtime

`algolia-chat.js` is a self-hosted copy of
`spectrum-chat/public/widget-bundles/algolia-chat.js` with the Hub patch below. It registers the
`algolia-chat` custom element through a classic script, not an ES module.
No npm package or additional development server is required.

| Source detail | Value |
| --- | --- |
| Source repository revision | `b121c0b9c873c7b790424f037a799b78604965da` |
| Copied on | 2026-12-17 |
| Original SHA-256 | `9818d7015e438743ba3fa5a9938a9f27ead0dbb47c114bb4f841de65d22e6490` |
| Original size | 487,632 bytes |
| Patched SHA-256 | `c4748f77209b5ec9c39270a78374fdf6c4979be4d843fcc264cab8b109acad6b` |
| Patched size | 487,645 bytes |

The source README describes this file as a build from a separate `algolia-chat`
repository. That upstream revision and a supported release version are not
established by this snapshot. Production support, redistribution terms, and
update ownership still need confirmation with Algolia.

Hub loads this runtime only after chat activation on localhost with local
configuration. Remote branch previews and production remain disconnected.
The optional follow-up, confidence, tracker, and context bundles are not included
or enabled.

## Hub patch

The stream parser reads `errorText` before the existing `message` and `error`
fallbacks on `type: "error"` frames. Algolia's AI SDK 5 stream uses `errorText`,
including for model-provider authentication failures inside an HTTP 200 response.
Without this patch, the runtime marks those failures as successful empty answers.
The existing engine error state now carries the provider's error text to Hub's
alert and **Try again** action. No transport interception or UI-only error
simulation is used.

The only bundled-code change is:

```diff
-const i=t.message??t.error;
+const i=t.errorText??t.message??t.error;
```

To update the runtime from an approved source, copy the replacement, verify that
it handles `errorText` or reapply this patch, record its source revision and
checksums here, and run:

```sh
npm run test:chat
```

The tests load this checked-in file and mock Algolia responses. They do not
verify live credentials, retrieval quality, or production support.
