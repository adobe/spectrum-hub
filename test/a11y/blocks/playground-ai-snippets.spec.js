import { test, expect } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { resolveRspComponentName } from '../../../deps/rsp/playground/pascal-case.js';

test.skip(!process.env.RSP_LIVE_PREVIEWS, 'Opt-in test of pinned npm packages and CDN availability');
test.use({ actionTimeout: 10000 });

async function openPreview(page, component, markup) {
  await page.goto('/test/a11y/fixtures/playground-shell.html');
  await page.waitForFunction(() => window.playgroundHarness);
  await page.evaluate(async ({ slug, snippetMarkup }) => {
    const runtimeModule = '/deps/rsp/playground/build-preview-runtime.js';
    const namingModule = '/deps/rsp/playground/pascal-case.js';
    const [runtime, names, manifest, roster] = await Promise.all([
      import(runtimeModule),
      import(namingModule),
      window.playgroundHarness.coordinator.json('/deps/rsp/playground/runtime-manifest.json'),
      window.playgroundHarness.coordinator.json('/deps/rsp/components.json'),
    ]);
    const componentTitle = names.resolveRspComponentName(slug);
    const model = {
      component: slug,
      componentTitle,
      implementation: 'rsp',
      snippetMarkup,
      runtimeSource: roster[componentTitle]?.package === 'ai' ? 'ai' : 's2',
    };
    window.playgroundHarness.add('snippet', {
      model, runtime: runtime.buildRspRuntime(model, manifest),
    });
  }, { slug: component, snippetMarkup: markup });
  const preview = page.frameLocator('#snippet');
  await expect(preview.locator('#mount')).toHaveAttribute('aria-busy', 'false', { timeout: 60000 });
  expect(await page.evaluate(() => window.playgroundHarness.errors)).toEqual([]);
  return preview;
}

async function forceScheme(page, scheme) {
  await page.evaluate((value) => {
    document.body.classList.toggle('dark-scheme', value === 'dark');
    document.body.classList.toggle('light-scheme', value === 'light');
  }, scheme);
}

test('AI previews retain required parents and apply controls to the nested target', async ({ page }) => {
  test.setTimeout(90000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const preview = await openPreview(page, 'response-status-title', '<ResponseStatus status="success"><ResponseStatusTitle>Response complete</ResponseStatusTitle><ResponseStatusPanel>Campaign summary</ResponseStatusPanel></ResponseStatus>');
  await expect(preview.getByRole('button', { name: /Response complete/ })).toBeVisible();
  await page.evaluate(() => window.playgroundHarness.update('snippet', {
    property: 'children', value: 'Updated response',
  }));
  await expect(preview.getByRole('button', { name: /Updated response/ })).toBeVisible();
  await preview.getByRole('button', { name: /Updated response/ }).click();
  await expect(preview.getByText('Campaign summary')).toBeVisible();
  await forceScheme(page, 'dark');
  await expect(preview.locator('body')).toHaveCSS('color-scheme', 'dark');
  expect(errors).toEqual([]);
});

test('ordinary S2 previews never request the AI package', async ({ page }) => {
  test.setTimeout(90000);
  const aiRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('@react-spectrum/ai')) { aiRequests.push(request.url()); }
  });
  const preview = await openPreview(page, 'button', '<Button variant="accent">Save</Button>');
  await expect(preview.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  expect(aiRequests).toEqual([]);
});

const snippetDirectory = new URL('../../../deps/rsp/playground/snippets/', import.meta.url);
const roster = JSON.parse(await readFile(new URL('../../../deps/rsp/components.json', import.meta.url), 'utf8'));
const aiSnippets = (await readdir(snippetDirectory))
  .filter((name) => name.endsWith('.jsx') && roster[resolveRspComponentName(name.slice(0, -4))]?.package === 'ai')
  .sort();

for (const filename of aiSnippets) {
  const component = filename.slice(0, -4);
  test(`documented ${component} snippet renders with the pinned AI package`, async ({ page }) => {
    test.setTimeout(90000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const markup = await readFile(new URL(filename, snippetDirectory), 'utf8');
    const preview = await openPreview(page, component, markup);
    const mount = preview.locator('#mount');
    await expect(mount).toBeVisible();
    if (component === 'ai-button') {
      await expect(preview.getByRole('button', { name: 'Ask AI', exact: true })).toBeVisible();
    } else if (component.startsWith('attachment-')) {
      await expect(preview.locator('[aria-label="Campaign brief.txt"]').first()).toBeVisible();
    } else if (component === 'pixel-loader') {
      await expect(preview.getByRole('status', { name: 'Loading response' })).toBeVisible();
    } else if (component.includes('prompt') || component.includes('insert') || component === 'attach-file-menu-item') {
      await expect(preview.getByRole('textbox')).toBeVisible();
    } else if (component.startsWith('response-status')) {
      await expect(preview.getByRole('button', { name: /Response complete/ })).toBeVisible();
    } else if (component.startsWith('execution-trace')) {
      await expect(preview.getByRole('button', { name: /Fetching campaign/ })).toBeVisible();
    } else if (component.includes('source')) {
      await expect(preview.getByRole('link', { name: 'AI component documentation' })).toBeVisible();
    } else if (component === 'message-feedback') {
      await expect(preview.getByRole('radio', { name: 'Helpful response', exact: true })).toBeVisible();
    } else if (component.startsWith('message-suggestion')) {
      await expect(preview.getByRole('button', { name: 'Summarize this report' })).toBeVisible();
    } else {
      await expect(mount).toContainText(component === 'alert' ? 'This summary may be incomplete' : /campaign|channel/);
    }
    expect(errors).toEqual([]);
  });
}

for (const component of ['insert-text-menu-item', 'insert-token-menu-item']) {
  test(`${component} uses the prompt's built-in insertion behavior`, async ({ page }) => {
    test.setTimeout(90000);
    const preview = await openPreview(page, component, await readFile(new URL(`${component}.jsx`, snippetDirectory), 'utf8'));
    await preview.getByRole('button', { name: 'Add', exact: true }).click();
    const label = component === 'insert-text-menu-item' ? 'Summarize report' : 'Campaign results';
    await preview.getByRole('menuitem', { name: label }).click();
    await expect(preview.getByRole('textbox')).toContainText(
      component === 'insert-text-menu-item' ? 'Summarize this report' : 'Campaign results',
    );
  });
}

test('attachment list uses built-in file selection and removal', async ({ page }) => {
  test.setTimeout(90000);
  const preview = await openPreview(
    page,
    'prompt-field-attachment-list',
    await readFile(new URL('prompt-field-attachment-list.jsx', snippetDirectory), 'utf8'),
  );
  await preview.getByRole('button', { name: 'Add', exact: true }).click();
  const chooserPromise = page.waitForEvent('filechooser');
  await preview.getByRole('menuitem', { name: /Attach/ }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'campaign.txt', mimeType: 'text/plain', buffer: Buffer.from('Campaign results'),
  });
  await expect(preview.getByRole('grid', { name: /Attachments/ })).toBeVisible();
  await preview.getByRole('button', { name: /Remove/ }).click();
  await expect(preview.getByRole('grid', { name: /Attachments/ })).toHaveCount(0);
});

test('message feedback is keyboard operable without application callbacks', async ({ page }) => {
  test.setTimeout(90000);
  const preview = await openPreview(
    page,
    'message-feedback',
    await readFile(new URL('message-feedback.jsx', snippetDirectory), 'utf8'),
  );
  const helpful = preview.getByRole('radio', { name: 'Helpful response', exact: true });
  await helpful.focus();
  await page.keyboard.press('Space');
  await expect(helpful).toBeChecked();
});

for (const component of ['prompt-field', 'chat', 'message-source']) {
  test(`${component} composition has no axe violations in light and dark schemes`, async ({ page }) => {
    test.setTimeout(90000);
    const preview = await openPreview(page, component, await readFile(new URL(`${component}.jsx`, snippetDirectory), 'utf8'));
    await expect.poll(() => preview.locator('link[rel="stylesheet"]')
      .evaluateAll((links) => links.every((link) => link.sheet))).toBe(true);
    for (const scheme of ['light', 'dark']) {
      await forceScheme(page, scheme);
      await expect(preview.locator('body')).toHaveCSS('color-scheme', scheme);
      const results = await new AxeBuilder({ page }).include(['#snippet', '#mount'])
        .withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
      expect(results.violations).toEqual([]);
    }
  });
}
