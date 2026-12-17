// Mock HTML/JSON returned for blocks that fetch remote fragments or data.
// Each HTML string is a full document that loadFragment parses as main > div sections.
// Shared across test/a11y/blocks/*.spec.js — import only what a given block needs.

export const chatWelcome = `<div>
  <h2 id="ask-spectrum">Ask Spectrum.</h2>
</div>
<div>
  <h3 id="what-would-you-like-to-do-next">What would you like to do next?</h3>
  <ul>
    <li>How do tags and badges differ?</li>
    <li>Where can I find color transparency tokens?</li>
    <li>Do pickers always present options in the menu component, or can it trigger other containers?</li>
  </ul>
</div>`;

// DA-hosted artwork, served locally in tests without authoring credentials.
export const chatAiMark = `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
<path d="M14 4.69799C16.0671 4.69799 16.349 4.41611 16.349 2.34899C16.349 0.281879 16.0671 0 14 0C11.9329 0 11.651 0.281879 11.651 2.34899C11.651 4.41611 11.9329 4.69799 14 4.69799Z
M2.34899 16.349C4.41611 16.349 4.69799 16.0671 4.69799 14C4.69799 11.9329 4.41611 11.651 2.34899 11.651C0.281879 11.651 0 11.9329 0 14C0 16.0671 0.281879 16.349 2.34899 16.349Z
M25.651 16.349C27.7181 16.349 28 16.0671 28 14C28 11.9329 27.7181 11.651 25.651 11.651C23.5839 11.651 23.302 11.9329 23.302 14C23.302 16.0671 23.5839 16.349 25.651 16.349Z
M14 28C16.0671 28 16.349 27.7181 16.349 25.651C16.349 23.5839 16.0671 23.302 14 23.302C11.9329 23.302 11.651 23.5839 11.651 25.651C11.651 27.7181 11.9329 28 14 28Z
M7.79866 22.519V21.4228C7.79866 20.6085 8.1745 20.264 8.76958 20.264H9.86577C11.7763 20.264 12.0268 20.0134 12.0268 18.1029C12.0268 16.1924 11.7763 15.9418 9.86577 15.9418C7.95526 15.9418 7.7047 16.1924 7.7047 18.1029V19.1991C7.7047 20.0761 7.36018 20.17 6.54586 20.17H5.44966C3.38255 20.17 3.10067 20.4519 3.10067 22.519C3.10067 24.5861 3.38255 24.868 5.44966 24.868C7.51678 24.868 7.79866 24.5861 7.79866 22.519Z
M20.17 5.5123V6.6085C20.17 7.42282 19.7942 7.76734 19.1991 7.76734H18.1029C16.1924 7.76734 15.9418 8.0179 15.9418 9.92841C15.9418 11.8389 16.1924 12.0895 18.1029 12.0895C20.0134 12.0895 20.264 11.8389 20.264 9.92841V8.83221C20.264 7.95526 20.6085 7.8613 21.4228 7.8613H22.519C24.5861 7.8613 24.868 7.57942 24.868 5.5123C24.868 3.44519 24.5861 3.16331 22.519 3.16331C20.4519 3.16331 20.17 3.44519 20.17 5.5123Z
M7.79866 5.5123C7.79866 3.44519 7.51678 3.16331 5.44966 3.16331C3.38255 3.16331 3.10067 3.44519 3.10067 5.5123C3.10067 7.57942 3.38255 7.8613 5.44966 7.8613H6.54586C7.36018 7.8613 7.7047 7.95526 7.7047 8.83221V9.92841C7.7047 11.8389 7.95526 12.0895 9.86577 12.0895C11.7763 12.0895 12.0268 11.8389 12.0268 9.92841C12.0268 8.0179 11.7763 7.76734 9.86577 7.76734H8.76958C8.1745 7.76734 7.79866 7.42282 7.79866 6.6085V5.5123Z
M20.17 22.519C20.17 24.5861 20.4519 24.868 22.519 24.868C24.5861 24.868 24.868 24.5861 24.868 22.519C24.868 20.4519 24.5861 20.17 22.519 20.17H21.4228C20.6085 20.17 20.264 20.0761 20.264 19.1991V18.1029C20.264 16.1924 20.0134 15.9418 18.1029 15.9418C16.1924 15.9418 15.9418 16.1924 15.9418 18.1029C15.9418 20.0134 16.1924 20.264 18.1029 20.264H19.1991C19.7942 20.264 20.17 20.6085 20.17 21.4228V22.519Z" fill="currentcolor"/>
</svg>`;

export const headerFragment = `<main>
  <div><p><a href="/">Adobe</a></p></div>
  <div>
    <ul>
      <li><a href="/foundations">Foundations</a></li>
      <li><a href="/components">Components</a></li>
      <li><a href="/patterns">Patterns</a></li>
    </ul>
  </div>
  <div>
    <ul>
      <li><a href="/contact">Contact</a></li>
    </ul>
  </div>
</main>`;

export const footerFragment = `<main>
  <div>
    <p><a href="/about">About</a></p>
    <p><a href="/blog">Blog</a></p>
  </div>
  <div>
    <p><a href="/privacy">Privacy Policy</a></p>
    <p><a href="/terms">Terms of Use</a></p>
  </div>
  <div>
    <p>© 2026 Adobe. All rights reserved.</p>
  </div>
</main>`;

// Pairs with navAreasFragment. filterNavByIndex drops any leaf link missing from this
// index and removeEmptyMenus then prunes the parent it emptied, so every link in the
// fragment needs an entry here or the rendered nav comes back empty.
export const sitenavIndex = JSON.stringify({
  data: [
    { path: '/getting-started', title: 'Getting started' },
    { path: '/foundations', title: 'Foundations' },
  ],
});

// Pairs with navAreasFragmentWithLevel3 — filterNavByIndex drops any leaf link whose path
// isn't listed here, so the level-3 fixture's leaf ("Scale") needs its own entry.
export const sitenavIndexWithLevel3 = JSON.stringify({
  data: [
    { path: '/getting-started', title: 'Getting started' },
    { path: '/foundations/spacing/scale', title: 'Scale' },
  ],
});

// start/end bracket all dates so the current event is always "found"
export const scheduleJson = JSON.stringify({
  data: [
    {
      name: 'always-on',
      start: '2020-01-01T00:00:00Z',
      end: '2099-12-31T23:59:59Z',
      fragment: 'http://localhost:3001/mock-event-fragment',
    },
  ],
});

export const eventFragment = `<main>
  <div>
    <h2>Scheduled event content</h2>
    <p>This content is shown during the active scheduled event.</p>
  </div>
</main>`;

// The per-component status slice component-status/page-hero fetch (deps/status/<slug>.json).
export const statusSlice = JSON.stringify({
  web: {
    swc: { status: 'available' },
    figma: {
      status: 'experimental',
      figmaSource: 's2-web',
      figmaFile: 'xHBWBBIe2eo5vwoCeNrC4Q',
      figmaPageId: '9230:3620',
    },
  },
});

// A minimal build-time status index (deps/status-index.json) for status-table.
export const statusIndex = JSON.stringify({
  implementations: {
    web: [
      { id: 'figma', label: 'Figma' },
      { id: 'swc', label: 'Spectrum Web Components' },
    ],
  },
  components: [
    {
      name: 'Button',
      label: 'Button',
      platforms: { web: { figma: { status: 'available' }, swc: { status: 'available' } } },
    },
    {
      name: 'Calendar',
      label: 'Calendar',
      platforms: { web: { figma: { status: 'not-available' }, swc: { status: 'experimental' } } },
    },
  ],
});

// A component roll-up index (/web/components/query-index.json) for card-grid.
// Paths resolve against `statusIndex` above, so each card derives a real badge.
// Images are deliberately omitted: this fixture scans text-only cards.
// Shaped as a signed-in viewer sees it: the first row carries `card-steward`,
// which the edge strips for an anonymous one. One card shows all three badges;
// this fixture does not cover image rendering.
export const cardGridRollup = JSON.stringify({
  data: [
    {
      path: '/web/swc/components/button',
      'card-title': 'Button',
      'card-description': 'A button lets someone perform an action.',
      'card-subject': 'web',
      'card-team': 'CXO',
      'card-category': 'Components',
      'card-steward': 'Michael Scott',
    },
    {
      path: '/web/swc/components/calendar',
      'card-title': 'Calendar',
      'card-description': 'A calendar displays dates and lets someone pick one.',
      'card-subject': 'web',
      'card-team': 'CXO',
      'card-category': 'Components',
    },
  ],
});

// Published component pages used by status-table to decide which status cells link.
export const statusQueryIndex = JSON.stringify({
  data: [
    { path: '/web/swc/components/button', title: 'Button' },
    { path: '/web/swc/components/calendar', title: 'Calendar' },
  ],
});

// A generic icon body for any *.svg fetch (status-table's export-button icon has no
// static file checked in — it's generated at build/deploy time).
export const svgIcon = '<svg xmlns="http://www.w3.org/2000/svg" id="icon" viewBox="0 0 20 20"><path d="M2 2h16v16H2z"/></svg>';

// The site-nav fragment blocks/search's nav-areas.js falls back to fetching when no
// already-decorated #sitenav is present in the document.
export const navAreasFragment = `<body><header></header><main><div><ul>
  <li><p>Getting started</p><ul><li><a href="/getting-started">Getting started</a></li></ul></li>
  <li><p>Foundations</p><ul><li><a href="/foundations">Foundations</a></li></ul></li>
</ul></div></main></body>`;

// A four-level-deep variant of navAreasFragment, used only by sitenav.spec.js's level-3
// expand-behavior coverage — kept separate so search.spec.js's snapshot (which expects
// exactly the two flat navAreasFragment entries) is unaffected.
export const navAreasFragmentWithLevel3 = `<body><header></header><main><div><ul>
  <li><p>Getting started</p><ul><li><a href="/getting-started">Getting started</a></li></ul></li>
  <li><p>Foundations</p>
    <ul>
      <li><p>Layout and structure</p>
        <ul>
          <li><p>Spacing</p>
            <ul><li><a href="/foundations/spacing/scale">Scale</a></li></ul>
          </li>
        </ul>
      </li>
    </ul>
  </li>
</ul></div></main></body>`;

// A no-op stand-in for Adobe's real IMS script — sets window.adobeIMS with no access
// token (anonymous) and fires the onReady callback ims.js's loadIms() already registered.
export const imsScript = `window.adobeIMS = { getAccessToken: () => null, signIn() {}, signOut() {} };
  window.adobeid?.onReady?.();`;

// Signed-in counterpart to imsScript — getAccessToken() returns a token and
// getProfile() resolves profile details, so ims.js's loadIms() resolves with a
// full (non-anonymous) details object instead of { anonymous: true }. Pair with
// ioProfile below (profile.js's init() calls details.getIo(), which fetches the
// IO_ENV[env] host this token is handed to).
export const imsScriptSignedIn = `window.adobeIMS = {
    getAccessToken: () => ({ token: 'fake-access-token' }),
    getProfile: async () => ({ displayName: 'Jane Doe', email: 'jane@example.com' }),
    signIn() {},
    signOut() {},
  };
  window.adobeid?.onReady?.();`;

// Response for the IO profile fetch ims.js's getIoFactory() makes once signed in —
// profile.js reads io.user.avatar to populate the avatar image.
export const ioProfile = JSON.stringify({
  user: { avatar: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBTAA7' },
});

// Minimal playground data-source responses (see playground-data.js and playground.test.js's
// stubPlaygroundFetch for the shapes these mirror).
export const playgroundComponentsSheet = JSON.stringify({ data: [{ Component: 'Button', Properties: 'isDisabled' }] });
export const playgroundControlsSheet = JSON.stringify({ data: [{ Property: 'isDisabled', control: 'switch' }] });
export const playgroundRspProps = JSON.stringify({ props: [] });
// Mirrors a real deps/swc/data row: `kind` and `values` are what the block builds
// controls from — `type` is display text and nothing branches on it (see
// deps/docs/PLAYGROUND-CONTRACT.md). A row without `kind` yields no control at all,
// so dropping it here silently empties the controls panel.
export const playgroundSwcProps = JSON.stringify([{
  property: 'disabled',
  attribute: 'disabled',
  type: 'boolean',
  kind: 'boolean',
  values: [],
  optional: false,
  default: 'false',
}]);
