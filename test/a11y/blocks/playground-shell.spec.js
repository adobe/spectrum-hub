import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const FIXTURE = '/test/a11y/fixtures/playground-shell.html';
const ADAPTER = '**/deps/swc/playground/swc-preview.js';
const adapterSource = `
  export async function init({ model, mount, ownerDocument, reportDiagnostic }) {
    ownerDocument.body.dataset.mounts = String(Number(ownerDocument.body.dataset.mounts ?? 0) + 1);
    const button = ownerDocument.createElement('button');
    button.textContent = model.values?.label ?? 'Initial';
    mount.append(button);
    return {
      update({ property, value }) {
        if (property === 'crash') throw new Error('Rejected test update');
        button.dataset.valueType = typeof value;
        if (property === 'label') button.textContent = value;
        reportDiagnostic({ message: 'update applied' });
      },
      updateTheme(scheme) { ownerDocument.body.dataset.scheme = scheme ?? 'system'; },
      destroy() { button.remove(); ownerDocument.body.dataset.destroyed = 'true'; }
    };
  }
`;
const previewInit = (label = 'Approved') => ({
  type: 'preview-init',
  model: { component: 'button', implementation: 'swc', values: { label } },
});

test.beforeEach(async ({ page }) => {
  await page.route(ADAPTER, (route) => route.fulfill({
    contentType: 'application/javascript', body: adapterSource,
  }));
  await page.route('https://use.typekit.net/**', (route) => route.fulfill({
    contentType: 'text/css', body: '',
  }));
});

async function gotoFixture(page) {
  await page.goto(FIXTURE);
  await page.waitForFunction(() => window.playgroundHarness);
}

test('real frames receive isolated queued controls and the latest theme through their ports', async ({ page }) => {
  await gotoFixture(page);
  await page.evaluate(() => {
    const harness = window.playgroundHarness;
    harness.add('first', { defer: true });
    harness.add('second');
    harness.update('first', { property: 'label', value: 'yes', controlType: 'textfield' });
    document.body.classList.add('dark-scheme');
  });
  await expect(page.frameLocator('#second').getByRole('button')).toHaveText('Initial');
  await page.evaluate(() => window.playgroundHarness.resolve('first'));
  await expect(page.frameLocator('#first').getByRole('button')).toHaveText('yes');
  await expect(page.frameLocator('#first').locator('button')).toHaveAttribute('data-value-type', 'string');
  await expect(page.frameLocator('#first').locator('body')).toHaveAttribute('data-scheme', 'dark');
  await expect(page.frameLocator('#second').locator('body')).toHaveAttribute('data-scheme', 'dark');
  await page.evaluate(() => window.playgroundHarness.update('first', {
    property: 'label', value: 'Updated', controlType: 'textfield',
  }));
  await expect(page.frameLocator('#first').getByRole('button')).toHaveText('Updated');
  await expect(page.frameLocator('#second').getByRole('button')).toHaveText('Initial');
});

test('a same-origin sibling cannot bootstrap the shell', async ({ page }) => {
  await gotoFixture(page);
  await page.evaluate(() => {
    window.playgroundHarness.add('target', { register: false });
    const sibling = document.createElement('iframe');
    sibling.id = 'sibling';
    sibling.srcdoc = '<!doctype html><title>Sibling</title>';
    document.body.append(sibling);
  });
  await expect(page.frameLocator('#target').getByRole('status')).toContainText('Loading');
  await page.waitForFunction(() => window.playgroundHarness.ready.has('target'));
  const sibling = page.frames().find((frame) => frame.url() === 'about:srcdoc');
  await sibling.evaluate((payload) => {
    const channel = new MessageChannel();
    parent.document.getElementById('target').contentWindow.postMessage({
      type: 'preview-connect', frameId: 'target', protocolVersion: 1,
    }, location.origin === 'null' ? '*' : location.origin, [channel.port2]);
    channel.port1.postMessage({ ...payload, frameId: 'target' });
    window.testPort = channel.port1;
  }, previewInit('Untrusted sibling'));
  await page.evaluate((payload) => window.playgroundHarness.rawConnect('target', payload), previewInit());
  await expect(page.frameLocator('#target').getByRole('button')).toHaveText('Approved');
  await expect(page.frameLocator('#target').locator('body')).toHaveAttribute('data-mounts', '1');
});

test('the shell refuses an initialization URL rather than importing arbitrary code', async ({ page }) => {
  let adapterRequests = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/swc-preview.js')) { adapterRequests += 1; }
  });
  await gotoFixture(page);
  await page.evaluate(() => window.playgroundHarness.add('target', { register: false }));
  await expect(page.frameLocator('#target').getByRole('status')).toContainText('Loading');
  await page.waitForFunction(() => window.playgroundHarness.ready.has('target'));
  await page.evaluate((payload) => window.playgroundHarness.rawConnect('target', {
    ...payload, adapterUrl: '/unapproved.js',
  }), previewInit());
  await expect(page.frameLocator('#target').getByRole('alert')).toContainText('Invalid');
  expect(adapterRequests).toBe(0);
});

test('a different-origin parent cannot initialize a same-site shell URL', async ({ page, baseURL }) => {
  let adapterRequests = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/swc-preview.js')) { adapterRequests += 1; }
  });
  const foreignParent = new URL(FIXTURE, baseURL);
  foreignParent.hostname = '127.0.0.1';
  await page.goto(foreignParent.href);
  await page.waitForFunction(() => window.playgroundHarness);
  const shellUrl = new URL('/blocks/playground/preview/index.html?frame=target', baseURL).href;
  await page.evaluate((src) => window.playgroundHarness.add('target', {
    register: false, src,
  }), shellUrl);
  await expect(page.frameLocator('#target').getByRole('status')).toContainText('Loading');
  const target = page.frames().find((frame) => frame.url() === shellUrl);
  await target.waitForLoadState('load');
  await target.evaluate(() => {
    window.bootstrapBarrier = new Promise((resolve) => {
      window.addEventListener('message', (event) => {
        if (event.data?.type === 'test-barrier') { resolve(event.origin); }
      });
    });
  });
  await page.evaluate((payload) => {
    window.playgroundHarness.rawConnect('target', payload);
    document.getElementById('target').contentWindow.postMessage({ type: 'test-barrier' }, '*');
  }, previewInit('Untrusted parent'));
  expect(await target.evaluate(() => window.bootstrapBarrier)).toBe(foreignParent.origin);
  await target.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
  await expect(page.frameLocator('#target').getByRole('button')).toHaveCount(0);
  expect(adapterRequests).toBe(0);
});

test('duplicate initialization cannot replace a mounted adapter', async ({ page }) => {
  await gotoFixture(page);
  await page.evaluate(() => window.playgroundHarness.add('target', { register: false }));
  await expect(page.frameLocator('#target').getByRole('status')).toContainText('Loading');
  await page.waitForFunction(() => window.playgroundHarness.ready.has('target'));
  await page.evaluate((payload) => window.playgroundHarness.rawConnect('target', payload), previewInit());
  await expect(page.frameLocator('#target').getByRole('button')).toHaveText('Approved');
  await page.evaluate((payload) => {
    const { port } = window.playgroundHarness.ports.get('target');
    port.postMessage({ ...payload, frameId: 'target' });
    port.postMessage({ type: 'prop-update', frameId: 'target', property: 'label', value: 'Still connected' });
  }, previewInit('Unexpected replacement'));
  await expect(page.frameLocator('#target').getByRole('button')).toHaveText('Still connected');
  await expect(page.frameLocator('#target').locator('body')).toHaveAttribute('data-mounts', '1');
});

test('navigation retires the connection instead of initializing the next document', async ({ page }) => {
  await gotoFixture(page);
  await page.evaluate(() => window.playgroundHarness.add('target'));
  await expect(page.frameLocator('#target').getByRole('button')).toHaveText('Initial');
  const frame = page.frames().find((candidate) => candidate.url().includes('frame=target'));
  await frame.goto('about:blank');
  await expect(page.locator('#errors')).toContainText('navigation');
  await frame.evaluate(() => parent.postMessage({
    type: 'shell-ready', frameId: 'target', protocolVersion: 1,
  }, '*'));
  expect(await page.evaluate(() => window.playgroundHarness.coordinator.size)).toBe(0);
  expect(await page.evaluate(() => window.playgroundHarness.mounted)).toEqual(['target']);
});

test('adapter load failures appear in the frame and reach the parent error status', async ({ page }) => {
  await page.route(ADAPTER, (route) => route.fulfill({ status: 404, body: 'Missing adapter' }));
  await gotoFixture(page);
  await page.evaluate(() => window.playgroundHarness.add('target'));
  await expect(page.frameLocator('#target').getByRole('alert')).toContainText('adapter-load');
  await expect(page.locator('#errors')).toContainText('adapter-load');
  expect(await page.evaluate(() => window.playgroundHarness.coordinator.size)).toBe(0);
});

test('adapter update errors are visible without leaving an active broken connection', async ({ page }) => {
  await gotoFixture(page);
  await page.evaluate(() => window.playgroundHarness.add('target'));
  await expect(page.frameLocator('#target').getByRole('button')).toHaveText('Initial');
  await page.evaluate(() => window.playgroundHarness.update('target', {
    property: 'crash', value: true,
  }));
  await expect(page.frameLocator('#target').getByRole('alert')).toContainText('Rejected test update');
  await expect(page.locator('#errors')).toContainText('Rejected test update');
  expect(await page.evaluate(() => window.playgroundHarness.coordinator.size)).toBe(0);
});

test('the real shell retains accessible preview and error landmarks', async ({ page }) => {
  await gotoFixture(page);
  await page.evaluate(() => window.playgroundHarness.add('target'));
  await expect(page.frameLocator('#target').getByRole('button')).toHaveText('Initial');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(results.violations).toEqual([]);
});

test('the real shell matches its expected accessibility tree', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'ARIA tree is shared across viewports');
  await gotoFixture(page);
  await page.evaluate(() => window.playgroundHarness.add('target'));
  await expect(page.frameLocator('#target').getByRole('button')).toHaveText('Initial');
  await expect(page.frameLocator('#target').getByRole('main')).toMatchAriaSnapshot(`
    - main "Component preview":
      - button "Initial"
  `);
});
