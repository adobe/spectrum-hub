# Algolia chat runtime

`algolia-chat.js` is an unchanged, self-hosted copy of
`spectrum-chat/public/widget-bundles/algolia-chat.js`. It registers the
`algolia-chat` custom element through a classic script, not an ES module.
No npm package or additional development server is required.

| Source detail | Value |
| --- | --- |
| Source repository revision | `b121c0b9c873c7b790424f037a799b78604965da` |
| Copied on | 2026-12-17 |
| SHA-256 | `9818d7015e438743ba3fa5a9938a9f27ead0dbb47c114bb4f841de65d22e6490` |
| Size | 487,632 bytes |

The source README describes this file as a build from a separate `algolia-chat`
repository. That upstream revision and a supported release version are not
established by this snapshot. Production support, redistribution terms, and
update ownership still need confirmation with Algolia.

Hub loads this runtime only after chat activation on localhost with local
configuration. Remote branch previews and production remain disconnected.
The optional follow-up, confidence, tracker, and context bundles are not included
or enabled.

Do not edit the generated runtime. To update it from an approved source, copy
the replacement, record its source revision and checksum here, and run:

```sh
npm run test:chat
```

The tests load this checked-in file and mock Algolia responses. They do not
verify live credentials, retrieval quality, or production support.
