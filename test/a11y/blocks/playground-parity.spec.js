import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { NONE_OPTION } from '../../../deps/shared/playground/unset-control-options.js';

const FIXTURE = '/test/a11y/fixtures/playground-interactions.html';
const components = {
  data: [
    { Component: 'Button', Implementation: 'rsp', Properties: 'isDisabled, label' },
    { Component: 'Button', Implementation: 'swc', Properties: 'isDisabled, label, size' },
    { Component: 'Button', Implementation: 'ios, android', Properties: 'variant, staticColor' },
    { Component: 'Badge', Properties: 'fixed' },
    { Component: 'conversation-turn', Implementation: 'swc', Properties: 'type' },
    { Component: 'response-status', Implementation: 'swc', Properties: 'status' },
    { Component: 'Avatar', Properties: 'size' },
    { Component: 'Tooltip', Properties: 'placement' },
  ],
};
const controls = {
  data: [
    { Property: 'isDisabled', control: 'switch' },
    { Property: 'fixed', control: 'switch' },
    { Property: 'type', control: 'picker' },
    { Property: 'status', control: 'picker' },
    { Property: 'label', control: 'textfield' },
    { Property: 'size', control: 'picker' },
    { Property: 'placement', control: 'picker' },
    { Property: 'variant', control: 'picker', options: 'default, accent' },
    { Property: 'staticColor', control: 'picker', options: 'white, black' },
  ],
};
const catalogs = {
  '/deps/rsp/data/Button.json': {
    props: [{ property: 'isDisabled', kind: 'boolean', values: [], default: 'false' }],
  },
  '/deps/rsp/data/Avatar.json': {
    props: [{ property: 'size', kind: 'unknown', values: [], default: '24' }],
  },
  '/deps/rsp/data/TooltipTrigger.json': {
    props: [{ property: 'placement', kind: 'enum', values: ['top', 'bottom'], default: 'top' }],
  },
  '/deps/swc/data/swc-button.json': [
    { property: 'disabled', attribute: 'disabled', kind: 'boolean', values: [], default: 'false' },
    { property: 'size', attribute: 'size', kind: 'enum', values: ['m', 'l'], optional: true },
  ],
  '/deps/swc/data/swc-badge.json': [
    { property: 'fixed', attribute: 'fixed', kind: 'boolean', values: [], default: 'false' },
  ],
};
const snippets = {
  '/deps/rsp/playground/snippets/button.jsx': '<Button>Button</Button>',
  '/deps/rsp/playground/snippets/avatar.jsx': '<Avatar alt="User avatar" size="{24}" />',
  '/deps/rsp/playground/snippets/tooltip.jsx': '<Tooltip>Helpful tip</Tooltip>',
  '/deps/swc/playground/snippets/button.html': '<swc-button>Button</swc-button>',
  '/deps/swc/playground/snippets/badge.html': '<swc-badge>Badge</swc-badge>',
};
const rspMetadata = { version: '1.0.0-test', peerDependencies: { react: '^19.0.0' } };
const reactModule = `
  export const Fragment = Symbol('Fragment');
  export function createElement(type, props, ...children) {
    const values = { ...props };
    if (children.length) values.children = children.length === 1 ? children[0] : children;
    return { type: typeof type === 'function' ? type.name : String(type), props: values };
  }
`;
// Observe the production renderer's final prop tree, not a replacement message handler.
const reactDomModule = `
  export function createRoot(mount) {
    return {
      render(tree) {
        mount.setAttribute('data-preview', JSON.stringify(tree));
        mount.textContent = 'Component preview';
      }
    };
  }
`;
const rspModule = `
  export function Button() {}
  export function Avatar() {}
  export function Tooltip() {}
  export function TooltipTrigger() {}
  export function Provider() {}
  export function Text() {}
`;
const swcModule = `
  export class Button extends HTMLElement {}
  export class Badge extends HTMLElement {}
  export class ConversationTurn extends HTMLElement {}
  export class UserMessage extends HTMLElement {}
  export class SystemMessage extends HTMLElement {}
  export class ResponseStatus extends HTMLElement {}
  export class ResponseStatusStep extends HTMLElement {}
`;

async function mockPlaygroundInputs(context, realPackages = false) {
  if (!realPackages) {
    await context.route(/^https:\/\/(esm\.sh|unpkg\.com|data\.jsdelivr\.com)\//, async (route) => {
      await route.abort();
      throw new Error(`Unexpected external request: ${route.request().url()}`);
    });
  }
  const json = (route, body) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(body),
  });
  const module = (route, body) => route.fulfill({
    contentType: 'application/javascript',
    headers: { 'access-control-allow-origin': '*' },
    body,
  });
  await context.route('**/img/icons/s2-icon-copy-20-n.svg', (route) => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
  }));
  await context.route('**/playground-data.json?sheet=components', (route) => json(route, components));
  await context.route('**/playground-data.json?sheet=controls', (route) => json(route, controls));
  await context.route('**/deps/*/data/*.json', (route) => {
    const path = new URL(route.request().url()).pathname;
    expect(catalogs[path], `Unexpected catalog request: ${path}`).toBeDefined();
    return json(route, catalogs[path]);
  });
  await context.route('**/deps/*/playground/snippets/*', (route) => {
    const path = new URL(route.request().url()).pathname;
    expect(snippets[path], `Unexpected snippet request: ${path}`).toBeDefined();
    return route.fulfill({ contentType: 'text/plain', body: snippets[path] });
  });
  await context.route('**/deps/swc/data/swc-{conversation-turn,response-status}.json', (route) => route.continue());
  await context.route('**/deps/swc/playground/snippets/{conversation-turn,response-status}.html', (route) => route.continue());
  if (!realPackages) {
    await context.route('https://esm.sh/@react-spectrum/s2/package.json', (route) => json(route, rspMetadata));
    await context.route('https://data.jsdelivr.com/v1/package/npm/@react-spectrum/s2@*/flat', (route) => json(route, {
      files: [{ name: '/page.css' }],
    }));
    await context.route('https://esm.sh/react@*', (route) => module(route, reactModule));
    await context.route('https://esm.sh/react-dom@*/client', (route) => module(route, reactDomModule));
    await context.route('https://esm.sh/@react-spectrum/s2@**', (route) => (
      route.request().url().endsWith('.css')
        ? route.fulfill({ contentType: 'text/css', body: ':root {}' })
        : module(route, rspModule)
    ));
    await context.route('https://esm.sh/@adobe/spectrum-wc@**', (route) => module(route, swcModule));
    await context.route('https://unpkg.com/@adobe/spectrum-wc@*/dist/swc.css', (route) => (
      route.fulfill({ contentType: 'text/css', body: ':root {}' })
    ));
    await context.route('https://use.typekit.net/**', (route) => route.fulfill({
      contentType: 'text/css', body: '',
    }));
  }
  await context.route('**/playground/button/images/*/*.png', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" /></svg>',
  }));
}

test.beforeEach(async ({ context }) => {
  await mockPlaygroundInputs(context);
});

test('SWC activation loading measurements', async ({ browser }, testInfo) => {
  test.skip(!process.env.PLAYGROUND_BENCHMARK_OUTPUT, 'Opt-in real-package measurement');
  test.skip(testInfo.project.name !== 'chromium', 'CDP measurement requires Chromium');
  test.setTimeout(240_000);
  const runs = [];
  for (let run = 0; run < 6; run += 1) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1800 } });
    try {
      await mockPlaygroundInputs(context, true);
      const page = await context.newPage();
      const session = await context.newCDPSession(page);
      await session.send('Network.enable');
      await session.send('Network.setCacheDisabled', { cacheDisabled: true });
      const requests = new Map();
      session.on('Network.requestWillBeSent', ({
        requestId, request, type, timestamp,
      }) => {
        requests.set(requestId, {
          url: request.url, type, startedAt: timestamp, encodedDataLength: 0,
        });
      });
      session.on('Network.loadingFinished', ({ requestId, encodedDataLength, timestamp }) => {
        if (requests.has(requestId)) {
          Object.assign(requests.get(requestId), { encodedDataLength, finishedAt: timestamp });
        }
      });
      session.on('Network.responseReceived', ({ requestId, response }) => {
        if (requests.has(requestId)) {
          Object.assign(requests.get(requestId), {
            status: response.status, fromDiskCache: response.fromDiskCache,
          });
        }
      });
      session.on('Network.loadingFailed', ({ requestId, errorText }) => {
        if (requests.has(requestId)) { requests.get(requestId).error = errorText; }
      });
      await page.goto('http://localhost:3001'
        + `${FIXTURE}?playgrounds=swc-button,swc-badge`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some((frame) => {
        const doc = frame.contentDocument;
        const root = doc?.querySelector('#mount > *');
        return root && frame.contentWindow.customElements.get(root.localName)
            && [...doc.querySelectorAll('link[rel="stylesheet"]')].every((link) => link.sheet);
      }));
      const firstPreview = await page.evaluate(() => performance.now());
      await page.waitForLoadState('networkidle');
      const resources = [...requests.values()]
        .filter(({ url }) => !url.includes('/__internal__/'))
        .sort((a, b) => a.url.localeCompare(b.url));
      if (run > 0) {
        runs.push({
          requests: resources.length,
          encodedDataLength: resources.reduce((sum, entry) => sum + entry.encodedDataLength, 0),
          firstPreview,
          resources,
        });
      }
    } finally {
      await context.close();
    }
  }
  writeFileSync(process.env.PLAYGROUND_BENCHMARK_OUTPUT, `${JSON.stringify({
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    measuredDiffSha256: createHash('sha256').update(execFileSync('git', [
      'diff', 'HEAD', '--', 'blocks/playground', 'deps/swc/playground',
      'test/a11y/blocks/playground-parity.spec.js',
    ])).digest('hex'),
    label: process.env.PLAYGROUND_BENCHMARK_LABEL,
    runs,
  }, null, 2)}\n`);
});

test('real SWC packages retain representative preview interactions', async ({ page, context }) => {
  test.skip(!process.env.PLAYGROUND_REAL_PACKAGES, 'Opt-in real-package interaction checks');
  test.setTimeout(120_000);
  await context.unrouteAll({ behavior: 'wait' });
  await mockPlaygroundInputs(context, true);
  await context.unroute('**/deps/*/data/*.json');
  await context.unroute('**/deps/*/playground/snippets/*');
  await page.goto(`${FIXTURE}?playgrounds=none`);
  const slugs = [
    'button', 'conversation-turn', 'response-status', 'prompt-field',
    'message-sources', 'popover', 'tooltip', 'link',
  ];
  await page.evaluate(async (componentsToRender) => {
    const moduleUrl = new URL('/blocks/playground/playground.js', location.href);
    const { default: init } = await import(moduleUrl.href);
    await Promise.all(componentsToRender.map(async (component) => {
      const block = document.createElement('div');
      block.className = 'playground';
      block.id = `swc-${component}`;
      for (const [key, value] of [['implementation', 'swc'], ['component', component]]) {
        const row = document.createElement('div');
        for (const text of [key, value]) {
          const cell = document.createElement('div');
          cell.textContent = text;
          row.append(cell);
        }
        block.append(row);
      }
      document.querySelector('.section').append(block);
      await init(block);
    }));
  }, slugs);
  for (const slug of slugs) {
    const block = page.locator(`#swc-${slug}`);
    await block.scrollIntoViewIfNeeded();
    await expect(block.frameLocator('iframe').locator('#mount'))
      .toHaveAttribute('aria-busy', 'false');
    await expect(block.getByRole('alert')).toBeHidden();
  }
  const turn = page.locator('#swc-conversation-turn');
  await turn.getByRole('combobox', { name: 'type', exact: true }).selectOption('system');
  await expect(turn.frameLocator('iframe').locator('swc-system-message')).toHaveCount(1);
  const status = page.locator('#swc-response-status');
  await status.getByRole('combobox', { name: 'status', exact: true }).selectOption('complete');
  await expect(status.frameLocator('iframe').locator('swc-response-status > [slot="label"]'))
    .toHaveText('Thought for 9 seconds');
  const prompt = page.locator('#swc-prompt-field').frameLocator('iframe');
  await prompt.getByRole('textbox').fill('A real prompt');
  await expect(prompt.getByRole('textbox')).toHaveValue('A real prompt');
  await expect(prompt.getByRole('link', { name: 'AI User Guidelines' }))
    .toHaveAttribute('href', 'https://www.adobe.com/legal/licenses-terms/adobe-gen-ai-user-guidelines.html');
  const popover = page.locator('#swc-popover').frameLocator('iframe');
  await popover.getByRole('button', { name: 'Open popover', exact: true }).click();
  await expect(popover.locator('swc-popover')).toHaveJSProperty('open', true);
  await popover.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(popover.locator('swc-popover')).toHaveJSProperty('open', false);
  const tooltip = page.locator('#swc-tooltip').frameLocator('iframe');
  await tooltip.getByRole('button', { name: 'Hover me', exact: true }).hover();
  await expect(tooltip.getByRole('tooltip')).toBeVisible();
  const sources = page.locator('#swc-message-sources').frameLocator('iframe');
  await expect(sources.getByRole('link', { name: 'Adobe Spectrum', exact: true }))
    .toHaveAttribute('target', '_blank');
});

async function gotoFixture(page) {
  await page.goto(FIXTURE, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.playground-layout')).toHaveCount(10);
}

async function rspTree(block) {
  const value = await block.frameLocator('iframe').locator('#mount').getAttribute('data-preview');
  return value ? JSON.parse(value) : null;
}

test('fresh SWC and RSP parents use the shared shell while native frames remain legacy', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  await gotoFixture(page);
  for (const id of ['swc-button', 'swc-badge']) {
    const frame = page.locator(`#${id} iframe`);
    await expect(frame).toHaveAttribute('src', /\/blocks\/playground\/preview\/index.html\?frame=/);
    await expect(frame).not.toHaveAttribute('sandbox');
  }
  await expect(page.locator('#rsp-button iframe'))
    .toHaveAttribute('src', /\/blocks\/playground\/preview\/index.html\?frame=/);
  await expect(page.locator('#ios-button iframe'))
    .toHaveAttribute('src', /\/blocks\/playground\/index.html\?component=button&implementation=ios/);
  expect(requests.some((url) => url.includes('runtime-manifest.json'))).toBe(true);
});

test('shared-shell SWC and RSP iframes grow to fit taller preview content', async ({ page }) => {
  await page.goto(`${FIXTURE}?playgrounds=swc-button,rsp-button`, { waitUntil: 'domcontentloaded' });
  for (const id of ['swc-button', 'rsp-button']) {
    const iframe = page.locator(`#${id} iframe`);
    const mount = page.locator(`#${id}`).frameLocator('iframe').locator('#mount');
    await expect(iframe).toHaveAttribute('src', /preview\/index.html/);
    await expect(mount).toHaveAttribute('aria-busy', 'false');
    await iframe.evaluate((frame) => {
      const content = frame.contentDocument.createElement('div');
      content.style.blockSize = '640px';
      content.style.inlineSize = '200px';
      frame.contentDocument.querySelector('#mount').append(content);
    });
    await expect.poll(() => iframe.evaluate((frame) => Number.parseFloat(frame.style.blockSize)))
      .toBeGreaterThan(600);
    await expect.poll(() => iframe.evaluate((frame) => frame.getBoundingClientRect().height))
      .toBeGreaterThan(600);
    await expect.poll(() => page.locator(`#${id} .playground-preview`)
      .evaluate((preview) => preview.getBoundingClientRect().height)).toBeGreaterThan(600);
  }
});

test('SWC shell starts while inputs load and receives early freeform updates', async ({ page }) => {
  const gate = Promise.withResolvers();
  await page.route('**/deps/swc/playground/snippets/button.html', async (route) => {
    await gate.promise;
    await route.fulfill({ contentType: 'text/plain', body: '<swc-button>yes</swc-button>' });
  });
  try {
    await page.goto(`${FIXTURE}?playgrounds=swc-button`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#swc-button iframe')).toHaveAttribute('src', /preview\/index.html/);
    await expect(page.locator('#swc-button').frameLocator('iframe').getByRole('status', { includeHidden: true }))
      .toHaveText('Loading component preview...');
    await expect(page.locator('#swc-button iframe')).toBeHidden();
    await expect(page.locator('#swc-button .playground-layout').getByRole('status'))
      .toHaveText('Loading component preview...');
    await expect(page.locator('#swc-button').getByRole('button', { name: 'Copy code' }))
      .toBeDisabled();
  } finally {
    gate.resolve();
  }
  const block = page.locator('#swc-button');
  const button = block.frameLocator('iframe').locator('swc-button');
  await expect(button).toHaveText('yes');
  await expect(block.locator('iframe')).toBeVisible();
  await expect(block.locator('.playground-layout').getByRole('status')).toHaveCount(0);
  await expect(block.getByRole('button', { name: 'Copy code' })).toBeEnabled();
  await block.getByRole('textbox', { name: 'label' }).fill('no');
  await expect(button).toHaveText('no');
});

test('control-less SWC previews first appear at their final full width', async ({ page }) => {
  const gate = Promise.withResolvers();
  await page.route('**/playground-data.json?sheet=components', async (route) => {
    await gate.promise;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: [{ Component: 'Badge', Properties: '' }] }),
    });
  });
  await page.addInitScript(() => {
    window.__firstVisiblePreviewWidth = null;
    const recordFirstVisibleWidth = () => {
      const iframe = document.querySelector('#swc-badge iframe');
      if (iframe && getComputedStyle(iframe).visibility === 'visible'
        && iframe.getClientRects().length) {
        window.__firstVisiblePreviewWidth = iframe.getBoundingClientRect().width;
      } else {
        requestAnimationFrame(recordFirstVisibleWidth);
      }
    };
    requestAnimationFrame(recordFirstVisibleWidth);
  });
  const block = page.locator('#swc-badge');
  try {
    await page.goto(`${FIXTURE}?playgrounds=swc-badge`, { waitUntil: 'domcontentloaded' });
    await expect(block.frameLocator('iframe').locator('#mount')).toHaveAttribute('aria-busy', 'true');
    await expect(block.locator('iframe')).toBeHidden();
    await expect(block.locator('.playground-layout').getByRole('status'))
      .toHaveText('Loading component preview...');
    expect(await page.evaluate(() => window.__firstVisiblePreviewWidth)).toBeNull();
  } finally {
    gate.resolve();
  }
  await expect(block.frameLocator('iframe').locator('swc-badge')).toHaveText('Badge');
  await expect(block.locator('iframe')).toBeVisible();
  await expect(block.locator('.playground-controls')).toHaveCount(0);
  await expect(block.locator('.playground-layout').getByRole('status')).toHaveCount(0);
  const availableWidth = await block.locator('.playground-layout').evaluate((layout) => {
    const style = getComputedStyle(layout);
    return layout.getBoundingClientRect().width
      - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });
  const preview = await block.locator('.playground-preview').boundingBox();
  expect(preview.width).toBeCloseTo(availableWidth, 1);
  const settled = await block.locator('iframe').boundingBox();
  await expect.poll(() => page.evaluate(() => window.__firstVisiblePreviewWidth))
    .toBeCloseTo(settled.width, 1);
});

// Hidden frames still reserve space while their inputs load. When controls exist,
// revealing the completed layout must not move or resize that reserved box.
test('the early SWC preview keeps its box when the controls and code land', async ({ page }) => {
  const gate = Promise.withResolvers();
  await page.route('**/deps/swc/playground/snippets/button.html', async (route) => {
    await gate.promise;
    await route.fulfill({ contentType: 'text/plain', body: '<swc-button>Save</swc-button>' });
  });
  const block = page.locator('#swc-button');
  let early;
  try {
    await page.goto(`${FIXTURE}?playgrounds=swc-button`, { waitUntil: 'domcontentloaded' });
    await expect(block.locator('iframe')).toBeAttached();
    early = await block.locator('iframe').evaluate((iframe) => {
      const { width, x, y } = iframe.getBoundingClientRect();
      return { width, x, y };
    });
  } finally {
    gate.resolve();
  }
  await expect(block.locator('.playground-control').first()).toBeVisible();
  const settled = await block.locator('iframe').boundingBox();
  expect(settled.width).toBe(early.width);
  expect(settled.x).toBe(early.x);
  expect(settled.y).toBe(early.y);
});

// The block reserves its floor height in CSS because it exists in the markup before
// init() runs. Without that reservation, filling it shifted every section below:
// 0.17 on this fixture before the reservation, and 0.23 once the shared shell began
// claiming its space in two stages instead of one.
test('rendering the playgrounds shifts nothing below them', async ({ page }) => {
  await page.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      list.getEntries().filter(({ hadRecentInput }) => !hadRecentInput)
        .forEach(({ value }) => { window.__cls += value; });
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto(FIXTURE, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.playground-layout')).toHaveCount(10);
  await expect(page.locator('#swc-button .playground-control').first()).toBeVisible();
  await expect.poll(async () => page.evaluate(() => window.__cls), { timeout: 5000 })
    .toBeLessThan(0.01);
});

test('SWC parent reports frame failure visibly and keeps controls and copied code usable', async ({ page }) => {
  await page.route('https://esm.sh/@adobe/spectrum-wc@**', (route) => route.abort());
  await page.goto(`${FIXTURE}?playgrounds=swc-button`);
  const block = page.locator('#swc-button');
  await expect(block.getByRole('alert')).toBeVisible();
  await expect(block.getByRole('alert')).toContainText('Preview unavailable');
  await expect(block.locator('.playground-layout').getByRole('status')).toHaveCount(0);
  await expect(block.getByRole('button', { name: 'Copy code' })).toBeEnabled();
  await block.getByRole('switch', { name: 'isDisabled' }).click();
  await expect(block.locator('pre')).toContainText('disabled');
});

for (const failure of ['fetch', 'export']) {
  test(`RSP parent preserves the original runtime ${failure} failure`, async ({ page }) => {
    await page.route('**/deps/rsp/playground/runtime-manifest.json', (route) => {
      if (failure === 'fetch') {
        return route.fulfill({ status: 503, body: 'Unavailable' });
      }
      const manifest = JSON.parse(readFileSync('deps/rsp/playground/runtime-manifest.json', 'utf8'));
      delete manifest.sources.s2.exports.Button;
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(manifest),
      });
    });
    await page.goto(`${FIXTURE}?playgrounds=rsp-button`);
    const block = page.locator('#rsp-button');
    const alert = block.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(failure === 'fetch'
      ? 'runtime-manifest.json: 503'
      : 'Unknown pinned RSP export: Button.');
    await expect(block.locator('iframe')).toHaveCount(0);
    await expect(block.getByRole('button', { name: 'Copy code' })).toBeEnabled();
    await block.getByRole('switch', { name: 'isDisabled' }).click();
    await expect(block.locator('pre')).toContainText('isDisabled');
  });
}

test('Copy code stays disabled when workbook loading fails', async ({ page }) => {
  await page.route('**/playground-data.json?sheet=components', (route) => route.fulfill({
    status: 503,
    body: 'Unavailable',
  }));
  await page.goto(`${FIXTURE}?playgrounds=swc-button`);
  const block = page.locator('#swc-button');

  await expect(block.getByRole('alert')).toBeVisible();
  await expect(block.locator('.playground-layout').getByRole('status')).toHaveCount(0);
  await expect(block.locator('pre')).toBeEmpty();
  await expect(block.getByRole('button', { name: 'Copy code' })).toBeDisabled();
});

test('SWC controls changed before component definition preserve booleans and literal text', async ({ page }) => {
  const gate = Promise.withResolvers();
  await page.route('https://esm.sh/@adobe/spectrum-wc@**', async (route) => {
    await gate.promise;
    await route.fulfill({
      contentType: 'application/javascript',
      body: swcModule,
      headers: { 'Access-Control-Allow-Origin': '*' },
    });
  });
  const block = page.locator('#swc-button');
  try {
    await page.goto(`${FIXTURE}?playgrounds=swc-button`);
    await block.getByRole('switch', { name: 'isDisabled' }).click();
    await block.getByRole('textbox', { name: 'label' }).fill('yes');
  } finally {
    gate.resolve();
  }
  const button = block.frameLocator('iframe').locator('swc-button');
  await expect(button).toHaveAttribute('disabled', '');
  await expect(button).toHaveText('yes');
  await block.getByRole('switch', { name: 'isDisabled' }).click();
  await expect(button).not.toHaveAttribute('disabled');
});

test('removed SWC blocks do not remount after pending input requests resolve', async ({ page }) => {
  const gate = Promise.withResolvers();
  const adapters = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/swc-preview.js')) { adapters.push(request.url()); }
  });
  await page.route('**/deps/swc/playground/snippets/button.html', async (route) => {
    await gate.promise;
    await route.fulfill({ contentType: 'text/plain', body: '<swc-button>Button</swc-button>' });
  });
  try {
    await page.goto(`${FIXTURE}?playgrounds=swc-button`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#swc-button iframe')).toBeAttached();
    await page.locator('#swc-button').evaluate((block) => { block.remove(); });
  } finally {
    gate.resolve();
  }
  await page.waitForLoadState('networkidle');
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(adapters).toEqual([]);
});

test('fresh parents work with the cached RSP helper', async ({ page }) => {
  // Frozen from 89b01262a13ef73e88fc299f28931e8ec4795c4d before the decoder export existed.
  const cachedHelper = readFileSync(new URL('../fixtures/playground-cached-rsp-helper.js.txt', import.meta.url), 'utf8');
  await page.route('**/deps/rsp/playground/build-preview-element.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: cachedHelper,
  }));
  await page.route('**/deps/rsp/playground/snippets/button.jsx', (route) => route.fulfill({
    contentType: 'text/plain',
    body: '<Button isDisabled="{false}">Button</Button>',
  }));
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${FIXTURE}?playgrounds=swc-button,rsp-button,rsp-avatar,ios-button`);
  expect(errors).toEqual([]);

  const button = page.locator('#rsp-button');
  const avatar = page.locator('#rsp-avatar');
  await expect(button.locator('iframe')).toHaveAttribute('src', /\/preview\/index.html\?frame=/);
  await expect.poll(async () => (await rspTree(button))?.props.children.props.isDisabled)
    .toBe(false);
  await expect(button.locator('pre')).toContainText('isDisabled={false}');
  await button.getByRole('switch', { name: 'isDisabled' }).click();
  await expect.poll(async () => (await rspTree(button)).props.children.props.isDisabled)
    .toBe(true);
  await button.getByRole('textbox', { name: 'label' }).fill('Fresh parent');
  await expect.poll(async () => (await rspTree(button)).props.children.props.children)
    .toBe('Fresh parent');
  await expect.poll(async () => (await rspTree(avatar))?.props.children.props.size).toBe(24);
  await avatar.getByRole('combobox', { name: 'size' }).selectOption('40');
  await expect.poll(async () => (await rspTree(avatar)).props.children.props.size).toBe(40);
  await expect(avatar.locator('pre')).toContainText('size={40}');

  const swc = page.locator('#swc-button');
  const liveButton = swc.frameLocator('iframe').locator('swc-button');
  await expect(liveButton).toHaveText('Button');
  await swc.getByRole('switch', { name: 'isDisabled' }).click();
  await expect(liveButton).toHaveAttribute('disabled', '');
  await expect(page.locator('#ios-button iframe'))
    .toHaveAttribute('src', /\/blocks\/playground\/index.html\?component=button&implementation=ios/);
  expect(errors).toEqual([]);
});

test('cached legacy parent works with fresh helpers', async ({ page }) => {
  // Frozen from 35ff280b5bcb9339ce65d8978b4145b5b88a6b8b so shallow CI checkouts
  // exercise the real old parent without requiring historical Git objects.
  const legacyParent = readFileSync(new URL('../fixtures/playground-legacy-parent.js.txt', import.meta.url), 'utf8');
  await page.route('**/blocks/playground/playground.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: legacyParent,
  }));
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(`${FIXTURE}?playgrounds=swc-button`);

  expect(errors).toEqual([]);
  const block = page.locator('#swc-button');
  await expect(block.locator('iframe'))
    .toHaveAttribute('src', /\/deps\/swc\/playground\/index.html\?component=button&implementation=swc/);
  const button = block.frameLocator('iframe').locator('swc-button');
  await expect(button).toHaveText('Button');
  await block.getByRole('switch', { name: 'isDisabled' }).click();
  await expect(button).toHaveAttribute('disabled', '');
  await expect(block.locator('pre')).toContainText('disabled');
});

test('cached RSP parent works with fresh helpers and the real legacy frame', async ({ page }) => {
  const legacyParent = readFileSync(new URL('../fixtures/playground-legacy-parent.js.txt', import.meta.url), 'utf8');
  await page.route('**/blocks/playground/playground.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: legacyParent,
  }));
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${FIXTURE}?playgrounds=rsp-button,rsp-avatar`);
  const button = page.locator('#rsp-button');
  const avatar = page.locator('#rsp-avatar');
  await expect(button.locator('iframe'))
    .toHaveAttribute('src', /\/deps\/rsp\/playground\/index.html\?component=button&implementation=rsp/);
  await expect.poll(async () => (await rspTree(button))?.props.children.props.isDisabled)
    .toBe(false);
  await button.getByRole('switch', { name: 'isDisabled' }).click();
  await expect.poll(async () => (await rspTree(button)).props.children.props.isDisabled)
    .toBe(true);
  await button.getByRole('textbox', { name: 'label' }).fill('Cached parent');
  await expect.poll(async () => (await rspTree(button)).props.children.props.children)
    .toBe('Cached parent');
  await expect.poll(async () => (await rspTree(avatar))?.props.children.props.size).toBe(24);
  await avatar.getByRole('combobox', { name: 'size' }).selectOption('40');
  await expect.poll(async () => (await rspTree(avatar)).props.children.props.size).toBe(40);
  await expect(avatar.locator('pre')).toContainText('size={40}');
  await page.evaluate(() => document.body.classList.add('dark-scheme'));
  await expect.poll(async () => (await rspTree(button)).props.colorScheme).toBe('dark');
  await expect.poll(async () => (await rspTree(avatar)).props.colorScheme).toBe('dark');
  expect(errors).toEqual([]);
});

test('cached SWC parent routing still initializes the real legacy frame', async ({ page }) => {
  await page.goto(`${FIXTURE}?playgrounds=none`);
  const result = await page.evaluate(async () => {
    const configUrl = new URL('/scripts/utils/implementations.js', location.href);
    const { getPlaygroundConfig } = await import(configUrl.href);
    const iframe = document.createElement('iframe');
    const path = getPlaygroundConfig('swc').shell;
    const mounted = new Promise((resolve) => {
      function ready(event) {
        if (event.source !== iframe.contentWindow) { return; }
        if (event.data?.type === 'markup-request') {
          iframe.contentWindow.postMessage({
            type: 'markup-response', markup: '<swc-button>Cached parent</swc-button>',
          }, location.origin);
        }
        if (event.data?.type === 'preview-ready') {
          window.removeEventListener('message', ready);
          resolve(path);
        }
      }
      window.addEventListener('message', ready);
    });
    iframe.title = 'Legacy SWC preview';
    iframe.src = `/${path}?component=button&implementation=swc`;
    document.body.append(iframe);
    return mounted;
  });
  expect(result).toBe('deps/swc/playground/index.html');
  await expect(page.frameLocator('iframe').locator('swc-button')).toHaveText('Cached parent');
});

test('SWC frame navigation retires the connection instead of reinitializing another document', async ({ page }) => {
  await page.goto(`${FIXTURE}?playgrounds=swc-button`);
  const block = page.locator('#swc-button');
  await expect(block.frameLocator('iframe').locator('swc-button')).toHaveText('Button');
  await block.locator('iframe').evaluate((frame) => { frame.src = 'about:blank'; });
  await expect(block.getByRole('alert')).toBeVisible();
  await expect(block.getByRole('alert')).toContainText('navigated');
  await block.getByRole('switch', { name: 'isDisabled' }).click();
  await expect(block.locator('pre')).toContainText('disabled');
});

for (const id of ['rsp-button', 'ios-button', 'android-button', 'swc-button']) {
  test(`${id} does not download snippet-state in the parent or preview`, async ({ page }) => {
    const requests = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/snippet-state.js')) { requests.push(request.url()); }
    });

    await page.goto(`${FIXTURE}?playgrounds=${id}`);
    const block = page.locator(`#${id}`);
    await expect(block.locator('.playground-layout')).toBeVisible();
    if (id === 'rsp-button') {
      await expect.poll(async () => (await rspTree(block))?.props.children.props.isDisabled)
        .toBe(false);
    } else if (id === 'swc-button') {
      const button = block.frameLocator('iframe').locator('swc-button');
      await block.getByRole('switch', { name: 'isDisabled' }).click();
      await expect(button).toHaveAttribute('disabled', '');
    } else {
      await expect(block.frameLocator('iframe').locator('#preview-image'))
        .toHaveAttribute('src', '/playground/button/images/'
          + `${id.split('-')[0]}/variant-default.png`);
    }
    expect(requests).toEqual([]);
  });
}

test('snippet-state loads once per document only for the two stateful SWC examples', async ({ page }) => {
  const frames = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/snippet-state.js')) { frames.push(request.frame()); }
  });

  await page.goto(`${FIXTURE}?playgrounds=swc-conversation-turn,swc-response-status`);
  const turn = page.locator('#swc-conversation-turn');
  const status = page.locator('#swc-response-status');
  await status.scrollIntoViewIfNeeded();
  await turn.getByRole('combobox', { name: 'type', exact: true }).selectOption('system');
  await status.getByRole('combobox', { name: 'status', exact: true }).selectOption('complete');
  await expect(turn.frameLocator('iframe').locator('swc-system-message')).toHaveCount(1);
  await expect(status.frameLocator('iframe').locator('swc-response-status-step')).toHaveCount(4);
  expect(frames.filter((frame) => frame === page.mainFrame())).toHaveLength(1);
  expect(frames.filter((frame) => frame !== page.mainFrame())).toHaveLength(2);
});

for (const colorScheme of ['light', 'dark']) {
  test(`a failed snippet-state import displays a readable preview error in ${colorScheme} mode`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme });
    await context.route('**/snippet-state.js', (route) => (
      route.request().frame() === page.mainFrame() ? route.continue() : route.abort()
    ));

    await page.goto(`${FIXTURE}?playgrounds=swc-conversation-turn`);
    const block = page.locator('#swc-conversation-turn');
    await expect(block.locator('.playground-layout')).toBeVisible();
    await expect(block.getByRole('alert')).toBeVisible();
    await expect(block.getByRole('alert')).toContainText('Preview unavailable (runtime-import)');
    await expect(block.locator('iframe')).toHaveCount(0);

    const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toHaveLength(0);
  });
}

test('RSP controls deliver typed values only to their own live component', async ({ page }) => {
  await gotoFixture(page);
  const active = page.locator('#rsp-button');
  const sibling = page.locator('#rsp-button-sibling');
  await expect.poll(async () => (await rspTree(active))?.props.children.props.isDisabled)
    .toBe(false);
  await expect.poll(async () => (await rspTree(sibling))?.props.children.props.isDisabled)
    .toBe(false);

  const toggle = active.getByRole('switch', { name: 'isDisabled' });
  await toggle.click();
  await expect(toggle).toBeFocused();
  await expect.poll(async () => (await rspTree(active)).props.children.props.isDisabled).toBe(true);
  await expect.poll(async () => (await rspTree(sibling)).props.children.props.isDisabled)
    .toBe(false);
  await expect(active.locator('pre')).toContainText('isDisabled');
  await expect(sibling.locator('pre')).toContainText('isDisabled={false}');

  await active.getByRole('textbox', { name: 'label' }).fill('yes');
  await expect.poll(async () => (await rspTree(active)).props.children.props.children).toBe('yes');
  await expect.poll(async () => (await rspTree(sibling)).props.children.props.children).toBe('Button');
  await active.getByRole('textbox', { name: 'label' }).fill('');
  await expect.poll(async () => (await rspTree(active)).props.children.props.children).toBe('');
  await toggle.click();
  await expect.poll(async () => (await rspTree(active)).props.children.props.isDisabled)
    .toBe(false);
});

test('RSP numeric controls retain numbers in the live props and copied JSX', async ({ page }) => {
  await gotoFixture(page);
  const avatar = page.locator('#rsp-avatar');
  await expect.poll(async () => (await rspTree(avatar))?.props.children.props.size).toBe(24);
  await avatar.getByRole('combobox', { name: 'size' }).selectOption('40');
  await expect.poll(async () => (await rspTree(avatar)).props.children.props.size).toBe(40);
  await expect(avatar.locator('pre')).toContainText('size={40}');
});

test('RSP overlay controls update the trigger without changing the tooltip content', async ({ page }) => {
  await gotoFixture(page);
  const tooltip = page.locator('#rsp-tooltip');
  await expect.poll(async () => (await rspTree(tooltip))?.props.children.props.placement).toBe('top');
  await tooltip.getByRole('combobox', { name: 'placement' }).selectOption('bottom');
  await expect.poll(async () => (await rspTree(tooltip)).props.children.props.placement).toBe('bottom');
  const trigger = (await rspTree(tooltip)).props.children;
  expect(trigger.type).toBe('TooltipTrigger');
  const bubble = trigger.props.children.find(({ type }) => type === 'Tooltip');
  expect(bubble.props.placement).toBeUndefined();
  expect(bubble.props.children).toBe('Helpful tip');
  await expect(tooltip.locator('pre')).toContainText('placement="bottom"');
  await expect(tooltip.locator('pre')).toContainText('<Tooltip>Helpful tip</Tooltip>');
});

test('SWC controls apply and remove attributes on the correct upgraded element', async ({ page }) => {
  await gotoFixture(page);
  const button = page.locator('#swc-button');
  const badge = page.locator('#swc-badge');
  const liveButton = button.frameLocator('iframe').locator('swc-button');
  const liveBadge = badge.frameLocator('iframe').locator('swc-badge');
  await expect(liveButton).toHaveText('Button');
  await expect(liveBadge).toHaveText('Badge');
  await button.getByRole('switch', { name: 'isDisabled' }).click();
  await expect(liveButton).toHaveAttribute('disabled', '');
  await expect(liveBadge).not.toHaveAttribute('fixed');
  await badge.getByRole('switch', { name: 'fixed' }).click();
  await expect(liveBadge).toHaveAttribute('fixed', '');
  await button.getByRole('switch', { name: 'isDisabled' }).click();
  await expect(liveButton).not.toHaveAttribute('disabled');
  await expect(liveBadge).toHaveAttribute('fixed', '');
  await button.getByRole('textbox', { name: 'label' }).fill('yes');
  await expect(liveButton).toHaveText('yes');
  await expect(liveBadge).toHaveText('Badge');
});

test('SWC optional picker values disappear from both the live element and copied markup', async ({ page }) => {
  await gotoFixture(page);
  const button = page.locator('#swc-button');
  const liveButton = button.frameLocator('iframe').locator('swc-button');
  await expect(liveButton).toHaveText('Button');
  await button.getByRole('combobox', { name: 'size' }).selectOption('l');
  await expect(liveButton).toHaveAttribute('size', 'l');
  await expect(button.locator('pre')).toContainText('size="l"');
  await button.getByRole('combobox', { name: 'size' }).selectOption(NONE_OPTION);
  await expect(liveButton).not.toHaveAttribute('size');
  await expect(button.locator('pre')).not.toContainText('size=');
});

test('SWC conversation-turn controls update the live message through the frame observer', async ({ page }) => {
  await gotoFixture(page);
  const block = page.locator('#swc-conversation-turn');
  await block.scrollIntoViewIfNeeded();
  const turn = block.frameLocator('iframe').locator('swc-conversation-turn');
  const messages = turn.locator('swc-user-message, swc-system-message');
  const texts = {
    user: 'Can you summarize the attached campaign assets?',
    system: 'Here is a concise summary based on the files you shared. I grouped themes by audience and channel.',
  };
  await expect(turn).toHaveAttribute('type', 'user');
  await expect(messages).toHaveCount(1);
  await expect(turn.locator('swc-user-message')).toHaveText(texts.user);

  for (const type of ['system', 'system', 'user', 'system', 'user']) {
    await block.getByRole('combobox', { name: 'type', exact: true }).selectOption(type);
    await expect(turn).toHaveAttribute('type', type);
    await expect(messages).toHaveCount(1);
    await expect(turn.locator(`swc-${type}-message`)).toHaveText(texts[type]);
    await expect(block.locator('pre')).toContainText(`<swc-${type}-message>`);
    await expect(block.locator('pre')).toContainText(texts[type]);
  }
});

test('SWC response-status controls update the live timeline through the frame observer', async ({ page }) => {
  await gotoFixture(page);
  const block = page.locator('#swc-response-status');
  await block.scrollIntoViewIfNeeded();
  const status = block.frameLocator('iframe').locator('swc-response-status');
  const steps = status.locator('swc-response-status-step');
  const label = status.locator(':scope > [slot="label"]');
  const labels = {
    active: 'Searching repositories for Europe trips',
    complete: 'Thought for 9 seconds',
    stopped: 'You stopped the response',
  };
  const descriptions = {
    active: 'Checked 3 internal repositories for previously compiled trip package data and pricing templates.',
    complete: 'Synthesizing findings into a structured comparison of available packages with pricing and availability.',
    stopped: 'Interrupted before this step could finish.',
  };
  await expect(status).toHaveAttribute('status', 'active');
  await expect(label).toHaveText(labels.active);
  await expect(steps).toHaveCount(3);

  for (const value of ['complete', 'complete', 'stopped', 'active', 'complete', 'active', 'stopped']) {
    await block.getByRole('combobox', { name: 'status', exact: true }).selectOption(value);
    await expect(status).toHaveAttribute('status', value);
    await expect(label).toHaveText(labels[value]);
    await expect(steps).toHaveCount(value === 'complete' ? 4 : 3);
    await expect(steps.last()).toHaveAttribute('status', value);
    await expect(steps.last().locator('[slot="label"]')).toHaveText(
      value === 'complete' ? 'Compose response' : labels.active,
    );
    await expect(steps.last().locator('[slot="description"]')).toHaveText(descriptions[value]);
    await expect(block.locator('pre')).toContainText(labels[value]);
    await expect(block.locator('pre')).toContainText(descriptions[value]);
    if (value !== 'complete') {
      await expect(block.locator('pre')).not.toContainText('Compose response');
    }
  }
});

test('native image controls preserve platform routing, sorted props and unset omission', async ({ page }) => {
  await gotoFixture(page);
  const ios = page.locator('#ios-button');
  const android = page.locator('#android-button');
  const iosImage = ios.frameLocator('iframe').locator('#preview-image');
  const androidImage = android.frameLocator('iframe').locator('#preview-image');
  await expect(iosImage).toHaveAttribute('src', '/playground/button/images/ios/variant-default.png');
  await expect(androidImage).toHaveAttribute('src', '/playground/button/images/android/variant-default.png');
  await ios.getByRole('combobox', { name: 'variant' }).selectOption('accent');
  // Legacy native pickers expose only None for staticColor. Test its frame contract directly.
  await ios.locator('iframe').evaluate((iframe) => {
    iframe.contentWindow.postMessage({ type: 'prop-update', property: 'staticColor', value: 'white' }, '*');
  });
  await expect(iosImage).toHaveAttribute('src', '/playground/button/images/ios/staticColor-white--variant-accent.png');
  await expect(iosImage).toHaveAttribute('alt', /staticColor: white/);
  await expect(androidImage).toHaveAttribute('src', '/playground/button/images/android/variant-default.png');
  await ios.locator('iframe').evaluate((iframe, value) => {
    iframe.contentWindow.postMessage({ type: 'prop-update', property: 'staticColor', value }, '*');
  }, NONE_OPTION);
  await expect(iosImage).toHaveAttribute('src', '/playground/button/images/ios/variant-accent.png');
  await expect(iosImage).not.toHaveAttribute('alt', /staticColor|__unset/);
  await android.getByRole('combobox', { name: 'variant' }).selectOption('accent');
  await expect(androidImage).toHaveAttribute('src', '/playground/button/images/android/variant-accent.png');
});

test('theme changes reach every preview without changing controlled RSP props', async ({ page }) => {
  await gotoFixture(page);
  const button = page.locator('#rsp-button');
  await expect.poll(async () => (await rspTree(button))?.props.children.props.isDisabled)
    .toBe(false);
  for (const scheme of ['dark', 'light']) {
    await page.evaluate((value) => {
      document.body.classList.remove('dark-scheme', 'light-scheme');
      document.body.classList.add(`${value}-scheme`);
    }, scheme);
    for (const id of ['swc-button', 'swc-badge', 'ios-button', 'android-button']) {
      await expect(page.locator(`#${id}`).frameLocator('iframe').locator('body'))
        .toHaveCSS('color-scheme', scheme);
    }
    for (const id of ['rsp-button', 'rsp-button-sibling', 'rsp-avatar', 'rsp-tooltip']) {
      await expect.poll(async () => (await rspTree(page.locator(`#${id}`)))?.props.colorScheme).toBe(scheme);
    }
    expect((await rspTree(button)).props.children.props.isDisabled).toBe(false);
  }
});

test('controls changed before runtime readiness reach the component after initialization', async ({ page }) => {
  const gate = Promise.withResolvers();
  const requested = Promise.withResolvers();
  await page.route('**/deps/rsp/playground/runtime-manifest.json', async (route) => {
    requested.resolve();
    await gate.promise;
    await route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: readFileSync('deps/rsp/playground/runtime-manifest.json', 'utf8'),
    });
  });
  await gotoFixture(page);
  await requested.promise;
  const button = page.locator('#rsp-button');
  try {
    expect(await rspTree(button)).toBeNull();
    await button.getByRole('switch', { name: 'isDisabled' }).click();
    await button.getByRole('textbox', { name: 'label' }).fill('Before ready');
  } finally {
    gate.resolve();
  }
  await expect.poll(async () => (await rspTree(button))?.props.children.props.isDisabled)
    .toBe(true);
  await expect.poll(async () => (await rspTree(button))?.props.children.props.children).toBe('Before ready');
});
